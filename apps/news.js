/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:37:00
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 20:06:18
 * @FilePath: /petit-plugin/apps/news.js
 * @Description: 免 Cookie 米游社星布谷地公开资讯与群级定时提醒
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { PlanetApp, rule } from "../src/app/base.js"
import { fetchBbsNews, fetchBbsNotices, fetchBbsHot, fetchBbsGuides, fetchBbsPostDetail } from "../src/mys/bbsApi.js"
import { newsListCard, newsListText, newsDetailCard, newsDetailText } from "../src/render/newsCard.js"
import { activities } from "../src/site/api.js"
import { gameDay } from "../src/site/time.js"
import {
  REMINDER_TYPES,
  REMINDER_LABELS,
  loadReminderState,
  saveReminderState,
  getGroupReminders,
  setGroupReminders,
  subscribedGroups,
  isAlreadySent,
  markSent,
  parseReminderTarget,
  selectNewNotices
} from "../src/reminder/store.js"
import { EMOJI, setMsgEmojiLike } from "../src/utils/message.js"
import { log } from "../src/utils/logger.js"

function isGroupAdminOrMaster(e) {
  if (e?.isMaster) return true
  const role = e?.sender?.role || e?.member?.role
  return role === "owner" || role === "admin"
}

/**
 * 米游社公开资讯（免 Cookie）与群定时提醒：
 *   p资讯 / p公告 / p热帖 / p攻略帖
 *   p提醒 / p提醒状态
 *   p开启提醒 <公告|菜价|活动|全部>
 *   p关闭提醒 <公告|菜价|活动|全部>
 */
export class News extends PlanetApp {
  constructor() {
    super({
      name: "星布谷地资讯与提醒",
      dsc: "免 Cookie 米游社公开资讯与群级定时提醒",
      rule: [
        { reg: rule("(?:帖子|文章)\\s*#?(\\d{4,16})$"), fnc: "postDetail" },
        { reg: rule("(?:官方)?资讯(?:\\s+#?(\\d+))?$"), fnc: "news" },
        { reg: rule("(?:官方)?公告(?:\\s+#?(\\d+))?$"), fnc: "notices" },
        { reg: rule("热帖(?:\\s+#?(\\d+))?$"), fnc: "hotPosts" },
        { reg: rule("攻略帖?(?:\\s+#?(\\d+))?$"), fnc: "guides" },
        { reg: rule("提醒(?:状态|设置)?$"), fnc: "reminderStatus" },
        { reg: rule("(开启|关闭)提醒(?:\\s+(.+))?$"), fnc: "toggleReminder" }
      ],
      task: [
        {
          name: "星布谷地公告与活动提醒检查",
          cron: "0 */15 * * * ?",
          fnc: () => this.pollNoticesAndActivities()
        },
        {
          name: "星布谷地菜价刷新前提醒",
          cron: "0 30 5 * * ?",
          fnc: () => this.sendPriceResetReminder()
        }
      ]
    })
  }

  async sendPostById(e, postId) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      let post
      try {
        post = await fetchBbsPostDetail(postId, { replyLimit: 5 })
      } catch (err) {
        log.w(`拉取帖子全文失败(${postId})：${err?.message || err}`)
        return this.sendEmpty(e, `获取帖子 #${postId} 失败`, `${err?.message || err}`)
      }
      return this.sendCard(e, newsDetailCard(post), {
        tag: `bbs-post-${post.postId}`,
        text: newsDetailText(post)
      })
    })
  }

  async postDetail(e) {
    if (!this.enabled) return false
    const pid = this.match(e, rule("(?:帖子|文章)\\s*#?(\\d{4,16})$"))?.[1]
    if (!pid) return false
    return this.sendPostById(e, pid)
  }

  async sendPosts(e, { kind, title, loader, arg = "" }) {
    if (!this.enabled) return false
    const num = String(arg || "").trim()
    // 4 位及以上数字直接按 post_id 查全文
    if (/^\d{4,16}$/.test(num)) {
      return this.sendPostById(e, num)
    }
    return this.withPendingEmoji(e, async () => {
      let posts
      try {
        posts = await loader()
      } catch (err) {
        log.w(`拉取${title}失败：${err?.message || err}`)
        return this.sendEmpty(e, `获取${title}失败`, `米游社公开接口暂时不可用：${err?.message || err}`)
      }
      if (!posts?.length) {
        return this.sendEmpty(e, `暂时没有${title}`, "稍后再试吧。")
      }
      // 1..N 序号快捷打开对应帖子全文
      if (num) {
        const idx = Number(num)
        if (!Number.isInteger(idx) || idx < 1 || idx > posts.length) {
          return this.sendEmpty(e, `序号超出范围`, `当前${title}共 ${posts.length} 篇，请发 1～${posts.length} 或帖子 ID。`)
        }
        return this.sendPostById(e, posts[idx - 1].postId)
      }
      return this.sendCard(e, newsListCard({ kind, title, posts }), {
        tag: `bbs-${kind}`,
        text: newsListText({ title, posts })
      })
    })
  }

  async news(e) {
    const arg = this.match(e, rule("(?:官方)?资讯(?:\\s+#?(\\d+))?$"))?.[1] || ""
    return this.sendPosts(e, { kind: "news", title: "星布谷地资讯", loader: () => fetchBbsNews({ limit: 8 }), arg })
  }

  async notices(e) {
    const arg = this.match(e, rule("(?:官方)?公告(?:\\s+#?(\\d+))?$"))?.[1] || ""
    return this.sendPosts(e, { kind: "notice", title: "官方公告", loader: () => fetchBbsNotices({ limit: 8 }), arg })
  }

  async hotPosts(e) {
    const arg = this.match(e, rule("热帖(?:\\s+#?(\\d+))?$"))?.[1] || ""
    return this.sendPosts(e, { kind: "hot", title: "社区热帖", loader: () => fetchBbsHot({ limit: 8 }), arg })
  }

  async guides(e) {
    const arg = this.match(e, rule("攻略帖?(?:\\s+#?(\\d+))?$"))?.[1] || ""
    return this.sendPosts(e, { kind: "guide", title: "精品攻略", loader: () => fetchBbsGuides({ limit: 8 }), arg })
  }

  async reminderStatus(e) {
    if (!this.enabled) return false
    if (!e?.group_id) {
      return e.reply("群定时提醒仅支持在群聊中查看和开关。", false, { at: false })
    }
    const res = getGroupReminders(e.group_id)
    if (!res.ok) {
      return e.reply("读取本群提醒状态失败（配置文件异常，请检查日志）。", false, { at: false })
    }
    const lines = [
      "【星布谷地 · 本群定时提醒】",
      ...REMINDER_TYPES.map((t) => `· ${REMINDER_LABELS[t]}：${res.config[t] ? "✅ 已开启" : "⬜ 未开启"}`),
      "",
      "管理指令（群管理/主人可用）：",
      "· p开启提醒 公告 / 菜价 / 活动 / 全部",
      "· p关闭提醒 公告 / 菜价 / 活动 / 全部"
    ]
    return e.reply(lines.join("\n"), false, { at: false })
  }

  async toggleReminder(e) {
    if (!this.enabled) return false
    if (!e?.group_id) {
      return e.reply("群定时提醒仅支持在群聊中设置。", false, { at: false })
    }
    if (!isGroupAdminOrMaster(e)) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("仅群主、群管理员或 Bot 主人可以调整本群定时提醒。", false, { at: false })
    }
    const m = this.match(e, rule("(开启|关闭)提醒(?:\\s+(.+))?$"))
    const enable = m?.[1] === "开启"
    const targets = parseReminderTarget(m?.[2] || "全部")
    if (!targets.length) {
      return e.reply("未识别的提醒类型，可选：公告、菜价、活动、全部。", false, { at: false })
    }
    const res = setGroupReminders(e.group_id, targets, enable)
    if (!res.ok) {
      void setMsgEmojiLike(e, EMOJI.NO)
      return e.reply("保存本群提醒设置失败，请稍后重试。", false, { at: false })
    }
    void setMsgEmojiLike(e, EMOJI.OK)
    const names = targets.map((t) => REMINDER_LABELS[t]).join("、")
    return e.reply(`已为本群${enable ? "开启" : "关闭"}：${names}`, false, { at: false })
  }

  async pushToGroup(groupId, msg) {
    const bot = globalThis.Bot
    const group = bot?.pickGroup?.(Number(groupId)) || bot?.pickGroup?.(String(groupId))
    if (!group?.sendMsg) return false
    try {
      await group.sendMsg(msg)
      return true
    } catch (err) {
      log.w(`群定时提醒发送失败(${groupId})：${err?.message || err}`)
      return false
    }
  }

  /** 每 15 分钟检查新官方公告与社区活动提醒（仅当存在订阅群时请求网络） */
  async pollNoticesAndActivities() {
    if (!this.enabled || this.conf?.reminder?.enabled === false) return
    const noticeGroups = subscribedGroups("notice")
    const activityGroups = subscribedGroups("activity")
    if (!noticeGroups.length && !activityGroups.length) return

    const loaded = loadReminderState()
    if (!loaded.ok) return
    const state = loaded.state
    let dirty = false

    // 1) 官方公告订阅推送
    if (noticeGroups.length) {
      try {
        const posts = await fetchBbsNotices({ limit: 8, useCache: false })
        const { fresh, seeded } = selectNewNotices(posts, state)
        if (seeded) dirty = true
        for (const p of fresh.slice(0, 3)) {
          const text = [
            `📢【星布谷地官方公告】`,
            p.title,
            p.summary ? p.summary : "",
            `直达链接：${p.url}`
          ].filter(Boolean).join("\n")
          let anyOk = false
          for (const gid of noticeGroups) {
            if (await this.pushToGroup(gid, text)) anyOk = true
          }
          if (anyOk) {
            markSent(state, "notice", p.postId)
            dirty = true
          }
        }
      } catch (err) {
        log.w(`定时检查官方公告失败：${err?.message || err}`)
      }
    }

    // 2) 社区活动提醒（新活动或 24h 内截止）
    if (activityGroups.length) {
      try {
        const list = await activities(20)
        const nowMs = Date.now()
        for (const act of list || []) {
          const id = String(act?.id || act?.title || "").trim()
          if (!id) continue
          const endMs = act?.end_time ? Date.parse(act.end_time) : NaN
          const isEndingSoon = Number.isFinite(endMs) && endMs > nowMs && endMs - nowMs <= 24 * 3600 * 1000
          const key = isEndingSoon ? `end:${id}` : `new:${id}`
          if (isAlreadySent(state, "activity", key, nowMs)) continue
          const header = isEndingSoon ? "⏰【星布谷地社区活动即将截止】" : "🎉【星布谷地新社区活动】"
          const text = [
            header,
            act.title || "未命名活动",
            act.end_time ? `截止时间：${act.end_time}` : "",
            act.reward ? `奖励：${String(act.reward).replace(/\n/g, " / ")}` : ""
          ].filter(Boolean).join("\n")
          let anyOk = false
          for (const gid of activityGroups) {
            if (await this.pushToGroup(gid, text)) anyOk = true
          }
          if (anyOk) {
            markSent(state, "activity", key, nowMs)
            dirty = true
          }
        }
      } catch (err) {
        log.w(`定时检查社区活动失败：${err?.message || err}`)
      }
    }

    if (dirty) saveReminderState(state)
  }

  /** 每日 05:30 菜价刷新前提醒 */
  async sendPriceResetReminder() {
    if (!this.enabled || this.conf?.reminder?.enabled === false) return
    const groups = subscribedGroups("price")
    if (!groups.length) return

    const loaded = loadReminderState()
    if (!loaded.ok) return
    const state = loaded.state
    const dayKey = `price-reset:${gameDay()}`
    if (isAlreadySent(state, "price", dayKey)) return

    const text = "🌅【星布谷地 · 菜价刷新提醒】\n距离 06:00 每日刷新还有 30 分钟，还没卖菜或打卡的小伙伴记得抓紧时间哦（发 p菜价榜 可查高价星空码）。"
    let anyOk = false
    for (const gid of groups) {
      if (await this.pushToGroup(gid, text)) anyOk = true
    }
    if (anyOk) {
      markSent(state, "price", dayKey)
      saveReminderState(state)
    }
  }
}
