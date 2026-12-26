/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:00:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-26 23:14:34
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

function isReactionSuccess(res) {
  if (res === false) return false
  if (res && typeof res === "object" && "retcode" in res) {
    return res.retcode === 0 || res.retcode === 1
  }
  return true
}

/**
 * 为消息添加贴表情回应（优先标准群接口，降级兼容 Milky 与旧版 OneBot v11）
 * 不支持的适配器或私聊场景静默返回 false，不抛异常。
 */
export async function setMsgEmojiLike(e, emojiID) {
  if (!e || emojiID === undefined || emojiID === null) {
    log.d("[setMsgEmojiLike] 缺少必要参数 e 或 emojiID")
    return false
  }

  const group = e.group || (e.group_id && typeof e.bot?.pickGroup === "function" ? e.bot.pickGroup(e.group_id) : null)

  try {
    // 1. 框架标准群接口
    if (typeof group?.setReaction === "function") {
      const targetSeq = e.seq ?? e.message_id
      if (targetSeq === undefined || targetSeq === null || targetSeq === "") {
        log.d("[setMsgEmojiLike] 缺少消息序号 seq 或 message_id")
        return false
      }
      const res = await group.setReaction(targetSeq, emojiID)
      if (!isReactionSuccess(res)) {
        log.d(`添加表情回应 ${emojiID} 失败 (setReaction 返回失败)`)
        return false
      }
      log.d(`已对消息 ${targetSeq} 添加表情回应 ${emojiID}`)
      return true
    }

    // 2. Milky 适配器（仅支持群消息回应）
    if (typeof e.bot?.send_group_message_reaction === "function") {
      const targetSeq = e.message_seq ?? e.seq ?? e.message_id
      if (!e.group_id || targetSeq === undefined || targetSeq === null || targetSeq === "") {
        log.d("[setMsgEmojiLike] Milky 适配器缺少 group_id 或 message_seq")
        return false
      }
      const res = await e.bot.send_group_message_reaction(e.group_id, targetSeq, String(emojiID), true)
      if (!isReactionSuccess(res)) {
        log.d(`添加表情回应 ${emojiID} 失败 (Milky retcode=${res?.retcode ?? "unknown"})`)
        return false
      }
      log.d(`已对消息 ${targetSeq} 添加表情回应 ${emojiID}`)
      return true
    }

    // 3. 兼容旧版 OneBot v11
    if (typeof e.bot?.sendApi === "function" && e.message_id !== undefined && e.message_id !== null && e.message_id !== "") {
      const res = await e.bot.sendApi("set_msg_emoji_like", {
        message_id: e.message_id,
        emoji_id: emojiID,
        set: true
      })
      if (!isReactionSuccess(res)) {
        log.d(`添加表情回应 ${emojiID} 失败 (OneBot retcode=${res?.retcode ?? "unknown"})`)
        return false
      }
      log.d(`已对消息 ${e.message_id} 添加表情回应 ${emojiID}`)
      return true
    }

    log.d("[setMsgEmojiLike] 当前适配器或消息场景不支持表情回应")
    return false
  } catch (err) {
    log.d(`添加表情回应 ${emojiID} 异常：${err?.message || err}`)
    return false
  }
}

/** 撤回消息（兼容 OneBot sendApi 与 group.recallMsg） */
export async function recallMessage(e, messageId = e?.message_id) {
  if (!e || messageId === undefined || messageId === null || messageId === "") return false
  try {
    if (typeof e?.bot?.sendApi === "function") {
      const res = await e.bot.sendApi("delete_msg", { message_id: messageId })
      if (res && typeof res === "object" && (res.status === "failed" || (typeof res.retcode === "number" && res.retcode !== 0))) {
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

/** 从事件中提取被 @ 的用户 ID（自动排除机器人自身） */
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
