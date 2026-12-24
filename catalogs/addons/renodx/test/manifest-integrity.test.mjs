import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const SCRIPT_DIR = import.meta.dirname;
const REPO_ROOT = path.resolve(SCRIPT_DIR, "../../../..");

test("manifest integrity - committed RenoDX v1 document is well-formed and internally consistent", async () => {
  const manifestPath = path.join(REPO_ROOT, "addons", "v1", "renodx.json");
  const data = await fs.readFile(manifestPath, "utf-8");
  const manifest = JSON.parse(data);

  assert.ok(Array.isArray(manifest.games), "Manifest should have a games array");
  assert.ok(manifest.games.length > 0, "Manifest should have at least one game");
  assert.ok(
    Array.isArray(manifest.engine_profiles),
    "Manifest should have engine profiles",
  );
  assert.ok(
    manifest.engine_profiles.length > 0,
    "Manifest should have at least one engine profile",
  );
  assert.equal(manifest.schema_version, 1);
  assert.equal(manifest.games.length, 1052);

  const pragmata = manifest.games.find((title) => title.id === "pragmata");
  assert.ok(pragmata, "PRAGMATA must be present in RenoDX manifest");
  assert.equal(pragmata.addon.slug, "pragmata");
  assert.equal(pragmata.availability, undefined);

  const toyStory3 = manifest.games.find(
    (title) => title.id === "toy-story-3-complete-edition",
  );
  assert.ok(toyStory3, "Toy Story 3: Complete Edition must be present in RenoDX manifest");
  assert.equal(toyStory3.addon.slug, "toystory3ce");
  assert.ok(
    toyStory3.match.some((rule) => rule.kind === "steam_appid" && rule.value === "4049180"),
  );

  const deadRising = manifest.games.find((title) => title.id === "dead-rising");
  assert.ok(deadRising, "Dead Rising must be present in RenoDX manifest");
  assert.equal(deadRising.availability?.kind, "external");
  assert.ok(
    deadRising.match.some((rule) => rule.kind === "steam_appid" && rule.value === "427190"),
  );

  const bge20 = manifest.games.find(
    (title) => title.id === "beyond-good-and-evil-20th-anniversary-edition",
  );
  assert.ok(bge20, "Beyond Good & Evil - 20th Anniversary Edition must be present");
  assert.equal(bge20.availability?.kind, "external");
  assert.ok(
    bge20.match.some((rule) => rule.kind === "steam_appid" && rule.value === "2556990"),
  );

  const dragonQuestS = manifest.games.find((title) => title.id === "dragon-quest-11-s");
  assert.ok(dragonQuestS, "Dragon Quest XI S must be a distinct exact RenoDX target");
  assert.equal(dragonQuestS.addon.slug, "dragonquest-ue");
  assert.ok(
    dragonQuestS.match.some(
      (rule) => rule.kind === "steam_appid" && rule.value === "1295510",
    ),
  );
  assert.match(manifest.generated_at, /^\d{4}-\d{2}-\d{2}T00:00:00Z$/);

  const enjenir = manifest.games.find((t) => t.id === "the-enjenir");
  assert.ok(enjenir, "The Enjenir must be present in manifest");
  assert.equal(enjenir.addon.slug, "ue-extended");
  assert.equal(
    enjenir.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );
  assert.ok(enjenir.match.some((r) => r.kind === "steam_appid" && r.value === "1800940"));
  assert.ok(
    enjenir.match.some((r) => r.kind === "exe_name" && r.value === "The_Enjenir.exe"),
  );

  const ln2 = manifest.games.find((t) => t.id === "little-nightmares-ii");
  assert.ok(ln2, "Little Nightmares II must be present in manifest");
  assert.equal(ln2.addon.slug, "ue-extended");
  assert.equal(
    ln2.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );
  assert.ok(ln2.match.some((r) => r.kind === "steam_appid" && r.value === "860510"));
  assert.ok(
    ln2.match.some((r) => r.kind === "exe_name" && r.value === "Little Nightmares II.exe"),
  );
  assert.ok(
    ln2.match.some(
      (r) => r.kind === "exe_name" && r.value === "Little_Nightmares_II_Enhanced.exe",
    ),
  );
  assert.equal(
    manifest.games.find((t) => t.id === "little-nightmares-ii-enhanced"),
    undefined,
    "duplicate wiki entry little-nightmares-ii-enhanced must be ignored in favor of little-nightmares-ii",
  );

  const lnEnhanced = manifest.games.find(
    (t) => t.id === "little-nightmares-enhanced-edition",
  );
  assert.ok(lnEnhanced, "Little Nightmares Enhanced Edition must be present in manifest");
  assert.equal(lnEnhanced.addon.slug, "ue-extended");
  assert.equal(
    lnEnhanced.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );
  assert.ok(
    lnEnhanced.match.some((r) => r.kind === "steam_appid" && r.value === "2149010"),
  );

  const wukong = manifest.games.find((t) => t.id === "black-myth-wukong");
  assert.ok(wukong, "Black Myth: Wukong must be present in manifest");
  assert.equal(wukong.addon.slug, "ue-extended");
  assert.equal(
    wukong.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );
  assert.ok(wukong.match.some((r) => r.kind === "steam_appid" && r.value === "2358720"));

  const bl4 = manifest.games.find((t) => t.id === "borderlands-4");
  assert.ok(bl4, "Borderlands 4 must be present in manifest");
  assert.equal(bl4.addon.slug, "ue-extended");
  assert.equal(
    bl4.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );

  const wuchang = manifest.games.find((t) => t.id === "wuchang-fallen-feathers");
  assert.ok(wuchang, "Wuchang: Fallen Feathers must be present in manifest");
  assert.equal(wuchang.addon.slug, "ue-extended");
  assert.equal(
    wuchang.addon.source,
    "https://marat569.github.io/renodx/renodx-ue-extended.addon64",
  );

  assert.equal(
    manifest.games.find((t) => t.id === "honkai-star-rail"),
    undefined,
    "Deprecated mods must not be in manifest",
  );
  assert.equal(
    manifest.games.find((t) => t.id === "sea-of-thieves"),
    undefined,
    "Deprecated mods must not be in manifest",
  );

  const spooky = manifest.games.find(
    (title) => title.id === "spooky-s-jump-scare-mansion-hd-renovation",
  );
  assert.ok(spooky, "Spooky's HD Renovation must be present in the manifest");
  assert.equal(spooky.architecture, "X64");
  assert.equal(spooky.status, "working");
  assert.equal(spooky.addon.slug, "unityengine");
  assert.ok(
    spooky.match.some((rule) => rule.kind === "steam_appid" && rule.value === "577690"),
  );
  assert.ok(
    spooky.match.some(
      (rule) => rule.kind === "exe_name" && rule.value === "SpookyUnity.exe",
    ),
  );

  const scorn = manifest.games.find((title) => title.id === "scorn");
  assert.ok(scorn, "Scorn must be present in the generated manifest");
  assert.equal(scorn.architecture, "X64");
  assert.equal(scorn.status, "working");
  assert.equal(scorn.addon.slug, "ue-extended");
  assert.ok(
    scorn.match.some((rule) => rule.kind === "steam_appid" && rule.value === "698670"),
  );
  assert.ok(
    scorn.match.some((rule) => rule.kind === "exe_name" && rule.value === "Scorn.exe"),
  );

  const taintedGrail = manifest.games.find(
    (t) => t.id === "tainted-grail-the-fall-of-avalon",
  );
  assert.ok(
    taintedGrail,
    "tainted-grail-the-fall-of-avalon must be present in the generated manifest",
  );
  assert.equal(taintedGrail.status, "working");
  assert.equal(taintedGrail.addon.slug, "unityengine");

  const blackFlagResynced = manifest.games.find(
    (title) => title.id === "assassin-s-creed-black-flag-resynced",
  );
  const blackFlagOriginal = manifest.games.find(
    (title) => title.id === "assassins-creed-iv-black-flag",
  );
  assert.ok(blackFlagResynced, "Black Flag Resynced must be a distinct title");
  assert.ok(blackFlagOriginal, "original Black Flag must remain a distinct title");
  assert.equal(blackFlagResynced.name, "Assassin’s Creed®: Black Flag Resynced");
  assert.equal(blackFlagResynced.architecture, "X64");
  assert.equal(blackFlagResynced.status, "working");
  assert.equal(blackFlagResynced.addon.slug, "asscreedblackflagresynced");
  assert.equal(
    blackFlagResynced.availability,
    undefined,
    "Resynced is official snapshot delivery, not external/Nexus",
  );
  assert.ok(
    blackFlagResynced.match.some(
      (rule) => rule.kind === "steam_appid" && rule.value === "3751950",
    ),
  );
  assert.ok(
    blackFlagResynced.match.some(
      (rule) => rule.kind === "exe_name" && rule.value === "ACBlackFlag.exe",
    ),
  );
  assert.equal(blackFlagOriginal.addon.slug, "asscreedblackflag");
  assert.ok(
    blackFlagOriginal.match.some(
      (rule) => rule.kind === "steam_appid" && rule.value === "242050",
    ),
  );
  assert.ok(
    blackFlagOriginal.match.some(
      (rule) => rule.kind === "exe_name" && rule.value === "AC4BFSP.exe",
    ),
    "original Black Flag must keep AC4BFSP.exe, not the Resynced exe",
  );

  const arkhamCity = manifest.games.find((title) => title.id === "batman-arkham-city-goty");
  assert.ok(arkhamCity, "Batman: Arkham City GOTY must be present");
  assert.equal(arkhamCity.architecture, "X86");
  assert.equal(arkhamCity.availability?.kind, "external");
  assert.equal(arkhamCity.availability?.message?.id, "renodx.external.github");
  assert.deepEqual(arkhamCity.constraints?.required_api, ["D3D11"]);

  for (const id of [
    "assassin-s-creed-iii-original",
    "mirror-s-edge",
    "need-for-speedtm-most-wanted-2012",
    "need-for-speedtm-the-run",
  ]) {
    const ext = manifest.games.find((title) => title.id === id);
    assert.ok(ext, `${id} must be present`);
    assert.equal(ext.architecture, "X86", `${id} must be X86`);
    assert.equal(ext.availability?.kind, "external", `${id} must be external`);
  }
  const mirrorsEdge = manifest.games.find((title) => title.id === "mirror-s-edge");
  assert.equal(
    mirrorsEdge?.constraints?.required_api,
    undefined,
    "Mirror's Edge PE imports d3d9.dll, so it must not require static D3D11 PE detection",
  );

  const doomEternal = manifest.games.find((title) => title.id === "doom-eternal");
  assert.ok(doomEternal, "DOOM Eternal must be present");
  assert.equal(doomEternal.status, "construction");
  assert.equal(doomEternal.availability, undefined);
  assert.equal(
    doomEternal.addon?.source,
    "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-doom-eternal.addon64",
  );

  const cod2 = manifest.games.find((title) => title.id === "call-of-duty-2");
  assert.ok(cod2, "Call of Duty 2 must be present");
  assert.equal(cod2.architecture, "X86");
  assert.deepEqual(cod2.match, [{ kind: "steam_appid", value: "2630", tier: 100 }]);
  assert.equal(
    cod2.addon?.source,
    "https://github.com/legoliamneeson/renodx/releases/download/snapshot/renodx-COD2.addon32",
  );

  for (const [id, arch, asset] of [
    ["call-of-duty-world-at-war", "X86", "renodx-CODWAW.addon32"],
    ["call-of-duty-black-ops", "X86", "renodx-CODBLOPS.addon32"],
    ["call-of-duty-black-ops-ii", "X86", "renodx-CODBLOPS2.addon32"],
    ["call-of-duty-modern-warfare-3-2011", "X64", "renodx-CODMW3.addon64"],
    ["call-of-duty-ghosts", "X64", "renodx-CODGHOSTS.addon64"],
  ]) {
    const cod = manifest.games.find((title) => title.id === id);
    assert.ok(cod, `${id} must be present`);
    assert.equal(cod.architecture, arch, `${id} architecture must stay ${arch}`);
    assert.equal(
      cod.addon?.source,
      `https://github.com/legoliamneeson/renodx/releases/download/snapshot/${asset}`,
      `${id} must not be overwritten by the broken CODDX11 wiki URL`,
    );
  }

  const doom3 = manifest.games.find((title) => title.id === "doom-3-dhewm3");
  assert.ok(doom3, "DOOM 3 (Dhewm3) must be present");
  assert.equal(doom3.architecture, "X86");
  assert.equal(
    doom3.addon?.source,
    "https://github.com/legoliamneeson/renodx/releases/download/snapshot-20261221/renodx-doom3.addon32",
  );

  const persona5Royal = manifest.games.find((title) => title.id === "persona-5-royal");
  assert.ok(persona5Royal, "Persona 5 Royal must be present");
  assert.equal(
    persona5Royal.addon?.source,
    "https://danaforever.github.io/renodx/renodx-p5r.addon64",
  );

  const seen = new Map();
  for (const title of manifest.games) {
    for (const rule of title.match) {
      const key = `${rule.kind}:${String(rule.value ?? "").toLowerCase()}`;
      const owner = seen.get(key);
      assert.equal(
        owner,
        undefined,
        `match rule ${key} claimed by both "${owner}" and "${title.id}"`,
      );
      seen.set(key, title.id);
    }
  }
});
