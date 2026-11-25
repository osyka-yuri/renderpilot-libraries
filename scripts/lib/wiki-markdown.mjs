// Shared Markdown primitives for upstream wiki synchronizers. Tool-specific
// table layouts and reconciliation rules deliberately live in their own
// modules; this file only handles Markdown's common wire shape.

export function normalizeWikiName(value) {
  return String(value)
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
}

export function splitMarkdownTableRow(line) {
  const cells = [];
  let cell = "";
  let escaped = false;

  const inner = line.trim().replace(/^\||\|$/g, "");

  for (const char of inner) {
    if (escaped) {
      cell += char;
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === "|") {
      cells.push(cell.trim());
      cell = "";
      continue;
    }

    cell += char;
  }

  cells.push(cell.trim());
  return cells;
}

function expandConcatenatedTableRows(cells, columnCount) {
  if (columnCount < 2 || cells.length < columnCount * 2 + 1) {
    return [cells];
  }
  const stride = columnCount + 1;
  if ((cells.length + 1) % stride !== 0) {
    return [cells];
  }
  const splitRows = [];
  for (let offset = 0; offset < cells.length; offset += stride) {
    if (offset > 0 && cells[offset - 1] !== "") {
      return [cells];
    }
    const row = cells.slice(offset, offset + columnCount);
    if (row[0] === "") {
      return [cells];
    }
    splitRows.push(row);
  }
  return splitRows;
}

export function extractMarkdownTables(markdown) {
  const tables = [];
  let currentTable = null;
  let engineContext = null;
  let isDeprecated = false;
  let isExcluded = false;

  for (const line of String(markdown).split(/\r?\n/)) {
    const trimmed = line.trim();

    const headingMatch = trimmed.match(/^#{1,6}\s+(.*)$/);
    if (headingMatch) {
      const heading = headingMatch[1].trim().toLowerCase();
      isDeprecated = heading.includes("deprecated");
      isExcluded = isDeprecated || heading.includes("related mods");
      if (
        heading.includes("ue extended") ||
        heading.includes("ue-extended") ||
        heading.includes("unreal engine extended")
      ) {
        engineContext = "ue-extended";
      } else if (heading.includes("unity")) {
        engineContext = "unity";
      } else if (
        heading.includes("unreal") ||
        heading.startsWith("ue ") ||
        heading === "ue"
      ) {
        engineContext = "unreal";
      } else {
        engineContext = null;
      }
    }

    if (!trimmed.startsWith("|")) {
      currentTable = null;
      continue;
    }

    if (/^\|\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|/.test(trimmed)) {
      continue;
    }

    const cells = splitMarkdownTableRow(trimmed);
    if (!currentTable) {
      currentTable = {
        headers: cells.map((cell) => cell.trim().toLowerCase()),
        rows: [],
        engineContext,
        isDeprecated,
        isExcluded,
      };
      tables.push(currentTable);
    } else {
      const normalizedCells = cells.map((cell) => cell.trim());
      for (const row of expandConcatenatedTableRows(
        normalizedCells,
        currentTable.headers.length,
      )) {
        currentTable.rows.push(row);
      }
    }
  }

  return tables;
}

export function extractMarkdownLinkLabel(value) {
  const match = String(value).match(/\[([^\]]+)]\([^)]+\)/);
  return (match?.[1] ?? value).trim();
}

export function wikiStatusFromCell(value, fallback = "unknown") {
  const cell = String(value);
  if (cell.includes(":white_check_mark:") || cell.includes("✅")) {
    return "working";
  }
  if (cell.includes(":construction:") || cell.includes("🚧")) {
    return "construction";
  }
  return fallback;
}
