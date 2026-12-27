/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-25 17:25:15
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 00:15:54
 * @FilePath: /petit-plugin/src/mys/context.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import fs from "node:fs"
import path from "node:path"
import { pluginRoot } from "../config/config.js"
import { cookiesForUser, cookieByLtuid, rolesByCookie, HYG_BIZ, ltuidOf } from "./account.js"

/**
 * 账号上下文：bind.json 读写、本地 UID 懒索引（不存 Cookie）与「当前 QQ 用哪个米游社账号」的统一解析。
 * apps/ 下不再各自读写 bind.json。
 */
const BIND_FILE = path.join(pluginRoot, "data", "bind.json")
const DEFAULT_UID_INDEX_FILE = path.join(pluginRoot, "data", "uid-index.json")

let uidIndexFile = DEFAULT_UID_INDEX_FILE
let uidIndexCache = null

export function setUidIndexFile(filePath = DEFAULT_UID_INDEX_FILE) {
  uidIndexFile = filePath
  uidIndexCache = null
}

export function loadUidIndex() {
  if (uidIndexCache) return uidIndexCache
  try {
    const raw = JSON.parse(fs.readFileSync(uidIndexFile, "utf8"))
    uidIndexCache = raw && typeof raw === "object" ? raw : {}
  } catch {
    uidIndexCache = {}
  }
  return uidIndexCache
}

function saveUidIndex(db) {
  uidIndexCache = db
  try {
    fs.mkdirSync(path.dirname(uidIndexFile), { recursive: true })
    const tmp = `${uidIndexFile}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8")
    fs.renameSync(tmp, uidIndexFile)
  } catch {
    /* 索引落盘失败不影响主流程 */
  }
}

/** 懒沉淀 uid -> { qq, ltuid, region, nickname }（仅存元数据，不存 Cookie） */
export function recordUidIndex({ uid, qq = "", ltuid = "", region = "prod_gf_cn", nickname = "" } = {}) {
  const key = String(uid || "").trim()
  if (!key) return null
  const db = loadUidIndex()
  const prev = db[key]
  const next = {
    qq: String(qq || prev?.qq || "").trim(),
    ltuid: String(ltuid || prev?.ltuid || "").trim(),
    region: String(region || prev?.region || "prod_gf_cn").trim(),
    nickname: String(nickname || prev?.nickname || "").trim()
  }
  if (
    prev &&
    prev.qq === next.qq &&
    prev.ltuid === next.ltuid &&
    prev.region === next.region &&
    prev.nickname === next.nickname
  ) {
    return prev
  }
  db[key] = { ...next, updatedAt: new Date().toISOString() }
  saveUidIndex(db)
  return db[key]
}

export function getUidIndexRecord(uid) {
  const key = String(uid || "").trim()
  if (!key) return null
  return loadUidIndex()[key] || null
}

export function removeUidIndexByQQ(qq) {
  const target = String(qq || "").trim()
  if (!target) return 0
  const db = loadUidIndex()
  let removed = 0
  for (const [uid, rec] of Object.entries(db)) {
    if (String(rec?.qq || "") === target) {
      delete db[uid]
      removed++
    }
  }
  if (removed) saveUidIndex(db)
  return removed
}

export function loadBind() {
  try {
    return JSON.parse(fs.readFileSync(BIND_FILE, "utf8")) || {}
  } catch {
    return {}
  }
}

export function saveBind(db) {
  fs.mkdirSync(path.dirname(BIND_FILE), { recursive: true })
  fs.writeFileSync(BIND_FILE, JSON.stringify(db, null, 2), "utf8")
}

/** p绑定ck 的记录 */
export function boundRecord(qq) {
  return loadBind()[String(qq)] || null
}

/** 保存一条绑定记录（p绑定ck） */
export function setBoundRecord(qq, { ck, role }) {
  const db = loadBind()
  db[String(qq)] = {
    ck,
    ltuid: ltuidOf(ck),
    uid: role.uid,
    region: role.region,
    regionName: role.regionName,
    nickname: role.nickname || "",
    boundAt: new Date().toISOString()
  }
  saveBind(db)
  recordUidIndex({
    uid: role.uid,
    qq: String(qq),
    ltuid: ltuidOf(ck),
    region: role.region || "prod_gf_cn",
    nickname: role.nickname || ""
  })
  return db[String(qq)]
}

/** 解绑，返回是否真的删掉了记录 */
export function removeBoundRecord(qq) {
  const db = loadBind()
  const k = String(qq)
  if (!db[k]) return false
  delete db[k]
  saveBind(db)
  removeUidIndexByQQ(k)
  return true
}

/**
 * 读 genshin 插件里已选的星布谷地角色 UID
 * genshin 的 mys 体系用 gameKey = "pet" 表示星布谷地。
 * 本地 genshin 若还没支持 pet，gameKey("pet") 不等于 "pet"，直接返回 ""。
 */
export async function genshinPetUid(qq) {
  try {
    // 本文件位于 plugins/petit-plugin/src/mys/，genshin 与本插件同级
    const { default: NoteUser } = await import("../../../genshin/model/mys/NoteUser.js")
    const user = await NoteUser?.create?.(qq)
    if (!user || typeof user.gameKey !== "function") return ""
    if (user.gameKey("pet") !== "pet") return ""
    const uid = String(user.getGameDs?.("pet")?.uid ?? user.getUid?.("pet") ?? "").trim()
    return /^\d+$/.test(uid) && !/^0+$/.test(uid) ? uid : ""
  } catch {
    return ""
  }
}

/**
 * 解析当前 QQ 可用的星布谷地账号
 *   1. p绑定ck 的记录
 *   2. 本机 Yunzai 已绑定账号里的星布谷地角色（genshin 插件已选的优先，否则取第一个）
 * @returns {Promise<{ck,ltuid,uid,region,nickname}|null>}
 */
export async function resolveHygAccount(qq) {
  const rec = boundRecord(qq)
  if (rec?.ck) {
    return {
      ck: rec.ck,
      ltuid: rec.ltuid || ltuidOf(rec.ck),
      uid: rec.uid,
      region: rec.region || "prod_gf_cn",
      nickname: rec.nickname || ""
    }
  }

  const own = cookiesForUser(String(qq))
  if (!own.length) return null

  const preferred = await genshinPetUid(String(qq))
  let fallback = null
  for (const c of own) {
    try {
      const roles = await rolesByCookie(c.ck)
      const hyg = roles.filter((r) => HYG_BIZ.has(r.biz))
      if (!hyg.length) continue
      const lt = c.ltuid || ltuidOf(c.ck)
      for (const r of hyg) {
        recordUidIndex({ uid: r.uid, qq: String(qq), ltuid: lt, region: r.region || "prod_gf_cn", nickname: r.nickname || "" })
      }
      const hit = preferred ? hyg.find((r) => r.uid === preferred) : null
      const pick = hit || hyg[0]
      const acc = { ck: c.ck, ltuid: lt, uid: pick.uid, region: pick.region, nickname: pick.nickname || "" }
      if (hit) return acc
      if (!fallback) fallback = acc
    } catch {
      /* 换下一个 */
    }
  }
  return fallback
}

/** 在本机 p绑定ck 记录中按星布谷地 UID 查找账号（纯本地读取） */
export function findBoundByUid(uid) {
  const target = String(uid || "").trim()
  if (!target) return null
  const db = loadBind()
  for (const rec of Object.values(db)) {
    if (rec?.ck && String(rec.uid || "") === target) {
      return {
        ck: rec.ck,
        ltuid: rec.ltuid || ltuidOf(rec.ck),
        uid: rec.uid,
        region: rec.region || "prod_gf_cn",
        nickname: rec.nickname || ""
      }
    }
  }
  return null
}

/**
 * 按星布谷地 UID 精确查找本地已知账号（零全库 Cookie 盲扫、零额外网络请求）：
 *   1. 优先查本插件 bind.json
 *   2. 再查本地懒索引 data/uid-index.json，命中后仅按该用户自己的 QQ / ltuid 精确取单条 CK
 * 未命中时返回 null，避免恶意刷不存在的 UID 触发遍历本机他人 Cookie。
 */
export async function findAccountByUid(_cfg, uid, deps = {}) {
  const target = String(uid || "").trim()
  if (!target) return null

  const bound = (deps.findBoundByUid || findBoundByUid)(target)
  if (bound) return bound

  const indexed = (deps.getUidIndexRecord || getUidIndexRecord)(target)
  if (!indexed) return null

  const getUserCookies = deps.cookiesForUser || cookiesForUser
  const getLtuidCookie = deps.cookieByLtuid || cookieByLtuid

  let ck = ""
  if (indexed.qq) {
    const list = getUserCookies(indexed.qq) || []
    const matched = indexed.ltuid ? list.find((c) => String(c.ltuid) === String(indexed.ltuid)) : list[0]
    ck = matched?.ck || list[0]?.ck || ""
  }
  if (!ck && indexed.ltuid) {
    ck = getLtuidCookie(indexed.ltuid) || ""
  }
  if (!ck) return null

  return {
    ck,
    ltuid: indexed.ltuid || ltuidOf(ck),
    uid: target,
    region: indexed.region || "prod_gf_cn",
    nickname: indexed.nickname || ""
  }
}
