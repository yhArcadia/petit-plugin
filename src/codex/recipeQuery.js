/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 17:35:09
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 17:45:28
 * @FilePath: /petit-plugin/src/codex/recipeQuery.js
 * @Description: 菜谱食材双向分类树、作物品种品质映射与材料品质组合反查引擎
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { normalizeCodexKey as norm, resolveCodexAlias } from "./aliases.js"

/**
 * 食材品质归一化：
 *   - "gold"   : S / gold / 金 / 金色
 *   - "purple" : A / purple / 紫 / 紫色
 *   - "normal" : B / C / normal / common / white / blue / 普通 / 白 / 蓝
 */
export function normalizeIngredientQuality(q) {
  const s = norm(q)
  if (!s) return null
  if (["s", "gold", "金", "金色", "传说", "金品", "金色品质"].includes(s)) return "gold"
  if (["a", "purple", "紫", "紫色", "史诗", "紫品", "紫色品质"].includes(s)) return "purple"
  if (["b", "c", "normal", "common", "white", "blue", "普通", "白", "白色", "蓝", "蓝色", "普通品质", "白色品质", "蓝色品质"].includes(s)) {
    return "normal"
  }
  return null
}

export const QUALITY_LABEL = Object.freeze({
  gold: "金色",
  purple: "紫色",
  normal: "普通",
  high: "高品质"
})

export const QUALITY_SHORT = Object.freeze({
  gold: "金",
  purple: "紫",
  normal: "普",
  high: "高品"
})

/**
 * 食材分类树定义：node -> parents[]（有向无环图，支持单食材多父级如 甜瓜 -> 绿色水果 & 黄色水果）
 * 节点名与游戏内 recipes.json / cuisine_recipes.json 的食材槽标签保持一致。
 */
export const INGREDIENT_PARENTS = Object.freeze({
  // ── 蔬菜类 ──
  蔬菜类: ["素食"],
  红色蔬菜: ["蔬菜类"],
  绿色蔬菜: ["蔬菜类"],
  黄色蔬菜: ["蔬菜类"],
  番茄: ["红色蔬菜"],
  辣椒: ["红色蔬菜"],
  卷心菜: ["绿色蔬菜"],
  黄瓜: ["绿色蔬菜"],
  竹笋: ["绿色蔬菜"],
  土豆: ["黄色蔬菜"],
  胡萝卜: ["黄色蔬菜"],
  大蒜: ["黄色蔬菜"],
  茄子: ["蔬菜类"],
  蘑菇: ["蔬菜类"],
  香菇: ["蘑菇"],
  金针菇: ["蘑菇"],
  平菇: ["蘑菇"],

  // ── 水果类 ──
  水果类: ["素食"],
  红色水果: ["水果类"],
  绿色水果: ["水果类"],
  黄色水果: ["水果类"],
  蓝色水果: ["水果类"],
  草莓: ["红色水果"],
  火龙果: ["红色水果"],
  苹果: ["红色水果"],
  甜瓜: ["绿色水果", "黄色水果"],
  菠萝: ["黄色水果"],
  芒果: ["黄色水果"],
  仙人掌果: ["黄色水果"],
  蓝莓: ["蓝色水果"],
  百香果: ["水果类"],
  牛油果: ["水果类"],
  李子: ["水果类"],

  // ── 谷物类 ──
  谷物类: ["素食"],
  小麦: ["谷物类"],
  水稻: ["谷物类"],
  玉米: ["谷物类"],

  // ── 鲜花 ──
  鲜花: ["素食"],

  // ── 荤菜：鱼类 / 海鲜 / 肉蛋奶 ──
  鱼类: ["荤菜"],
  淡水鱼: ["鱼类"],
  海鱼: ["鱼类"],

  海鲜: ["荤菜"],
  虾类: ["海鲜"],
  龙虾: ["海鲜"],
  蟹类: ["海鲜"],
  贝类: ["海鲜"],
  海胆: ["海鲜"],

  肉: ["荤菜"],
  蛋: ["荤菜"],
  奶: ["荤菜"]
})

/** 食材分类与常见简称同义词 -> 分类树标准节点名 */
export const INGREDIENT_SYNONYMS = Object.freeze({
  素菜: "素食",
  素食类: "素食",
  蔬菜: "蔬菜类",
  水果: "水果类",
  谷物: "谷物类",
  稻米: "水稻",
  米: "水稻",
  鲜花类: "鲜花",
  花卉: "鲜花",
  花: "鲜花",
  荤食: "荤菜",
  荤菜类: "荤菜",
  鱼: "鱼类",
  河鱼: "淡水鱼",
  海鲜类: "海鲜",
  虾: "虾类",
  蟹: "蟹类",
  螃蟹: "蟹类",
  贝: "贝类",
  贝壳: "贝类",
  肉类: "肉",
  鸡蛋: "蛋",
  牛奶: "奶"
})

/** 生物 creatureType -> 食材分类树节点 */
const CREATURE_TYPE_NODE = Object.freeze({
  河鱼: "淡水鱼",
  海鱼: "海鱼",
  虾: "虾类",
  鳌虾: "虾类",
  龙虾: "龙虾",
  螃蟹: "蟹类",
  寄居蟹: "蟹类",
  贝壳: "贝类",
  螺: "贝类",
  软体动物: "贝类",
  海胆: "海胆"
})

/** 非普通作物品种前缀 -> 品质 */
const CROP_VARIANT_PREFIXES = [
  { prefix: "梦幻果王", quality: "gold" },
  { prefix: "果王", quality: "gold" },
  { prefix: "梦幻", quality: "gold" },
  { prefix: "奇异", quality: "purple" },
  { prefix: "丰硕", quality: "purple" },
  { prefix: "瘦小", quality: "normal" }
]

/** 独立品质词表（作为独立 token 出现时的解析） */
const QUALITY_TOKENS = new Map([
  ["金", "gold"],
  ["金色", "gold"],
  ["金品", "gold"],
  ["金色品质", "gold"],
  ["金色材料", "gold"],
  ["金材料", "gold"],
  ["金色食材", "gold"],
  ["金食材", "gold"],
  ["s", "gold"],
  ["gold", "gold"],

  ["紫", "purple"],
  ["紫色", "purple"],
  ["紫品", "purple"],
  ["紫色品质", "purple"],
  ["紫色材料", "purple"],
  ["紫材料", "purple"],
  ["紫色食材", "purple"],
  ["紫食材", "purple"],
  ["a", "purple"],
  ["purple", "purple"],

  ["普通", "normal"],
  ["普通品质", "normal"],
  ["普通材料", "normal"],
  ["普通食材", "normal"],
  ["白", "normal"],
  ["白色", "normal"],
  ["白色材料", "normal"],
  ["白色食材", "normal"],
  ["蓝", "normal"],
  ["蓝色", "normal"],
  ["蓝色材料", "normal"],
  ["蓝色食材", "normal"],
  ["b", "normal"],
  ["c", "normal"],
  ["normal", "normal"],

  ["高品质", "high"],
  ["高品", "high"],
  ["高品质材料", "high"],
  ["高品材料", "high"],
  ["高品质食材", "high"],
  ["高品食材", "high"],
  ["紫金", "high"],
  ["紫金材料", "high"]
])

/** 紧凑写法前缀（无分隔符时仅当剩余部分为已知食材/分类才切分，如 金草莓、紫小麦） */
const COMPACT_QUALITY_PREFIXES = [
  ["金色", "gold"],
  ["金品", "gold"],
  ["金", "gold"],
  ["紫色", "purple"],
  ["紫品", "purple"],
  ["紫", "purple"],
  ["普通", "normal"],
  ["白色", "normal"],
  ["白", "normal"],
  ["蓝色", "normal"],
  ["蓝", "normal"]
]

/** 构建静态双向索引（父级映射 + 子级映射 + 标准节点表） */
function buildStaticTree() {
  const parents = new Map()
  const children = new Map()
  const canonicalNodes = new Map() // norm(node) -> node

  const ensureNode = (name) => {
    const k = norm(name)
    if (!k) return
    if (!canonicalNodes.has(k)) canonicalNodes.set(k, name)
    if (!parents.has(name)) parents.set(name, new Set())
    if (!children.has(name)) children.set(name, new Set())
  }

  for (const [child, pList] of Object.entries(INGREDIENT_PARENTS)) {
    ensureNode(child)
    for (const p of pList) {
      ensureNode(p)
      parents.get(child).add(p)
      children.get(p).add(child)
    }
  }

  const synonyms = new Map()
  for (const [k, v] of Object.entries(INGREDIENT_SYNONYMS)) {
    synonyms.set(norm(k), v)
  }

  return { parents, children, canonicalNodes, synonyms }
}

const STATIC_TREE = buildStaticTree()

/**
 * 构建包含动态图鉴数据（作物变种、水生/海岸生物、花卉、真实菜名）的查询上下文。
 * 支持缓存与 reload 失效。
 */
export function buildRecipeContext({ recipes = [], crops = [], creatures = [], flowers = [] } = {}) {
  const recipeNameSet = new Set()
  const slotCanonicalNames = new Set()

  for (const r of recipes) {
    const k = norm(r?.name)
    if (k) recipeNameSet.add(k)
    for (const ing of r?.ingredients || []) {
      for (const rawName of ing?.names || []) {
        for (const part of splitSlotName(rawName)) {
          const nk = norm(part)
          if (nk) slotCanonicalNames.add(nk)
        }
      }
    }
  }

  // 动态节点 -> 直接父节点（生物、花卉）
  const dynamicParents = new Map() // norm(name) -> { name, parents: string[] }
  for (const cr of creatures) {
    const name = String(cr?.name || "").trim()
    const parentNode = CREATURE_TYPE_NODE[cr?.creatureType]
    if (!name || !parentNode) continue
    const k = norm(name)
    if (k && !STATIC_TREE.canonicalNodes.has(k)) {
      dynamicParents.set(k, { name, parents: [parentNode] })
    }
  }
  for (const fl of flowers) {
    const name = String(fl?.name || "").trim()
    if (!name) continue
    const k = norm(name)
    if (k && !STATIC_TREE.canonicalNodes.has(k)) {
      dynamicParents.set(k, { name, parents: ["鲜花"] })
    }
  }

  // 作物名与非普通品种映射（如 奇异小麦 -> { quality: "purple", crop: "小麦", variety: "奇异小麦" }）
  const cropNames = new Set()
  const varietyMap = new Map() // norm(varietyName) -> { quality, crop, variety }

  for (const c of crops) {
    const cropName = String(c?.name || c?.kind || "").trim()
    if (!cropName) continue
    cropNames.add(cropName)
    for (const v of c?.varieties || []) {
      const vName = String(v?.name || "").trim()
      if (!vName || norm(vName) === norm(cropName)) continue
      const q = normalizeIngredientQuality(v?.quality) || inferVarietyPrefixQuality(vName)
      if (q) {
        varietyMap.set(norm(vName), { quality: q, crop: cropName, variety: vName })
      }
    }
    // 也自动补充 梦幻<作物> / 果王<作物> 等常见口语简称
    for (const { prefix, quality } of CROP_VARIANT_PREFIXES) {
      const aliasName = `${prefix}${cropName}`
      const k = norm(aliasName)
      if (!varietyMap.has(k)) {
        varietyMap.set(k, { quality, crop: cropName, variety: aliasName })
      }
    }
  }

  return {
    recipes,
    recipeNameSet,
    slotCanonicalNames,
    dynamicParents,
    cropNames,
    varietyMap
  }
}

function inferVarietyPrefixQuality(name) {
  for (const { prefix, quality } of CROP_VARIANT_PREFIXES) {
    if (name.startsWith(prefix)) return quality
  }
  return null
}

/** 拆解食材槽中的 "/" 并列项，例如 "水果类/鲜花" -> ["水果类", "鲜花"] */
export function splitSlotName(raw) {
  return String(raw || "")
    .split(/[/／、|]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 将输入名归一化到分类树标准节点（或动态生物/花卉名） */
export function resolveIngredientNode(name, ctx) {
  const { canonical } = resolveCodexAlias(name)
  const k = norm(canonical)
  if (!k) return null
  if (STATIC_TREE.canonicalNodes.has(k)) return STATIC_TREE.canonicalNodes.get(k)
  if (STATIC_TREE.synonyms.has(k)) return STATIC_TREE.synonyms.get(k)
  if (ctx?.dynamicParents?.has(k)) return ctx.dynamicParents.get(k).name
  return null
}

/**
 * 向上收集祖先节点（BFS，带距离）：
 *   例如 "番茄" -> Map { "番茄" => 0, "红色蔬菜" => 1, "蔬菜类" => 2, "素食" => 3 }
 *   例如 "草鱼" -> Map { "草鱼" => 0, "淡水鱼" => 1, "鱼类" => 2, "荤菜" => 3 }
 */
export function getIngredientAncestors(name, ctx) {
  const node = resolveIngredientNode(name, ctx)
  const result = new Map()
  if (!node) return result

  const queue = [[node, 0]]
  result.set(node, 0)

  while (queue.length) {
    const [cur, dist] = queue.shift()
    const dyn = ctx?.dynamicParents?.get(norm(cur))
    const pSet = dyn ? dyn.parents : STATIC_TREE.parents.get(cur)
    if (!pSet) continue
    for (const p of pSet) {
      if (!result.has(p)) {
        result.set(p, dist + 1)
        queue.push([p, dist + 1])
      }
    }
  }
  return result
}

/**
 * 向下收集子孙节点（BFS，带距离）：
 *   例如 "红色蔬菜" -> Map { "红色蔬菜" => 0, "番茄" => 1, "辣椒" => 1 }
 *   例如 "蔬菜类"   -> Map { "蔬菜类" => 0, "红色蔬菜" => 1, ..., "番茄" => 2, ... }
 */
export function getIngredientDescendants(name, ctx) {
  const node = resolveIngredientNode(name, ctx)
  const result = new Map()
  if (!node) return result

  const queue = [[node, 0]]
  result.set(node, 0)

  while (queue.length) {
    const [cur, dist] = queue.shift()
    const cSet = STATIC_TREE.children.get(cur)
    if (!cSet) continue
    for (const c of cSet) {
      if (!result.has(c)) {
        result.set(c, dist + 1)
        queue.push([c, dist + 1])
      }
    }
  }
  return result
}

/**
 * 判断某个输入词是否是“已知食材 / 分类 / 作物品种”（用于紧凑写法防误切）
 */
function isKnownIngredientTerm(term, ctx) {
  const { canonical } = resolveCodexAlias(term)
  const k = norm(canonical)
  if (!k) return false
  if (ctx?.varietyMap?.has(k)) return true
  if (resolveIngredientNode(canonical, ctx)) return true
  if (ctx?.slotCanonicalNames?.has(k)) return true
  return false
}

/** 解析单个非品质词：可能是作物品种（奇异小麦）或普通食材/别名 */
function resolveIngredientTerm(term, ctx) {
  const { raw, canonical, aliased } = resolveCodexAlias(term)
  const k = norm(canonical)
  const variety = ctx?.varietyMap?.get(k) || ctx?.varietyMap?.get(norm(raw))
  if (variety) {
    return {
      ingredient: variety.crop,
      quality: variety.quality,
      varietyNote: `${variety.variety} → ${QUALITY_LABEL[variety.quality]}·${variety.crop}`,
      aliased: true,
      raw,
      canonical: variety.crop
    }
  }
  return {
    ingredient: canonical,
    quality: null,
    varietyNote: "",
    aliased,
    raw,
    canonical
  }
}

/**
 * 解析菜谱查询语句：
 *   - 支持尾随页码（如 `p菜谱 紫 2`、`p菜谱 金 草莓 2`、`p菜谱 水果类 2`）
 *   - 真实菜名 / 真实食材名防误切（如 `蓝莓桃包`、`梦幻金玉满堂饭`、`蓝莓`、`蓝色水果`、`紫罗兰`、`金针菇`、`金玉`）
 *   - 支持品质 + 食材组合（`金 草莓`、`紫·小麦`、`金草莓`、`奇异小麦`、`金色材料`）
 *   - 品质冲突检测（如 `金 紫 草莓`、`金 奇异小麦`）
 */
export function parseRecipeQuery(rawInput, ctx) {
  const trimmed = String(rawInput || "").trim()
  if (!trimmed) return null

  // 1) 完整命中真实菜名时直接返回，绝不切分页码或品质
  const fullAlias = resolveCodexAlias(trimmed)
  if (ctx?.recipeNameSet?.has(norm(fullAlias.canonical))) {
    return {
      raw: trimmed,
      queryBody: trimmed,
      page: 1,
      quality: null,
      ingredient: fullAlias.canonical,
      canonical: fullAlias.canonical,
      aliased: fullAlias.aliased,
      varietyNote: "",
      conflict: null,
      exactRecipeHint: true
    }
  }

  // 2) 提取尾随页码（仅当空格后紧跟纯数字，且前面仍有查询内容）
  let queryBody = trimmed
  let page = 1
  const pageMatch = trimmed.match(/^(.+?)\s+(\d+)$/)
  if (pageMatch) {
    const candidateBody = pageMatch[1].trim()
    const candidatePage = Number(pageMatch[2])
    if (candidateBody && Number.isFinite(candidatePage) && candidatePage >= 1) {
      queryBody = candidateBody
      page = candidatePage
    }
  }

  // 3) 检查去页码后的主体是否直接命中真实菜名 / 已知食材 / 作物品种 / 纯品质词（防误切）
  const bodyAlias = resolveCodexAlias(queryBody)
  const bodyKey = norm(bodyAlias.canonical)

  if (ctx?.recipeNameSet?.has(bodyKey)) {
    return {
      raw: trimmed,
      queryBody,
      page,
      quality: null,
      ingredient: bodyAlias.canonical,
      canonical: bodyAlias.canonical,
      aliased: bodyAlias.aliased,
      varietyNote: "",
      conflict: null,
      exactRecipeHint: true
    }
  }

  if (QUALITY_TOKENS.has(bodyKey)) {
    const q = QUALITY_TOKENS.get(bodyKey)
    return {
      raw: trimmed,
      queryBody,
      page,
      quality: q,
      ingredient: "",
      canonical: `${QUALITY_LABEL[q]}材料`,
      aliased: false,
      varietyNote: "",
      conflict: null
    }
  }

  if (ctx?.varietyMap?.has(bodyKey) || ctx?.varietyMap?.has(norm(queryBody))) {
    const resolved = resolveIngredientTerm(queryBody, ctx)
    return {
      raw: trimmed,
      queryBody,
      page,
      quality: resolved.quality,
      ingredient: resolved.ingredient,
      canonical: resolved.ingredient,
      aliased: false,
      varietyNote: resolved.varietyNote,
      conflict: null
    }
  }

  // 精确命中已知食材/分类/生物/花卉（如 蓝莓、蓝色水果、紫罗兰、金针菇、白百合）→ 不拆品质前缀
  if (resolveIngredientNode(bodyAlias.canonical, ctx) || ctx?.slotCanonicalNames?.has(bodyKey)) {
    return {
      raw: trimmed,
      queryBody,
      page,
      quality: null,
      ingredient: bodyAlias.canonical,
      canonical: bodyAlias.canonical,
      aliased: bodyAlias.aliased,
      varietyNote: "",
      conflict: null
    }
  }

  // 4) 按分隔符拆词（空白、·、・、/、+、-、_、,、，、、）
  const tokens = queryBody
    .split(/[\s·・/+_\-,，、]+/)
    .map((t) => t.trim())
    .filter(Boolean)

  if (tokens.length >= 2) {
    const qualities = []
    const qualityReasons = []
    const terms = []
    let varietyNote = ""
    let aliased = false

    for (const tok of tokens) {
      const tk = norm(tok)
      if (QUALITY_TOKENS.has(tk)) {
        const q = QUALITY_TOKENS.get(tk)
        qualities.push(q)
        qualityReasons.push(tok)
      } else {
        const res = resolveIngredientTerm(tok, ctx)
        if (res.quality) {
          qualities.push(res.quality)
          qualityReasons.push(`${tok}（${QUALITY_LABEL[res.quality]}）`)
          if (res.varietyNote) varietyNote = res.varietyNote
        } else if (res.aliased) {
          aliased = true
        }
        terms.push(res.ingredient)
      }
    }

    const uniqueQualities = [...new Set(qualities)]
    if (uniqueQualities.length > 1) {
      const labels = uniqueQualities.map((q) => QUALITY_LABEL[q] || q)
      return {
        raw: trimmed,
        queryBody,
        page,
        quality: null,
        ingredient: terms.join(" "),
        canonical: queryBody,
        aliased: false,
        varietyNote,
        conflict: {
          qualities: uniqueQualities,
          message: `品质条件冲突：同时指定了「${labels.join("」与「")}」（${qualityReasons.join(" / ")}），请只保留一个品质条件。`
        }
      }
    }

    if (uniqueQualities.length === 1) {
      const quality = uniqueQualities[0]
      const ingredient = terms.join(" ").trim()
      return {
        raw: trimmed,
        queryBody,
        page,
        quality,
        ingredient,
        canonical: ingredient || `${QUALITY_LABEL[quality]}材料`,
        aliased,
        varietyNote,
        conflict: null
      }
    }
  }

  // 5) 单 token 紧凑品质前缀（如 金草莓、紫小麦、金色水果）—— 仅当剩余部分是已知食材/分类/品种时才切分
  if (tokens.length === 1) {
    for (const [prefix, q] of COMPACT_QUALITY_PREFIXES) {
      if (queryBody.startsWith(prefix) && queryBody.length > prefix.length) {
        const rest = queryBody.slice(prefix.length).trim()
        if (isKnownIngredientTerm(rest, ctx)) {
          const res = resolveIngredientTerm(rest, ctx)
          if (res.quality && res.quality !== q) {
            return {
              raw: trimmed,
              queryBody,
              page,
              quality: null,
              ingredient: res.ingredient,
              canonical: queryBody,
              aliased: false,
              varietyNote: res.varietyNote,
              conflict: {
                qualities: [q, res.quality],
                message: `品质条件冲突：同时指定了「${QUALITY_LABEL[q]}」与「${QUALITY_LABEL[res.quality]}」（${rest}属于${QUALITY_LABEL[res.quality]}品质），请只保留一个品质条件。`
              }
            }
          }
          return {
            raw: trimmed,
            queryBody,
            page,
            quality: q,
            ingredient: res.ingredient,
            canonical: res.ingredient,
            aliased: res.aliased,
            varietyNote: res.varietyNote,
            conflict: null
          }
        }
      }
    }
  }

  // 6) 默认作为普通关键词（菜名 / 食材子串）
  return {
    raw: trimmed,
    queryBody,
    page,
    quality: null,
    ingredient: bodyAlias.canonical,
    canonical: bodyAlias.canonical,
    aliased: bodyAlias.aliased,
    varietyNote: "",
    conflict: null
  }
}

/** 判断一个食材槽品质是否满足查询品质 */
function slotMatchesQuality(slotRawQuality, targetQuality) {
  if (!targetQuality) return true
  const sq = normalizeIngredientQuality(slotRawQuality) || "normal"
  if (targetQuality === "high") return sq === "purple" || sq === "gold"
  return sq === targetQuality
}

/**
 * 计算单个食材槽与目标食材的匹配度（数值越小越优先，Infinity 表示不匹配）：
 *   - 精确/同义词命中：0
 *   - 叶子食材（如 番茄、草鱼）：向上祖先 1..9（红色蔬菜 1 < 蔬菜类 2 < 素食 3）
 *   - 分类节点（如 红色蔬菜、鱼类）：向下具体子孙 1..9 优先于更宽泛的上级祖先 11..19
 *   - 文本子串兜底：20
 */
function matchSlotToIngredient(slot, targetIngredient, ancestors, descendants, ctx) {
  const targetKey = norm(targetIngredient)
  if (!targetKey) return 0

  const isCategoryQuery = descendants.size > 1
  let best = Infinity
  for (const rawName of slot?.names || []) {
    for (const part of splitSlotName(rawName)) {
      const pk = norm(part)
      if (!pk) continue
      const partNode = resolveIngredientNode(part, ctx)

      // 精确命中
      if (pk === targetKey || (partNode && ancestors.get(partNode) === 0)) {
        return 0
      }
      // 向上匹配：槽位要求的是目标食材的祖先分类
      if (partNode && ancestors.has(partNode)) {
        const d = ancestors.get(partNode)
        best = Math.min(best, isCategoryQuery ? 10 + d : d)
        continue
      }
      // 向下展开：槽位要求的是目标分类的子孙食材/子分类
      if (partNode && descendants.has(partNode)) {
        best = Math.min(best, descendants.get(partNode))
        continue
      }
      // 子串兜底
      if (pk.includes(targetKey)) {
        best = Math.min(best, 20)
      }
    }
  }
  return best
}

/**
 * 结构化菜谱查找与品质/食材组合反查：
 *   - conflict: `{ mode: "conflict", message, qualities, query }`
 *   - exact:    `{ mode: "exact", entry, query, canonical, aliased }`
 *   - fuzzy:    `{ mode: "fuzzy", entry, query, canonical, aliased, varietyNote }`
 *   - multiple: `{ mode: "multiple", reason, matches, total, page, pageCmd, quality, ingredient, query, canonical, aliased, varietyNote }`
 */
export function queryRecipes(rawQuery, ctx, { limit = 200 } = {}) {
  const parsed = parseRecipeQuery(rawQuery, ctx)
  if (!parsed) return null

  if (parsed.conflict) {
    return {
      mode: "conflict",
      message: parsed.conflict.message,
      qualities: parsed.conflict.qualities,
      query: parsed.raw
    }
  }

  const all = ctx.recipes || []

  // A. 无品质限定时，先做精确菜名命中
  if (!parsed.quality && parsed.ingredient) {
    const qk = norm(parsed.ingredient)
    const exact = all.find((r) => norm(r.name) === qk)
    if (exact) {
      return {
        mode: "exact",
        entry: exact,
        query: parsed.raw,
        canonical: parsed.canonical,
        aliased: parsed.aliased,
        varietyNote: parsed.varietyNote
      }
    }
  }

  // B. 仅品质反查（如 `p菜谱 金色材料`、`p菜谱 紫 2`、`p菜谱 高品质`）
  if (parsed.quality && !parsed.ingredient) {
    const matched = all.filter((r) => {
      const ings = r.ingredients || []
      if (!ings.length) return false
      if (parsed.quality === "normal") {
        return ings.every((slot) => slotMatchesQuality(slot.quality, "normal"))
      }
      return ings.some((slot) => slotMatchesQuality(slot.quality, parsed.quality))
    })
    if (!matched.length) return null
    if (matched.length === 1 && parsed.page === 1) {
      return {
        mode: "fuzzy",
        entry: matched[0],
        query: parsed.raw,
        canonical: parsed.canonical,
        aliased: parsed.aliased,
        varietyNote: parsed.varietyNote
      }
    }
    return {
      mode: "multiple",
      reason: "quality",
      quality: parsed.quality,
      ingredient: "",
      matches: matched.slice(0, limit),
      total: matched.length,
      page: parsed.page,
      pageCmd: `p菜谱 ${parsed.queryBody}`,
      query: parsed.raw,
      canonical: parsed.canonical,
      aliased: parsed.aliased,
      varietyNote: parsed.varietyNote
    }
  }

  // C. 食材（含分类树）+ 可选品质组合反查，无品质时也合并菜名包含命中
  const ancestors = getIngredientAncestors(parsed.ingredient, ctx)
  const descendants = getIngredientDescendants(parsed.ingredient, ctx)
  const qk = norm(parsed.ingredient)

  const byName = !parsed.quality
    ? all.filter((r) => norm(r.name).includes(qk))
    : []

  const byIngRanked = []
  for (const r of all) {
    const ings = r.ingredients || []
    let bestScore = Infinity
    for (const slot of ings) {
      if (parsed.quality && !slotMatchesQuality(slot.quality, parsed.quality)) continue
      const score = matchSlotToIngredient(slot, parsed.ingredient, ancestors, descendants, ctx)
      if (score < bestScore) bestScore = score
    }
    if (bestScore < Infinity) {
      byIngRanked.push({ recipe: r, score: bestScore })
    }
  }

  byIngRanked.sort((a, b) => a.score - b.score)

  const seen = new Set()
  const merged = []
  // 合并顺序：精确菜名包含（无品质限定时）与直接食材匹配优先，其次分类树扩展匹配
  const pushUnique = (r) => {
    const k = norm(r.name)
    if (!k || seen.has(k)) return
    seen.add(k)
    merged.push(r)
  }

  for (const r of byName) pushUnique(r)
  for (const item of byIngRanked) pushUnique(item.recipe)

  if (!merged.length) return null
  if (merged.length === 1 && parsed.page === 1) {
    return {
      mode: "fuzzy",
      entry: merged[0],
      query: parsed.raw,
      canonical: parsed.canonical,
      aliased: parsed.aliased,
      varietyNote: parsed.varietyNote
    }
  }

  const reason = parsed.quality
    ? "combo"
    : byName.length && byIngRanked.length
      ? "mixed"
      : byName.length
        ? "name"
        : "ingredient"

  return {
    mode: "multiple",
    reason,
    quality: parsed.quality,
    ingredient: parsed.ingredient,
    matches: merged.slice(0, limit),
    total: merged.length,
    page: parsed.page,
    pageCmd: `p菜谱 ${parsed.queryBody}`,
    query: parsed.raw,
    canonical: parsed.canonical,
    aliased: parsed.aliased,
    varietyNote: parsed.varietyNote
  }
}
