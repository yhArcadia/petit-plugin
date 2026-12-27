/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-22 19:10:27
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:46:27
 * @FilePath: /petit-plugin/src/codex/store.js
 * @Description: 
 * 
 * 图鉴数据索引。本地只存文本，图标全部走云端直链。
 * 采用分层读取：优先读运行时同步目录 data/codex-sync/，缺失或损坏时自动回退内置快照 resources/codex/。
 *   catalog.json      物品（家具 / 服饰 / 发型等）
 *   creatures.json    生物
 *   recipes.json      菜谱
 *   neighbors.json    友邻
 *   flowers.json      花卉与杂交
 *   crops.json        作物
 *   island-maps.json  星屿地图
 *   ref_starsea.json  星海参考
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import fs from "node:fs"
import path from "node:path"
import { pluginRoot } from "../config/config.js"
import {
  mpReady,
  getMaapetitDir,
  mpRecipeList,
  mpRecipeToEntry,
  mpCreatureList,
  mpCreatureToEntry,
  mpCropList,
  mpCropToEntry,
  mpFlowerList,
  mpFlowerToEntry,
  mpNeighborList,
  mpNeighborToEntry
} from "../maapetit/store.js"
import { log } from "../utils/logger.js"
import { normalizeCodexKey as norm, resolveCodexAlias } from "./aliases.js"
import { buildRecipeContext, queryRecipes } from "./recipeQuery.js"
import { suggestCodexNames } from "./suggest.js"
export const CODEX_SEED_DIR = path.join(pluginRoot, "resources", "codex")
export const CODEX_SYNC_DIR = path.join(pluginRoot, "data", "codex-sync")

let seedDir = CODEX_SEED_DIR
let syncDir = CODEX_SYNC_DIR
const cache = new Map()

export function getCodexDirs() {
  return { seed: seedDir, sync: syncDir }
}

export function setCodexDirs({ seed = CODEX_SEED_DIR, sync = CODEX_SYNC_DIR } = {}) {
  seedDir = seed
  syncDir = sync
  reload()
}

export function readCodexJson(name, { sync = syncDir, seed = seedDir } = {}) {
  const file = `${name}.json`
  const syncPath = path.join(sync, file)
  if (fs.existsSync(syncPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(syncPath, "utf8"))
      if (parsed && typeof parsed === "object") return parsed
      log.w(`运行时图鉴数据 ${file} 内容无效，回退内置快照`)
    } catch (err) {
      log.w(`运行时图鉴数据 ${file} 读取失败，回退内置快照：${err.message}`)
    }
  }
  try {
    return JSON.parse(fs.readFileSync(path.join(seed, file), "utf8"))
  } catch (err) {
    log.e(`图鉴数据 ${file} 读取失败：${err.message}`)
    return null
  }
}

function load(name) {
  if (cache.has(name)) return cache.get(name)
  const data = readCodexJson(name, { sync: syncDir, seed: seedDir })
  cache.set(name, data)
  return data
}

/** 精确名 → 条目（懒构建） */
function indexOf(list, key = "name") {
  const map = new Map()
  for (const it of list || []) {
    const k = norm(it[key])
    if (k && !map.has(k)) map.set(k, it)
    for (const a of it.aliases || []) {
      const ka = norm(a)
      if (ka && !map.has(ka)) map.set(ka, it)
    }
  }
  return map
}

let catalogIndex = null
let catalogIcons = null
let creatureIndex = null
let recipeIndex = null
let neighborIndex = null
let flowerIndex = null
let cropIndex = null
let recipeQueryCtx = null
let indexMpSig = ""

function mpSignature() {
  return `${mpReady() ? "1" : "0"}:${getMaapetitDir()}`
}

function ensureMpFresh() {
  const sig = mpSignature()
  if (indexMpSig !== sig) {
    creatureIndex = recipeIndex = neighborIndex = flowerIndex = cropIndex = recipeQueryCtx = null
    indexMpSig = sig
  }
}

export function getRecipeContext() {
  ensureMpFresh()
  if (!recipeQueryCtx) {
    recipeQueryCtx = buildRecipeContext({
      recipes: allRecipes(),
      crops: crops(),
      creatures: creatures(),
      flowers: flowers()
    })
  }
  return recipeQueryCtx
}

function catalogIconMap() {
  if (catalogIcons) return catalogIcons
  const map = new Map()
  for (const item of catalogItems()) {
    const k = norm(item?.name)
    const img = item?.icon || item?.image
    if (k && img && !map.has(k)) map.set(k, img)
  }
  catalogIcons = map
  return map
}

function backfillIcon(entry, field = "icon") {
  if (!entry || entry.icon || entry.image || entry.avatar) return entry
  const img = catalogIconMap().get(norm(entry.name))
  return img ? { ...entry, [field]: img } : entry
}

function mergeWithMaapetit(ours, mpRawList, toEntry, iconField = "icon") {
  const seen = new Set()
  const addKeys = (it) => {
    const k = norm(it?.name)
    if (k) seen.add(k)
    for (const a of it?.aliases || []) {
      const ka = norm(a)
      if (ka) seen.add(ka)
    }
  }
  const base = (ours || []).map((it) => {
    addKeys(it)
    return backfillIcon(it, iconField)
  })
  const extra = []
  for (const raw of mpRawList || []) {
    const converted = toEntry(raw)
    if (!converted) continue
    const keys = [norm(converted.name), ...(converted.aliases || []).map((a) => norm(a))].filter(Boolean)
    if (!keys.length || keys.some((k) => seen.has(k))) continue
    for (const k of keys) seen.add(k)
    extra.push(backfillIcon(converted, iconField))
  }
  return extra.length ? [...base, ...extra] : base
}

export function catalogItems() {
  return load("catalog")?.items || []
}
export function creatures() {
  const ours = load("creatures")?.items || []
  return mergeWithMaapetit(ours, mpCreatureList(), mpCreatureToEntry, "icon")
}
export function recipes() {
  return (load("recipes")?.items || []).filter((r) => r && typeof r.name === "string" && r.name.trim())
}
/** 图鉴菜谱 + MaaPetit 补充菜谱（按归一化名去重，缺失图标从 catalog.json 按同名补齐） */
export function allRecipes() {
  return mergeWithMaapetit(recipes(), mpRecipeList(), mpRecipeToEntry, "image")
}
export function neighbors() {
  const ours = load("neighbors")?.items || []
  return mergeWithMaapetit(ours, mpNeighborList(), mpNeighborToEntry, "avatar")
}
export function flowers() {
  const ours = load("flowers")?.flowers || []
  return mergeWithMaapetit(ours, mpFlowerList(), mpFlowerToEntry, "icon")
}

const GRADE_ORDER = { C: 0, B: 1, A: 2, S: 3, 白色: 0, 蓝色: 1, 紫色: 2, 金色: 3 }

/** 按花系聚合花卉（用于 p花卉列表 总览与 p花色列表 分组展示） */
export function flowerFamilies() {
  const map = new Map()
  for (const f of flowers()) {
    const fam = String(f.family || "其他").trim()
    if (!map.has(fam)) map.set(fam, [])
    map.get(fam).push(f)
  }
  return [...map.entries()].map(([family, items]) => {
    const gradeSet = new Set()
    let area = ""
    let icon = ""
    let topGrade = ""
    for (const it of items) {
      const g = it.grade || it.quality || ""
      if (g) {
        gradeSet.add(g)
        if (!topGrade || (GRADE_ORDER[g] ?? -1) > (GRADE_ORDER[topGrade] ?? -1)) topGrade = g
      }
      if (!area && it.area) area = it.area
      if (!icon && it.icon) icon = it.icon
    }
    const grades = [...gradeSet].sort((a, b) => (GRADE_ORDER[a] ?? 9) - (GRADE_ORDER[b] ?? 9))
    return {
      name: family,
      family,
      count: items.length,
      grades,
      area,
      icon,
      quality: topGrade,
      items
    }
  })
}
export function crossbreed() {
  return load("flowers")?.crossbreed || []
}
/** 查某朵花的杂交路线：{ from: 由此配方产出, into: 作为亲本参与 } */
export function flowerCrossbreeds(name) {
  const q = norm(name)
  if (!q) return { from: [], into: [] }
  const from = []
  const into = []
  for (const c of crossbreed()) {
    if (norm(c.result) === q) from.push(c)
    if (norm(c.parent1) === q || norm(c.parent2) === q) into.push(c)
  }
  return { from, into }
}

/** 查某个花系的全部杂交配方 */
export function familyCrossbreeds(familyName) {
  const q = norm(familyName)
  if (!q) return []
  return crossbreed().filter((c) => norm(c.family) === q)
}
export function crops() {
  const ours = (load("crops")?.crops || []).map((c) => ({
    ...c,
    name: c.name || c.kind,
    icon: c.icon || c.varieties?.find((v) => v.variant === "普通")?.icon || c.varieties?.[0]?.icon || ""
  }))
  return mergeWithMaapetit(ours, mpCropList(), mpCropToEntry, "icon")
}
export function islandRegions() {
  return load("island-maps")?.regions || []
}
export function starsea() {
  return load("ref_starsea") || {}
}

/** 图鉴总量统计 */
export function codexStats() {
  const cat = load("catalog")
  return {
    catalog: cat?.count || catalogItems().length,
    creatures: load("creatures")?.count || creatures().length,
    recipes: load("recipes")?.count || recipes().length,
    neighbors: load("neighbors")?.count || neighbors().length,
    flowers: load("flowers")?.flowerCount || flowers().length,
    crops: load("crops")?.varietyCount || crops().length,
    categories: (cat?.categories || []).map((c) => ({ name: c.name, count: c.count }))
  }
}

function getIndex(type) {
  ensureMpFresh()
  if (type === "creature") return (creatureIndex ||= indexOf(creatures()))
  if (type === "recipe") return (recipeIndex ||= indexOf(allRecipes()))
  if (type === "flower") return (flowerIndex ||= indexOf(flowers()))
  if (type === "crop") return (cropIndex ||= indexOf(crops()))
  if (type === "neighbor") return (neighborIndex ||= indexOf(neighbors()))
  return (catalogIndex ||= indexOf(catalogItems()))
}

function listForType(type, { categories } = {}) {
  if (type === "creature") return creatures()
  if (type === "recipe") return allRecipes()
  if (type === "flower") return flowers()
  if (type === "crop") return crops()
  if (type === "neighbor") return neighbors()
  const items = catalogItems()
  if (Array.isArray(categories) && categories.length) {
    return items.filter((c) => categories.includes(c.category))
  }
  return items
}

function entryKeys(it) {
  const keys = []
  const main = norm(it?.name)
  if (main) keys.push(main)
  for (const a of it?.aliases || []) {
    const ka = norm(a)
    if (ka && !keys.includes(ka)) keys.push(ka)
  }
  return keys
}

/** 排序候选：跨图鉴时专门表优先于通用 catalog，同层级前缀命中优先、短名优先 */
function sortCandidatePairs(pairs, q, multiType = false) {
  return [...pairs].sort((a, b) => {
    if (multiType) {
      const ca = a.type === "catalog" ? 1 : 0
      const cb = b.type === "catalog" ? 1 : 0
      if (ca !== cb) return ca - cb
    }
    const ka = norm(a.entry?.name)
    const kb = norm(b.entry?.name)
    const pa = ka.startsWith(q) ? 0 : 1
    const pb = kb.startsWith(q) ? 0 : 1
    if (pa !== pb) return pa - pb
    if (ka.length !== kb.length) return ka.length - kb.length
    return 0
  })
}

function lookupInGroups(groups, rawQuery, { limit = 24, multiType = false } = {}) {
  const { raw, canonical, aliased } = resolveCodexAlias(rawQuery)
  const q = norm(canonical)
  if (!q) return null

  // 1) 精确匹配（按组优先级命中即返回）
  for (const [type, list] of groups) {
    for (const it of list) {
      if (entryKeys(it).includes(q)) {
        return { mode: "exact", type, entry: it, query: raw, canonical, aliased }
      }
    }
  }

  // 2) 目标名 / 别名 / 花系包含查询词（跨表按归一化名去重，专门表优先于 catalog）
  const seen = new Set()
  const contains = []
  for (const [type, list] of groups) {
    for (const it of list) {
      const mainKey = norm(it?.name)
      if (!mainKey) continue
      const keys = entryKeys(it)
      const hitByName = keys.some((k) => k.includes(q))
      const hitByFamily = type === "flower" && norm(it?.family) === q
      if (!hitByName && !hitByFamily) continue
      const dedupeKey = multiType ? mainKey : `${type}:${mainKey}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      contains.push({ type, entry: it })
    }
  }
  if (contains.length === 1) {
    return { mode: "fuzzy", type: contains[0].type, entry: contains[0].entry, query: raw, canonical, aliased }
  }
  if (contains.length > 1) {
    const sorted = sortCandidatePairs(contains, q, multiType)
    return {
      mode: "multiple",
      type: multiType ? "mixed" : groups[0][0],
      matches: sorted.slice(0, limit).map((x) => (multiType ? x : x.entry)),
      total: sorted.length,
      query: raw,
      canonical,
      aliased
    }
  }

  // 3) 查询词包含目标名（取匹配目标名最长的；唯一最长返回详情，并列多条返回候选）
  const revSeen = new Set()
  const rev = []
  for (const [type, list] of groups) {
    for (const it of list) {
      const mainKey = norm(it?.name)
      if (!mainKey) continue
      let bestLen = 0
      for (const k of entryKeys(it)) {
        if (k && q.includes(k) && k.length > bestLen) bestLen = k.length
      }
      if (!bestLen) continue
      const dedupeKey = multiType ? mainKey : `${type}:${mainKey}`
      if (revSeen.has(dedupeKey)) continue
      revSeen.add(dedupeKey)
      rev.push({ type, entry: it, len: bestLen })
    }
  }
  if (rev.length) {
    rev.sort((a, b) => b.len - a.len)
    const maxLen = rev[0].len
    const top = rev.filter((x) => x.len === maxLen)
    if (top.length === 1) {
      return { mode: "fuzzy", type: top[0].type, entry: top[0].entry, query: raw, canonical, aliased }
    }
    return {
      mode: "multiple",
      type: multiType ? "mixed" : groups[0][0],
      matches: top.slice(0, limit).map((x) => (multiType ? { type: x.type, entry: x.entry } : x.entry)),
      total: top.length,
      query: raw,
      canonical,
      aliased
    }
  }

  return null
}

/**
 * 按指定类型结构化查找：
 *   - 精确同名 → mode: "exact"
 *   - 模糊唯一命中 → mode: "fuzzy"
 *   - 模糊多条命中 → mode: "multiple"（matches 为条目数组）
 */
export function lookupByType(type, query, { categories, limit = 24 } = {}) {
  return lookupInGroups([[type, listForType(type, { categories })]], query, { limit, multiType: false })
}

/**
 * 跨图鉴结构化查找（专门图鉴优先于通用 catalog）：
 *   - 精确同名 → mode: "exact"
 *   - 模糊唯一命中 → mode: "fuzzy"
 *   - 模糊多条命中 → mode: "multiple", type: "mixed"（matches 为 { type, entry }[]）
 */
export function lookupAny(query, { limit = 24 } = {}) {
  const groups = [
    ["creature", creatures()],
    ["recipe", allRecipes()],
    ["flower", flowers()],
    ["crop", crops()],
    ["neighbor", neighbors()],
    ["catalog", catalogItems()]
  ]
  return lookupInGroups(groups, query, { limit, multiType: true })
}

/**
 * 菜谱查找：精确菜名 > 菜名包含 + 食材双向分类树 + 品质组合反查与分页
 *   - conflict → `{ mode: "conflict", message, qualities }`
 *   - exact / fuzzy → `{ mode, entry, ... }`
 *   - multiple → `{ mode: "multiple", reason, matches, total, page, pageCmd, ... }`
 */
export function lookupRecipes(query, { limit = 200 } = {}) {
  return queryRecipes(query, getRecipeContext(), { limit })
}

function matchInGroups(groups, q) {
  // 1) 精确匹配
  for (const [type, map] of groups) {
    const hit = map.get(q)
    if (hit) return { type, entry: hit }
  }
  // 2) 目标名包含查询词
  for (const [type, map] of groups) {
    for (const [k, v] of map) {
      if (k.includes(q)) return { type, entry: v, fuzzy: true }
    }
  }
  // 3) 查询词包含目标名
  for (const [type, map] of groups) {
    for (const [k, v] of map) {
      if (q.includes(k)) return { type, entry: v, fuzzy: true }
    }
  }
  return null
}

/** 按指定类型查找；catalog 支持 categories 过滤 */
export function findByType(type, query, { categories } = {}) {
  const { canonical } = resolveCodexAlias(query)
  const q = norm(canonical)
  if (!q) return null
  const map =
    type === "catalog" && Array.isArray(categories) && categories.length
      ? indexOf(catalogItems().filter((c) => categories.includes(c.category)))
      : getIndex(type)
  return matchInGroups([[type, map]], q)
}

function entryQuality(it) {
  return it?.quality || it?.grade || ""
}

function attachSuggestionQuality(names, candidates) {
  const qMap = new Map()
  for (const c of candidates) {
    const k = norm(c?.name)
    if (k && !qMap.has(k)) qMap.set(k, c.quality || "")
  }
  return names.map((name) => ({ name, quality: qMap.get(norm(name)) || "" }))
}

/** 按指定类型给出错别字「你可能想找」建议（仅在未命中时调用） */
export function suggestByType(type, query, { categories, limit = 5, withQuality = false } = {}) {
  const list = listForType(type, { categories })
  const candidates = list.map((it) => ({ name: it.name, quality: entryQuality(it) }))
  const names = suggestCodexNames(query, candidates, { limit })
  return withQuality ? attachSuggestionQuality(names, candidates) : names
}

/** 跨图鉴给出错别字「你可能想找」建议（专门图鉴优先于通用 catalog） */
export function suggestAny(query, { limit = 5, withQuality = false } = {}) {
  const candidates = [
    ...creatures().map((x) => ({ name: x.name, priority: 0, quality: entryQuality(x) })),
    ...allRecipes().map((x) => ({ name: x.name, priority: 0, quality: entryQuality(x) })),
    ...flowers().map((x) => ({ name: x.name, priority: 0, quality: entryQuality(x) })),
    ...crops().map((x) => ({ name: x.name, priority: 0, quality: entryQuality(x) })),
    ...neighbors().map((x) => ({ name: x.name, priority: 0, quality: "" })),
    ...catalogItems().map((x) => ({ name: x.name, priority: 1, quality: entryQuality(x) }))
  ]
  const names = suggestCodexNames(query, candidates, { limit })
  return withQuality ? attachSuggestionQuality(names, candidates) : names
}

/** 菜谱未命中时的错别字建议（覆盖菜名与常见食材名） */
export function suggestRecipes(query, { limit = 5, withQuality = false } = {}) {
  const candidates = [
    ...allRecipes().map((x) => ({ name: x.name, priority: 0, quality: entryQuality(x) })),
    ...crops().map((x) => ({ name: x.name, priority: 1, quality: entryQuality(x) }))
  ]
  const names = suggestCodexNames(query, candidates, { limit })
  return withQuality ? attachSuggestionQuality(names, candidates) : names
}

/** 星屿未命中时的错别字建议 */
export function suggestIsland(query, { limit = 5 } = {}) {
  const names = islandRegions().flatMap((r) => (r.islands || []).map((i) => i.name))
  return suggestCodexNames(query, names, { limit })
}

/** 按名称在多个图鉴里找（专门图鉴优先于通用 catalog） */
export function findAny(query) {
  const { canonical } = resolveCodexAlias(query)
  const q = norm(canonical)
  if (!q) return null

  const groups = [
    ["creature", getIndex("creature")],
    ["recipe", getIndex("recipe")],
    ["flower", getIndex("flower")],
    ["crop", getIndex("crop")],
    ["neighbor", getIndex("neighbor")],
    ["catalog", getIndex("catalog")]
  ]
  return matchInGroups(groups, q)
}

/** 某类图鉴里模糊搜索多个结果 */
export function searchIn(type, query, limit = 10) {
  const q = norm(query)
  const list =
    type === "catalog" ? catalogItems()
    : type === "creature" ? creatures()
    : type === "recipe" ? allRecipes()
    : type === "neighbor" ? neighbors()
    : type === "flower" ? flowers()
    : crops()
  if (!q) return list.slice(0, limit)
  const out = []
  for (const it of list) {
    const k = norm(it.name)
    if (k === q) return [it]
    if (k.includes(q)) out.push(it)
    if (out.length >= limit) break
  }
  return out
}

/** 列表指令：按分类过滤 */
export function listBy(type, filter = "") {
  const f = String(filter || "")
  if (type === "creature") {
    const all = creatures()
    if (!f) return all
    return all.filter((c) => String(c.subcategory || "").includes(f) || String(c.creatureType || "").includes(f))
  }
  if (type === "catalog") {
    const all = catalogItems()
    if (!f) return all
    return all.filter((c) => String(c.category || "").includes(f))
  }
  if (type === "recipe") return allRecipes()
  if (type === "neighbor") return neighbors()
  if (type === "flower") return flowers()
  if (type === "crop") return crops()
  return []
}

/** 按名称结构化查找星屿（精确 > 唯一包含 > 多条候选） */
export function lookupIsland(query) {
  const { raw, canonical, aliased } = resolveCodexAlias(query)
  const q = norm(canonical)
  if (!q) return null
  const regions = islandRegions()
  for (const r of regions) {
    for (const i of r.islands || []) {
      if (norm(i.name) === q) return { mode: "exact", region: r, island: i, query: raw, canonical, aliased }
    }
  }
  const seen = new Set()
  const contains = []
  for (const r of regions) {
    for (const i of r.islands || []) {
      const k = norm(i.name)
      if (!k || !k.includes(q) || seen.has(k)) continue
      seen.add(k)
      contains.push({ region: r, island: i })
    }
  }
  if (contains.length === 1) {
    return { mode: "fuzzy", region: contains[0].region, island: contains[0].island, query: raw, canonical, aliased }
  }
  if (contains.length > 1) {
    return { mode: "multiple", matches: contains, total: contains.length, query: raw, canonical, aliased }
  }
  for (const r of regions) {
    for (const i of r.islands || []) {
      const k = norm(i.name)
      if (k && q.includes(k)) return { mode: "fuzzy", region: r, island: i, query: raw, canonical, aliased }
    }
  }
  return null
}

/** 按名称查找星屿（精确匹配优先，其次包含匹配） */
export function findIsland(query) {
  const res = lookupIsland(query)
  if (!res) return null
  if (res.mode === "multiple") {
    return { region: res.matches[0].region, island: res.matches[0].island, fuzzy: true }
  }
  return res.mode === "exact"
    ? { region: res.region, island: res.island }
    : { region: res.region, island: res.island, fuzzy: true }
}

/** 按特产/产出/树木/花卉反查星屿 */
export function findIslandsBySpecialty(query) {
  const { canonical } = resolveCodexAlias(query)
  const q = norm(canonical)
  if (!q) return []
  const hits = []
  for (const r of islandRegions()) {
    for (const i of r.islands || []) {
      const blob = [i.specialty, i.produce, i.trees, i.flowers].filter(Boolean).join(" ")
      if (norm(blob).includes(q)) {
        hits.push({
          region: r.name || r.id,
          name: i.name,
          specialty: i.specialty || "",
          trees: i.trees || "",
          flowers: i.flowers || ""
        })
      }
    }
  }
  return hits
}

export function reload() {
  cache.clear()
  catalogIndex = catalogIcons = creatureIndex = recipeIndex = neighborIndex = flowerIndex = cropIndex = recipeQueryCtx = null
  indexMpSig = ""
}

/**
 * 兑换码：合并两个实时数据源，按 code 去重
 *   1. xinggu 实时接口
 *   2. holyfox 兑换码库
 */
export function allCodes() {
  const map = new Map()
  const add = (list, source, pick) => {
    for (const raw of list || []) {
      const c = pick(raw)
      const k = String(c?.code || "").toUpperCase()
      if (!k || map.has(k)) continue
      map.set(k, { ...c, code: c.code, source })
    }
  }

  add(load("codes")?.items, "实时接口", (c) => ({
    code: c.code,
    reward: c.reward || "",
    scope: c.scope || "",
    expires: String(c.expires || "").slice(0, 10),
    note: c.note || ""
  }))

  add(load("codes-holyfox")?.items, "holyfox", (c) => ({
    code: c.code,
    reward: c.reward || "",
    scope: c.scope || "",
    expires: String(c.expires || "").slice(0, 10),
    note: c.note || ""
  }))


  return [...map.values()]
}

/** 兑换说明 */
export function codeInstructions() {
  return load("codes")?.instructions || ""
}