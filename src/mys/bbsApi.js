/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:36:10
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 20:07:03
 * @FilePath: /petit-plugin/src/mys/bbsApi.js
 * @Description: 免 Cookie 米游社星布谷地公开版区资讯接口（公告 / 资讯 / 热帖 / 攻略帖）
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { createTtlCache } from "../site/api.js"

const BBS_BASE = "https://bbs-api.miyoushe.com"
export const PETIT_GIDS = 10
export const FORUM_IDS = Object.freeze({
  official: 949,
  market: 950,
  friends: 951
})

const BBS_HEADERS = Object.freeze({
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Referer: "https://www.miyoushe.com/",
  "x-rpc-client_type": "4",
  Accept: "application/json"
})

const MIN_VALID_TS_SEC = Math.floor(Date.UTC(2020, 0, 1) / 1000)
const TTL_NEWS = 3 * 60 * 1000
const bbsCache = createTtlCache({ maxEntries: 32 })

export function clearBbsCache() {
  bbsCache.clear()
}

/**
 * 校验外部帖子时间戳（秒），过滤缺失、早于 2020-01-01 或超前当前时间过多的异常值，
 * 防止未来时间戳污染定时推送基准时间。
 */
export function parseValidTimestampSec(raw, { nowMs = Date.now(), maxFutureSec = 24 * 3600 } = {}) {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  const sec = n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)
  const maxSec = Math.floor(nowMs / 1000) + maxFutureSec
  if (sec < MIN_VALID_TS_SEC || sec > maxSec) return 0
  return sec
}

async function defaultFetchJson(url, { timeout = 12000 } = {}) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeout)
  try {
    const r = await fetch(url, { headers: BBS_HEADERS, signal: ac.signal })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = await r.json()
    if (j?.retcode !== 0) throw new Error(j?.message || `retcode=${j?.retcode}`)
    return j.data || {}
  } finally {
    clearTimeout(timer)
  }
}

function cleanSnippet(raw) {
  let s = String(raw || "").trim()
  if (!s) return ""
  if (s.startsWith("{") && s.includes("describe")) {
    try {
      const parsed = JSON.parse(s)
      s = String(parsed?.describe || parsed?.content || "")
    } catch {
      // ignore non-JSON content
    }
  }
  return s.replace(/\s+/g, " ").trim().slice(0, 90)
}

function normalizeForumItem(item, nowMs = Date.now()) {
  const p = item?.post || item
  const postId = String(p?.post_id || "").trim()
  if (!postId) return null
  const createdAt = parseValidTimestampSec(p?.created_at, { nowMs })
  const stat = item?.stat || {}
  const cover = p?.cover || (Array.isArray(p?.images) ? p.images[0] : "") || ""
  const author = String(item?.user?.nickname || "").trim()
  const isOfficial = author === "星布谷地" || author === "星谷米游姬" || Boolean(item?.official_type)
  return {
    postId,
    title: String(p?.subject || "").trim() || "未命名帖子",
    summary: cleanSnippet(p?.content),
    author,
    cover,
    label: isOfficial ? "官方" : "",
    isTop: false,
    isOfficial,
    createdAt,
    likes: Number(stat.like_num) || 0,
    replies: Number(stat.reply_num) || 0,
    views: Number(stat.view_num) || 0,
    url: `https://www.miyoushe.com/hyg/article/${postId}`
  }
}

function normalizeOfficialItem(item, nowMs = Date.now()) {
  const postId = String(item?.post_id || "").trim()
  if (!postId) return null
  const createdAt = parseValidTimestampSec(item?.date, { nowMs })
  return {
    postId,
    title: String(item?.title || "").trim() || "官方公告",
    summary: "",
    author: "星布谷地",
    cover: String(item?.image_url || "").trim(),
    label: String(item?.label || "公告").trim(),
    isTop: Boolean(item?.is_top),
    isOfficial: true,
    createdAt,
    likes: 0,
    replies: 0,
    views: 0,
    url: `https://www.miyoushe.com/hyg/article/${postId}`
  }
}

function mergePosts(lists) {
  const map = new Map()
  for (const list of lists) {
    for (const p of list || []) {
      if (!p?.postId) continue
      const prev = map.get(p.postId)
      if (!prev) {
        map.set(p.postId, p)
      } else {
        map.set(p.postId, {
          ...prev,
          ...p,
          title: prev.title || p.title,
          summary: prev.summary || p.summary,
          cover: prev.cover || p.cover,
          label: prev.label || p.label,
          isTop: prev.isTop || p.isTop,
          isOfficial: prev.isOfficial || p.isOfficial,
          createdAt: Math.max(prev.createdAt || 0, p.createdAt || 0),
          likes: Math.max(prev.likes || 0, p.likes || 0),
          replies: Math.max(prev.replies || 0, p.replies || 0),
          views: Math.max(prev.views || 0, p.views || 0)
        })
      }
    }
  }
  return [...map.values()]
}

async function fetchHomeNew(fetcher = defaultFetchJson) {
  return fetcher(`${BBS_BASE}/apihub/api/home/new?gids=${PETIT_GIDS}&parts=1,3,4`)
}

async function fetchForumList(forumId, params = {}, fetcher = defaultFetchJson) {
  const qs = new URLSearchParams({
    gids: String(PETIT_GIDS),
    forum_id: String(forumId),
    page_size: String(params.pageSize || 15)
  })
  if (params.sortType) qs.set("sort_type", String(params.sortType))
  if (params.isHot) qs.set("is_hot", "true")
  if (params.isGood) qs.set("is_good", "true")
  const data = await fetcher(`${BBS_BASE}/post/wapi/getForumPostList?${qs.toString()}`)
  return Array.isArray(data?.list) ? data.list : []
}

/** 公开官方资讯（首页置顶 + 官方版区最新） */
export async function fetchBbsNews({ limit = 10, fetcher = defaultFetchJson, nowMs = Date.now(), useCache = true } = {}) {
  const load = async () => {
    const [homeRes, forumRes] = await Promise.allSettled([
      fetchHomeNew(fetcher),
      fetchForumList(FORUM_IDS.official, { pageSize: 15, sortType: 1 }, fetcher)
    ])
    const official = homeRes.status === "fulfilled"
      ? (homeRes.value?.official?.data || []).map((x) => normalizeOfficialItem(x, nowMs)).filter(Boolean)
      : []
    const forum = forumRes.status === "fulfilled"
      ? forumRes.value.map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    if (!official.length && !forum.length && homeRes.status === "rejected" && forumRes.status === "rejected") {
      throw homeRes.reason || forumRes.reason
    }
    return mergePosts([official, forum])
      .sort((a, b) => Number(b.isTop) - Number(a.isTop) || b.createdAt - a.createdAt)
      .slice(0, limit)
  }
  return useCache && fetcher === defaultFetchJson ? bbsCache.getOrFetch(`news:${limit}`, TTL_NEWS, load) : load()
}

/** 官方公告（优先首页官方公告与官方号发帖） */
export async function fetchBbsNotices({ limit = 10, fetcher = defaultFetchJson, nowMs = Date.now(), useCache = true } = {}) {
  const load = async () => {
    const [homeRes, forumRes] = await Promise.allSettled([
      fetchHomeNew(fetcher),
      fetchForumList(FORUM_IDS.official, { pageSize: 15, sortType: 1 }, fetcher)
    ])
    const official = homeRes.status === "fulfilled"
      ? (homeRes.value?.official?.data || []).map((x) => normalizeOfficialItem(x, nowMs)).filter(Boolean)
      : []
    const forum = forumRes.status === "fulfilled"
      ? forumRes.value.map((x) => normalizeForumItem(x, nowMs)).filter((p) => p && p.isOfficial)
      : []
    if (!official.length && !forum.length && homeRes.status === "rejected" && forumRes.status === "rejected") {
      throw homeRes.reason || forumRes.reason
    }
    return mergePosts([official, forum])
      .sort((a, b) => Number(b.isTop) - Number(a.isTop) || b.createdAt - a.createdAt)
      .slice(0, limit)
  }
  return useCache && fetcher === defaultFetchJson ? bbsCache.getOrFetch(`notices:${limit}`, TTL_NEWS, load) : load()
}

/** 社区热帖（首页推荐 + 星空街市/官方热帖） */
export async function fetchBbsHot({ limit = 10, fetcher = defaultFetchJson, nowMs = Date.now(), useCache = true } = {}) {
  const load = async () => {
    const [homeRes, marketRes, officialRes] = await Promise.allSettled([
      fetchHomeNew(fetcher),
      fetchForumList(FORUM_IDS.market, { pageSize: 15, isHot: true }, fetcher),
      fetchForumList(FORUM_IDS.official, { pageSize: 10, isHot: true }, fetcher)
    ])
    const homePosts = homeRes.status === "fulfilled"
      ? (homeRes.value?.posts || []).map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    const market = marketRes.status === "fulfilled"
      ? marketRes.value.map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    const official = officialRes.status === "fulfilled"
      ? officialRes.value.map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    if (!homePosts.length && !market.length && !official.length && homeRes.status === "rejected") {
      throw homeRes.reason
    }
    return mergePosts([homePosts, market, official])
      .sort((a, b) => b.likes + b.replies * 2 - (a.likes + a.replies * 2) || b.createdAt - a.createdAt)
      .slice(0, limit)
  }
  return useCache && fetcher === defaultFetchJson ? bbsCache.getOrFetch(`hot:${limit}`, TTL_NEWS, load) : load()
}

/** 精品攻略帖（官方 + 星空街市精华帖） */
export async function fetchBbsGuides({ limit = 10, fetcher = defaultFetchJson, nowMs = Date.now(), useCache = true } = {}) {
  const load = async () => {
    const [offRes, mktRes] = await Promise.allSettled([
      fetchForumList(FORUM_IDS.official, { pageSize: 15, isGood: true }, fetcher),
      fetchForumList(FORUM_IDS.market, { pageSize: 15, isGood: true }, fetcher)
    ])
    const off = offRes.status === "fulfilled"
      ? offRes.value.map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    const mkt = mktRes.status === "fulfilled"
      ? mktRes.value.map((x) => normalizeForumItem(x, nowMs)).filter(Boolean)
      : []
    if (!off.length && !mkt.length && offRes.status === "rejected" && mktRes.status === "rejected") {
      throw offRes.reason || mktRes.reason
    }
    return mergePosts([off, mkt])
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
  }
  return useCache && fetcher === defaultFetchJson ? bbsCache.getOrFetch(`guides:${limit}`, TTL_NEWS, load) : load()
}

/** 清理米游社评论/正文里的 _(表情名) 占位符与多余空行 */
export function cleanBbsText(raw) {
  return String(raw || "")
    .replace(/_\([^)]+\)/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * 解析米游社 Quill Delta 格式的 structured_content 为有序图文块：
 *   `{ type: "text", text, bold?: boolean }` | `{ type: "image", url }`
 * 限制最多 maxBlocks 块 / maxImages 张配图，防止超长帖把截图撑爆。
 */
export function parseStructuredContent(rawStructured, fallbackContent = "", { maxImages = 6, maxChars = 2600 } = {}) {
  const blocks = []
  let charCount = 0
  let imgCount = 0
  let truncated = false

  const pushText = (str, bold = false) => {
    const cleaned = cleanBbsText(str)
    if (!cleaned) return
    for (const para of cleaned.split(/\n+/)) {
      const line = para.trim()
      if (!line) continue
      if (charCount + line.length > maxChars) {
        const remain = Math.max(0, maxChars - charCount)
        if (remain > 20) blocks.push({ type: "text", text: `${line.slice(0, remain)}…`, bold })
        truncated = true
        return
      }
      charCount += line.length
      blocks.push({ type: "text", text: line, bold })
    }
  }

  let ops = null
  if (typeof rawStructured === "string" && rawStructured.trim().startsWith("[")) {
    try {
      ops = JSON.parse(rawStructured)
    } catch {
      ops = null
    }
  } else if (Array.isArray(rawStructured)) {
    ops = rawStructured
  }

  if (Array.isArray(ops) && ops.length) {
    let buf = ""
    let bufBold = false
    const flush = () => {
      if (buf) {
        pushText(buf, bufBold)
        buf = ""
        bufBold = false
      }
    }
    for (const op of ops) {
      if (truncated) break
      const ins = op?.insert
      if (typeof ins === "string") {
        const isBold = Boolean(op?.attributes?.bold || op?.attributes?.header)
        if (buf && isBold !== bufBold && buf.endsWith("\n")) flush()
        if (!buf) bufBold = isBold
        buf += ins
        if (ins.includes("\n")) flush()
      } else if (ins && typeof ins === "object") {
        flush()
        const imgUrl = ins.image || ins.backup_text?.image
        if (typeof imgUrl === "string" && /^https?:\/\//i.test(imgUrl)) {
          if (imgCount < maxImages) {
            blocks.push({ type: "image", url: imgUrl })
            imgCount++
          } else {
            truncated = true
          }
        } else if (ins.link_card?.title) {
          pushText(`🔗 ${ins.link_card.title}`)
        }
      }
    }
    flush()
  } else if (fallbackContent) {
    pushText(cleanSnippet(fallbackContent))
  }

  return { blocks, truncated }
}

/**
 * 获取单篇帖子全文 + 热门评论（免 Cookie）
 */
export async function fetchBbsPostDetail(
  postId,
  { replyLimit = 5, fetcher = defaultFetchJson, nowMs = Date.now(), useCache = true } = {}
) {
  const pid = String(postId || "").trim()
  if (!/^\d{4,16}$/.test(pid)) throw new Error("帖子 ID 格式无效")

  const load = async () => {
    const [fullRes, replyRes] = await Promise.allSettled([
      fetcher(`${BBS_BASE}/post/wapi/getPostFull?gids=${PETIT_GIDS}&post_id=${pid}`),
      fetcher(`${BBS_BASE}/post/wapi/getPostReplies?gids=${PETIT_GIDS}&post_id=${pid}&is_hot=true&size=${replyLimit}`)
    ])
    if (fullRes.status === "rejected") throw fullRes.reason
    const wrap = fullRes.value?.post
    const p = wrap?.post
    if (!p?.post_id) throw new Error("未找到该帖子或帖子已删除")

    const { blocks, truncated } = parseStructuredContent(p.structured_content, p.content)
    const rawReplies = replyRes.status === "fulfilled" && Array.isArray(replyRes.value?.list) ? replyRes.value.list : []
    const replies = rawReplies
      .slice(0, replyLimit)
      .map((it) => {
        const text = cleanBbsText(it?.reply?.content || "")
        if (!text) return null
        return {
          author: String(it?.user?.nickname || "星友").trim(),
          content: text.slice(0, 220),
          likes: Number(it?.stat?.like_num) || 0,
          subCount: Number(it?.sub_reply_count) || 0,
          createdAt: parseValidTimestampSec(it?.reply?.created_at, { nowMs })
        }
      })
      .filter(Boolean)

    const stat = wrap?.stat || {}
    return {
      postId: String(p.post_id),
      title: String(p.subject || "").trim() || "未命名帖子",
      author: String(wrap?.user?.nickname || "星布谷地").trim(),
      createdAt: parseValidTimestampSec(p.created_at, { nowMs }),
      likes: Number(stat.like_num) || 0,
      replyCount: Number(stat.reply_num) || 0,
      views: Number(stat.view_num) || 0,
      blocks,
      truncated,
      replies,
      url: `https://www.miyoushe.com/hyg/article/${p.post_id}`
    }
  }

  return useCache && fetcher === defaultFetchJson
    ? bbsCache.getOrFetch(`post:${pid}:${replyLimit}`, TTL_NEWS, load)
    : load()
}
