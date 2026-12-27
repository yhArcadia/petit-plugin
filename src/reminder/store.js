/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:36:59
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 19:44:29
 * @FilePath: /petit-plugin/src/reminder/store.js
 * @Description: 群定时提醒订阅存储与防重状态机（默认全群关闭、防损坏覆写、按时间窗淘汰、内存 pending 补写）
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import fs from "node:fs"
import path from "node:path"
import { pluginRoot } from "../config/config.js"
import { log } from "../utils/logger.js"

export const REMINDER_FILE = path.join(pluginRoot, "data", "reminders.json")

export const REMINDER_TYPES = Object.freeze(["notice", "price", "activity"])
export const REMINDER_LABELS = Object.freeze({
  notice: "官方公告",
  price: "菜价刷新前提醒",
  activity: "社区活动提醒"
})

/** 推送去重键业务保留时长（毫秒）：资讯 30 天，菜价/活动 7 天 */
export const DEDUPE_TTL_MS = Object.freeze({
  notice: 30 * 24 * 3600 * 1000,
  price: 7 * 24 * 3600 * 1000,
  activity: 7 * 24 * 3600 * 1000
})

let storeFile = REMINDER_FILE
/** 发送成功但落盘失败时的内存去重缓冲（下次周期防重并自动补写） */
const pendingSent = new Map()

export function getReminderFile() {
  return storeFile
}

export function setReminderFile(filePath = REMINDER_FILE) {
  storeFile = filePath || REMINDER_FILE
  pendingSent.clear()
}

function defaultState() {
  return {
    version: 1,
    groups: {},
    sent: { notice: {}, price: {}, activity: {} },
    watermarks: { noticeAt: 0 }
  }
}

/**
 * 严格区分「文件不存在（初始化默认态）」与「I/O / JSON 损坏（返回 error 并拒绝覆写）」
 */
export function loadReminderState(filePath = storeFile) {
  if (!fs.existsSync(filePath)) {
    return { ok: true, state: defaultState(), missing: true }
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8")
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: new Error("reminders.json 结构无效") }
    }
    const state = {
      version: 1,
      groups: parsed.groups && typeof parsed.groups === "object" ? parsed.groups : {},
      sent: {
        notice: parsed.sent?.notice && typeof parsed.sent.notice === "object" ? parsed.sent.notice : {},
        price: parsed.sent?.price && typeof parsed.sent.price === "object" ? parsed.sent.price : {},
        activity: parsed.sent?.activity && typeof parsed.sent.activity === "object" ? parsed.sent.activity : {}
      },
      watermarks: {
        noticeAt: Number(parsed.watermarks?.noticeAt) || 0
      }
    }
    return { ok: true, state, missing: false }
  } catch (err) {
    log.e(`读取定时提醒状态文件失败（拒绝覆写原文件）：${err?.message || err}`)
    return { ok: false, error: err }
  }
}

/** 按业务时间窗淘汰过期去重键，并将内存 pending 合并入状态 */
export function pruneSentMap(state, nowMs = Date.now()) {
  for (const type of REMINDER_TYPES) {
    const ttl = DEDUPE_TTL_MS[type] || 7 * 24 * 3600 * 1000
    const bucket = state.sent[type] || (state.sent[type] = {})
    for (const [k, ts] of Object.entries(bucket)) {
      if (!Number.isFinite(Number(ts)) || nowMs - Number(ts) > ttl) {
        delete bucket[k]
      }
    }
  }
  for (const [compoundKey, { type, key, ts }] of pendingSent) {
    const ttl = DEDUPE_TTL_MS[type] || 7 * 24 * 3600 * 1000
    if (nowMs - ts > ttl) {
      pendingSent.delete(compoundKey)
      continue
    }
    state.sent[type] ||= {}
    state.sent[type][key] = ts
  }
}

/** 原子落盘（写 .tmp 再 rename）；失败时返回 false，不抛出吞掉主流程 */
export function saveReminderState(state, filePath = storeFile, nowMs = Date.now()) {
  try {
    pruneSentMap(state, nowMs)
    const dir = path.dirname(filePath)
    fs.mkdirSync(dir, { recursive: true })
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8")
    fs.renameSync(tmp, filePath)
    pendingSent.clear()
    return true
  } catch (err) {
    log.w(`保存定时提醒状态失败（已保留内存去重缓冲）：${err?.message || err}`)
    return false
  }
}

/** 读取某群开关配置（默认全关） */
export function getGroupReminders(groupId, filePath = storeFile) {
  const gid = String(groupId || "").trim()
  const loaded = loadReminderState(filePath)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const g = loaded.state.groups[gid] || {}
  return {
    ok: true,
    config: {
      notice: Boolean(g.notice),
      price: Boolean(g.price),
      activity: Boolean(g.activity)
    }
  }
}

/** 切换某群一个或多个提醒项开关 */
export function setGroupReminders(groupId, types, enabled, filePath = storeFile) {
  const gid = String(groupId || "").trim()
  if (!gid) return { ok: false, error: new Error("缺少群号") }
  const loaded = loadReminderState(filePath)
  if (!loaded.ok) return { ok: false, error: loaded.error }

  const state = loaded.state
  const cur = {
    notice: Boolean(state.groups[gid]?.notice),
    price: Boolean(state.groups[gid]?.price),
    activity: Boolean(state.groups[gid]?.activity)
  }
  for (const t of types) {
    if (REMINDER_TYPES.includes(t)) cur[t] = Boolean(enabled)
  }
  if (!cur.notice && !cur.price && !cur.activity) {
    delete state.groups[gid]
  } else {
    state.groups[gid] = cur
  }
  const saved = saveReminderState(state, filePath)
  return { ok: saved, config: cur, error: saved ? null : new Error("写入失败") }
}

/** 列出启用了某类提醒的全部群号 */
export function subscribedGroups(type, filePath = storeFile) {
  const loaded = loadReminderState(filePath)
  if (!loaded.ok) return []
  return Object.entries(loaded.state.groups)
    .filter(([, cfg]) => Boolean(cfg?.[type]))
    .map(([gid]) => gid)
}

/** 检查去重键是否已推送（同时检查持久化状态与内存 pending） */
export function isAlreadySent(state, type, key, nowMs = Date.now()) {
  const ttl = DEDUPE_TTL_MS[type] || 7 * 24 * 3600 * 1000
  const pending = pendingSent.get(`${type}:${key}`)
  if (pending && nowMs - pending.ts <= ttl) return true
  const ts = state?.sent?.[type]?.[key]
  return Boolean(ts && nowMs - Number(ts) <= ttl)
}

/** 标记去重键已推送（先写内存 pending 兜底，再由调用方 saveReminderState 落盘） */
export function markSent(state, type, key, nowMs = Date.now()) {
  state.sent[type] ||= {}
  state.sent[type][key] = nowMs
  pendingSent.set(`${type}:${key}`, { type, key, ts: nowMs })
}

/** 解析用户输入的提醒类型词 */
export function parseReminderTarget(raw) {
  const s = String(raw || "").trim()
  if (!s || s === "全部" || s === "所有" || s === "all") return [...REMINDER_TYPES]
  const out = new Set()
  if (/公告|资讯|官方|notice/i.test(s)) out.add("notice")
  if (/菜价|刷新|市集|price/i.test(s)) out.add("price")
  if (/活动|截止|activity/i.test(s)) out.add("activity")
  return [...out]
}

/**
 * 筛选值得推送的新公告（校验合法时间窗口 [2020-01-01, now + 5m]，防止异常未来时间戳投毒基准线）
 */
export function selectNewNotices(posts, state, { nowMs = Date.now() } = {}) {
  const maxWatermarkSec = Math.floor(nowMs / 1000) + 300
  const minValidSec = Math.floor(Date.UTC(2020, 0, 1) / 1000)
  const prevWatermark = Number(state.watermarks?.noticeAt) || 0

  const validPosts = (posts || []).filter((p) => p?.postId)
  // 首次运行（无基准时间）时静默建立基线，避免瞬间刷屏旧公告
  if (!prevWatermark) {
    let maxValid = 0
    for (const p of validPosts) {
      markSent(state, "notice", p.postId, nowMs)
      const ts = Number(p.createdAt) || 0
      if (ts >= minValidSec && ts <= maxWatermarkSec && ts > maxValid) maxValid = ts
    }
    state.watermarks.noticeAt = maxValid || Math.floor(nowMs / 1000)
    return { fresh: [], seeded: true }
  }

  const fresh = []
  let nextWatermark = prevWatermark
  for (const p of validPosts) {
    if (isAlreadySent(state, "notice", p.postId, nowMs)) continue
    const ts = Number(p.createdAt) || 0
    const isValidTs = ts >= minValidSec && ts <= maxWatermarkSec
    if (isValidTs && ts <= prevWatermark) continue
    fresh.push(p)
    if (isValidTs && ts > nextWatermark) nextWatermark = ts
  }
  state.watermarks.noticeAt = nextWatermark
  return { fresh, seeded: false }
}
