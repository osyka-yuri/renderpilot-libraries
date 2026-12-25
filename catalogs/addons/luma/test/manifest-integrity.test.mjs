import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const SCRIPT_DIR = import.meta.dirname;
const REPO_ROOT = path.resolve(SCRIPT_DIR, "../../../..");

const DISHONORED_2 = {
  id: "dishonored-2",
  asset: "Luma-Dishonored_2.zip",
  appid: "403640",
};
const BORDERLANDS_2 = "borderlands-2";
const BORDERLANDS_THE_PRE_SEQUEL = "borderlands-the-pre-sequel";
const MEDAL_OF_HONOR_AIRBORNE = "medal-of-honor-airborne";
const METAPHOR_REFANTAZIO = "metaphor-refantazio";
const TEKKEN_7 = "tekken-7";
const VANQUISH = "vanquish";
const THE_WITCHER_2 = "the-witcher-2";
const SHADOW_OF_WAR = "middle-earth-shadow-of-war";
const MASS_EFFECT_LEGENDARY_EDITION = {
  id: "mass-effect-legendary-edition",
  name: "Mass Effect Legendary Edition",
  architecture: "X64",
  status: "working",
  profile: "game",
  releaseAsset: "Luma-Mass_Effect_Legendary_Edition.zip",
  addonFile: "Luma-Mass Effect Legendary Edition.addon",
  match: [{ kind: "steam_appid", value: "1328670", tier: 100 }],
};
const KID_A_MNESIA_EXHIBITION = {
  id: "kid-a-mnesia-exhibition",
  match: [{ kind: "epic_id", value: "KIDAMNESIAEXHIBITION", tier: 100 }],
};
const DRAGON_QUEST_XI = {
  id: "dragonquestxiechoesofanelusiveage",
  match: [
    { kind: "steam_appid", value: "742120", tier: 100 },
    { kind: "exe_name", value: "DRAGON QUEST XI.exe", tier: 70 },
  ],
};

test("manifest integrity - committed Luma v1 document is well-formed and internally consistent", async () => {
  const manifestPath = path.join(REPO_ROOT, "addons", "v1", "luma.json");
  const data = await fs.readFile(manifestPath, "utf-8");
  const manifest = JSON.parse(data);

  assert.ok(Array.isArray(manifest.games), "Manifest should have a games array");
  assert.ok(manifest.games.length > 0, "Manifest should have at least one game");
  assert.equal(manifest.schema_version, 1);
  assert.equal(manifest.games.length, 227);
  assert.match(manifest.generated_at, /^\d{4}-\d{2}-\d{2}T00:00:00Z$/);
  assert.match(manifest.minimum_reshade_version, /^\d+\.\d+\.\d+$/);
  assert.equal("host" in manifest, false);

  for (const expected of [KID_A_MNESIA_EXHIBITION, DRAGON_QUEST_XI]) {
    const game = manifest.games.find((title) => title.id === expected.id);
    assert.ok(game, `${expected.id} must be public`);
    assert.deepEqual(game.match, expected.match);
  }

  const dishonored2 = manifest.games.find((t) => t.id === DISHONORED_2.id);
  assert.ok(dishonored2, `${DISHONORED_2.id} must be present`);
  assert.equal(dishonored2.package.release_asset, DISHONORED_2.asset);
  assert.equal(dishonored2.package.addon_file, "Luma-Dishonored 2.addon");
  assert.ok(
    dishonored2.match.some(
      (rule) =>
        rule.kind === "steam_appid" &&
        rule.value === DISHONORED_2.appid &&
        rule.tier === 100,
    ),
    "Dishonored 2 should match by its Steam AppID",
  );

  const massEffectLegendaryEdition = manifest.games.find(
    (title) => title.id === MASS_EFFECT_LEGENDARY_EDITION.id,
  );
  assert.ok(
    massEffectLegendaryEdition,
    `${MASS_EFFECT_LEGENDARY_EDITION.id} must be present`,
  );
  assert.equal(massEffectLegendaryEdition.name, MASS_EFFECT_LEGENDARY_EDITION.name);
  assert.equal(
    massEffectLegendaryEdition.architecture,
    MASS_EFFECT_LEGENDARY_EDITION.architecture,
  );
  assert.equal(massEffectLegendaryEdition.status, MASS_EFFECT_LEGENDARY_EDITION.status);
  assert.equal(massEffectLegendaryEdition.profile, MASS_EFFECT_LEGENDARY_EDITION.profile);
  assert.equal(
    massEffectLegendaryEdition.package.release_asset,
    MASS_EFFECT_LEGENDARY_EDITION.releaseAsset,
  );
  assert.equal(
    massEffectLegendaryEdition.package.addon_file,
    MASS_EFFECT_LEGENDARY_EDITION.addonFile,
  );
  assert.deepEqual(massEffectLegendaryEdition.match, MASS_EFFECT_LEGENDARY_EDITION.match);

  const borderlands = [BORDERLANDS_2, BORDERLANDS_THE_PRE_SEQUEL].map((id) => {
    const game = manifest.games.find((title) => title.id === id);
    assert.ok(game, `${id} must be present`);
    assert.equal(game.package.addon_file, "Luma-Borderlands 2 and The Pre-Sequel.addon");
    return game;
  });
  const dependency = borderlands[0].requirements.managed_dependency;
  assert.equal(dependency.kind, "dgvoodoo2");
  assert.equal(dependency.version, "2.87.8");
  assert.deepEqual(dependency.accepted_detected_apis, ["D3D9"]);
  assert.equal(dependency.reshade_proxy_dll, "dxgi.dll");
  assert.equal(typeof dependency.source.url, "string");
  assert.match(dependency.source.sha256, /^[0-9a-f]{64}$/);
  assert.ok(dependency.source.size > 0);
  assert.ok(Array.isArray(dependency.install_map));
  assert.ok(dependency.install_map.length > 0);
  const dllEntry = dependency.install_map.find((e) => e.dest === "D3D9.dll");
  assert.ok(dllEntry);
  assert.equal(dllEntry.source, "MS/x86/D3D9.dll");
  assert.match(dllEntry.sha256, /^[0-9a-f]{64}$/);
  assert.ok(dllEntry.size > 0);
  assert.equal(dependency.config_file, "dgVoodoo.conf");
  assert.deepEqual(
    dependency.config.map((section) => section.section),
    ["General", "DirectX"],
  );

  const medalOfHonor = manifest.games.find((t) => t.id === MEDAL_OF_HONOR_AIRBORNE);
  assert.ok(medalOfHonor, `${MEDAL_OF_HONOR_AIRBORNE} must be present`);
  assert.equal(medalOfHonor.architecture, "X86");
  assert.equal(medalOfHonor.status, "working");
  assert.equal(medalOfHonor.profile, "game");
  assert.deepEqual(medalOfHonor.match, [
    { kind: "steam_appid", value: "24840", tier: 100 },
    { kind: "exe_name", value: "MOHA.exe", tier: 70 },
  ]);
  assert.equal(medalOfHonor.package.release_asset, "Luma-Medal_of_Honor_Airborne-x32.zip");
  assert.equal(medalOfHonor.package.addon_file, "Luma-Medal of Honor Airborne.addon");
  assert.deepEqual(medalOfHonor.requirements.managed_dependency, dependency);

  const mgs4 = manifest.games.find(
    (t) => t.id === "metal-gear-solid-4-guns-of-the-patriots",
  );
  assert.ok(mgs4, "Metal Gear Solid 4 must be present");
  assert.equal(mgs4.architecture, "X64");
  assert.equal(mgs4.status, "working");
  assert.equal(mgs4.profile, "game");
  assert.deepEqual(mgs4.match, [{ kind: "steam_appid", value: "2492670", tier: 100 }]);
  assert.equal(
    mgs4.package.release_asset,
    "Luma-Metal_Gear_Solid_4_Guns_of_the_Patriots.zip",
  );
  assert.equal(
    mgs4.package.addon_file,
    "Luma-Metal Gear Solid 4 Guns of the Patriots.addon",
  );

  const metaphor = manifest.games.find((t) => t.id === METAPHOR_REFANTAZIO);
  assert.ok(metaphor, `${METAPHOR_REFANTAZIO} must be present`);
  assert.equal(metaphor.status, "working");
  assert.equal("guidance" in metaphor, false);

  const tekken7 = manifest.games.find((t) => t.id === TEKKEN_7);
  assert.ok(tekken7, `${TEKKEN_7} must be present`);
  assert.equal(tekken7.profile, "unreal");
  assert.deepEqual(tekken7.requirements.launch_arguments, ["-nod3d9ex"]);
  const sharingItsAsset = manifest.games.filter(
    (t) => t.package.release_asset === tekken7.package.release_asset,
  );
  assert.ok(sharingItsAsset.length > 1, "the generic asset should be shared across titles");

  const declaredLaunchArguments = new Map([
    ["abiotic-factor", ["-dx11"]],
    ["dead-island-2", ["-dx11"]],
    ["gylt", ["-dx11"]],
    ["hellblade-senuas-sacrifice", ["-dx11"]],
    ["life-is-strange-true-colors", ["-dx11"]],
    ["psychonauts-2", ["-dx11"]],
    ["redout", ["-dx11"]],
    ["redout-2", ["-dx11"]],
    ["shin-megami-tensei-5-vengeance", ["-dx11"]],
    ["the-ascent", ["-dx11"]],
    ["the-dark-pictures-man-of-medan", ["-dx11"]],
    ["witch-it", ["-dx11"]],
    ["sherlock-holmes-chapter-one", ["-dx11"]],
    ["song-of-nunu", ["-oss=Steam -dx11"]],
    ["littlenightmaresenhancededition", ["-dx11"]],
    ["tekken-7", ["-nod3d9ex"]],
  ]);
  const actualLaunchArguments = new Map(
    manifest.games
      .filter((game) => game.requirements?.launch_arguments?.length > 0)
      .map((game) => [game.id, game.requirements.launch_arguments]),
  );
  assert.deepEqual(actualLaunchArguments, declaredLaunchArguments);

  const vanquish = manifest.games.find((t) => t.id === VANQUISH);
  assert.ok(vanquish, "Vanquish must be present");
  assert.equal(vanquish.package.release_asset, "Luma-Vanquish-x32.zip");
  assert.equal(vanquish.package.addon_file, "Luma-Vanquish.addon");
  assert.equal(vanquish.architecture, "X86");
  assert.deepEqual(vanquish.requirements.managed_dependency.accepted_detected_apis, [
    "D3D9",
  ]);
  assert.equal(vanquish.requirements.managed_dependency.reshade_proxy_dll, "dxgi.dll");
  assert.deepEqual(vanquish.requirements.managed_dependency.config, [
    {
      section: "General",
      entries: [{ key: "OutputAPI", value: "d3d11_fl11_0" }],
    },
  ]);

  const witcher2 = manifest.games.find((t) => t.id === THE_WITCHER_2);
  assert.ok(witcher2, "The Witcher 2 must be present");
  assert.equal(witcher2.package.release_asset, "Luma-The_Witcher_2-x32.zip");
  assert.equal(witcher2.package.addon_file, "Luma-The Witcher 2.addon");
  assert.equal(witcher2.architecture, "X86");
  assert.deepEqual(witcher2.requirements.managed_dependency.accepted_detected_apis, [
    "D3D9",
  ]);
  assert.equal(witcher2.requirements.managed_dependency.reshade_proxy_dll, "dxgi.dll");
  assert.equal(witcher2.requirements.managed_dependency.config_file, "dgVoodoo.conf");
  assert.deepEqual(
    witcher2.requirements.managed_dependency.config.map((section) => section.section),
    ["General", "DirectX"],
  );

  const shadowOfWar = manifest.games.find((title) => title.id === SHADOW_OF_WAR);
  assert.ok(shadowOfWar, "Middle-earth: Shadow of War must be published");
  assert.equal(shadowOfWar.package.release_asset, "Luma-Middle-earth_Shadow_of_War.zip");
  assert.equal(shadowOfWar.package.addon_file, "Luma-Middle-earth Shadow of War.addon");
  assert.equal(shadowOfWar.status, "construction");
  assert.ok(
    shadowOfWar.match.some(
      (rule) => rule.kind === "steam_appid" && rule.value === "356190",
    ),
  );
  assert.ok(
    shadowOfWar.match.some(
      (rule) => rule.kind === "exe_name" && rule.value === "ShadowOfWar.exe",
    ),
  );
  assert.equal(shadowOfWar.guidance[0].id, "luma.middle-earth-shadow-of-war.dlss-only");

  const nfs2016 = manifest.games.find((title) => title.id === "need-for-speed");
  assert.ok(nfs2016, "Need for Speed (2016) must be published");
  assert.equal(nfs2016.package.release_asset, "Luma-Need_for_Speed_2016.zip");
  assert.equal(nfs2016.package.addon_file, "Luma-Need for Speed 2016.addon");
  assert.equal(nfs2016.status, "working");
  assert.deepEqual(nfs2016.match, [{ kind: "steam_appid", value: "1262540", tier: 100 }]);
  assert.equal(nfs2016.guidance[0].id, "luma.need-for-speed.warning");

  const strider = manifest.games.find((title) => title.id === "strider");
  assert.ok(strider, "Strider must be published");
  assert.equal(strider.package.release_asset, "Luma-Strider.zip");
  assert.equal(strider.package.addon_file, "Luma-Strider.addon");
  assert.equal(strider.status, "working");
  assert.deepEqual(strider.match, [{ kind: "steam_appid", value: "235210", tier: 100 }]);

  const ln2 = manifest.games.find((title) => title.id === "little-nightmares-2");
  assert.ok(ln2, "Little Nightmares 2 must be published");
  assert.equal(ln2.profile, "unreal");
  assert.deepEqual(ln2.features, { dlss_fsr: "unknown", hdr: "supported" });
  assert.deepEqual(ln2.match, [
    { kind: "steam_appid", value: "860510", tier: 100 },
    { kind: "exe_name", value: "Little Nightmares II.exe", tier: 70 },
    { kind: "exe_name", value: "Little_Nightmares_II_Enhanced.exe", tier: 70 },
  ]);

  const queensDomain = manifest.games.find((title) => title.id === "queen-s-domain");
  assert.ok(queensDomain, "Queen's Domain must be published");
  assert.equal(queensDomain.profile, "unreal");
  assert.deepEqual(queensDomain.features, { dlss_fsr: "supported", hdr: "supported" });
  assert.equal(queensDomain.guidance[0].id, "luma.queen-s-domain.engine_ini");

  const watchDogs2 = manifest.games.find((title) => title.id === "watch-dogs-2");
  assert.ok(watchDogs2, "Watch Dogs 2 must be published");
  assert.equal(watchDogs2.status, "working");
  assert.equal(watchDogs2.guidance[0].id, "luma.watch-dogs-2.game_setting");

  const persona5Royal = manifest.games.find((title) => title.id === "persona-5-royal");
  assert.ok(persona5Royal, "Persona 5 Royal must be published");
  assert.equal(persona5Royal.guidance[0].id, "luma.persona-5-royal.warning");

  for (const gtaId of [
    "grand-theft-auto-iii-definitive-edition",
    "grand-theft-auto-san-andreas-definitive-edition",
    "grand-theft-auto-vice-city-definitive-edition",
  ]) {
    const gta = manifest.games.find((title) => title.id === gtaId);
    assert.ok(gta, `${gtaId} must be published`);
    assert.equal(gta.profile, "unreal");
    assert.deepEqual(gta.features, { dlss_fsr: "supported", hdr: "supported" });
  }

  const borderlands3 = manifest.games.find((title) => title.id === "borderlands-3");
  assert.ok(borderlands3, "Borderlands 3 must be published");
  assert.equal(borderlands3.status, "working");
  assert.deepEqual(borderlands3.features, { dlss_fsr: "experimental", hdr: "supported" });
  assert.equal(borderlands3.guidance[0].id, "luma.borderlands-3.warning");

  for (const [id, appid, expectedFeatures] of [
    ["atomic-heart", "668580", { dlss_fsr: "unknown", hdr: "supported" }],
    ["denshattack", "2524850", { dlss_fsr: "unknown", hdr: "supported" }],
    ["system-shock-remake", "482400", { dlss_fsr: "unknown", hdr: "supported" }],
    ["the-plucky-squire", "1627570", { dlss_fsr: "supported", hdr: "supported" }],
  ]) {
    const entry = manifest.games.find((title) => title.id === id);
    assert.ok(entry, `${id} must be published`);
    assert.equal(entry.profile, "unreal");
    assert.equal(entry.status, "working");
    assert.deepEqual(entry.features, expectedFeatures);
    assert.deepEqual(entry.match, [{ kind: "steam_appid", value: appid, tier: 100 }]);
  }

  const seen = new Map();
  const payloadByAsset = new Map();
  for (const title of manifest.games) {
    if (title.profile === "unreal") {
      assert.ok(title.features, `${title.id} must declare Generic UE features`);
      assert.ok(
        ["supported", "unsupported", "experimental", "unknown"].includes(
          title.features.dlss_fsr,
        ),
      );
      assert.ok(
        ["supported", "unsupported", "experimental", "unknown"].includes(
          title.features.hdr,
        ),
      );
    } else {
      assert.equal("features" in title, false, `${title.id} must not infer features`);
    }
    assert.match(title.package.addon_file, /^Luma-.+\.addon$/u);
    const payload = payloadByAsset.get(title.package.release_asset);
    assert.ok(
      payload === undefined || payload === title.package.addon_file,
      `asset ${title.package.release_asset} maps to multiple payload names`,
    );
    payloadByAsset.set(title.package.release_asset, title.package.addon_file);
    assert.equal("wiki_note_reviews" in title, false, "review records are never published");
    assert.ok(
      (title.guidance ?? []).every((guidance) => guidance.kind !== "launch_argument"),
      `${title.id} must not publish launch-argument guidance`,
    );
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
