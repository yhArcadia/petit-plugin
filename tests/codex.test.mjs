/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-21 22:12:13
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:32:17
 * @FilePath: /petit-plugin/tests/codex.test.mjs
 * @Description: 图鉴数据索引单元测试
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  findAny,
  findByType,
  findIsland,
  findIslandsBySpecialty,
  lookupAny,
  lookupByType,
  lookupRecipes,
  lookupIsland,
  suggestAny,
  suggestByType,
  suggestRecipes,
  suggestIsland,
  listBy,
  crops,
  creatures,
  flowers,
  neighbors,
  islandRegions,
  recipes,
  allRecipes,
  catalogItems,
  reload
} from "../src/codex/store.js"
import { CODEX_ALIASES, normalizeCodexKey, resolveCodexAlias } from "../src/codex/aliases.js"
import { hasPinyinSupport, suggestCodexNames } from "../src/codex/suggest.js"
import { emptyCard } from "../src/render/cards.js"
import { Codex } from "../apps/codex.js"
import { Community } from "../apps/community.js"
import { mpReady, extraFields, getMaapetitDir, setMaapetitDir } from "../src/maapetit/store.js"

test("findAny prefers specialized creature entry over catalog entry", () => {
  const hit = findAny("草鱼")
  assert.ok(hit)
  assert.equal(hit.type, "creature")
  assert.equal(hit.entry.name, "草鱼")
  assert.ok(hit.entry.habitat)
  assert.ok(hit.entry.season)
})

test("findByType isolates creature and catalog lookups", () => {
  const creatureHit = findByType("creature", "草鱼")
  assert.equal(creatureHit?.type, "creature")

  const catalogHit = findByType("catalog", "草鱼")
  assert.equal(catalogHit?.type, "catalog")
  assert.equal(catalogHit?.entry.name, "草鱼")

  const excluded = findByType("catalog", "草鱼", { categories: ["服饰", "发型"] })
  assert.equal(excluded, null)

  const outfit = catalogItems().find((c) => c.category === "服饰")
  assert.ok(outfit)
  const outfitHit = findByType("catalog", outfit.name, { categories: ["服饰", "发型"] })
  assert.equal(outfitHit?.type, "catalog")
  assert.equal(outfitHit?.entry.name, outfit.name)

  const hair = catalogItems().find((c) => c.category === "发型")
  assert.ok(hair)
  const hairHit = findByType("catalog", hair.name, { categories: ["发型"] })
  assert.equal(hairHit?.type, "catalog")
  assert.equal(hairHit?.entry.name, hair.name)
})

test("findAny finds MaaPetit-only recipe when MaaPetit data is present", (t) => {
  if (!mpReady()) return t.skip("MaaPetit data not present")
  const hit = findAny("天然沙拉")
  assert.ok(hit)
  assert.equal(hit.type, "recipe")
  assert.equal(hit.entry.name, "天然沙拉")
})

test("listBy('crop') returns all crops with icons populated", () => {
  const all = crops()
  const list = listBy("crop")
  assert.ok(all.length > 0)
  assert.equal(list.length, all.length)
  assert.equal(list.length, 17)
  assert.match(all[0].icon, /^https?:\/\//)
})

test("listBy('recipe') matches allRecipes(), filters nameless entries, and includes MaaPetit recipes", () => {
  const base = recipes()
  const merged = allRecipes()
  const list = listBy("recipe")
  assert.ok(base.length > 0)
  assert.equal(list.length, merged.length)
  assert.ok(merged.every((r) => typeof r.name === "string" && r.name.trim()))
  assert.ok(merged.length >= base.length)
  if (mpReady()) {
    assert.ok(merged.length > base.length)
  }
})

test("findIsland prefers exact match over later substring match", () => {
  const hit = findIsland("禾夏H83区")
  assert.ok(hit)
  assert.equal(hit.island.name, "禾夏H83区")
})

test("findIsland returns full island metadata including trees and flowers", () => {
  const hit = findIsland("灰矿之屿")
  assert.ok(hit)
  assert.equal(hit.island.name, "灰矿之屿")
  assert.match(hit.island.trees || "", /李树/)
  assert.match(hit.island.flowers || "", /风铃草/)
})

test("findIslandsBySpecialty searches specialty, trees, and flowers", () => {
  const byTree = findIslandsBySpecialty("李树")
  assert.ok(byTree.some((i) => i.name === "灰矿之屿"))

  const bySpecialty = findIslandsBySpecialty("流金石")
  assert.ok(bySpecialty.some((i) => i.name === "灰矿之屿"))
})

test("colloquial aliases resolve cleanly and never shadow real codex entry names", () => {
  assert.deepEqual(resolveCodexAlias("西红柿"), { raw: "西红柿", canonical: "番茄", aliased: true })
  assert.deepEqual(resolveCodexAlias("果果"), { raw: "果果", canonical: "云果", aliased: true })
  assert.deepEqual(resolveCodexAlias("H83"), { raw: "H83", canonical: "禾夏H83区", aliased: true })
  assert.deepEqual(resolveCodexAlias("番茄"), { raw: "番茄", canonical: "番茄", aliased: false })

  const realNames = new Set([
    ...crops().map((x) => normalizeCodexKey(x.name)),
    ...creatures().map((x) => normalizeCodexKey(x.name)),
    ...flowers().map((x) => normalizeCodexKey(x.name)),
    ...neighbors().map((x) => normalizeCodexKey(x.name)),
    ...allRecipes().map((x) => normalizeCodexKey(x.name)),
    ...islandRegions().flatMap((r) => (r.islands || []).map((i) => normalizeCodexKey(i.name)))
  ])
  for (const alias of Object.keys(CODEX_ALIASES)) {
    assert.equal(realNames.has(normalizeCodexKey(alias)), false, `别名「${alias}」不应与真实条目重名`)
  }
})

test("lookupByType distinguishes exact, unique fuzzy, and multi-candidate matches with aliases", () => {
  const exact = lookupByType("crop", "西红柿")
  assert.equal(exact?.mode, "exact")
  assert.equal(exact.entry.name, "番茄")
  assert.equal(exact.aliased, true)

  const neighbor = lookupByType("neighbor", "果果")
  assert.equal(neighbor?.mode, "exact")
  assert.equal(neighbor.entry.name, "云果")

  const fish = lookupByType("creature", "鲩鱼")
  assert.equal(fish?.mode, "exact")
  assert.equal(fish.entry.name, "草鱼")

  const uniqueFuzzy = lookupByType("flower", "奶桃冰凌")
  assert.equal(uniqueFuzzy?.mode, "fuzzy")
  assert.equal(uniqueFuzzy.entry.name, "奶桃冰凌花")

  const multiFlowers = lookupByType("flower", "冰凌花")
  assert.equal(multiFlowers?.mode, "multiple")
  assert.equal(multiFlowers.total, 7)
  assert.equal(multiFlowers.matches.length, 7)

  const aliasedMulti = lookupByType("flower", "牵牛花")
  assert.equal(aliasedMulti?.mode, "multiple")
  assert.equal(aliasedMulti.canonical, "矮牵牛")
  assert.equal(aliasedMulti.aliased, true)
  assert.ok(aliasedMulti.total >= 6)

  const portulacaTypo = lookupByType("flower", "马齿笕")
  assert.equal(portulacaTypo?.mode, "multiple")
  assert.equal(portulacaTypo.canonical, "大花马齿苋")
  assert.ok(portulacaTypo.total >= 6)

  const whitePortulacaTypo = lookupByType("flower", "白大花马齿笕")
  assert.equal(whitePortulacaTypo?.mode, "exact")
  assert.equal(whitePortulacaTypo.entry.name, "白大花马齿苋")

  const shortPortulacaTypo = lookupByType("flower", "白马齿笕")
  assert.equal(shortPortulacaTypo?.mode, "exact")
  assert.equal(shortPortulacaTypo.entry.name, "白大花马齿苋")

  assert.equal(lookupByType("flower", "马齿见")?.canonical, "大花马齿苋")
  assert.equal(lookupByType("flower", "白马齿见")?.entry?.name, "白大花马齿苋")

  const capped = lookupByType("creature", "虾", { limit: 24 })
  assert.equal(capped?.mode, "multiple")
  assert.ok(capped.total > 24)
  assert.equal(capped.matches.length, 24)
})

test("lookupAny preserves specialized priority and deduplicates cross-codex candidates", () => {
  const exact = lookupAny("草鱼")
  assert.equal(exact?.mode, "exact")
  assert.equal(exact.type, "creature")

  const aliased = lookupAny("西红柿")
  assert.equal(aliased?.mode, "exact")
  assert.equal(aliased.type, "crop")
  assert.equal(aliased.entry.name, "番茄")

  const mixed = lookupAny("冰凌花")
  assert.equal(mixed?.mode, "multiple")
  assert.equal(mixed.type, "mixed")
  const names = mixed.matches.map((m) => normalizeCodexKey(m.entry.name))
  assert.equal(new Set(names).size, names.length, "跨图鉴候选应按名称去重")
  const bai = mixed.matches.find((m) => m.entry.name === "白冰凌花")
  assert.equal(bai?.type, "flower", "专门图鉴条目应优先于通用物品表")
  assert.equal(mixed.matches[0]?.type, "flower", "跨图鉴候选列表应将专门图鉴排在通用物品前面")
})

test("lookupRecipes returns detail for exact match and merged candidate list for multi-hits", () => {
  const exact = lookupRecipes("乡蔬小麦面")
  assert.equal(exact?.mode, "exact")
  assert.equal(exact.entry.name, "乡蔬小麦面")

  const salads = lookupRecipes("沙拉")
  assert.equal(salads?.mode, "multiple")
  assert.equal(salads.reason, "name")
  assert.ok(salads.total >= 2)

  const tomato = lookupRecipes("西红柿")
  assert.equal(tomato?.mode, "multiple")
  assert.equal(tomato.canonical, "番茄")
  assert.equal(tomato.aliased, true)
  assert.equal(tomato.reason, "mixed")
  assert.ok(tomato.total >= 10)
  const tomatoNames = tomato.matches.map((r) => normalizeCodexKey(r.name))
  assert.equal(new Set(tomatoNames).size, tomatoNames.length)

  const fruits = lookupRecipes("水果类")
  assert.equal(fruits?.mode, "multiple")
  assert.equal(fruits.reason, "ingredient")
  assert.ok(fruits.total > 24)
})

test("lookupRecipes supports bidirectional ingredient taxonomy, crop varieties, quality combos, pagination, and conflict hints", () => {
  // 向上分类树：草鱼 -> 淡水鱼 -> 鱼类 -> 荤菜；番茄 -> 红色蔬菜 -> 蔬菜类 -> 素食
  const grassCarp = lookupRecipes("草鱼")
  assert.equal(grassCarp?.mode, "multiple")
  assert.equal(grassCarp.reason, "ingredient")
  assert.ok(grassCarp.total >= 20)
  assert.ok(grassCarp.matches.some((r) => r.name === "汤汁番茄鱼"))

  const redVeg = lookupRecipes("红色蔬菜")
  assert.equal(redVeg?.mode, "multiple")
  assert.ok(redVeg.total >= 20)
  // 分类节点应优先命中直接需要「红色蔬菜」或子食材（番茄/辣椒）的菜谱
  assert.ok(
    (redVeg.matches[0].ingredients || []).some((i) => (i.names || []).some((n) => n.includes("红色蔬菜"))),
    "直接要求红色蔬菜的菜谱应排在最前"
  )

  // 非普通作物品种自动映射（奇异小麦 -> 紫色·小麦；梦幻果王草莓 -> 金色·草莓）
  const oddWheat = lookupRecipes("奇异小麦")
  assert.equal(oddWheat?.mode, "multiple")
  assert.equal(oddWheat.reason, "combo")
  assert.equal(oddWheat.quality, "purple")
  assert.equal(oddWheat.ingredient, "小麦")
  assert.match(oddWheat.varietyNote, /奇异小麦.*紫色·小麦/)

  const dreamStrawberry = lookupRecipes("梦幻果王草莓")
  assert.equal(dreamStrawberry?.mode, "multiple")
  assert.equal(dreamStrawberry.quality, "gold")
  assert.equal(dreamStrawberry.ingredient, "草莓")

  // 材料品质组合反查与翻页
  const goldStrawberry = lookupRecipes("金 草莓")
  assert.equal(goldStrawberry?.mode, "multiple")
  assert.equal(goldStrawberry.reason, "combo")
  assert.equal(goldStrawberry.quality, "gold")
  assert.equal(goldStrawberry.total, dreamStrawberry.total)

  const purpleWheat = lookupRecipes("紫·小麦")
  assert.equal(purpleWheat?.mode, "multiple")
  assert.equal(purpleWheat.quality, "purple")
  assert.equal(purpleWheat.ingredient, "小麦")
  assert.equal(purpleWheat.total, oddWheat.total)

  const goldMat = lookupRecipes("金色材料")
  assert.equal(goldMat?.mode, "multiple")
  assert.equal(goldMat.reason, "quality")
  assert.equal(goldMat.quality, "gold")
  assert.ok(goldMat.total >= 15)

  const purplePage2 = lookupRecipes("紫 2")
  assert.equal(purplePage2?.mode, "multiple")
  assert.equal(purplePage2.reason, "quality")
  assert.equal(purplePage2.quality, "purple")
  assert.equal(purplePage2.page, 2)
  assert.equal(purplePage2.pageCmd, "p菜谱 紫")

  // 真实菜名 / 食材名防误切
  assert.equal(lookupRecipes("蓝莓桃包")?.mode, "exact")
  assert.equal(lookupRecipes("梦幻金玉满堂饭")?.mode, "exact")

  const blueberry = lookupRecipes("蓝莓")
  assert.equal(blueberry?.mode, "multiple")
  assert.equal(blueberry.quality, null)
  assert.equal(blueberry.ingredient, "蓝莓")

  const jinyu = lookupRecipes("金玉")
  assert.equal(jinyu?.mode, "multiple")
  assert.equal(jinyu.reason, "name")
  assert.equal(jinyu.quality, null)

  const violet = lookupRecipes("紫罗兰")
  assert.equal(violet?.mode, "multiple")
  assert.equal(violet.quality, null)

  // 品质冲突提示
  const conflict1 = lookupRecipes("金 紫 草莓")
  assert.equal(conflict1?.mode, "conflict")
  assert.match(conflict1.message, /金色.*紫色/)

  const conflict2 = lookupRecipes("金 奇异小麦")
  assert.equal(conflict2?.mode, "conflict")
  assert.match(conflict2.message, /奇异小麦/)

  // 同品质不冲突
  const sameQ = lookupRecipes("紫 奇异小麦")
  assert.equal(sameQ?.mode, "multiple")
  assert.equal(sameQ.quality, "purple")
  assert.equal(sameQ.ingredient, "小麦")
})

test("typo suggestions use zero-dependency pinyin + edit distance without noisy false positives", () => {
  assert.equal(hasPinyinSupport(), true)

  // 同音/近音错别字
  assert.equal(suggestRecipes("烈火罗罗")[0], "烈火萝萝")
  assert.equal(suggestAny("烈火罗罗")[0], "烈火萝萝")
  assert.equal(suggestByType("flower", "奶桃冰林花")[0], "奶桃冰凌花")
  assert.equal(suggestByType("neighbor", "棉多丽")[0], "绵朵莉")
  assert.equal(suggestByType("crop", "卷新菜")[0], "卷心菜")
  assert.equal(suggestByType("creature", "草于")[0], "草鱼")
  assert.equal(suggestIsland("回矿之屿")[0], "灰矿之屿")

  // 相邻换位错别字（无拼音回退也应命中）
  const transposed = suggestCodexNames("梦幻海岸鱼虾筵", ["梦幻海岸虾鱼筵", "炒鲜蔬"], { forceNoPinyin: true })
  assert.deepEqual(transposed, ["梦幻海岸虾鱼筵"])

  // 无关乱码/单字不应产生误建议
  assert.deepEqual(suggestAny("外星飞船"), [])
  assert.deepEqual(suggestAny("不存在的东西"), [])
  assert.deepEqual(suggestAny("囧"), [])

  // emptyCard 正确渲染「你可能想找」建议胶囊，并按稀有度着色
  const sugWithQ = suggestByType("flower", "冰林花", { withQuality: true })
  assert.ok(sugWithQ.some((s) => s.name === "白冰凌花" && s.quality === "C"))
  assert.ok(sugWithQ.some((s) => s.name === "奶桃冰凌花" && s.quality === "B"))
  const html = emptyCard({ title: "没有找到「冰林花」", suggestions: sugWithQ })
  assert.match(html, /你可能想找/)
  assert.match(html, /background:#d1cfc2;color:#5a4732">白冰凌花<\/span>/)
  assert.match(html, /background:#83b4ba;color:#faf8ea">奶桃冰凌花<\/span>/)
})

test("lookupIsland resolves region aliases and returns multiple candidates on ambiguous query", () => {
  const h83 = lookupIsland("H83")
  assert.equal(h83?.mode, "exact")
  assert.equal(h83.island.name, "禾夏H83区")

  const unique = lookupIsland("灰矿")
  assert.equal(unique?.mode, "fuzzy")
  assert.equal(unique.island.name, "灰矿之屿")

  const multi = lookupIsland("湖心")
  assert.equal(multi?.mode, "multiple")
  assert.ok(multi.total >= 2)
  assert.ok(multi.matches.some((m) => m.island.name === "转角湖心露屿"))
  assert.ok(multi.matches.some((m) => m.island.name === "流水湖心之屿"))
})

test("Codex bare commands return usage hints and command aliases match properly", async () => {
  const codex = new Codex()
  const matchRule = (msg) => codex.rule.find((r) => new RegExp(r.reg, "i").test(msg))?.fnc

  assert.equal(matchRule("p花卉"), "usageHint")
  assert.equal(matchRule("p花"), "usageHint")
  assert.equal(matchRule("p星屿"), "usageHint")
  assert.equal(matchRule("p图鉴"), "usageHint")
  assert.equal(matchRule("p作物"), "usageHint")
  assert.equal(matchRule("p家具"), "usageHint")
  assert.equal(matchRule("p花 冰凌花"), "flower")
  assert.equal(matchRule("p家具 餐桌"), "furniture")
  assert.equal(matchRule("p料理 沙拉"), "recipe")
  assert.equal(matchRule("p邻居 果果"), "neighbor")
  assert.equal(matchRule("p花卉列表"), "listCodex")

  const replies = []
  await codex.usageHint({ msg: "p花卉", reply: (t) => replies.push(t) })
  assert.equal(replies.length, 1)
  assert.match(replies[0], /用法：p花卉/)
  assert.match(replies[0], /p花卉列表/)

  const community = new Community()
  const matchCommunity = (msg) => community.rule.find((r) => new RegExp(r.reg, "i").test(msg))?.fnc
  assert.equal(matchCommunity("p格连商店"), "myShop")
  assert.equal(matchCommunity("p格林商店"), "myShop")
  assert.equal(matchCommunity("p我的格连商店"), "myShop")
  assert.equal(matchCommunity("p格连商店 VVD7MADJ"), "myShop")
})

test("allRecipes backfills missing icons from catalog.json and avoids duplicate MaaPetit merges", (t) => {
  if (!mpReady()) return t.skip("MaaPetit data not present")

  const targetRecipes = [
    "梦幻百香溢满杯",
    "斑斓桃包",
    "橙香桃包",
    "蓝莓桃包",
    "潮汐优格",
    "琉璃水果派",
    "原香醇麦蛋糕",
    "阳光菠菠蛋糕",
    "鲜莓慕雪蛋糕"
  ]
  const recipeMap = new Map(allRecipes().map((r) => [r.name, r]))
  for (const name of targetRecipes) {
    const entry = recipeMap.get(name)
    assert.ok(entry, `缺少菜谱：${name}`)
    assert.match(entry.image || entry.icon || "", /^https?:\/\//, `菜谱「${name}」应已从 catalog.json 补齐图标`)
  }

  // 主图鉴与 MaaPetit 存在异写（黄金突额隆头鱼 vs 金黄突额隆头鱼、白大花马齿苋 vs 白马齿苋），合并后不应重复且 extraFields 可正常命中
  assert.equal(creatures().length, 317)
  assert.equal(flowers().length, 93)
  assert.equal(crops().length, 17)
  assert.equal(neighbors().length, 12)

  const portulacaExtra = extraFields("flower", { name: "白大花马齿苋" })
  assert.match(portulacaExtra.fields?.["售价"] || "", /碎钱/)

  const wrasseExtra = extraFields("creature", { name: "黄金突额隆头鱼" })
  assert.match(wrasseExtra.fields?.["售价"] || "", /碎钱/)
})

test("MaaPetit incremental merge appends unseen creatures, crops, flowers, and neighbors", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "petit-mp-merge-"))
  const prevDir = getMaapetitDir()
  try {
    fs.writeFileSync(
      path.join(tmpDir, "creatures.json"),
      JSON.stringify({
        creatures: [
          {
            id: "99901",
            kind: "fish",
            names: { "zh-CN": "星海幻彩鱼", en: "Starlight Fish" },
            habitat: "sea",
            time: "night",
            weather: "rain",
            seasons: ["winter"],
            rank: 4,
            sources: ["星海钓取"],
            description: { "zh-CN": "测试新增生物" }
          }
        ]
      })
    )
    fs.writeFileSync(
      path.join(tmpDir, "cropDetails.json"),
      JSON.stringify({
        crops: {
          "99902": {
            seedName: "星露瓜种子",
            enName: "Star Melon",
            seasonRaw: "6,7,8",
            seedShop: [{ name: "格连商店", prices: [5], currency: "碎钱" }],
            fruits: { normal: 1, dreamcrown: 2 }
          }
        }
      })
    )
    fs.writeFileSync(
      path.join(tmpDir, "flowerDetails.json"),
      JSON.stringify({
        variants: {
          星辉风铃草: {
            family: "bellflower",
            color: "蓝",
            quality: "gold",
            description: "测试新增花卉",
            acquisition: [{ name: "测试屿" }]
          }
        }
      })
    )
    fs.writeFileSync(
      path.join(tmpDir, "neighbors.json"),
      JSON.stringify([
        {
          id: "test-npc",
          names: { "zh-CN": "星露测试员", en: "Star Tester" },
          nickname: "小测",
          birthday: { month: 5, day: 12 }
        }
      ])
    )

    setMaapetitDir(tmpDir)
    reload()

    const crHit = lookupByType("creature", "星海幻彩鱼")
    assert.equal(crHit?.mode, "exact")
    assert.equal(crHit.entry.subcategory, "水生生物")
    assert.equal(crHit.entry.habitat, "海域")

    const cropHit = lookupByType("crop", "星露瓜")
    assert.equal(cropHit?.mode, "exact")
    assert.equal(cropHit.entry.variantCount, 2)
    assert.equal(cropHit.entry.acquire, "格连商店")

    const flHit = lookupByType("flower", "星辉风铃草")
    assert.equal(flHit?.mode, "exact")
    assert.equal(flHit.entry.family, "风铃草")
    assert.equal(flHit.entry.grade, "金色")

    const nbHit = lookupAny("星露测试员")
    assert.equal(nbHit?.mode, "exact")
    assert.equal(nbHit.type, "neighbor")
    assert.equal(nbHit.entry.birthday, "5月12日")
  } finally {
    setMaapetitDir(prevDir)
    reload()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
