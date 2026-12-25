import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { resolveRepoPath } from "../lib/repo-paths.mjs";

const WORKFLOWS_DIR = resolveRepoPath(".github", "workflows");
const CREATE_PR_RE = /^\s*(?:-\s+)?uses:\s*peter-evans\/create-pull-request@/u;
const BLOCK_SCALAR_RE = /^(?:[|>][-+]?\d*|[|>]\d*[-+]?)$/u;
const STATIC_BRANCH_RE = /^[a-z0-9._/-]+$/u;
const PER_RUN_BRANCH_RE = /^[a-z0-9._/-]+\$\{\{\s*github\.run_id\s*\}\}$/u;
const SCHEDULED_FALLBACK_BRANCH_RE =
  /^\$\{\{\s*inputs\.([a-z0-9_]+)\s*&&\s*format\('([a-z0-9._/-]+)-\{0\}',\s*github\.run_id\)\s*\|\|\s*'([a-z0-9._/-]+)'\s*\}\}$/u;

function lineIndent(line) {
  return line.match(/^\s*/u)[0].length;
}

function stripYamlComment(line) {
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }
    if (ch === "\\" && inDouble) {
      i += 1;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/u.test(line[i - 1]))) {
      return line.slice(0, i).trimEnd();
    }
  }

  return line.trimEnd();
}

function unquoteYamlScalar(raw) {
  const value = stripYamlComment(raw).trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return JSON.parse(value);
  }
  return value;
}

function parseMappingEntry(line) {
  const cleaned = stripYamlComment(line);
  const match = cleaned.match(/^\s*([a-zA-Z0-9_-]+):\s*(.*)$/u);
  if (!match) return null;
  return { key: match[1], rawValue: match[2].trim() };
}

function extractOnSection(content) {
  const lines = content.split(/\r?\n/u);
  let blockScalarParentIndent = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const indent = lineIndent(line);

    if (blockScalarParentIndent !== null) {
      if (indent > blockScalarParentIndent) continue;
      blockScalarParentIndent = null;
    }

    const cleaned = stripYamlComment(line);
    if (cleaned.trim() === "") continue;

    if (indent === 0) {
      const onMatch = cleaned.match(/^(?:on|"on"|'on'):\s*(.*)$/u);
      if (!onMatch) {
        const entry = parseMappingEntry(cleaned);
        if (entry && BLOCK_SCALAR_RE.test(entry.rawValue)) {
          blockScalarParentIndent = indent;
        }
        continue;
      }

      const inlineValue = onMatch[1].trim();
      if (inlineValue !== "") return { inlineValue, bodyLines: [] };

      const bodyLines = [];
      for (let j = i + 1; j < lines.length; j += 1) {
        const child = lines[j];
        if (child.trim() === "") {
          bodyLines.push(child);
          continue;
        }
        if (lineIndent(child) === 0 && stripYamlComment(child).trim() !== "") break;
        bodyLines.push(child);
      }
      return { inlineValue: "", bodyLines };
    }

    const entry = parseMappingEntry(cleaned);
    if (entry && BLOCK_SCALAR_RE.test(entry.rawValue)) {
      blockScalarParentIndent = indent;
    }
  }

  return null;
}

function getDirectMappingKeys(lines, parentIndent = -1) {
  let keyIndent = null;
  const result = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const cleaned = stripYamlComment(line);
    if (cleaned.trim() === "") continue;
    const indent = lineIndent(cleaned);
    if (indent <= parentIndent) break;
    if (keyIndent === null) keyIndent = indent;
    if (indent < keyIndent) break;
    if (indent !== keyIndent) continue;
    const entry = parseMappingEntry(cleaned);
    if (entry) result.push({ ...entry, index: i, indent });
  }

  return result;
}

function hasScheduleTrigger(content) {
  const onSection = extractOnSection(content);
  if (!onSection) return false;
  if (onSection.inlineValue !== "") {
    return /(?:^|[\s,{[])schedule(?:$|[\s,}\]:])/u.test(onSection.inlineValue);
  }
  return getDirectMappingKeys(onSection.bodyLines, 0).some(
    (entry) => entry.key === "schedule",
  );
}

function hasBooleanDispatchInput(content, inputName) {
  const onSection = extractOnSection(content);
  if (!onSection || onSection.inlineValue !== "") return false;

  const dispatch = getDirectMappingKeys(onSection.bodyLines, 0).find(
    (entry) => entry.key === "workflow_dispatch",
  );
  if (!dispatch) return false;

  const dispatchBody = onSection.bodyLines.slice(dispatch.index + 1);
  const inputsEntry = getDirectMappingKeys(dispatchBody, dispatch.indent).find(
    (entry) => entry.key === "inputs",
  );
  if (!inputsEntry) return false;

  const inputsBody = dispatchBody.slice(inputsEntry.index + 1);
  const target = getDirectMappingKeys(inputsBody, inputsEntry.indent).find(
    (entry) => entry.key === inputName,
  );
  if (!target) return false;

  const targetBody = inputsBody.slice(target.index + 1);
  const targetKeys = getDirectMappingKeys(targetBody, target.indent);
  const typeEntry = targetKeys.find((entry) => entry.key === "type");
  const defaultEntry = targetKeys.find((entry) => entry.key === "default");
  if (!typeEntry || unquoteYamlScalar(typeEntry.rawValue) !== "boolean") {
    return false;
  }
  return defaultEntry ? unquoteYamlScalar(defaultEntry.rawValue) === "false" : false;
}

function findStepBounds(lines, usesIndex) {
  const usesLine = lines[usesIndex];
  const isSequenceHead = /^\s*-\s+/u.test(usesLine);
  let stepStart = usesIndex;
  let stepStartIndent = lineIndent(usesLine);

  if (!isSequenceHead) {
    for (let i = usesIndex - 1; i >= 0; i -= 1) {
      const candidate = lines[i];
      if (candidate.trim() === "" || candidate.trimStart().startsWith("#")) continue;
      if (/^\s*-\s+/u.test(candidate) && lineIndent(candidate) < stepStartIndent) {
        stepStart = i;
        stepStartIndent = lineIndent(candidate);
        break;
      }
    }
  }

  let stepEnd = lines.length;
  for (let i = stepStart + 1; i < lines.length; i += 1) {
    const candidate = lines[i];
    if (candidate.trim() === "" || candidate.trimStart().startsWith("#")) continue;
    if (lineIndent(candidate) <= stepStartIndent) {
      stepEnd = i;
      break;
    }
  }

  const headPrefix = lines[stepStart].match(/^(\s*-\s+)/u);
  assert.ok(
    headPrefix,
    `could not determine step key indentation at line ${stepStart + 1}`,
  );
  return { stepStart, stepEnd, stepKeyIndent: headPrefix[1].length };
}

function extractWithMap(stepLines, stepStart, stepKeyIndent, fileName) {
  let blockScalarParentIndent = null;
  let withStart = -1;
  let withIndent = -1;

  for (let i = 0; i < stepLines.length; i += 1) {
    const line = stepLines[i];
    if (line.trim() === "") continue;
    const indent = lineIndent(line);

    if (blockScalarParentIndent !== null) {
      if (indent > blockScalarParentIndent) continue;
      blockScalarParentIndent = null;
    }

    const cleaned = stripYamlComment(line);
    if (cleaned.trim() === "") continue;

    const candidateLine =
      i === 0 ? cleaned.replace(/^(\s*-\s+)/u, (m) => " ".repeat(m.length)) : cleaned;
    const candidateIndent = lineIndent(candidateLine);
    const entry = parseMappingEntry(candidateLine);
    if (!entry) continue;

    if (candidateIndent === stepKeyIndent && entry.key === "with") {
      withStart = i + 1;
      withIndent = candidateIndent;
      break;
    }
    if (BLOCK_SCALAR_RE.test(entry.rawValue)) {
      blockScalarParentIndent = candidateIndent;
    }
  }

  assert.ok(
    withStart >= 0,
    `${fileName} create-pull-request step at line ${stepStart + 1} must define a with: mapping`,
  );

  const entries = new Map();
  let withKeyIndent = null;
  blockScalarParentIndent = null;

  for (let i = withStart; i < stepLines.length; i += 1) {
    const line = stepLines[i];
    if (line.trim() === "") continue;
    const indent = lineIndent(line);

    if (blockScalarParentIndent !== null) {
      if (indent > blockScalarParentIndent) continue;
      blockScalarParentIndent = null;
    }

    const cleaned = stripYamlComment(line);
    if (cleaned.trim() === "") continue;
    if (indent <= withIndent) break;

    if (withKeyIndent === null) withKeyIndent = indent;
    if (indent !== withKeyIndent) continue;

    const entry = parseMappingEntry(cleaned);
    if (!entry) continue;
    assert.equal(
      entries.has(entry.key),
      false,
      `${fileName} create-pull-request defines duplicate input "${entry.key}"`,
    );

    if (BLOCK_SCALAR_RE.test(entry.rawValue)) {
      entries.set(entry.key, entry.rawValue);
      blockScalarParentIndent = indent;
    } else {
      entries.set(entry.key, unquoteYamlScalar(entry.rawValue));
    }
  }

  return entries;
}

function extractCreatePrConfigs(content, fileName) {
  const lines = content.split(/\r?\n/u);
  const configs = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (!CREATE_PR_RE.test(stripYamlComment(lines[i]))) continue;
    const { stepStart, stepEnd, stepKeyIndent } = findStepBounds(lines, i);
    const withMap = extractWithMap(
      lines.slice(stepStart, stepEnd),
      stepStart,
      stepKeyIndent,
      fileName,
    );
    const branch = withMap.get("branch");
    assert.ok(
      branch,
      `${fileName} create-pull-request step at line ${stepStart + 1} must define branch`,
    );
    assert.equal(
      withMap.get("delete-branch"),
      "true",
      `${fileName} create-pull-request step at line ${stepStart + 1} must set delete-branch: true`,
    );
    configs.push({ branch, line: stepStart + 1 });
  }

  return configs;
}

function classifyScheduledBranch(branch, content, fileName) {
  if (!branch.includes("${{")) {
    assert.match(
      branch,
      STATIC_BRANCH_RE,
      `${fileName} create-pull-request branch "${branch}" must be a clean branch name`,
    );
    return { rollingBranch: branch, mode: "static" };
  }

  const conditional = branch.match(SCHEDULED_FALLBACK_BRANCH_RE);
  assert.ok(
    conditional,
    `${fileName} create-pull-request branch "${branch}" must be static or isolate a manual input with github.run_id`,
  );
  const [, manualInput, manualBase, rollingBranch] = conditional;
  assert.equal(
    hasBooleanDispatchInput(content, manualInput),
    true,
    `${fileName} branch expression references "${manualInput}", which must be a boolean workflow_dispatch input with default: false`,
  );
  return {
    rollingBranch,
    manualPrefix: `${manualBase}-`,
    manualInput,
    mode: "static-with-manual-run-id-fallback",
  };
}

test("workflow PR parser scopes checks to on:, uses:, and with: outside comments and block scalars", () => {
  const sample = [
    "name: Sample",
    "on:",
    "  workflow_dispatch:",
    "    inputs:",
    "      schedule:",
    "        type: string",
    "jobs:",
    "  open:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      # uses: peter-evans/create-pull-request@deadbeef",
    "      - name: Ignore body fields",
    "        with:",
    '          branch: "chore/example" # inline comment',
    "          delete-branch: 'true' # quoted bool",
    "          body: |",
    "            branch: should/be-ignored",
    "            delete-branch: false",
    "        uses: peter-evans/create-pull-request@deadbeef",
    "        env:",
    "          branch: also/ignored",
  ].join("\n");

  assert.equal(hasScheduleTrigger(sample), false);
  assert.equal(hasBooleanDispatchInput(sample, "schedule"), false);
  assert.equal(
    hasBooleanDispatchInput(
      "on:\n  workflow_dispatch:\n  schedule:\n    type: boolean\n    default: false\n",
      "schedule",
    ),
    false,
  );
  assert.equal(
    hasBooleanDispatchInput(
      "on:\n  workflow_dispatch:\n    inputs:\n      rebuild:\n        type: boolean\n        default: false\n",
      "rebuild",
    ),
    true,
  );
  assert.equal(
    hasBooleanDispatchInput(
      "on:\n  workflow_dispatch:\n    inputs:\n      rebuild:\n        type: boolean\n        default: true\n",
      "rebuild",
    ),
    false,
  );
  assert.equal(
    hasBooleanDispatchInput(
      "on:\n  workflow_dispatch:\n    inputs:\n      rebuild:\n        type: boolean\n",
      "rebuild",
    ),
    false,
  );
  assert.equal(unquoteYamlScalar('"foo\\\\" # trailing comment'), "foo\\");
  assert.equal(unquoteYamlScalar("'it''s' # single-quoted"), "it's");
  assert.deepEqual(extractCreatePrConfigs(sample, "sample.yml"), [
    { branch: "chore/example", line: 12 },
  ]);

  const scheduled = [
    "name: Scheduled",
    "on:",
    "  schedule:",
    '    - cron: "0 0 * * *"',
    "jobs:",
    "  run:",
    "    steps:",
    "      - uses: peter-evans/create-pull-request@deadbeef",
    "        with:",
    "          branch: chore/a",
    "          delete-branch: true",
    "      - uses: peter-evans/create-pull-request@deadbeef",
    "        with:",
    "          branch: chore/b",
    "          delete-branch: true",
  ].join("\n");

  assert.equal(hasScheduleTrigger(scheduled), true);
  assert.deepEqual(extractCreatePrConfigs(scheduled, "scheduled.yml"), [
    { branch: "chore/a", line: 8 },
    { branch: "chore/b", line: 12 },
  ]);
});

test("bot PR workflows keep unique rolling branches for scheduled refreshes and per-run branches for manual operations", async () => {
  const files = (await readdir(WORKFLOWS_DIR))
    .filter((name) => /\.ya?ml$/u.test(name))
    .sort((a, b) => a.localeCompare(b));
  const scheduledBranches = new Map();
  const manualOnlyBranches = new Map();
  const manualPrefixes = [];

  for (const fileName of files) {
    const content = await readFile(path.join(WORKFLOWS_DIR, fileName), "utf8");
    const configs = extractCreatePrConfigs(content, fileName);
    if (configs.length === 0) continue;

    assert.equal(
      configs.length,
      1,
      `${fileName} must define exactly one peter-evans/create-pull-request step`,
    );
    const { branch } = configs[0];

    if (!hasScheduleTrigger(content)) {
      assert.match(
        branch,
        PER_RUN_BRANCH_RE,
        `${fileName} manual-only create-pull-request branch "${branch}" must stay unique per run`,
      );
      manualOnlyBranches.set(fileName, branch);
      manualPrefixes.push(branch.slice(0, branch.indexOf("${{")));
      continue;
    }

    const classified = classifyScheduledBranch(branch, content, fileName);
    const owner = scheduledBranches.get(classified.rollingBranch);
    assert.equal(
      owner,
      undefined,
      `rolling branch "${classified.rollingBranch}" is shared by ${owner} and ${fileName}`,
    );
    scheduledBranches.set(classified.rollingBranch, fileName);
    if (classified.manualPrefix) manualPrefixes.push(classified.manualPrefix);
  }

  for (const rollingBranch of scheduledBranches.keys()) {
    for (const prefix of manualPrefixes) {
      assert.equal(
        rollingBranch.startsWith(prefix),
        false,
        `rolling branch "${rollingBranch}" must not collide with per-run prefix "${prefix}"`,
      );
    }
  }

  assert.deepEqual(Object.fromEntries(scheduledBranches), {
    "chore/github-libraries": "github-release-tree-refresh.yml",
    "chore/microsoft-nuget": "microsoft-nuget-refresh.yml",
    "chore/reshade-stable": "upstream-refresh.yml",
    "chore/xiph-source": "xiph-source-refresh.yml",
  });
  assert.deepEqual(Object.fromEntries(manualOnlyBranches), {
    "microsoft-nuget-withdrawal.yml": "chore/microsoft-withdrawal-${{ github.run_id }}",
  });
});
