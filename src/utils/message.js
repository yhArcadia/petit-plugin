/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:00:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 17:24:11
 * @FilePath: /petit-plugin/src/utils/message.js
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { log } from "./logger.js"

/**
 * QQ 贴表情回应（Reaction）ID 常量与官方全量速查表
 * 官方对照参考：https://bot.q.qq.com/wiki/develop/api-v2/openapi/emoji/model.html#EmojiType
 *   - EmojiType = 1：QQ 系统表情（数字 ID，默认）
 *   - EmojiType = 2：Unicode Emoji（十进制码点 > 1000；ICQQ 原生 setReaction/delReaction 需传第 3 参 type=2）
 *   - 官方文档截至 2023-11-22 共收录 116 个系统表情 + 51 个 Unicode Emoji；较新系统表情（如 424）线上客户端亦可用
 *
 * ── QQ 系统表情完整对照（EmojiType = 1，共 116 个 + 较新补充） ───────
 *    4 得意      5 流泪      8 睡        9 大哭     10 尴尬     12 调皮
 *   14 微笑     16 酷       21 可爱     23 傲慢     24 饥饿     25 困
 *   26 惊恐     27 流汗     28 憨笑     29 悠闲     30 奋斗     32 疑问
 *   33 嘘       34 晕       38 敲打     39 再见     41 发抖     42 爱情
 *   43 跳跳     49 拥抱     53 蛋糕     60 咖啡     63 玫瑰     66 爱心
 *   74 太阳     75 月亮     76 赞       78 握手     79 胜利     85 飞吻
 *   89 西瓜     96 冷汗     97 擦汗     98 抠鼻     99 鼓掌    100 糗大了
 *  101 坏笑    102 左哼哼  103 右哼哼  104 哈欠    106 委屈    109 左亲亲
 *  111 可怜    116 示爱    118 抱拳    120 拳头    122 爱你    123 NO
 *  124 OK      125 转圈    129 挥手    144 喝彩    147 棒棒糖  171 茶
 *  173 泪奔    174 无奈    175 卖萌    176 小纠结  179 doge    180 惊喜
 *  181 骚扰    182 笑哭    183 我最美  201 点赞    203 托脸    212 托腮
 *  214 啵啵    219 蹭一蹭  222 抱抱    227 拍手    232 佛系    240 喷脸
 *  243 甩头    246 加油抱抱 262 脑阔疼 264 捂脸    265 辣眼睛  266 哦哟
 *  267 头秃    268 问号脸  269 暗中观察 270 emm    271 吃瓜    272 呵呵哒
 *  273 我酸了  277 汪汪    278 汗      281 无眼笑  282 敬礼    284 面无表情
 *  285 摸鱼    287 哦      289 睁眼    290 敲开心  293 摸锦鲤  294 期待
 *  297 拜谢    298 元宝    299 牛啊    305 右亲亲  306 牛气冲天 307 喵喵
 *  314 仔细分析 315 加油   318 崇拜    319 比心    320 庆祝    322 拒绝
 *  324 吃糖    326 生气
 *  (较新补充：424 安全警告，NTQQ/NapCat 可用，部分老客户端可能不支持)
 *
 * ── Unicode Emoji 完整对照（EmojiType = 2，共 51 个，十进制码点） ──
 *    9728 ☀ 晴天    9749 ☕ 咖啡    9786 ☺ 可爱   10024 ✨ 闪光   10060 ❌ 错误
 *   10068 ❔ 问号  127801 🌹 玫瑰  127817 🍉 西瓜  127822 🍎 苹果  127827 🍓 草莓
 *  127836 🍜 拉面  127838 🍞 面包  127847 🍧 刨冰  127866 🍺 啤酒  127867 🍻 干杯
 *  127881 🎉 庆祝  128027 🐛 虫    128046 🐮 牛    128051 🐳 鲸鱼  128053 🐵 猴
 *  128074 👊 拳头  128076 👌 好的  128077 👍 厉害  128079 👏 鼓掌  128089 👙 内衣
 *  128102 👦 男孩  128104 👨 爸爸  128147 💓 爱心  128157 💝 礼物  128164 💤 睡觉
 *  128166 💦 水    128168 💨 吹气  128170 💪 肌肉  128235 📫 邮箱  128293 🔥 火
 *  128513 😁 呲牙  128514 😂 激动  128516 😄 高兴  128522 😊 嘿嘿  128524 😌 羞涩
 *  128527 😏 哼哼  128530 😒 不屑  128531 😓 汗    128532 😔 失落  128536 😘 飞吻
 *  128538 😚 亲亲  128540 😜 淘气  128541 😝 吐舌  128557 😭 大哭  128560 😰 紧张
 *  128563 😳 瞪眼
 */
export const EMOJI = Object.freeze({
  // QQ 系统表情（EmojiType = 1）
  AWKWARD: 10, // 尴尬
  QUESTION: 32, // 疑问
  COFFEE: 60, // 咖啡（处理中）
  LIKE: 76, // 赞
  CLAP: 99, // 鼓掌
  NO: 123, // NO（失败 / 拒绝）
  OK: 124, // OK（成功 / 完成）
  PARTY: 144, // 喝彩（庆祝 / 全清）
  TEA: 171, // 茶（处理中）
  SHRUG: 174, // 无奈 / 摊手（未找到 / 无权限）
  CONFUSED: 268, // 问号脸
  SALUTE: 282, // 敬礼
  THINK: 314, // 仔细分析
  CHEER: 315, // 加油
  CELEBRATE: 320, // 庆祝
  REFUSE: 322, // 拒绝
  ALERT: 424, // 安全警告（较新系统表情，部分老客户端可能不支持）

  // Unicode Emoji（EmojiType = 2）
  SPARKLE: 10024, // ✨ 闪光
  PARTY_POPPER: 127881 // 🎉 庆祝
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

/** 推断 QQ 贴表情 EmojiType：1=系统表情，2=Unicode Emoji 码点 */
export function resolveEmojiType(emojiID, explicitType) {
  if (explicitType === 1 || explicitType === 2) return explicitType
  const n = Number(emojiID)
  return Number.isFinite(n) && n > 1000 ? 2 : 1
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

async function toggleMsgEmojiLike(e, emojiID, set, opts = {}) {
  const label = set ? "添加" : "取消"
  const fnName = set ? "setMsgEmojiLike" : "delMsgEmojiLike"
  if (!e || emojiID === undefined || emojiID === null) {
    log.d(`[${fnName}] 缺少必要参数 e 或 emojiID`)
    return false
  }

  const emojiType = resolveEmojiType(emojiID, opts?.type)
  const passType = opts?.type != null || emojiType === 2
  const group = e.group || (e.group_id && typeof e.bot?.pickGroup === "function" ? e.bot.pickGroup(e.group_id) : null)

  // 1. 框架标准群接口（TRSS-Yunzai 最新 OneBotv11 / Miao-Yunzai / ICQQ 等）
  const groupMethod = set ? "setReaction" : "delReaction"
  if (typeof group?.[groupMethod] === "function") {
    const targetSeq = e.seq ?? e.message_id
    if (targetSeq !== undefined && targetSeq !== null && targetSeq !== "") {
      try {
        const res = passType
          ? await group[groupMethod](targetSeq, emojiID, emojiType)
          : await group[groupMethod](targetSeq, emojiID)
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${targetSeq} ${label}表情回应 ${emojiID} (${groupMethod})`)
          return true
        }
        log.d(`${groupMethod} ${label}回应 ${emojiID} 返回失败，尝试下一适配层`)
      } catch (err) {
        log.d(`${groupMethod} ${label}回应 ${emojiID} 异常，尝试下一适配层：${err?.message || err}`)
      }
    }
  }

  // 2. Milky 适配器（仅支持群消息回应）
  if (typeof e.bot?.send_group_message_reaction === "function") {
    const targetSeq = e.message_seq ?? e.seq ?? e.message_id
    if (e.group_id && targetSeq !== undefined && targetSeq !== null && targetSeq !== "") {
      try {
        const res = await e.bot.send_group_message_reaction(e.group_id, targetSeq, String(emojiID), set)
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${targetSeq} ${label}表情回应 ${emojiID} (Milky)`)
          return true
        }
        log.d(`Milky ${label}回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})，尝试下一适配层`)
      } catch (err) {
        log.d(`Milky ${label}回应 ${emojiID} 异常，尝试下一适配层：${err?.message || err}`)
      }
    }
  }

  // 3. OneBot v11（NapCat / LLOneBot 等）与 4. Lagrange.OneBot 兜底
  if (typeof e.bot?.sendApi === "function" && e.message_id !== undefined && e.message_id !== null && e.message_id !== "") {
    try {
      const res = await e.bot.sendApi("set_msg_emoji_like", {
        message_id: e.message_id,
        emoji_id: String(emojiID),
        set
      })
      if (isReactionSuccess(res)) {
        log.d(`已对消息 ${e.message_id} ${label}表情回应 ${emojiID} (set_msg_emoji_like)`)
        return true
      }
      log.d(`set_msg_emoji_like ${label}回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})`)
    } catch (err) {
      log.d(`set_msg_emoji_like ${label}回应 ${emojiID} 异常：${err?.message || err}`)
    }

    if (e.group_id !== undefined && e.group_id !== null && e.group_id !== "") {
      try {
        const gid = Number.isFinite(Number(e.group_id)) ? Number(e.group_id) : e.group_id
        const res = await e.bot.sendApi("set_group_reaction", {
          group_id: gid,
          message_id: e.message_id,
          code: String(emojiID),
          is_add: set
        })
        if (isReactionSuccess(res)) {
          log.d(`已对消息 ${e.message_id} ${label}表情回应 ${emojiID} (set_group_reaction)`)
          return true
        }
        log.d(`set_group_reaction ${label}回应 ${emojiID} 失败 (retcode=${res?.retcode ?? "unknown"})`)
      } catch (err) {
        log.d(`set_group_reaction ${label}回应 ${emojiID} 异常：${err?.message || err}`)
      }
    }
  }

  log.d(`[${fnName}] 当前适配器或消息场景不支持表情回应`)
  return false
}

/**
 * 为消息添加贴表情回应（逐层降级兼容多框架与多协议）：
 *   1. 框架标准群接口 group.setReaction（TRSS-Yunzai 最新 OneBotv11 / Miao-Yunzai / ICQQ 等）
 *   2. Milky 适配器 send_group_message_reaction（SnowLuma / Milky 等）
 *   3. OneBot v11 sendApi("set_msg_emoji_like")（NapCat / LLOneBot 等）
 *   4. Lagrange.OneBot 扩展 sendApi("set_group_reaction")
 * 前一层失败或异常时自动尝试下一层；官方 Bot / 私聊等不支持场景静默返回 false，不抛异常。
 */
export async function setMsgEmojiLike(e, emojiID, opts = {}) {
  return toggleMsgEmojiLike(e, emojiID, true, opts)
}

/** 取消消息的贴表情回应（与 setMsgEmojiLike 保持完全一致的四层协议降级） */
export async function delMsgEmojiLike(e, emojiID, opts = {}) {
  return toggleMsgEmojiLike(e, emojiID, false, opts)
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
 * 优先贴表情回应；贴表情失败时自动降级发送文本消息，并支持按需延时自动撤回、手动撤回或完成后统一清理过渡态反馈。
 * @param {object} e Yunzai 事件对象
 * @param {number|string} emojiID 表情 ID
 * @param {string} fallbackText 贴表情失败时发送的回退文本
 * @param {object} [opts]
 * @param {1|2} [opts.type] 显式指定 EmojiType（默认按 ID 自动推断）
 * @param {boolean} [opts.recall=false] 是否自动撤回回退消息（设为 true 且未指定时长时默认 15 秒）
 * @param {number} [opts.recallSec] 几秒后自动撤回（>0 时自动开启撤回，除非 recall 显式为 false）
 * @param {number} [opts.recallAfterMs] 几毫秒后自动撤回（优先于 recallSec）
 * @param {boolean} [opts.quote=false] 回退消息是否引用原消息
 * @param {boolean} [opts.at=false] 回退消息是否 @ 发送者
 * @returns {Promise<{reacted:boolean, replied:boolean, messageIds:string[], cancelRecall:()=>void, recallNow:()=>Promise<boolean>, clearReaction:()=>Promise<boolean>, finish:()=>Promise<boolean>}>}
 */
export async function reactOrReply(e, emojiID, fallbackText, opts = {}) {
  const noop = {
    reacted: false,
    replied: false,
    messageIds: [],
    cancelRecall: () => {},
    recallNow: async () => false,
    clearReaction: async () => false,
    finish: async () => false
  }

  const emojiOpts = opts.type != null ? { type: opts.type } : {}
  if (await setMsgEmojiLike(e, emojiID, emojiOpts)) {
    let cleared = false
    const clearReaction = async () => {
      if (cleared) return false
      cleared = true
      return delMsgEmojiLike(e, emojiID, emojiOpts)
    }
    return { ...noop, reacted: true, clearReaction, finish: clearReaction }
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
    recallNow,
    clearReaction: async () => false,
    finish: recallNow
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
