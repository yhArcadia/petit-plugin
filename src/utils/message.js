/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:00:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-26 23:28:24
 * @FilePath: /petit-plugin/src/utils/message.js
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */
import { log } from "./logger.js"

/** 常用 QQ 贴表情回应 ID */
export const EMOJI = Object.freeze({
  AWKWARD: 10, // 尴尬
  TEA: 60, // 茶杯（处理中）
  NO: 123, // no（失败 / 拒绝）
  OK: 124, // ok（成功 / 完成）
  PARTY: 144, // 🎉（庆祝 / 全清）
  SHRUG: 174, // 摊手（未找到 / 无权限）
  SALUTE: 282, // 敬礼
  ALERT: 424 // 警告 / 安全拦截
})

const DEFAULT_RECALL_MS = 15000

function isReactionSuccess(res) {
  if (res === false || res instanceof Error) return false
  if (res && typeof res === "object") {
    if (res.status === "failed" || res.error) return false
    if ("retcode" in res) return res.retcode === 0 || res.retcode === 1
  }
  return true
}

/** 从 e.reply() 返回值中递归提取消息 ID（兼容 OneBot / Milky / ICQQ / 数组返回） */
export function extractMessageIds(result) {
  const ids = []
  const add = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) add(item)
      return
    }
    const text = String(value ?? "").trim()
    if (text && !ids.includes(text)) ids.push(text)
  }
  const visit = (value, depth) => {
    if (value == null || depth > 4) return
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1)
      return
    }
    if (typeof value !== "object") return
    if (value.message_id != null) add(value.message_id)
    else if (value.message_seq != null) add(value.message_seq)
    else if (value.seq != null) add(value.seq)
    if (value.data != null) visit(value.data, depth + 1)
  }
  visit(result, 0)
  return ids
}

/**
 * 为消息添加贴表情回应（逐层降级兼容多框架与多协议）：
 *   1. 框架标准群接口 group.setReaction（Miao-Yunzai / ICQQ 等）
 *   2. Milky 适配器 send_group_message_reaction（SnowLuma / Milky 等）
 *   3. OneBot v11 sendApi("set_msg_emoji_like")（NapCat / LLOneBot 等）
 *   4. Lagrange.OneBot 扩展 sendApi("set_group_reaction")
 * 前一层失败或异常时自动尝试下一层；官方 Bot / 私聊等不支持场景静默返回 false，不抛异常。
 */
export async function setMsgEmojiLike(e, emojiID) {
  if (!e || emojiID === undefined || emojiID === null) {
    log.d("[setMsgEmojiLike] 缺少必要参数 e 或 emojiID")
    return false
  }

  const group = e.group || (e.group_id && typeof e.bot?.pickGroup === "function" ? e.bot.pickGroup(e.group_id) : null)

  // 1. 框架标准群接口
  if (typeof group?.setReaction === "function") {
    const targetSeq = e.seq ?? e.message_id
    if (targetSeq !== undefined && targetSeq !== null && targetSeq !== "") {
      try {
        const res = await group.setReaction(targetSeq, emojiID)
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${targetSeq} 添加表情回应 ${emojiID} (setReaction)`)
          return true
        }
        log.d(`setReaction 回应 ${emojiID} 返回失败，尝试下一适配层`)
      } catch (err) {
        log.d(`setReaction 回应 ${emojiID} 异常，尝试下一适配层：${err?.message || err}`)
      }
    }
  }

  // 2. Milky 适配器（仅支持群消息回应）
  if (typeof e.bot?.send_group_message_reaction === "function") {
    const targetSeq = e.message_seq ?? e.seq ?? e.message_id
    if (e.group_id && targetSeq !== undefined && targetSeq !== null && targetSeq !== "") {
      try {
        const res = await e.bot.send_group_message_reaction(e.group_id, targetSeq, String(emojiID), true)
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${targetSeq} 添加表情回应 ${emojiID} (Milky)`)
          return true
        }
        log.d(`Milky 回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})，尝试下一适配层`)
      } catch (err) {
        log.d(`Milky 回应 ${emojiID} 异常，尝试下一适配层：${err?.message || err}`)
      }
    }
  }

  // 3. OneBot v11（NapCat / LLOneBot 等）与 4. Lagrange.OneBot 兜底
  if (typeof e.bot?.sendApi === "function" && e.message_id !== undefined && e.message_id !== null && e.message_id !== "") {
    try {
      const res = await e.bot.sendApi("set_msg_emoji_like", {
        message_id: e.message_id,
        emoji_id: String(emojiID),
        set: true
      })
      if (isReactionSuccess(res)) {
        log.d(`已对消息 ${e.message_id} 添加表情回应 ${emojiID} (set_msg_emoji_like)`)
        return true
      }
      log.d(`set_msg_emoji_like 回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})`)
    } catch (err) {
      log.d(`set_msg_emoji_like 回应 ${emojiID} 异常：${err?.message || err}`)
    }

    if (e.group_id !== undefined && e.group_id !== null && e.group_id !== "") {
      try {
        const gid = Number.isFinite(Number(e.group_id)) ? Number(e.group_id) : e.group_id
        const res = await e.bot.sendApi("set_group_reaction", {
          group_id: gid,
          message_id: e.message_id,
          code: String(emojiID),
          is_add: true
        })
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${e.message_id} 添加表情回应 ${emojiID} (set_group_reaction)`)
          return true
        }
        log.d(`set_group_reaction 回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})`)
      } catch (err) {
        log.d(`set_group_reaction 回应 ${emojiID} 异常：${err?.message || err}`)
      }
    }
  }

  log.d("[setMsgEmojiLike] 当前适配器或消息场景不支持表情回应")
  return false
}

/** 撤回消息（兼容 OneBot sendApi 与 group.recallMsg） */
export async function recallMessage(e, messageId = e?.message_id) {
  if (!e || messageId === undefined || messageId === null || messageId === "") return false
  try {
    if (typeof e?.bot?.sendApi === "function") {
      const res = await e.bot.sendApi("delete_msg", { message_id: messageId })
      if (
        res &&
        typeof res === "object" &&
        (res.status === "failed" || res.error || (typeof res.retcode === "number" && res.retcode !== 0))
      ) {
        return false
      }
      return true
    }
    if (typeof e?.group?.recallMsg === "function") {
      const res = await e.group.recallMsg(messageId)
      return res !== false && !(res instanceof Error)
    }
  } catch (err) {
    log.w(`[recallMessage] 撤回消息失败：${err?.message || err}`)
  }
  return false
}

/**
 * 优先贴表情回应；贴表情失败时自动降级发送文本消息，并支持按需延时自动撤回或手动提前撤回。
 * @param {object} e Yunzai 事件对象
 * @param {number|string} emojiID 表情 ID
 * @param {string} fallbackText 贴表情失败时发送的回退文本
 * @param {object} [opts]
 * @param {boolean} [opts.recall=false] 是否自动撤回回退消息（设为 true 且未指定时长时默认 15 秒）
 * @param {number} [opts.recallSec] 几秒后自动撤回（>0 时自动开启撤回，除非 recall 显式为 false）
 * @param {number} [opts.recallAfterMs] 几毫秒后自动撤回（优先于 recallSec）
 * @param {boolean} [opts.quote=false] 回退消息是否引用原消息
 * @param {boolean} [opts.at=false] 回退消息是否 @ 发送者
 * @returns {Promise<{reacted:boolean, replied:boolean, messageIds:string[], cancelRecall:()=>void, recallNow:()=>Promise<boolean>}>}
 */
export async function reactOrReply(e, emojiID, fallbackText, opts = {}) {
  const noop = {
    reacted: false,
    replied: false,
    messageIds: [],
    cancelRecall: () => {},
    recallNow: async () => false
  }

  if (await setMsgEmojiLike(e, emojiID)) {
    return { ...noop, reacted: true }
  }

  if (!fallbackText || typeof e?.reply !== "function") {
    return noop
  }

  let sent = null
  try {
    sent = await e.reply(fallbackText, Boolean(opts.quote), { at: Boolean(opts.at) })
  } catch (err) {
    log.w(`[reactOrReply] 回退文本发送失败：${err?.message || err}`)
    return noop
  }

  const messageIds = extractMessageIds(sent)
  const delayMs =
    opts.recall === false
      ? 0
      : Number.isFinite(opts.recallAfterMs) && opts.recallAfterMs > 0
        ? Number(opts.recallAfterMs)
        : Number.isFinite(opts.recallSec) && opts.recallSec > 0
          ? Number(opts.recallSec) * 1000
          : opts.recall === true
            ? DEFAULT_RECALL_MS
            : 0

  let timer = null
  let recalled = false

  const cancelRecall = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const recallNow = async () => {
    cancelRecall()
    if (recalled || !messageIds.length) return false
    recalled = true
    const results = await Promise.all(messageIds.map((id) => recallMessage(e, id)))
    return results.some(Boolean)
  }

  if (delayMs > 0 && messageIds.length) {
    timer = setTimeout(() => {
      timer = null
      void recallNow()
    }, delayMs)
    timer.unref?.()
  }

  return {
    reacted: false,
    replied: true,
    messageIds,
    cancelRecall,
    recallNow
  }
}

/** 从事件中提取被 @ 的用户 ID（自动排除机器人自身与 @all） */
export function mentionedUserId(e) {
  const selfId = String(e?.self_id ?? e?.bot?.uin ?? "")
  if (e?.at !== undefined && e?.at !== null && String(e.at) !== "" && String(e.at) !== selfId) {
    return String(e.at)
  }
  const seg = Array.isArray(e?.message)
    ? e.message.find((item) => {
        if (item?.type !== "at") return false
        const qq = String(item?.qq ?? item?.data?.qq ?? "")
        return qq && qq !== "all" && qq !== selfId
      })
    : null
  return seg ? String(seg.qq ?? seg.data?.qq ?? "") : ""
}
