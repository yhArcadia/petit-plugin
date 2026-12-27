/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-22 19:10:27
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:45:50
 * @FilePath: /petit-plugin/apps/codex.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import { PlanetApp, rule } from "../src/app/base.js"
import { codexDetail, codexList, flowerColorList, codexText, codexCandidatesText } from "../src/render/codexCard.js"
import { flowerFamilyCard, flowerFamilyText, collectFocusedCrossbreeds } from "../src/render/flowerGraph.js"
import { islandListCard, islandDetailCard } from "../src/render/islandCard.js"
import { codeCard, codeText } from "../src/render/codeCard.js"
import { extraFields } from "../src/maapetit/store.js"
import { resolveCodexAlias } from "../src/codex/aliases.js"
import { QUALITY_LABEL } from "../src/codex/recipeQuery.js"
import {
  lookupAny, lookupByType, lookupRecipes, lookupIsland, findIslandsBySpecialty,
  suggestAny, suggestByType, suggestRecipes, suggestIsland,
  flowerCrossbreeds, familyCrossbreeds, flowerFamilies, crossbreed, listBy, allRecipes, neighbors, islandRegions, allCodes, codeInstructions
} from "../src/codex/store.js"

const CANDIDATE_LIMIT = 24

const BARE_USAGE_HINTS = {
  图鉴: "用法：p图鉴 <名称>（跨图鉴查找，如 p图鉴 草鱼、p图鉴 西红柿）\n也可按类查：p生物 / p物品 / p家具 / p服饰 / p作物 / p花卉 / p菜谱 / p友邻 / p星屿",
  物品: "用法：p物品 <物品名>（如 p物品 椅子）\n发送 p物品列表 或 p家具列表 浏览全部。",
  家具: "用法：p家具 <家具名>（如 p家具 餐桌）\n发送 p家具列表 浏览全部家具。",
  生物: "用法：p生物 <生物名>（如 p生物 草鱼、p生物 虾）\n发送 p生物列表 / p海洋生物列表 / p海岸生物列表 / p陆地生物列表 浏览全部。",
  服装: "用法：p服装 <名称>（查服饰与发型，如 p服装 学院）\n发送 p服饰列表 或 p发型列表 浏览全部。",
  服饰: "用法：p服饰 <名称>（如 p服饰 学院）\n发送 p服饰列表 浏览全部服饰。",
  发型: "用法：p发型 <名称>\n发送 p发型列表 浏览全部发型。",
  作物: "用法：p作物 <作物名>（如 p作物 番茄、p作物 卷心菜）\n发送 p作物列表 浏览全部作物。",
  花卉: "用法：p花卉 <花名>（支持简写 p花，如 p花卉 奶桃冰凌花、p花 冰凌花）\n发送 p花卉列表 浏览全部花种。",
  花: "用法：p花卉 <花名>（支持简写 p花，如 p花 奶桃冰凌花、p花 冰凌花）\n发送 p花卉列表 浏览全部花种。",
  星屿: "用法：p星屿 <岛屿名>（如 p星屿 灰矿之屿、p星屿 H83）\n发送 p星屿列表 查看全部星屿，p星屿特产 <特产> 反查产出岛屿。",
  星屿特产: "用法：p星屿特产 <特产/树木/花卉>（如 p星屿特产 流金石、p星屿特产 李树）"
}

function extraFor(type, entry) {
  const extra = extraFields(type, entry)
  if (type === "flower" && entry?.name) {
    const fam = flowerFamilies().find((f) => f.name === entry.family)
    const focused = collectFocusedCrossbreeds(entry.name, crossbreed())
    return {
      ...extra,
      crossbreeds: flowerCrossbreeds(entry.name),
      crossbreedGraph: focused.length ? { flowers: fam?.items || [], recipes: focused } : null
    }
  }
  return extra
}

function aliasNote(res) {
  return res?.aliased ? `（「${res.query}」→ ${res.canonical}）` : ""
}

/**
 * 图鉴类指令
 *   p图鉴 <名>                          跨图鉴详情（专门图鉴优先，多命中返回候选卡）
 *   p物品|家具 <名>                     物品 / 家具图鉴详情
 *   p生物 <名>                          生物图鉴详情
 *   p服装|服饰|发型 <名>                服饰/发型详情
 *   p作物 <名>                          作物详情
 *   p花卉|花 <名>                       花卉详情
 *   p菜谱|料理|食谱 <名>                菜谱详情，支持食材反查
 *   p友邻|好感|邻居 <名>                友邻档案
 *   p星屿列表 | p星屿 <名> | p星屿特产 <名>
 *   p<类别>列表 [页码]                  类别整表
 *   p兑换码 [码]
 */
export class Codex extends PlanetApp {
  constructor() {
    super({
      name: "星布谷地图鉴",
      dsc: "星布谷地图鉴：物品/生物/花卉/菜谱/友邻/星屿",
      rule: [
        { reg: rule("星屿特产\\s+(.+)$"), fnc: "islandSpecialty" },
        { reg: rule("星屿(?:列表|地图)$"), fnc: "islandList" },
        { reg: rule("星屿\\s+(.+)$"), fnc: "islandDetail" },
        { reg: rule("(海洋生物|海岸生物|陆地生物|生物|花卉|花色|友邻|邻居|菜谱|料理|食谱|家具|服饰|发型|作物|物品)列表(?:\\s*(\\d+))?$"), fnc: "listCodex" },
        { reg: rule("(?:花卉)?杂交\\s+(.+)$"), fnc: "flowerCrossbreed" },
        { reg: rule("花(?:卉)?\\s+(.+)$"), fnc: "flower" },
        { reg: rule("(?:菜谱|料理|食谱)\\s+(.+)$"), fnc: "recipe" },
        { reg: rule("(?:友邻|好感|邻居)\\s+(.+)$"), fnc: "neighbor" },
        { reg: rule("(?:友邻|好感|邻居)$"), fnc: "neighborHint" },
        { reg: rule("(?:菜谱|料理|食谱)$"), fnc: "recipeHint" },
        { reg: rule("(?:兑换码|code|cdk)(?:\\s+(\\S+))?$"), fnc: "codes" },
        { reg: rule("作物\\s+(.+)$"), fnc: "crop" },
        { reg: rule("生物\\s+(.+)$"), fnc: "creature" },
        { reg: rule("(?:服装|服饰|发型)\\s+(.+)$"), fnc: "outfit" },
        { reg: rule("家具\\s+(.+)$"), fnc: "furniture" },
        { reg: rule("物品\\s+(.+)$"), fnc: "item" },
        { reg: rule("图鉴\\s+(.+)$"), fnc: "detail" },
        { reg: rule("(图鉴|物品|家具|生物|服装|服饰|发型|作物|花卉|花|星屿特产|星屿)$"), fnc: "usageHint" }
      ]
    })
  }

  /** 裸指令秒回用法示例 */
  async usageHint(e) {
    if (!this.enabled) return false
    const cmd = this.match(e, rule("(图鉴|物品|家具|生物|服装|服饰|发型|作物|花卉|花|星屿特产|星屿)$"))?.[1]
    const hint = BARE_USAGE_HINTS[cmd]
    if (!hint) return false
    return e.reply(hint, false, { at: false })
  }

  /** 统一分发单条详情 vs 多候选列表卡 */
  async sendLookup(e, res, { cmdPrefix, label, notFoundTitle, notFoundHint, getSuggestions }) {
    if (!res) {
      const suggestions = typeof getSuggestions === "function" ? getSuggestions() : []
      return this.sendEmpty(e, notFoundTitle, notFoundHint, suggestions)
    }
    if (res.mode !== "multiple") {
      const extra = extraFor(res.type, res.entry)
      return this.sendCard(e, codexDetail(res.type, res.entry, extra), {
        tag: `codex-${res.type}`,
        text: codexText(res.type, res.entry, extra)
      })
    }

    const isMixed = res.type === "mixed"
    const items = isMixed
      ? res.matches.map((m) => ({ ...m.entry, _codexType: m.type }))
      : res.matches
    const title = `${label}「${res.canonical}」`
    const capped = res.total > items.length ? `，展示前 ${items.length} 条` : ""
    const subtitle = `共匹配 ${res.total} 条${capped}${aliasNote(res)}`
    const hint = `发「${cmdPrefix} <完整名称>」查看详情`

    return this.sendCard(
      e,
      codexList({
        title,
        subtitle,
        items,
        type: res.type,
        pageSize: Math.max(CANDIDATE_LIMIT, items.length),
        pageCmd: false,
        hint,
        total: res.total
      }),
      {
        tag: `codex-candidates-${res.type}`,
        text: codexCandidatesText({ title, items, type: res.type, total: res.total, cmdPrefix })
      }
    )
  }

  /** p图鉴 <名> —— 跨图鉴查找 */
  async detail(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("图鉴\\s+(.+)$"))?.[1] || "").trim()
    if (!q) return this.usageHint(e)
    return this.sendLookup(e, lookupAny(q, { limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p图鉴",
      label: "图鉴匹配",
      notFoundTitle: `没有找到「${q}」`,
      notFoundHint: "换个名字试试，或者发 p家具列表 / p生物列表 浏览全部。",
      getSuggestions: () => suggestAny(q, { withQuality: true })
    })
  }

  /** p物品 <名> —— 物品图鉴查找 */
  async item(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("物品\\s+(.+)$"))?.[1] || "").trim()
    return this.sendLookup(e, lookupByType("catalog", q, { limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p物品",
      label: "物品匹配",
      notFoundTitle: `没有找到物品「${q}」`,
      notFoundHint: "试试 p物品列表 / p家具列表 浏览全部。",
      getSuggestions: () => suggestByType("catalog", q, { withQuality: true })
    })
  }

  /** p家具 <名> —— 家具查找 */
  async furniture(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("家具\\s+(.+)$"))?.[1] || "").trim()
    return this.sendLookup(e, lookupByType("catalog", q, { categories: ["家具"], limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p家具",
      label: "家具匹配",
      notFoundTitle: `没有找到家具「${q}」`,
      notFoundHint: "试试 p家具列表 看全部家具。",
      getSuggestions: () => suggestByType("catalog", q, { categories: ["家具"], withQuality: true })
    })
  }

  /** p生物 <名> —— 生物图鉴查找 */
  async creature(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("生物\\s+(.+)$"))?.[1] || "").trim()
    return this.sendLookup(e, lookupByType("creature", q, { limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p生物",
      label: "生物匹配",
      notFoundTitle: `没有找到生物「${q}」`,
      notFoundHint: "试试 p生物列表 / p海洋生物列表 看全部生物。",
      getSuggestions: () => suggestByType("creature", q, { withQuality: true })
    })
  }

  /** p服装|服饰|发型 <名> —— 服饰与发型查找 */
  async outfit(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(服装|服饰|发型)\\s+(.+)$"))
    const kind = m?.[1] || "服装"
    const q = (m?.[2] || "").trim()
    const categories = kind === "发型" ? ["发型"] : kind === "服饰" ? ["服饰"] : ["服饰", "发型"]
    return this.sendLookup(e, lookupByType("catalog", q, { categories, limit: CANDIDATE_LIMIT }), {
      cmdPrefix: `p${kind}`,
      label: `${kind}匹配`,
      notFoundTitle: `没有找到${kind}「${q}」`,
      notFoundHint: "试试 p服饰列表 / p发型列表 看全部。",
      getSuggestions: () => suggestByType("catalog", q, { categories, withQuality: true })
    })
  }

  async crop(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("作物\\s+(.+)$"))?.[1] || "").trim()
    return this.sendLookup(e, lookupByType("crop", q, { limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p作物",
      label: "作物匹配",
      notFoundTitle: `没有找到作物「${q}」`,
      notFoundHint: "试试 p作物列表 看全部作物。",
      getSuggestions: () => suggestByType("crop", q, { withQuality: true })
    })
  }

  async flower(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("花(?:卉)?\\s+(.+)$"))?.[1] || "").trim()
    return this.sendFlowerQuery(e, q)
  }

  /** p杂交 / p花卉杂交 <花系或花名> —— 直接看花卉杂交流程图 */
  async flowerCrossbreed(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("(?:花卉)?杂交\\s+(.+)$"))?.[1] || "").trim()
    return this.sendFlowerQuery(e, q)
  }

  async sendFlowerQuery(e, q) {
    const res = lookupByType("flower", q, { limit: CANDIDATE_LIMIT })
    if (res?.mode === "multiple" && res.matches.length) {
      const famNames = [...new Set(res.matches.map((m) => m.family).filter(Boolean))]
      if (famNames.length === 1) {
        const family = famNames[0]
        const recipes = familyCrossbreeds(family)
        if (recipes.length) {
          return this.sendCard(
            e,
            flowerFamilyCard({ family, flowers: res.matches, recipes, aliasNote: aliasNote(res) }),
            {
              tag: "codex-flower-family",
              text: flowerFamilyText({ family, flowers: res.matches, recipes })
            }
          )
        }
      }
    }
    return this.sendLookup(e, res, {
      cmdPrefix: "p花卉",
      label: "花卉匹配",
      notFoundTitle: `没有找到花卉「${q}」`,
      notFoundHint: "试试 p花卉列表 看全部花种。",
      getSuggestions: () => suggestByType("flower", q, { withQuality: true })
    })
  }

  async recipe(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("(?:菜谱|料理|食谱)\\s+(.+)$"))?.[1] || "").trim()
    const res = lookupRecipes(q)
    if (!res) {
      return this.sendEmpty(
        e,
        `没有找到「${q}」相关的菜谱`,
        "支持菜名、食材/分类（如 番茄 / 草鱼 / 蔬菜类）与品质组合（如 p菜谱 金 草莓、p菜谱 紫·小麦、p菜谱 金色材料）。",
        suggestRecipes(q, { withQuality: true })
      )
    }
    if (res.mode === "conflict") {
      return this.sendEmpty(e, "品质条件冲突", res.message)
    }
    if (res.mode !== "multiple") {
      const extra = extraFor("recipe", res.entry)
      return this.sendCard(e, codexDetail("recipe", res.entry, extra), {
        tag: "codex-recipe",
        text: codexText("recipe", res.entry, extra)
      })
    }

    const qLabel = res.quality ? (QUALITY_LABEL[res.quality] || res.quality) : ""
    const title =
      res.reason === "quality"
        ? `需要「${qLabel}材料」的菜谱`
        : res.reason === "combo"
          ? `用到「${qLabel}·${res.ingredient}」的菜谱`
          : res.reason === "ingredient"
            ? `用到「${res.canonical}」的菜谱`
            : res.reason === "name"
              ? `菜名含「${res.canonical}」的菜谱`
              : `「${res.canonical}」相关菜谱`
    const note = res.varietyNote ? `（${res.varietyNote}）` : aliasNote(res)
    const subtitle = `共 ${res.total} 道${note}`
    const pageSize = 20
    const totalPages = Math.max(1, Math.ceil(res.matches.length / pageSize))
    return this.sendCard(
      e,
      codexList({
        title,
        subtitle,
        items: res.matches,
        type: "recipe",
        page: res.page || 1,
        pageSize,
        pageCmd: res.pageCmd || false,
        hint: totalPages > 1 ? "" : "发「p菜谱 <完整菜名>」查看详情",
        total: res.total,
        showFormula: true
      }),
      {
        tag: "codex-recipe-list",
        text: codexCandidatesText({
          title,
          items: res.matches,
          type: "recipe",
          total: res.total,
          cmdPrefix: "p菜谱",
          page: res.page || 1,
          pageSize,
          pageCmd: totalPages > 1 ? res.pageCmd : ""
        })
      }
    )
  }

  async recipeHint(e) {
    if (!this.enabled) return false
    const all = allRecipes()
    return this.sendCard(
      e,
      codexList({ title: "菜谱列表", subtitle: `共 ${all.length} 道`, items: all, type: "recipe" }),
      { tag: "codex-recipes", text: `菜谱共 ${all.length} 道，发 p菜谱 <菜名> 查详情。` }
    )
  }

  async neighbor(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("(?:友邻|好感|邻居)\\s+(.+)$"))?.[1] || "").trim()
    return this.sendLookup(e, lookupByType("neighbor", q, { limit: CANDIDATE_LIMIT }), {
      cmdPrefix: "p友邻",
      label: "友邻匹配",
      notFoundTitle: `没有找到友邻「${q}」`,
      notFoundHint: "试试 p友邻列表 看全部友邻。",
      getSuggestions: () => suggestByType("neighbor", q)
    })
  }

  async neighborHint(e) {
    if (!this.enabled) return false
    const all = neighbors()
    return this.sendCard(
      e,
      codexList({ title: "友邻列表", subtitle: `共 ${all.length} 位`, items: all, type: "neighbor" }),
      { tag: "codex-neighbors", text: `友邻共 ${all.length} 位，发 p友邻 <名字> 查档案。` }
    )
  }

  /** 各类整表 */
  async listCodex(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(海洋生物|海岸生物|陆地生物|生物|花卉|花色|友邻|邻居|菜谱|料理|食谱|家具|服饰|发型|作物|物品)列表(?:\\s*(\\d+))?$"))
    const kind = m?.[1] || ""
    const page = Number(m?.[2] || 1)

    if (kind === "花卉") {
      const fams = flowerFamilies()
      if (!fams.length) return this.sendEmpty(e, "花卉列表暂无数据", "数据还没导入完整。")
      const totalFlowers = fams.reduce((n, f) => n + f.count, 0)
      return this.sendCard(
        e,
        codexList({
          title: "花卉列表",
          subtitle: `共 ${fams.length} 个花系 · ${totalFlowers} 种花色`,
          items: fams,
          type: "flowerFamily",
          pageSize: Math.max(24, fams.length),
          pageCmd: false,
          hint: "发「p花卉 <花系名>」看花色 · 发「p花色列表」看全部"
        }),
        {
          tag: "list-flower-family",
          text: `花卉共 ${fams.length} 个花系（${totalFlowers} 种花色）：${fams.map((f) => `${f.name}(${f.count})`).join("、")}\n发「p花卉 <花系名>」看花色，或发「p花色列表」看全部。`
        }
      )
    }

    if (kind === "花色") {
      const fams = flowerFamilies()
      if (!fams.length) return this.sendEmpty(e, "花色列表暂无数据", "数据还没导入完整。")
      const totalFlowers = fams.reduce((n, f) => n + f.count, 0)
      return this.sendCard(
        e,
        flowerColorList({ title: "花色列表", families: fams, page }),
        {
          tag: "list-flower-colors",
          text: `花色列表共 ${fams.length} 个花系、${totalFlowers} 种花色。`
        }
      )
    }

    const map = {
      海洋生物: { type: "creature", filter: "水生", title: "海洋生物列表" },
      海岸生物: { type: "creature", filter: "海岸", title: "海岸生物列表" },
      陆地生物: { type: "creature", filter: "陆地", title: "陆地生物列表" },
      友邻: { type: "neighbor", title: "友邻列表" },
      邻居: { type: "neighbor", title: "友邻列表" },
      菜谱: { type: "recipe", title: "菜谱列表" },
      料理: { type: "recipe", title: "菜谱列表" },
      食谱: { type: "recipe", title: "菜谱列表" },
      家具: { type: "catalog", filter: "家具", title: "家具列表" },
      服饰: { type: "catalog", filter: "服饰", title: "服饰列表" },
      发型: { type: "catalog", filter: "发型", title: "发型列表" },
      作物: { type: "crop", title: "作物列表" },
      生物: { type: "creature", title: "生物列表" },
      物品: { type: "catalog", title: "物品列表" }
    }
    const cfg = map[kind]
    if (!cfg) return false

    const items = listBy(cfg.type, cfg.filter)
    if (!items.length) return this.sendEmpty(e, `${cfg.title}暂无数据`, "数据还没导入完整。")

    return this.sendCard(
      e,
      codexList({ title: cfg.title, subtitle: `共 ${items.length} 条`, items, type: cfg.type, page }),
      { tag: `list-${cfg.type}`, text: `${cfg.title}共 ${items.length} 条。` }
    )
  }

  /** p兑换码 [码] —— 实时接口 + 本地快照合并 */
  async codes(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:兑换码|code|cdk)(?:\\s+(\\S+))?$"))
    const q = (m?.[1] || "").trim().toUpperCase()
    const all = allCodes()
    if (!all.length) return this.sendEmpty(e, "暂时没有兑换码", "稍后再试，或发 p同步数据 拉一次最新数据。")

    if (q) {
      const hit = all.find((c) => c.code.toUpperCase() === q) || all.find((c) => c.code.toUpperCase().includes(q))
      if (!hit) return this.sendEmpty(e, `没有找到兑换码「${q}」`, "发 p兑换码 看全部。")
      return e.reply([`兑换码：${hit.code}`, `奖励：${hit.reward || "—"}`, `来源：${hit.source}`].join("\n"), false, { at: false })
    }

    const data = { codes: all, instructions: codeInstructions() }
    return this.sendCard(e, codeCard(data), { tag: "codes", text: codeText(data) })
  }

  /** 星屿列表 / 地图 / 详情 / 特产反查 */
  async islandList(e) {
    if (!this.enabled) return false
    const regions = islandRegions()
    if (!regions.length) return this.sendEmpty(e, "星屿数据为空", "数据还没导入。")
    const lines = ["【星屿列表】"]
    for (const r of regions) {
      lines.push(`\n${r.name || r.id}（${(r.islands || []).length} 座）`)
      for (const i of r.islands || []) lines.push(`· ${i.name}`)
    }
    return this.sendCard(e, islandListCard(regions), {
      tag: "island-list",
      text: lines.join("\n")
    })
  }

  async islandDetail(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("星屿\\s+(.+)$"))?.[1] || "").trim()
    const hit = lookupIsland(q)
    if (!hit) return this.sendEmpty(e, `没有找到星屿「${q}」`, "发 p星屿列表 看全部星屿。", suggestIsland(q))
    if (hit.mode === "multiple") {
      return e.reply(
        [
          `【星屿匹配「${hit.canonical}」】共 ${hit.total} 座${aliasNote(hit)}：`,
          ...hit.matches.slice(0, 15).map((m) => `· ${m.island.name}（${m.region.name || m.region.id}）`),
          "发送「p星屿 <完整岛名>」查看详情。"
        ].join("\n"),
        false,
        { at: false }
      )
    }
    const extraObj = extraFields("island", { name: hit.island.name })
    const lines = [
      `【${hit.island.name}】`,
      `区域：${hit.region.name || hit.region.id}`,
      hit.island.specialty ? `特产：${hit.island.specialty}` : "",
      hit.island.produce ? `产出：${hit.island.produce}` : "",
      hit.island.trees ? `树木：${hit.island.trees}` : "",
      hit.island.flowers ? `花卉：${hit.island.flowers}` : "",
      hit.island.creatures ? `生物：${hit.island.creatures}` : "",
      hit.island.note ? `备注：${hit.island.note}` : ""
    ].filter(Boolean)
    for (const [k, v] of Object.entries(extraObj.fields || {})) {
      if (["区域", "生物", "特产"].includes(k)) continue
      lines.push(`${k}：${v}`)
    }
    return this.sendCard(
      e,
      islandDetailCard({ region: hit.region, island: hit.island, extra: extraObj }),
      {
        tag: "island-detail",
        text: lines.join("\n")
      }
    )
  }

  async islandSpecialty(e) {
    if (!this.enabled) return false
    const q = (this.match(e, rule("星屿特产\\s+(.+)$"))?.[1] || "").trim()
    const alias = resolveCodexAlias(q)
    const hits = findIslandsBySpecialty(q)
    if (!hits.length) return this.sendEmpty(e, `没有找到特产「${q}」`, "试试别的名字，或发 p星屿列表。")
    const label = alias.aliased ? `${alias.canonical}（「${q}」）` : q
    return e.reply(
      [`【特产「${label}」产出星屿】`, ...hits.map((h) => `· ${h.name}（${h.region}）`)].join("\n"),
      false,
      { at: false }
    )
  }
}
