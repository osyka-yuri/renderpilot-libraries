import { isPlainObject } from "./common.mjs";
import {
  extractMarkdownLinkLabel,
  extractMarkdownTables,
  normalizeWikiName,
  wikiStatusFromCell,
} from "./wiki-markdown.mjs";

export const ADDON_URL_RE =
  /(https:\/\/[^\s\)\"'>]+\/renodx-[a-zA-Z0-9_-]+\.addon(32|64))/i;
export const NEXUS_URL_RE =
  /(https:\/\/www\.nexusmods\.com\/(?:[a-zA-Z0-9_-]+\/mods\/\d+|mods\/\d+(?:\?[^\s\)\"'>]+)?))/i;
export const DISCORD_URL_RE =
  /(https:\/\/(?:(?:ptb\.)?discord\.com\/(?:channels\/\d+\/\d+|invite\/[a-zA-Z0-9-]+)|discord\.gg\/[a-zA-Z0-9-]+))/i;
const DISCORD_INVITE_URL_RE =
  /^https:\/\/(?:(?:ptb\.)?discord\.com\/invite\/|discord\.gg\/)/i;
const ADDON_URL_GLOBAL_RE = new RegExp(ADDON_URL_RE.source, "gi");

export function getModsTableHeaderColumns(headers) {
  const nameIndex = headers.findIndex((header) => header === "name");
  const maintainerIndex = headers.findIndex((header) => header === "maintainer");
  const statusIndex = headers.findIndex((header) => header === "status");
  const linksIndex = headers.findIndex((header) => header === "links");
  const notesIndex = headers.findIndex((header) => header === "notes");
  const hasSupportingColumn = maintainerIndex >= 0 || statusIndex >= 0 || linksIndex >= 0;

  if (nameIndex < 0 || !hasSupportingColumn) return null;

  return { nameIndex, maintainerIndex, statusIndex, linksIndex, notesIndex };
}

export function extractUrl(value, regex) {
  return (
    String(value)
      .match(regex)?.[1]
      ?.replace(/[.,;]+$/, "") ?? null
  );
}

export function parseStatus(statusColumn) {
  return wikiStatusFromCell(statusColumn);
}

function getCellValue(columns, index) {
  return index >= 0 && index < columns.length ? (columns[index] ?? "") : "";
}

export function parseWikiRow(columns, columnsMapping, engineContext, section) {
  if (columns.length < 2) return null;

  const name = extractMarkdownLinkLabel(getCellValue(columns, columnsMapping.nameIndex));
  if (!name) return null;

  const linksColumn = getCellValue(columns, columnsMapping.linksIndex);
  const notesColumn = getCellValue(columns, columnsMapping.notesIndex);
  const statusColumn = getCellValue(columns, columnsMapping.statusIndex);
  const statusNote = statusColumn.match(/#\s*["“]([^"”]+)["”]/)?.[1] ?? null;
  const addonMatch = linksColumn.match(ADDON_URL_RE);
  const addonUrl = addonMatch?.[1] ?? null;

  let arch = addonMatch?.[2] === "32" ? "X86" : "X64";
  if (!addonUrl && notesColumn.match(/\b32(-|\s)?bit\b/i)) arch = "X86";

  let addonSlug = addonUrl?.match(/renodx-([a-zA-Z0-9_-]+)\.addon(?:32|64)/i)?.[1] ?? null;
  if (!addonUrl && engineContext === "unity") addonSlug = "unityengine";
  if (!addonUrl && engineContext === "unreal") addonSlug = "unrealengine";
  if (!addonUrl && engineContext === "ue-extended") addonSlug = "ue-extended";

  const row = {
    name,
    section,
    status: parseStatus(statusColumn),
    addonUrl,
    arch,
    addonSlug,
    nexusUrl: extractUrl(linksColumn, NEXUS_URL_RE),
    discordUrl: extractUrl(linksColumn, DISCORD_URL_RE),
  };
  const notes = [statusNote, notesColumn]
    .filter(Boolean)
    .join(" ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (notes) row.notes = notes;
  return row;
}

// ── RenoDX catalogue and overlay reconciliation ────────────────────────────

export const EXTERNAL_LABELS = Object.freeze({
  nexus: "renodx.external.nexus",
  discord: "renodx.external.discord",
});

export function slugify(name) {
  return String(name)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function splitConcatenatedModsRows(cells, headerCount, columnsMapping) {
  if (
    headerCount < 3 ||
    cells.length < headerCount * 2 ||
    cells.length % headerCount !== 0
  ) {
    return [cells];
  }
  const splitRows = [];
  for (let offset = 0; offset < cells.length; offset += headerCount) {
    const chunk = cells.slice(offset, offset + headerCount);
    const name = extractMarkdownLinkLabel(getCellValue(chunk, columnsMapping.nameIndex));
    if (!name) return [cells];
    if (
      offset > 0 &&
      columnsMapping.statusIndex >= 0 &&
      parseStatus(getCellValue(chunk, columnsMapping.statusIndex)) === "unknown"
    ) {
      return [cells];
    }
    splitRows.push(chunk);
  }
  return splitRows;
}

export function parseRenodxWikiRows(markdown) {
  const rows = [];
  let sawModsTable = false;
  const sourceKeyCounts = new Map();

  for (const table of extractMarkdownTables(markdown)) {
    // Related Mods and Deprecated are intentionally outside RenoDX's active
    // catalogue. They must never produce runtime rows or drift obligations.
    if (table.isExcluded || table.isDeprecated) continue;
    const columnsMapping = getModsTableHeaderColumns(table.headers);
    if (!columnsMapping) continue;

    sawModsTable = true;
    for (const rawCells of table.rows) {
      for (const cells of splitConcatenatedModsRows(
        rawCells,
        table.headers.length,
        columnsMapping,
      )) {
        const row = parseWikiRow(
          cells,
          columnsMapping,
          table.engineContext,
          table.engineContext ?? "main",
        );
        if (row) {
          const baseSourceKey = `${row.section}:${slugify(row.name)}`;
          const occurrence = (sourceKeyCounts.get(baseSourceKey) ?? 0) + 1;
          sourceKeyCounts.set(baseSourceKey, occurrence);
          row.sourceKey =
            occurrence === 1 ? baseSourceKey : `${baseSourceKey}:${occurrence}`;
          rows.push(row);
        }
      }
    }
  }

  if (!sawModsTable) throw new Error("Could not find the Mods table in the RenoDX wiki.");
  if (rows.length === 0) {
    throw new Error("Found the Mods table, but parsed zero game rows.");
  }
  return rows;
}

function addUniqueLookup(lookup, ambiguousKeys, key, id) {
  if (!key || ambiguousKeys.has(key)) return;
  const existingId = lookup.get(key);
  if (existingId === undefined || existingId === id) {
    lookup.set(key, id);
    return;
  }
  lookup.delete(key);
  ambiguousKeys.add(key);
}

function buildIdLookups(existingWiki) {
  const lookups = {
    nameToId: new Map(),
    strippedNameToId: new Map(),
    canonicalNameToId: new Map(),
  };
  const ambiguousNames = new Set();
  const ambiguousStrippedNames = new Set();
  const ambiguousCanonicalNames = new Set();
  const gameById = new Map();

  for (const game of existingWiki) {
    if (
      !isPlainObject(game) ||
      typeof game.name !== "string" ||
      typeof game.id !== "string"
    ) {
      continue;
    }

    addUniqueLookup(lookups.nameToId, ambiguousNames, game.name, game.id);
    const stripped = normalizeWikiName(game.name);
    addUniqueLookup(lookups.strippedNameToId, ambiguousStrippedNames, stripped, game.id);
    const canonicalName = slugify(game.name);
    addUniqueLookup(
      lookups.canonicalNameToId,
      ambiguousCanonicalNames,
      canonicalName,
      game.id,
    );
    gameById.set(game.id, game);
  }

  return { ...lookups, gameById };
}

function resolveId(name, lookups) {
  const canonicalName = slugify(name);
  const id =
    lookups.nameToId.get(name) ??
    lookups.strippedNameToId.get(normalizeWikiName(name)) ??
    lookups.canonicalNameToId.get(canonicalName) ??
    canonicalName;
  if (!id) throw new Error(`Could not resolve a non-empty id for game name: ${name}`);
  return id;
}

function getOverlayEntry(overlay, id) {
  const entry = overlay[id];
  if (entry === undefined) return undefined;
  if (!isPlainObject(entry)) {
    throw new Error(`Overlay entry "${id}" must be a JSON object.`);
  }
  return entry;
}

export const GENERIC_ENGINE_SLUGS = new Set(["unityengine", "unrealengine", "ue-extended"]);

// Temporary self-expiring corrections for upstream Mods.md copy-paste errors.
// Each override applies only while row.addonUrl exactly matches brokenUrl, so
// it stops taking effect automatically once upstream fixes the wiki link.
const BROKEN_COD_DX11_URL =
  "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODDX11.addon64";
const UPSTREAM_ADDON_URL_OVERRIDES = Object.freeze({
  "main:call-of-duty-world-at-war": Object.freeze({
    brokenUrl: BROKEN_COD_DX11_URL,
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODWAW.addon32",
    slug: "CODWAW",
    arch: "X86",
  }),
  "main:call-of-duty-black-ops": Object.freeze({
    brokenUrl: BROKEN_COD_DX11_URL,
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODBLOPS.addon32",
    slug: "CODBLOPS",
    arch: "X86",
  }),
  "main:call-of-duty-modern-warfare-3-2011": Object.freeze({
    brokenUrl: BROKEN_COD_DX11_URL,
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODMW3.addon64",
    slug: "CODMW3",
    arch: "X64",
  }),
  "main:call-of-duty-black-ops-ii": Object.freeze({
    brokenUrl: BROKEN_COD_DX11_URL,
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODBLOPS2.addon32",
    slug: "CODBLOPS2",
    arch: "X86",
  }),
  "main:call-of-duty-ghosts": Object.freeze({
    brokenUrl: BROKEN_COD_DX11_URL,
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-CODGHOSTS.addon64",
    slug: "CODGHOSTS",
    arch: "X64",
  }),
  "main:doom-3-dhewm3": Object.freeze({
    brokenUrl:
      "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-doom3.addon32",
    url: "https://github.com/legoliamneeson/renodx/releases/download/snapshot-20261221/renodx-doom3.addon32",
    slug: "doom3",
    arch: "X86",
  }),
});

export function applyUpstreamRowOverride(row) {
  const override = UPSTREAM_ADDON_URL_OVERRIDES[row?.sourceKey];
  if (!override || row.addonUrl !== override.brokenUrl) return row;
  return {
    ...row,
    addonUrl: override.url,
    addonSlug: override.slug,
    arch: override.arch,
  };
}

function preferredSlugForGame({ id, row, overlayEntry, oldGame }) {
  let fallbackOldSlug = oldGame?.slug;
  if (GENERIC_ENGINE_SLUGS.has(fallbackOldSlug) && row.addonSlug !== fallbackOldSlug) {
    fallbackOldSlug = null;
  }
  const slug = overlayEntry?.slug ?? row.addonSlug ?? fallbackOldSlug ?? id;
  if (typeof slug !== "string" || slug.length === 0) {
    throw new Error(`Could not resolve a non-empty slug for "${row.name}" (${id}).`);
  }
  return slug;
}

function addonAssetName(slug, arch) {
  return `renodx-${slug}.${arch === "X86" ? "addon32" : "addon64"}`;
}

function isOfficialAddonUrl(addonUrl) {
  if (!addonUrl) return false;
  try {
    const url = new URL(addonUrl);
    return (
      url.hostname.toLowerCase() === "clshortfuse.github.io" ||
      (url.hostname.toLowerCase() === "github.com" &&
        url.pathname.toLowerCase().startsWith("/clshortfuse/renodx/"))
    );
  } catch {
    return false;
  }
}

function uniqueNonEmpty(values) {
  return [
    ...new Set(values.filter((value) => typeof value === "string" && value.length > 0)),
  ];
}

function addonAssetNameFromUrl(addonUrl) {
  if (!addonUrl) return null;
  try {
    const pathname = new URL(addonUrl).pathname;
    const filename = pathname.slice(pathname.lastIndexOf("/") + 1);
    return filename ? filename.toLowerCase() : null;
  } catch {
    return null;
  }
}

function collectOfficialAssetNames(value, targetSet) {
  for (const match of String(value).matchAll(ADDON_URL_GLOBAL_RE)) {
    const addonUrl = match[1];
    if (!isOfficialAddonUrl(addonUrl)) continue;
    const assetName = addonAssetNameFromUrl(addonUrl);
    if (assetName) targetSet.add(assetName);
  }
}

export function parseDeprecatedOfficialAssets(markdown) {
  const deprecated = new Set();
  const active = new Set();

  for (const table of extractMarkdownTables(markdown)) {
    const columnsMapping = getModsTableHeaderColumns(table.headers);
    if (!columnsMapping || (!table.isDeprecated && table.isExcluded)) continue;
    if (columnsMapping.linksIndex < 0) continue;

    const targetSet = table.isDeprecated ? deprecated : active;
    for (const rawCells of table.rows) {
      for (const cells of splitConcatenatedModsRows(
        rawCells,
        table.headers.length,
        columnsMapping,
      )) {
        collectOfficialAssetNames(
          getCellValue(cells, columnsMapping.linksIndex),
          targetSet,
        );
      }
    }
  }

  for (const activeAsset of active) deprecated.delete(activeAsset);
  return deprecated;
}

function resolveOfficialAddon({
  addonUrl,
  slug,
  arch,
  name,
  officialAssets,
  deprecatedOfficialAssets = new Set(),
}) {
  if (GENERIC_ENGINE_SLUGS.has(slug)) {
    return { isOfficial: false, slug, arch };
  }
  if (isOfficialAddonUrl(addonUrl)) {
    return { isOfficial: true, slug, arch };
  }
  const isUsableOfficialAsset = (assetName) =>
    officialAssets.has(assetName) && !deprecatedOfficialAssets.has(assetName.toLowerCase());
  if (isUsableOfficialAsset(addonAssetName(slug, arch))) {
    return { isOfficial: true, slug, arch };
  }
  if (addonUrl || officialAssets.size === 0) {
    return { isOfficial: false, slug, arch };
  }

  const bitsOrder = arch === "X86" ? ["32", "64"] : ["64", "32"];
  for (const candidateSlug of uniqueNonEmpty([
    slug,
    normalizeWikiName(name),
    slugify(name),
  ])) {
    for (const bits of bitsOrder) {
      if (isUsableOfficialAsset(`renodx-${candidateSlug}.addon${bits}`)) {
        return {
          isOfficial: true,
          slug: candidateSlug,
          arch: bits === "32" ? "X86" : "X64",
        };
      }
    }
  }

  return { isOfficial: false, slug, arch };
}

function deleteIfEmpty(overlay, id) {
  if (overlay[id] && Object.keys(overlay[id]).length === 0) delete overlay[id];
}

function clearAvailabilityMarkers(overlay, id) {
  const entry = getOverlayEntry(overlay, id);
  if (!entry) return "official";
  delete entry.external;
  delete entry.blacklist;
  delete entry.download_url;
  deleteIfEmpty(overlay, id);
  return "official";
}

function ensureOverlayEntry(overlay, id) {
  return getOverlayEntry(overlay, id) ?? (overlay[id] = {});
}

function applyOverlayAvailability({
  overlay,
  id,
  isOfficial,
  addonUrl,
  nexusUrl,
  discordUrl,
}) {
  if (isOfficial) return clearAvailabilityMarkers(overlay, id);

  if (addonUrl) {
    const entry = ensureOverlayEntry(overlay, id);
    entry.download_url = addonUrl;
    delete entry.external;
    delete entry.blacklist;
    return "download_url";
  }

  const externalUrl = nexusUrl ?? discordUrl;
  if (externalUrl) {
    const existing = getOverlayEntry(overlay, id);
    if (existing?.download_url && !nexusUrl && DISCORD_INVITE_URL_RE.test(externalUrl)) {
      return "unchanged";
    }
    const entry = existing ?? ensureOverlayEntry(overlay, id);
    entry.external = {
      url: externalUrl,
      label_key: externalUrl === nexusUrl ? EXTERNAL_LABELS.nexus : EXTERNAL_LABELS.discord,
    };
    delete entry.blacklist;
    delete entry.download_url;
    return "external";
  }

  return "unchanged";
}

export function shouldReplaceExistingUeGeneric(existing, row) {
  const isUeConflict =
    (existing.slug === "unrealengine" && row.addonSlug === "ue-extended") ||
    (existing.slug === "ue-extended" && row.addonSlug === "unrealengine");
  if (!isUeConflict) return null;

  const existingWorking = existing.status === "working";
  const rowWorking = row.status === "working";

  if (existingWorking !== rowWorking) {
    return rowWorking;
  }
  return row.addonSlug === "ue-extended";
}

export function reconcileRenodxWiki({
  rows,
  existingWiki,
  overlay,
  officialAssets,
  deprecatedOfficialAssets = new Set(),
}) {
  if (!Array.isArray(rows) || !Array.isArray(existingWiki) || !isPlainObject(overlay)) {
    throw new Error(
      "RenoDX reconciliation expects rows, existingWiki, and overlay JSON values",
    );
  }
  if (!(officialAssets instanceof Set)) throw new Error("officialAssets must be a Set");
  if (!(deprecatedOfficialAssets instanceof Set)) {
    throw new Error("deprecatedOfficialAssets must be a Set");
  }
  const normalizedDeprecatedAssets = new Set(
    [...deprecatedOfficialAssets].map((asset) => String(asset).toLowerCase()),
  );

  const nextOverlay = structuredClone(overlay);
  const lookups = buildIdLookups(existingWiki);
  const wikiGames = [];
  const seenIds = new Set();
  const gameIndexById = new Map();
  const warnings = [];
  const messages = [];
  const stats = { official: 0, download_url: 0, external: 0, unchanged: 0 };

  for (const rawRow of rows) {
    const row = applyUpstreamRowOverride(rawRow);
    const id = resolveId(row.name, lookups);
    if (row.notes) {
      messages.push({
        source_key: row.sourceKey,
        game_id: id,
        title: row.name,
        section: row.section,
        profile_source: row.addonSlug ?? "game",
        note: row.notes,
      });
    }
    if (seenIds.has(id)) {
      const existingIndex = gameIndexById.get(id);
      if (existingIndex !== undefined) {
        const existing = wikiGames[existingIndex];
        const ueReplace = shouldReplaceExistingUeGeneric(existing, row);
        if (ueReplace !== null) {
          if (ueReplace) {
            const replacement = {
              name: row.name,
              slug: row.addonSlug,
              arch: row.arch,
              status: row.status,
              id,
            };
            if (row.notes) replacement.notes = row.notes;
            if (row.notes) replacement.source_key = row.sourceKey;
            if (row.section && row.section !== "main") replacement.section = row.section;
            wikiGames[existingIndex] = replacement;
          }
          continue;
        }
        if (existing.slug === row.addonSlug && row.notes) {
          if (!existing.source_key) {
            existing.source_key = row.sourceKey;
            existing.notes = row.notes;
          } else {
            existing.additional_source_keys ??= [];
            existing.additional_source_keys.push(row.sourceKey);
          }
          continue;
        }
      }
      warnings.push(
        `Wiki produced duplicate id "${id}" while processing "${row.name}", skipping duplicate row.`,
      );
      continue;
    }
    seenIds.add(id);
    gameIndexById.set(id, wikiGames.length);

    const overlayEntry = getOverlayEntry(nextOverlay, id);
    const preferredSlug = preferredSlugForGame({
      id,
      row,
      overlayEntry,
      oldGame: lookups.gameById.get(id),
    });
    const resolved = resolveOfficialAddon({
      addonUrl: row.addonUrl,
      slug: preferredSlug,
      arch: row.arch,
      name: row.name,
      officialAssets,
      deprecatedOfficialAssets: normalizedDeprecatedAssets,
    });

    const snapshotGame = {
      name: row.name,
      slug: resolved.slug,
      arch: resolved.arch,
      status: row.status,
      id,
    };
    if (row.notes) snapshotGame.notes = row.notes;
    if (row.notes) snapshotGame.source_key = row.sourceKey;
    if (row.section && row.section !== "main") snapshotGame.section = row.section;
    wikiGames.push(snapshotGame);
    const availability = applyOverlayAvailability({
      overlay: nextOverlay,
      id,
      isOfficial: resolved.isOfficial,
      addonUrl: row.addonUrl,
      nexusUrl: row.nexusUrl,
      discordUrl: row.discordUrl,
    });
    stats[availability] += 1;
  }

  return { wikiGames, messages, overlay: nextOverlay, stats, warnings };
}
