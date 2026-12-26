/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 02:14:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-26 23:37:39
 * @FilePath: /petit-plugin/apps/daily.js
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */
import { PlanetApp, rule } from "../src/app/base.js"
import { dailyStore, splitTaskTokens } from "../src/daily/store.js"
import { dailyCard, dailyText } from "../src/render/dailyCard.js"
import { resolveHygAccount, boundRecord } from "../src/mys/context.js"
import { fetchHygIndex, fetchSignInfo } from "../src/mys/hygApi.js"
import { EMOJI, setMsgEmojiLike, reactOrReply } from "../src/utils/message.js"

const SYNC_COOLDOWN_MS = 5 * 60 * 1000
const lastAutoCheck = new Map()

/**
 * 每日日常清单（北京时间 06:00 自动重置）
 *   p日常                        查看今日日常清单（附带短码编号，绑 CK 自动同步签到与友邻）
 *   p打卡 <编号/名称…>           快捷批量打卡（支持 p打卡1 3 5、p打卡 1-4 与「全部友邻」）
 *   p日常 完成/打卡/勾选 <项…>   批量标记完成
 *   p取消打卡 / p日常 取消 <项…> 取消已完成标记
 *   p日常 忽略/恢复 <项…>        跨天长期忽略或恢复
 *   p日常 添加/删除 <名称>       自定义日常项
 *   p日常 同步友邻               从米游社同步最新入住友邻与签到状态
 */
export class Daily extends PlanetApp {
  constructor() {
    super({
      name: "星布谷地日常清单",
      dsc: "每日日常打卡清单，北京时间 06:00 重置",
      rule: [
        { reg: rule("日常\\s*(?:帮助|help)$"), fnc: "showHelp" },
        { reg: rule("日常\\s*同步(?:友邻)?$"), fnc: "syncMys" },
        { reg: rule("(?:日常\\s*(?:完成|打卡|勾选|做完)|打卡)\\s*(.+)$"), fnc: "markDone" },
        { reg: rule("打卡$"), fnc: "punchHint" },
        { reg: rule("(?:日常\\s*(?:取消|撤销|未完成)|(?:取消|撤销)打卡)\\s*(.+)$"), fnc: "markUndone" },
        { reg: rule("日常\\s*忽略\\s*(.+)$"), fnc: "ignoreTask" },
        { reg: rule("日常\\s*(?:恢复|取消忽略)\\s*(.+)$"), fnc: "restoreTask" },
        { reg: rule("日常\\s*(?:添加|新增)\\s+(.+)$"), fnc: "addCustom" },
        { reg: rule("日常\\s*(?:删除|移除)\\s+(.+)$"), fnc: "removeCustom" },
        { reg: rule("(?:日常|日常清单|每日清单)$"), fnc: "showDaily" }
      ]
    })
  }

  uid(e) {
    return String(e?.user_id || e?.sender?.user_id || "")
  }

  /** 尝试通过米游社 CK 同步签到状态与入住友邻（静默容错，不阻断主流程） */
  async trySyncAccount(qq, { forceNeighbors = false, forceSign = false } = {}) {
    const acc = await resolveHygAccount(qq).catch(() => null)
    if (!acc) return { bound: false, nickname: "", synced: [] }

    const prevView = dailyStore.getView(qq)
    const signTask = prevView.groups.flatMap((g) => g.items).find((t) => t.id === "mys_sign")
    const needSign = forceSign || (signTask && !signTask.done)
    const needNeighbors = forceNeighbors || !prevView.hasSyncedNeighbors

    const now = Date.now()
    const prevCheck = lastAutoCheck.get(qq) || 0
    if (!forceNeighbors && !forceSign && now - prevCheck < SYNC_COOLDOWN_MS) {
      return { bound: true, nickname: acc.nickname || "", synced: [] }
    }
    if (needSign || needNeighbors) {
      lastAutoCheck.set(qq, now)
    }

    const payload = {}
    const tasks = []
    const errors = []

    if (needSign) {
      tasks.push(
        fetchSignInfo(acc.ck, acc.uid, acc.region)
          .then((info) => {
            if (info?.isSign) payload.signDone = true
          })
          .catch((err) => {
            errors.push(err?.message || String(err))
          })
      )
    }
    if (needNeighbors) {
      tasks.push(
        fetchHygIndex(acc.ck, acc.uid, acc.region)
          .then((idx) => {
            if (idx?.npcList?.length) payload.neighbors = idx.npcList
          })
          .catch((err) => {
            errors.push(err?.message || String(err))
          })
      )
    }

    if (tasks.length) {
      await Promise.all(tasks)
      const res = dailyStore.applyAutoSync(qq, payload)
      return {
        bound: true,
        nickname: acc.nickname || "",
        synced: res.syncedDone,
        neighborCount: res.neighborCount,
        errors
      }
    }
    return { bound: true, nickname: acc.nickname || "", synced: [], errors }
  }

  localCardMeta(e, qq, view) {
    const rec = boundRecord(qq)
    return {
      playerName: rec?.nickname || e?.sender?.card || e?.sender?.nickname || "",
      mysBound: Boolean(rec?.ck || view?.hasSyncedNeighbors)
    }
  }

  async replyCard(e, qq, { view = null, playerName = "", mysBound = false, text = "" } = {}) {
    const v = view || dailyStore.getView(qq)
    return this.sendCard(e, dailyCard(v, { playerName, mysBound }), {
      tag: "daily",
      text: text || dailyText(v, { playerName })
    })
  }

  async showDaily(e) {
    if (!this.enabled) return false
    const qq = this.uid(e)
    const sync = await this.trySyncAccount(qq)
    return this.replyCard(e, qq, {
      playerName: sync.nickname || e?.sender?.card || e?.sender?.nickname || "",
      mysBound: sync.bound
    })
  }

  async syncMys(e) {
    if (!this.enabled) return false
    const qq = this.uid(e)
    const acc = await resolveHygAccount(qq).catch(() => null)
    if (!acc) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("还没绑定米游社账号，先发 p绑定ck <Cookie> 即可自动同步入住友邻与签到状态。", false, { at: false })
    }
    const ack = await reactOrReply(e, EMOJI.TEA, "正在同步米游社友邻与签到状态…", { recallSec: 20 })
    const sync = await this.trySyncAccount(qq, { forceNeighbors: true, forceSign: true })
    void ack.recallNow()
    if (sync.errors?.length && !sync.neighborCount && !sync.synced.length) {
      void setMsgEmojiLike(e, EMOJI.NO)
      return e.reply("同步米游社数据失败，可能是 Cookie 已失效或接口异常，请稍后再试或私聊重新 p绑定ck。", false, { at: false })
    }
    void setMsgEmojiLike(e, EMOJI.OK)
    return this.replyCard(e, qq, {
      playerName: sync.nickname || e?.sender?.card || e?.sender?.nickname || "",
      mysBound: true
    })
  }

  formatBatchResult(actionLabel, res) {
    const lines = []
    if (res.updated.length) {
      lines.push(`已${actionLabel}：${res.updated.join("、")}`)
    }
    if (res.unchanged.length) {
      lines.push(`无需变动：${res.unchanged.join("、")}`)
    }
    if (res.ambiguous.length) {
      for (const a of res.ambiguous) {
        lines.push(`「${a.token}」匹配到多项：${a.candidates.join(" / ")}，请写更具体一点`)
      }
    }
    if (res.missed.length) {
      lines.push(`未找到：${res.missed.join("、")}`)
    }
    lines.push(`今日进度：${res.view.doneCount}/${res.view.totalCount}${res.view.allDone ? " ✦ 今日全清！" : ""}`)
    return lines.join("\n")
  }

  formatUnmatchedNote(res) {
    const lines = []
    for (const a of res.ambiguous || []) {
      lines.push(`「${a.token}」匹配到多项：${a.candidates.join(" / ")}，请写更具体一点`)
    }
    if (res.missed?.length) {
      lines.push(`未找到：${res.missed.join("、")}`)
    }
    return lines.join("\n")
  }

  async replyBatchMutation(e, qq, actionLabel, res, { partyOnAllDone = false } = {}) {
    if (res.updated.length) {
      void setMsgEmojiLike(e, partyOnAllDone && res.view.allDone ? EMOJI.PARTY : EMOJI.OK)
      const meta = this.localCardMeta(e, qq, res.view)
      const sent = await this.replyCard(e, qq, {
        view: res.view,
        ...meta,
        text: this.formatBatchResult(actionLabel, res)
      })
      const note = this.formatUnmatchedNote(res)
      if (note) await e.reply(note, false, { at: false })
      return sent
    }
    if (res.missed.length || res.ambiguous.length) void setMsgEmojiLike(e, EMOJI.SHRUG)
    else void setMsgEmojiLike(e, EMOJI.OK)
    return e.reply(this.formatBatchResult(actionLabel, res), false, { at: false })
  }

  async punchHint(e) {
    if (!this.enabled) return false
    return e.reply(
      "用法：p打卡 1 3 5 或 p打卡 1-4 或 p打卡 种田 砍树\n先发 p日常 查看各项编号，取消用 p取消打卡 1。",
      false,
      { at: false }
    )
  }

  async markDone(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:日常\\s*(?:完成|打卡|勾选|做完)|打卡)\\s*(.+)$"))
    const tokens = splitTaskTokens(m?.[1])
    if (!tokens.length) return this.punchHint(e)
    const qq = this.uid(e)
    const res = dailyStore.setTasksDone(qq, tokens, true)
    return this.replyBatchMutation(e, qq, "打卡", res, { partyOnAllDone: true })
  }

  async markUndone(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:日常\\s*(?:取消|撤销|未完成)|(?:取消|撤销)打卡)\\s*(.+)$"))
    const tokens = splitTaskTokens(m?.[1])
    if (!tokens.length) return e.reply("用法：p取消打卡 1 3 或 p日常 取消 <编号/名称…>", false, { at: false })
    const qq = this.uid(e)
    const res = dailyStore.setTasksDone(qq, tokens, false)
    return this.replyBatchMutation(e, qq, "取消打卡", res)
  }

  async ignoreTask(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("日常\\s*忽略\\s*(.+)$"))
    const tokens = splitTaskTokens(m?.[1])
    if (!tokens.length) return e.reply("用法：p日常 忽略 <编号/名称…>（长期隐藏，跨天不重置）", false, { at: false })
    const qq = this.uid(e)
    const res = dailyStore.setTasksIgnored(qq, tokens, true)
    return this.replyBatchMutation(e, qq, "长期忽略", res)
  }

  async restoreTask(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("日常\\s*(?:恢复|取消忽略)\\s*(.+)$"))
    const tokens = splitTaskTokens(m?.[1])
    if (!tokens.length) return e.reply("用法：p日常 恢复 <名称…>", false, { at: false })
    const qq = this.uid(e)
    const res = dailyStore.setTasksIgnored(qq, tokens, false)
    return this.replyBatchMutation(e, qq, "恢复", res)
  }

  async addCustom(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("日常\\s*(?:添加|新增)\\s+(.+)$"))
    const name = (m?.[1] || "").trim()
    const qq = this.uid(e)
    const res = dailyStore.addCustomTask(qq, name)
    if (!res.ok) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply(res.reason, false, { at: false })
    }
    void setMsgEmojiLike(e, EMOJI.OK)
    const meta = this.localCardMeta(e, qq, res.view)
    return this.replyCard(e, qq, {
      view: res.view,
      ...meta,
      text: `已添加自定义日常「${res.task.name}」（今日进度 ${res.view.doneCount}/${res.view.totalCount}）`
    })
  }

  async removeCustom(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("日常\\s*(?:删除|移除)\\s+(.+)$"))
    const name = (m?.[1] || "").trim()
    const qq = this.uid(e)
    const res = dailyStore.removeCustomTask(qq, name)
    if (!res.ok) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply(res.reason, false, { at: false })
    }
    void setMsgEmojiLike(e, EMOJI.OK)
    const meta = this.localCardMeta(e, qq, res.view)
    return this.replyCard(e, qq, {
      view: res.view,
      ...meta,
      text: `已删除自定义日常「${res.removed.name}」`
    })
  }

  async showHelp(e) {
    if (!this.enabled) return false
    return e.reply(
      [
        "【每日日常清单】每日北京时间 06:00 自动重置",
        "· p日常 —— 查看今日打卡清单卡片（每项右侧附带短码编号）",
        "· p打卡 <编号/项…> —— 快捷批量打卡（如 p打卡 1 3 5、p打卡1 3 5、p打卡 1-4、p打卡 全部友邻）",
        "· p取消打卡 <编号/项…> —— 撤销已完成标记（同 p日常 取消）",
        "· p日常 忽略 <编号/项…> —— 长期忽略（跨天保持生效）",
        "· p日常 恢复 <项…> —— 恢复已忽略的项",
        "· p日常 添加 / 删除 <名称> —— 自定义日常项",
        "· p日常 同步友邻 —— 从米游社同步入住友邻与签到状态"
      ].join("\n"),
      false,
      { at: false }
    )
  }
}
