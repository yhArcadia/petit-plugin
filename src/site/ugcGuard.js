/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-28 00:13:37
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 00:16:54
 * @FilePath: /petit-plugin/src/site/ugcGuard.js
 * @Description: 社区 UGC 写前合规校验（格式/长度/官方域名白名单）与按用户防灌水冷却
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { containsCookieSecret } from "../utils/logger.js"

/** 允许在 UGC 文本中出现的官方/社区白名单域名 */
export const ALLOWED_UGC_DOMAINS = Object.freeze([
  "miyoushe.com",
  "mihoyo.com",
  "xbgd.sanha2333.cn"
])

const URL_RE = /(?:https?:\/\/|www\.)([a-z0-9.-]+\.[a-z]{2,})/gi
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

function isAllowedHost(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "")
  return ALLOWED_UGC_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`))
}

/** 校验 UGC 文本不含非法外链、控制字符或误贴 Cookie */
export function validateUgcText(text, fieldName, { min = 1, max = 40 } = {}) {
  const s = String(text || "").trim()
  if (s.length < min) return `${fieldName}不能为空。`
  if (s.length > max) return `${fieldName}过长（最多 ${max} 字）。`
  if (CTRL_RE.test(s)) return `${fieldName}包含非法控制字符。`
  if (containsCookieSecret(s)) return `${fieldName}疑似包含账号凭据，已拦截提交。`

  URL_RE.lastIndex = 0
  let m
  while ((m = URL_RE.exec(s)) !== null) {
    if (!isAllowedHost(m[1])) {
      return `${fieldName}包含非官方外链域名（${m[1]}），已拦截提交。`
    }
  }
  return ""
}

/** 校验菜价发布参数 */
export function validatePricePairs(pairs) {
  if (!Array.isArray(pairs) || !pairs.length) {
    return "请提供至少一条「作物 价格」，例如：p菜价 发布 辣椒 18 水稻 11"
  }
  if (pairs.length > 12) return "单次最多提交 12 条菜价，请分批发布。"
  for (const p of pairs) {
    const err = validateUgcText(p.crop, "作物名", { min: 1, max: 20 })
    if (err) return err
    if (!Number.isFinite(p.price) || p.price < 1 || p.price > 9999) {
      return `「${p.crop}」价格超出合理范围（1～9999 碎钱）。`
    }
  }
  return ""
}

/** 校验商店 / 寄售 / 求购发布参数 */
export function validateTradeItem({ itemName, price, count, requirePrice = false } = {}) {
  const err = validateUgcText(itemName, "物品名", { min: 1, max: 30 })
  if (err) return err
  if (price !== undefined) {
    if (!Number.isFinite(price) || price < 1 || price > 999999) {
      return "价格需为 1～999999 之间的数字。"
    }
  } else if (requirePrice) {
    return "请填写价格。"
  }
  if (count !== undefined) {
    if (!Number.isInteger(count) || count < 1 || count > 999) {
      return "数量需为 1～999 之间的整数。"
    }
  }
  return ""
}

/** 校验组队发布参数 */
export function validateTeamPayload({ title, game, maxPlayers, startAt } = {}) {
  const e1 = validateUgcText(title, "组队标题", { min: 2, max: 40 })
  if (e1) return e1
  const e2 = validateUgcText(game, "玩法名称", { min: 1, max: 24 })
  if (e2) return e2
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 16) {
    return "组队人数需为 2～16 人。"
  }
  const e3 = validateUgcText(startAt, "开始时间", { min: 3, max: 32 })
  if (e3) return e3
  return ""
}

/** 校验邀请码发布参数 */
export function validateInviteCode(code) {
  const s = String(code || "").trim()
  if (!/^[A-Za-z0-9]{4,20}$/.test(s)) {
    return "邀请码格式不对，应为 4～20 位字母或数字。"
  }
  return ""
}

/**
 * 内存发布冷却限流器（按用户 + 操作类型双维度防灌水）
 */
export function createPublishLimiter({
  actionCooldownMs = 30 * 1000,
  globalCooldownMs = 10 * 1000,
  now = () => Date.now()
} = {}) {
  const lastByAction = new Map()
  const lastGlobal = new Map()

  function check(userId, action) {
    const uid = String(userId || "").trim()
    if (!uid) return { ok: true, waitSec: 0 }
    const t = now()

    const actAt = lastByAction.get(`${uid}:${action}`)
    if (actAt !== undefined) {
      const actRemain = actionCooldownMs - (t - actAt)
      if (actRemain > 0) {
        const waitSec = Math.ceil(actRemain / 1000)
        return { ok: false, waitSec, message: `操作太频繁啦，请 ${waitSec} 秒后再发布。` }
      }
    }

    const glbAt = lastGlobal.get(uid)
    if (glbAt !== undefined) {
      const glbRemain = globalCooldownMs - (t - glbAt)
      if (glbRemain > 0) {
        const waitSec = Math.ceil(glbRemain / 1000)
        return { ok: false, waitSec, message: `发布间隔过短，请 ${waitSec} 秒后再试。` }
      }
    }
    return { ok: true, waitSec: 0 }
  }

  function record(userId, action) {
    const uid = String(userId || "").trim()
    if (!uid) return
    const t = now()
    lastByAction.set(`${uid}:${action}`, t)
    lastGlobal.set(uid, t)
    // 防止长期运行无限增长
    if (lastByAction.size > 500) {
      const cutoff = t - Math.max(actionCooldownMs, globalCooldownMs) * 2
      for (const [k, v] of lastByAction) if (v < cutoff) lastByAction.delete(k)
      for (const [k, v] of lastGlobal) if (v < cutoff) lastGlobal.delete(k)
    }
  }

  function clear() {
    lastByAction.clear()
    lastGlobal.clear()
  }

  return { check, record, clear }
}

export const publishLimiter = createPublishLimiter()
