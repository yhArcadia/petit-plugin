/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 01:23:27
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 19:27:45
 * @FilePath: /petit-plugin/tests/codexCard.test.mjs
 * @Description: 图鉴卡片渲染单元测试
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import {
  findByType,
  lookupAny,
  flowerCrossbreeds,
  familyCrossbreeds,
  flowerFamilies,
  crossbreed,
  islandRegions,
  findIsland,
  listBy,
  allRecipes
} from "../src/codex/store.js"
import { extraFields, mpReady } from "../src/maapetit/store.js"
import { codexDetail, codexList, flowerColorList, codexText, codexCandidatesText } from "../src/render/codexCard.js"
import { flowerFamilyCard, flowerFamilyText, renderFlowerCrossbreedSvg, collectFocusedCrossbreeds } from "../src/render/flowerGraph.js"
import { islandListCard, islandDetailCard } from "../src/render/islandCard.js"
import { renderProfileCardHtml } from "../src/render/profileCard.js"
import { pluginFooter } from "../src/render/footer.js"

test("flower detail renders family, colors, area, and crossbreed routes", () => {
  const hit = findByType("flower", "奶桃冰凌花")
  assert.ok(hit)
  const extra = { ...extraFields("flower", hit.entry), crossbreeds: flowerCrossbreeds(hit.entry.name) }
  const html = codexDetail("flower", hit.entry, extra)
  assert.match(html, /花系<\/span><span class="v">冰凌花<\/span>/)
  assert.match(html, /颜色<\/span><span class="v">粉色<\/span>/)
  assert.match(html, /区域<\/span><span class="v">星海花种·沐雪季·禾夏H84区<\/span>/)
  assert.match(html, /杂交培育/)
  assert.match(html, /白冰凌花/)
  assert.match(html, /红冰凌花/)

  const parent = findByType("flower", "白冰凌花")
  assert.ok(parent)
  const parentExtra = { ...extraFields("flower", parent.entry), crossbreeds: flowerCrossbreeds(parent.entry.name) }
  const parentHtml = codexDetail("flower", parent.entry, parentExtra)
  assert.match(parentHtml, /可杂交出/)
  assert.match(parentHtml, /奶桃冰凌花/)
})

test("crop detail renders icon, variant count, growth time, and acquire source", () => {
  const hit = findByType("crop", "卷心菜")
  assert.ok(hit)
  const html = codexDetail("crop", hit.entry, extraFields("crop", hit.entry))
  assert.match(html, /<div class="art"><img src="https?:\/\//)
  assert.match(html, /品种数<\/span><span class="v">5 种<\/span>/)
  assert.match(html, /生长<\/span><span class="v">2天（3次收获）<\/span>/)
  assert.match(html, /获取<\/span><span class="v">格连商店购买对应种子<\/span>/)
  assert.match(html, /梦幻果王卷心菜/)
})

test("codexList uses type-aware subtitles without placeholder dashes", () => {
  const cropHtml = codexList({ title: "作物列表", items: listBy("crop"), type: "crop" })
  assert.match(cropHtml, /5 个品种/)
  assert.doesNotMatch(cropHtml, /<div class="sub">—<\/div>/)

  const flowerHtml = codexList({ title: "花卉列表", items: listBy("flower"), type: "flower" })
  assert.match(flowerHtml, /冰凌花/)
  assert.doesNotMatch(flowerHtml, /<div class="sub">—<\/div>/)

  const fams = flowerFamilies()
  assert.equal(fams.length, 14)
  const famHtml = codexList({ title: "花卉列表", items: fams, type: "flowerFamily", pageSize: 24, pageCmd: false })
  assert.match(famHtml, /7 种花色/)
  assert.match(famHtml, /大花马齿苋/)
  assert.match(famHtml, /class="qdots"/)

  const colorHtml = flowerColorList({ title: "花色列表", families: fams, page: 1 })
  assert.match(colorHtml, /class="fg-title">冰凌花<\/div>/)
  assert.match(colorHtml, /发「p花色列表 2」翻页/)

  const neighborHtml = codexList({ title: "友邻列表", items: listBy("neighbor"), type: "neighbor" })
  assert.match(neighborHtml, /种植家/)
  assert.doesNotMatch(neighborHtml, /<div class="sub">—<\/div>/)
})

test("codexList clamps out-of-range pages and respects pageCmd=false", () => {
  const items = allRecipes()
  const totalPages = Math.ceil(items.length / 24)

  const lowHtml = codexList({ title: "菜谱列表", items, type: "recipe", page: 0 })
  assert.match(lowHtml, new RegExp(`第 1/${totalPages} 页`))
  assert.equal((lowHtml.match(/class="it"/g) || []).length, 24)
  assert.match(lowHtml, /发「p菜谱列表 2」翻页/)

  const highHtml = codexList({ title: "菜谱列表", items, type: "recipe", page: 999 })
  assert.match(highHtml, new RegExp(`第 ${totalPages}/${totalPages} 页`))
  assert.ok((highHtml.match(/class="it"/g) || []).length > 0)
  assert.match(highHtml, /已是最后一页 · 发「p菜谱列表 1」回首页/)

  const reverseHtml = codexList({ title: "用到「小麦」的菜谱", items: items.slice(0, 30), type: "recipe", pageCmd: false })
  assert.doesNotMatch(reverseHtml, /翻页/)
  assert.doesNotMatch(reverseHtml, /p用到/)
})

test("recipe detail uses readable dark foreground on white-quality ingredients", (t) => {
  if (!mpReady()) return t.skip("MaaPetit data not present")
  const hit = findByType("recipe", "天然沙拉")
  assert.ok(hit)
  const html = codexDetail("recipe", hit.entry, extraFields("recipe", hit.entry))
  assert.match(html, /background:#d1cfc2;color:#5a4732;text-shadow:none/)
})

test("recipe detail places ingredients above 2-column prioritized attributes and renders formula in candidate cards", () => {
  const hit = findByType("recipe", "梦幻海岸虾鱼筵")
  assert.ok(hit)
  const html = codexDetail("recipe", hit.entry, extraFields("recipe", hit.entry))
  const ingPos = html.indexOf('<div class="sec-title">所需食材</div>')
  const kvPos = html.indexOf('<div class="kvs kvs-2col">')
  assert.ok(ingPos > 0 && kvPos > 0 && ingPos < kvPos, "所需食材应位于两栏属性区块上方")
  assert.doesNotMatch(html, /class="qtag"/, "详情卡食材胶囊应统一使用圆点而不额外加金/紫字标签")
  assert.match(html, /class="kv kv-last-row"/, "两栏属性卡末行应去掉底部分隔虚线")
  const staminaPos = html.indexOf("恢复力气")
  const cookerPos = html.indexOf("厨具")
  assert.ok(staminaPos > 0 && cookerPos > 0 && staminaPos < cookerPos, "恢复力气应优先展示在厨具之前")

  const listHtml = codexList({
    title: "用到「金色·草莓」的菜谱",
    subtitle: "共 5 道",
    items: [hit.entry],
    type: "recipe",
    page: 1,
    pageSize: 20,
    pageCmd: "p菜谱 金 草莓",
    showFormula: true
  })
  assert.match(listHtml, /class="it has-formula"/)
  assert.match(listHtml, /class="formula"/)
  assert.match(listHtml, /class="f-ing is-gold">金·虾类<\/span>/)

  const candText = codexCandidatesText({
    title: "用到「金色·草莓」的菜谱",
    items: [hit.entry],
    type: "recipe",
    total: 1,
    cmdPrefix: "p菜谱"
  })
  assert.match(candText, /梦幻海岸虾鱼筵（金·虾类 \+ 鱼类 \+ 蔬菜类 \+ 蘑菇）/)
})

test("codexText uses Chinese labels, MaaPetit extra fields, and crossbreed routes", () => {
  const fish = findByType("creature", "草鱼")
  assert.ok(fish)
  const fishExtra = extraFields("creature", fish.entry)
  const fishText = codexText("creature", fish.entry, fishExtra)
  assert.match(fishText, /分类：/)
  assert.match(fishText, /栖息地：/)
  assert.match(fishText, /季节：/)
  assert.match(fishText, /天气：/)
  assert.doesNotMatch(fishText, /subcategory：|habitat：/)
  if (mpReady()) {
    assert.match(fishText, /售价：/)
  }

  const flower = findByType("flower", "奶桃冰凌花")
  assert.ok(flower)
  const flowerText = codexText("flower", flower.entry, {
    ...extraFields("flower", flower.entry),
    crossbreeds: flowerCrossbreeds(flower.entry.name)
  })
  assert.match(flowerText, /花系：冰凌花/)
  assert.match(flowerText, /杂交培育：/)
  assert.match(flowerText, /白冰凌花 \+ 红冰凌花 → 奶桃冰凌花/)
})

test("recipe search handles nameless entries safely for both name and ingredient lookup", () => {
  const all = allRecipes()
  const wheat = all.find((r) => r.name === "小麦") || all.find((r) => String(r.name || "").includes("小麦"))
  assert.ok(wheat)
  assert.equal(wheat.name, "乡蔬小麦面")

  const q = "水果类"
  const byName = all.find((r) => r.name === q) || all.find((r) => String(r.name || "").includes(q))
  assert.equal(byName, undefined)
  const byIng = all.filter((r) =>
    (r.ingredients || []).some((i) => (i.names || []).some((n) => String(n).includes(q)))
  )
  assert.ok(byIng.length > 24)
  const html = codexList({
    title: `用到「${q}」的菜谱`,
    subtitle: `共 ${byIng.length} 道`,
    items: byIng,
    type: "recipe",
    pageSize: Math.max(24, byIng.length),
    pageCmd: false
  })
  assert.equal((html.match(/class="it"/g) || []).length, byIng.length)
  assert.doesNotMatch(html, /翻页/)
})

test("all rendered cards include unified plugin footer", () => {
  const footer = pluginFooter()
  assert.match(footer, /^Created By .+ & petit-plugin v\d+\.\d+\.\d+/)
  const escapedFooter = footer.replace(/&/g, "&amp;")
  const listHtml = codexList({ title: "作物列表", items: listBy("crop"), type: "crop" })
  assert.ok(listHtml.includes(escapedFooter))
  const profileHtml = renderProfileCardHtml({ playerName: "测试玩家", uid: "12345" })
  assert.ok(profileHtml.includes(escapedFooter))
})

test("codexList renders mixed candidate cards with type prefixes, hint pill, and text fallback", () => {
  const res = lookupAny("冰凌花")
  assert.equal(res?.mode, "multiple")
  const items = res.matches.map((m) => ({ ...m.entry, _codexType: m.type }))
  const html = codexList({
    title: "图鉴匹配「冰凌花」",
    subtitle: `共匹配 ${res.total} 条`,
    items,
    type: "mixed",
    pageSize: Math.max(24, items.length),
    pageCmd: false,
    hint: "发「p图鉴 <完整名称>」查看详情",
    total: res.total
  })
  assert.match(html, /图鉴检索/)
  assert.match(html, /花卉 · 冰凌花/)
  assert.match(html, /发「p图鉴 &lt;完整名称&gt;」查看详情/)
  assert.doesNotMatch(html, /翻页/)

  const text = codexCandidatesText({
    title: "图鉴匹配「冰凌花」",
    items,
    type: "mixed",
    total: res.total,
    cmdPrefix: "p图鉴"
  })
  assert.match(text, /\[花卉\] 白冰凌花/)
  assert.match(text, /发送「p图鉴 <完整名称>」查看详情/)
})

test("flower crossbreed SVG graph renders full family tree and focused single-flower tree", () => {
  const fams = flowerFamilies()
  const adonis = fams.find((f) => f.name === "冰凌花")
  assert.ok(adonis)
  const recipes = familyCrossbreeds("冰凌花")
  assert.equal(recipes.length, 4)

  const famHtml = flowerFamilyCard({ family: "冰凌花", flowers: adonis.items, recipes })
  assert.match(famHtml, /<svg viewBox="/)
  assert.doesNotMatch(famHtml, /C · 基础|S · 传说/)
  assert.match(famHtml, /寒霜冰凌花/)
  assert.match(flowerFamilyText({ family: "冰凌花", flowers: adonis.items, recipes }), /白冰凌花 \+ 红冰凌花 → 奶桃冰凌花/)

  // 单花聚焦子图：寒霜冰凌花应递归追踪回 C 级亲本并带金色高亮环；有培育图时省略旧版可杂交出板块
  const focused = collectFocusedCrossbreeds("寒霜冰凌花", crossbreed())
  assert.ok(focused.length >= 3)
  const focusedSvg = renderFlowerCrossbreedSvg({ flowers: adonis.items, recipes: focused, focusName: "寒霜冰凌花" })
  assert.match(focusedSvg, /stroke="#f4c85d"/)
  assert.match(focusedSvg, /白冰凌花/)

  const whiteAdonis = findByType("flower", "白冰凌花")
  const detailWithGraph = codexDetail("flower", whiteAdonis.entry, {
    ...extraFields("flower", whiteAdonis.entry),
    crossbreeds: flowerCrossbreeds("白冰凌花"),
    crossbreedGraph: { flowers: adonis.items, recipes: collectFocusedCrossbreeds("白冰凌花", crossbreed()) }
  })
  assert.match(detailWithGraph, /杂交培育图/)
  assert.doesNotMatch(detailWithGraph, /<div class="sec-title">可杂交出<\/div>/)
  assert.doesNotMatch(detailWithGraph, /<div class="sec-title">杂交培育<\/div>/)

  // 自交配方（绿向日葵 + 绿向日葵 -> 奶黄向日葵）应显示 ×2 汇合标
  const sunflowerSvg = renderFlowerCrossbreedSvg({
    flowers: fams.find((f) => f.name === "向日葵")?.items || [],
    recipes: familyCrossbreeds("向日葵")
  })
  assert.match(sunflowerSvg, /×2/)

  // 大花马齿苋自动布局寻优：霞粉(奶桃×2)应排在绮霞(黄+奶桃)上方，消除底部金线穿越 ×2 曲线
  const portulaca = fams.find((f) => f.name === "大花马齿苋")
  assert.ok(portulaca)
  const pSvg = renderFlowerCrossbreedSvg({ flowers: portulaca.items, recipes: familyCrossbreeds("大花马齿苋") })
  const yOf = (name) => {
    const m = pSvg.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${name}<\\/text>`))
    return m ? Number(m[1]) : NaN
  }
  assert.ok(yOf("霞粉大花马齿苋") < yOf("绮霞大花马齿苋"), "霞粉应排在绮霞上方以消除底部金线穿越")
  assert.ok(yOf("白大花马齿苋") < yOf("紫大花马齿苋") && yOf("紫大花马齿苋") < yOf("黄大花马齿苋"))
})

test("starsea 36-island pure SVG map cards render overview and single-island highlight", () => {
  const regions = islandRegions()
  const listHtml = islandListCard(regions)
  assert.match(listHtml, /三区 36 岛星海航图/)
  assert.match(listHtml, /<svg viewBox="/)
  assert.match(listHtml, /禾夏H83区/)
  assert.match(listHtml, /灰矿之屿/)

  const hit = findIsland("灰矿之屿")
  assert.ok(hit)
  const detailHtml = islandDetailCard({ region: hit.region, island: hit.island, extra: extraFields("island", hit.island) })
  assert.match(detailHtml, /星区航图定位/)
  assert.match(detailHtml, /<svg viewBox="/)
  assert.match(detailHtml, /灰矿之屿/)
  assert.match(detailHtml, /stroke="#f4c85d"/)
  assert.match(detailHtml, /李树/)
})
