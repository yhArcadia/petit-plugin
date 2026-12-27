/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-26 02:13:53
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:09:16
 * @FilePath: /petit-plugin/src/site/api.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import { log } from "../utils/logger.js"

/**
 * 星谷社区站点接口
 * 菜价、商店、排行、活动等玩家共建数据。
 * 全部为只读请求，不提交任何用户数据。
 * 内置短 TTL 内存缓存、并发去重（inflight）与 Stale-on-Error 旧数据兜底。
 */
const BASE = "https://xbgd.sanha2333.cn/api"
const UA = "petit-plugin/1.0 (yunzai; read-only)"

const TTL_SHORT = 90 * 1000       // 菜价 / 商店 / 寄售 / 求购：90 秒
const TTL_MEDIUM = 5 * 60 * 1000  // 排行 / 活动 / 栖地 / 组队等：5 分钟
const STALE_MAX = 2 * 3600 * 1000 // 上游异常时最多容忍回退 2 小时内的旧数据

/**
 * 轻量内存 TTL 缓存：
 *  - 命中未过期数据直接返回
 *  - 同 key 并发请求共享同一个 inflight Promise
 *  - 上游失败时若存在 staleMaxMs 内的旧缓存，则回退旧数据并打 warn 日志
 */
export function createTtlCache({ maxEntries = 64, staleMaxMs = STALE_MAX, now = () => Date.now() } = {}) {
  const store = new Map()
  const inflight = new Map()

  async function getOrFetch(key, ttlMs, loader) {
    const t = now()
    const cached = store.get(key)
    if (cached && t - cached.at < ttlMs) {
      return cached.value
    }

    if (inflight.has(key)) {
      return inflight.get(key)
    }

    const p = (async () => {
      try {
        const value = await loader()
        if (store.size >= maxEntries && !store.has(key)) {
          store.delete(store.keys().next().value)
        }
        store.set(key, { value, at: now() })
        return value
      } catch (err) {
        const stale = store.get(key)
        if (stale && now() - stale.at <= staleMaxMs) {
          log.w(`社区接口异常(${key})，回退缓存旧数据：${err?.message || err}`)
          return stale.value
        }
        throw err
      } finally {
        inflight.delete(key)
      }
    })()

    inflight.set(key, p)
    return p
  }

  return {
    getOrFetch,
    clear: () => {
      store.clear()
      inflight.clear()
    },
    size: () => store.size
  }
}

const apiCache = createTtlCache()

export function clearSiteApiCache() {
  apiCache.clear()
}

async function getJSON(path, { timeout = 15000, retries = 1 } = {}) {
  for (let i = 0; i <= retries; i++) {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeout)
    try {
      const r = await fetch(`${BASE}${path}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ac.signal
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const j = await r.json()
      return j?.data ?? j
    } catch (err) {
      if (i === retries) throw err
      await new Promise((res) => setTimeout(res, 800))
    } finally {
      clearTimeout(timer)
    }
  }
}

const listOf = (data) => (Array.isArray(data) ? data : data?.items || data?.tickets || [])

/**
 * 通用分页拉取器：
 *  - 优先识别游标分页（hasMore + nextCursor），内置 seenCursors 防服务端异常死循环
 *  - 未返回游标时自动回退页码分页（pagination.totalPages）
 */
export async function fetchPaginated(
  basePath,
  { limit = 100, maxPages = 5, fetcher = getJSON, delayMs = 200 } = {}
) {
  const sep = basePath.includes("?") ? "&" : "?"
  const out = []
  const seenCursors = new Set()
  let cursor = ""

  for (let page = 1; page <= maxPages; page++) {
    const query = cursor
      ? `${basePath}${sep}limit=${limit}&cursor=${encodeURIComponent(cursor)}`
      : `${basePath}${sep}limit=${limit}&page=${page}`
    const d = await fetcher(query)
    const items = listOf(d)
    out.push(...items)
    if (!items.length) break

    const hasCursorMode =
      d && typeof d === "object" && ("nextCursor" in d || "hasMore" in d)
    if (hasCursorMode) {
      const next = d.nextCursor ? String(d.nextCursor) : ""
      if (!d.hasMore || !next || seenCursors.has(next)) break
      seenCursors.add(next)
      cursor = next
    } else {
      const totalPages = Number(d?.pagination?.totalPages || 1)
      if (page >= totalPages) break
    }

    if (page < maxPages && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs))
    }
  }
  return out
}

/** 今日菜价（游标/页码自动翻页拉全量） */
export async function vegetablePrices(limit = 100, maxPages = 6) {
  return apiCache.getOrFetch(`veg:${limit}:${maxPages}`, TTL_SHORT, () =>
    fetchPaginated("/tickets?type=vegetable_price", { limit, maxPages })
  )
}

/** 商店商品（支持小栖地筛选 habitat=1 与游标翻页） */
export async function shopItems(limit = 100, { habitat = false, maxPages = 3 } = {}) {
  const path = habitat ? "/shop/shop/items?habitat=1" : "/shop/shop/items"
  const key = `shop:${habitat ? "hab" : "all"}:${limit}:${maxPages}`
  return apiCache.getOrFetch(key, TTL_SHORT, () =>
    fetchPaginated(path, { limit, maxPages })
  )
}

/** 特色花卉种子 */
export async function featuredFlowers(limit = 100, maxPages = 3) {
  return apiCache.getOrFetch(`flowers:${limit}:${maxPages}`, TTL_MEDIUM, () =>
    fetchPaginated("/featured-flowers", { limit, maxPages })
  )
}

/** 寄售 */
export async function consignmentItems(limit = 100) {
  return apiCache.getOrFetch(`consign:${limit}`, TTL_SHORT, async () => {
    const d = await getJSON(`/shop/consignment/items?limit=${limit}`)
    return listOf(d)
  })
}

/** 求购 */
export async function wantedItems(limit = 100) {
  return apiCache.getOrFetch(`wanted:${limit}`, TTL_SHORT, async () => {
    const d = await getJSON(`/shop/wanted/items?limit=${limit}`)
    return listOf(d)
  })
}

/** 巨物排行 */
export async function rankings(limit = 5) {
  return apiCache.getOrFetch(`rank:${limit}`, TTL_MEDIUM, async () => {
    const d = await getJSON(`/rankings/top?limit=${limit}`)
    return d?.groups || []
  })
}

/** 社区活动 */
export async function activities(limit = 50) {
  return apiCache.getOrFetch(`act:${limit}`, TTL_MEDIUM, async () => {
    const d = await getJSON(`/activities?limit=${limit}`)
    return listOf(d)
  })
}

/** 小栖地需求 */
export async function habitats() {
  return apiCache.getOrFetch("habitats", TTL_MEDIUM, () => getJSON("/habitats"))
}

/** 邀请码 */
export async function invites() {
  return apiCache.getOrFetch("invites", TTL_MEDIUM, async () => {
    const d = await getJSON("/invites")
    return listOf(d)
  })
}

/** 联机组队 */
export async function teamUp(limit = 60) {
  return apiCache.getOrFetch(`team:${limit}`, TTL_MEDIUM, async () => {
    const d = await getJSON(`/team-up?limit=${limit}`)
    return listOf(d)
  })
}

/** 星球分享 / 谷地工坊 */
export async function planetShare(limit = 60, maxPages = 2) {
  return apiCache.getOrFetch(`share:${limit}:${maxPages}`, TTL_MEDIUM, () =>
    fetchPaginated("/planet-share", { limit, maxPages })
  )
}

/** 站点相对路径补全为绝对地址 */
export function siteUrl(p) {
  if (!p) return ""
  if (/^https?:\/\//i.test(p)) return p
  return BASE.replace(/\/api$/, "") + p
}
