/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-25 17:25:15
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 15:31:50
 * @FilePath: /petit-plugin/apps/mys.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { PlanetApp, rule } from "../src/app/base.js"
import { pluginRoot } from "../src/config/config.js"
import { renderProfileCardHtml } from "../src/render/profileCard.js"
import { fetchPlanetAll, cacheNpcIcon, cacheAvatar, regionName, exchangeCdkey } from "../src/mys/hygApi.js"
import { allCodes } from "../src/codex/store.js"
import { isExpired } from "../src/site/time.js"
import { rolesByCookie, HYG_BIZ } from "../src/mys/account.js"
import { resolveHygAccount, setBoundRecord, removeBoundRecord } from "../src/mys/context.js"
import { parseQueryTarget, resolveTargetSelfIdentity, resolveTargetAccount } from "../src/mys/target.js"
import { log, containsCookieSecret } from "../src/utils/logger.js"
import { EMOJI, setMsgEmojiLike, recallMessage, reactOrReply } from "../src/utils/message.js"
import { canQueryOthers, othersDeniedMessage } from "../src/utils/permission.js"

/** 万象收藏分类图标/配色 */
const CAT_ICON = { 1: "🐾", 2: "🌱", 3: "🍲", 4: "🪑", 5: "👕", 6: "🧳" }
const CAT_COLOR = { 1: "#4FAE8B", 2: "#79A83F", 3: "#C98E2C", 4: "#B27433", 5: "#B87E5C", 6: "#6D83A3" }


/**
 * 米游社指令
 *   p绑定ck <Cookie> | p解绑ck
 *   p资料|战绩|名片 [uid]
 *   p签到 | p签到奖励
 *   p兑换 <码> | p一键兑换
 */
export class Mys extends PlanetApp {
  constructor() {
    super({
      name: "星布谷地米游社",
      dsc: "绑定米游社 Cookie，查询星球名片与每日签到",
      rule: [
        { reg: rule("(?:绑定\\s*(?:ck|cookie)|ck\\s*绑定)\\s+([\\s\\S]+)$"), fnc: "bindCookie" },
        { reg: rule("(?:绑定|设置)[\\s\\S]*(?:cookie_token|ltoken|stoken|ltuid|account_id|e_hyg_token)\\s*[=＝][\\s\\S]*$"), fnc: "interceptMisplacedCookie" },
        { reg: rule("(?:解绑|删除)\\s*(?:ck|cookie)$"), fnc: "unbindCookie" },
        { reg: rule("(?:米游社资料|资料|战绩|名片)(?:\\s*(.+))?$"), fnc: "profile" },
        { reg: rule("(?:一键兑换|全部兑换|兑换全部|兑换码一键(?:使用|兑换)|一键使用兑换码)$"), fnc: "redeemAll" },
        { reg: rule("(?:兑换码使用|使用兑换码|兑换|cdk-u)(?:\\s+(\\S+))?$"), fnc: "redeemOne" },
        { reg: rule("(?:米游社)?签到奖励$"), fnc: "signCalendar" },
        { reg: rule("(?:米游社)?签到$"), fnc: "dailySign" }
      ]
    })
  }

  key(e) {
    return String(e.user_id || e.sender?.user_id || "")
  }

  /** 拦截群聊中误发的米游社 Cookie，尝试自动撤回并不回显原文 */
  async guardGroupCookie(e) {
    const recalled = await recallMessage(e, e.message_id)
    if (!recalled) void setMsgEmojiLike(e, EMOJI.ALERT)
    log.w(`已拦截群聊(${e.group_id || "unknown"})中用户(${this.key(e)})误发的 Cookie 凭据，自动撤回=${recalled}`)
    return e.reply(
      [
        "检测到你在群聊中发送了米游社 Cookie，出于账号安全已拦截且未保存。",
        recalled ? "已尝试自动撤回该消息，仍建议尽快重置 Cookie。" : "请立即手动撤回该消息，并尽快重置 Cookie。",
        "如需绑定，请通过私聊发送：p绑定ck <Cookie>"
      ].join("\n"),
      false,
      { at: false }
    )
  }

  /** 拦截误把 Cookie 填进 p绑定星空码 等其他绑定指令的情况 */
  async interceptMisplacedCookie(e) {
    if (!this.enabled) return false
    if (!containsCookieSecret(this.rawMsg(e))) return false
    if (e.isGroup) return this.guardGroupCookie(e)
    void setMsgEmojiLike(e, EMOJI.ALERT)
    return e.reply("检测到疑似米游社 Cookie，请使用 p绑定ck <Cookie> 绑定（勿填入星空码指令）。", false, { at: false })
  }

  /** p绑定ck <Cookie> */
  async bindCookie(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:绑定\\s*(?:ck|cookie)|ck\\s*绑定)\\s+([\\s\\S]+)$"))
    const ck = (m?.[1] || "").trim()
    if (!ck) return e.reply("用法：p绑定ck <米游社 Cookie>（请私聊发送）", false, { at: false })
    if (e.isGroup && containsCookieSecret(ck)) {
      return this.guardGroupCookie(e)
    }
    if (!/ltuid=|ltoken=|cookie_token=/.test(ck)) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("这不像米游社 Cookie 哦，需要包含 ltuid / ltoken / cookie_token。", false, { at: false })
    }

    const ack = await reactOrReply(e, EMOJI.TEA, "正在验证 Cookie 并同步星布谷地角色…", { recallSec: 20 })
    let roles
    try {
      roles = await rolesByCookie(ck)
    } catch (err) {
      void ack.recallNow()
      void setMsgEmojiLike(e, EMOJI.NO)
      return e.reply(`Cookie 无效：${err.message}`, false, { at: false })
    }
    void ack.recallNow()
    const hyg = roles.filter((r) => HYG_BIZ.has(r.biz))
    if (!hyg.length) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("这个账号没有绑定星布谷地角色，换一个号试试。", false, { at: false })
    }

    setBoundRecord(this.key(e), { ck, role: hyg[0] })
    void setMsgEmojiLike(e, EMOJI.OK)
    return e.reply(
      [
        "Cookie 绑定成功！",
        `星布谷地角色：${hyg[0].nickname || "—"}　UID ${hyg[0].uid}　${regionName(hyg[0].region)}`,
        "",
        "现在可以发：p资料 / p名片 / p签到"
      ].join("\n"),
      false,
      { at: false }
    )
  }

  async unbindCookie(e) {
    if (!this.enabled) return false
    if (!removeBoundRecord(this.key(e))) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("你还没绑定 Cookie。", false, { at: false })
    }
    void setMsgEmojiLike(e, EMOJI.OK)
    return e.reply("已解绑 Cookie。", false, { at: false })
  }

  /**
   * 取当前用户的 cookie
   *   1. 本插件 p绑定ck 的记录
   *   2. genshin 插件里已选的星布谷地角色（gameKey = pet）优先匹配
   *   3. 本机 Yunzai 已绑定账号里第一个星布谷地角色
   */
  async resolveCookie(e) {
    return resolveHygAccount(this.key(e))
  }

  /** p资料 / p名片 [@群友 / QQ / UID / 星空码] */
  async profile(e) {
    if (!this.enabled) return false
    const rawArg = (this.match(e, rule("(?:米游社资料|资料|战绩|名片)(?:\\s*(.+))?$"))?.[1] || "").trim()
    const selfQQ = this.key(e)
    const target = parseQueryTarget(e, rawArg)
    if (target.kind === "invalid") {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply("用法：p名片 [@群友 / QQ / UID / 星空码]", false, { at: false })
    }

    const { isSelf, ownerQQ } = resolveTargetSelfIdentity(target, selfQQ)
    if (!isSelf && !canQueryOthers(e, ownerQQ || target.value, this.conf?.query?.others)) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply(othersDeniedMessage(this.conf?.query?.others, "查询他人资料"), false, { at: false })
    }

    const { account: ctx } = await resolveTargetAccount(target, { selfQQ, conf: this.conf })
    if (!ctx) {
      return e.reply(
        isSelf
          ? [
              "还没绑定米游社 Cookie。",
              "发 p绑定ck <Cookie> 绑定后就能查星球名片和签到。",
              "（也可以先在本机绑定过 Cookie 的号里自动找）"
            ].join("\n")
          : target.kind === "number"
            ? "未在本机找到该账号（如按 UID 查询，请先让对方发一次 p名片，或直接 @群友）。"
            : "对方尚未在本机绑定米游社账号，无法查询其星球名片。",
        false,
        { at: false }
      )
    }

    const { index, roleInfo, card, loginExpired } = await fetchPlanetAll(ctx.ck, ctx.uid, ctx.region || "prod_gf_cn", ctx.ltuid)
    if (!index && !roleInfo && !card) {
      return e.reply(
        loginExpired
          ? "Cookie 已失效，请重新发 p绑定ck <Cookie> 绑定。"
          : "米游社暂时没有返回数据，请稍后再试（如一直失败可尝试重新 p绑定ck）。",
        false,
        { at: false }
      )
    }

    // 友邻
    let nbList = []
    if (index?.npcList?.length) {
      for (const n of index.npcList) {
        const p = await cacheNpcIcon(n.icon, n.id)
        nbList.push({
          name: n.name,
          image: p ? (p.startsWith("http") || p.startsWith("file:") ? p : pathToFileURL(p).href) : "",
          emoji: "🐾",
          favorText: n.favorLevel ? `牵绊 Lv.${n.favorLevel}` : "已入住"
        })
      }
    }
    // 头像
    let avatar = ""
    if (roleInfo?.avatar) {
      const p = await cacheAvatar(roleInfo.avatar, ctx.uid)
      avatar = p ? (p.startsWith("http") || p.startsWith("file:") ? p : pathToFileURL(p).href) : ""
    }

    const codex = index?.codex
    const categories = (codex?.categories || []).map((c) => ({
      name: c.name,
      icon: CAT_ICON[c.type] || "✦",
      color: CAT_COLOR[c.type] || "#9eaa76",
      owned: c.owned,
      total: c.total
    }))

    const st = card?.stats || {}
    const num = (v) => {
      const n = Number(String(v ?? "").replace(/[,%\s]/g, ""))
      return Number.isFinite(n) ? n : null
    }
    const days = num(st["入住天数"]) ?? roleInfo?.loginDays ?? 0
    const houseScore = st["房屋评分"] != null && String(st["房屋评分"]).trim() !== "" ? String(st["房屋评分"]) : "—"
    const friendCount = num(st["入住友邻数"]) ?? nbList.length

    const data = {
      title: "星布谷地",
      playerName: roleInfo?.nickname || card?.nickname || e.sender?.card || "种星人",
      avatar,
      uid: ctx.uid,
      planetTag: `${roleInfo?.galaxyName || "未知"}星系`,
      planetName: roleInfo?.landName ? `${roleInfo.landName}星` : "待命名星球",
      daysSettled: String(days),
      treeLevel: String(roleInfo?.treeLevel ?? "—"),
      houseRating: houseScore,
      friendCount: String(friendCount),
      avatarEmoji: "🌱",
      online: Boolean(roleInfo?.isOnline),
      neighbors: nbList,
      neighborTitle: "入住友邻",
      collectTitle: "万象收藏",
      collectPending: !codex,
      collectNote: codex ? "*继续探索星海，解锁更多万象收藏吧~" : "米游社暂未返回万象收藏数据",
      collection: { owned: codex?.owned || 0, total: codex?.total || 0, score: codex?.score || 0 },
      categories
    }

    const text = [
      `【星布谷地名片】${data.playerName}${data.online ? "（在线）" : ""}`,
      `UID：${ctx.uid}　${data.planetTag}　${data.planetName}`,
      `已入住 ${data.daysSettled} 天　露卡树 ${data.treeLevel} 级　房屋评分 ${data.houseRating}`,
      codex ? `万象收藏 ${codex.owned}/${codex.total}（${codex.percent.toFixed(1)}%）收藏值 ${codex.score}` : ""
    ].filter(Boolean).join("\n")

    return this.sendCard(e, renderProfileCardHtml(data), { tag: "profile-card", text })
  }


  /** 已兑换记录（按 uid 存，避免重复请求） */
  usedFile() {
    return path.join(pluginRoot, "data", "cdk-used.json")
  }
  loadUsed(uid) {
    try {
      const db = JSON.parse(fs.readFileSync(this.usedFile(), "utf8"))
      return new Set(db[uid] || [])
    } catch {
      return new Set()
    }
  }
  saveUsed(uid, set) {
    try {
      let db = {}
      try {
        db = JSON.parse(fs.readFileSync(this.usedFile(), "utf8"))
      } catch {
        /* 新建 */
      }
      db[uid] = [...set]
      fs.mkdirSync(path.dirname(this.usedFile()), { recursive: true })
      fs.writeFileSync(this.usedFile(), JSON.stringify(db, null, 1), "utf8")
    } catch {
      /* 写不进去不影响兑换 */
    }
  }

  /** p兑换 <码> */
  async redeemOne(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:兑换码使用|使用兑换码|兑换|cdk-u)(?:\\s+(\\S+))?$"))
    const cdkey = (m?.[1] || "").trim()
    if (!cdkey) {
      return e.reply(["用法：p兑换 <兑换码>", "一键兑换全部可用码：p一键兑换"].join("\n"), false, { at: false })
    }
    const ctx = await this.resolveCookie(e)
    if (!ctx) return e.reply("还没绑定 Cookie，发 p绑定ck <Cookie> 先绑定。", false, { at: false })

    const r = await exchangeCdkey(ctx.ck, ctx.uid, ctx.region || "prod_gf_cn", cdkey)
    const used = this.loadUsed(ctx.uid)
    if (r.ok || r.kind === "already") {
      used.add(cdkey.toUpperCase())
      this.saveUsed(ctx.uid, used)
    }
    void setMsgEmojiLike(e, r.ok ? EMOJI.PARTY : r.kind === "already" ? EMOJI.OK : EMOJI.NO)
    return e.reply(
      [`【兑换${r.label}】`, `UID ${ctx.uid}`, `兑换码：${cdkey}`, `结果：${r.detail}`].join("\n"),
      false,
      { at: false }
    )
  }

  /** p一键兑换 */
  async redeemAll(e) {
    if (!this.enabled) return false
    const ctx = await this.resolveCookie(e)
    if (!ctx) return e.reply("还没绑定 Cookie，发 p绑定ck <Cookie> 先绑定。", false, { at: false })

    const isCn = (ctx.region || "prod_gf_cn") === "prod_gf_cn"
    const all = allCodes().filter((c) => c.code)

    const usable = all.filter((c) => {
      // 已过期
      if (isExpired(c.expires)) return false
      // 国服账号跳过国际服专属码
      const blob = `${c.scope || ""}${c.note || ""}${c.reward || ""}`
      if (isCn && /国际服|global|PTPL1204/i.test(blob) && !/国服/.test(blob)) return false
      return true
    })
    const codes = usable.map((c) => c.code)
    const skippedRegion = all.length - usable.length
    if (!codes.length) return e.reply("当前没有可用的兑换码，发 p同步数据 拉一次最新数据。", false, { at: false })

    const used = this.loadUsed(ctx.uid)
    const todo = codes.filter((c) => !used.has(c.toUpperCase()))
    if (!todo.length) {
      void setMsgEmojiLike(e, EMOJI.OK)
      return e.reply(`这 ${codes.length} 个兑换码都兑换过了。`, false, { at: false })
    }

    void setMsgEmojiLike(e, EMOJI.TEA)
    await e.reply(`开始一键兑换：共 ${todo.length} 个（已跳过 ${codes.length - todo.length} 个换过的${skippedRegion ? `、${skippedRegion} 个国际服码` : ""}）…`, false, { at: false })

    const results = []
    for (const code of todo) {
      const r = await exchangeCdkey(ctx.ck, ctx.uid, ctx.region || "prod_gf_cn", code)
      results.push({ code, ...r })
      if (r.ok || r.kind === "already") {
        used.add(code.toUpperCase())
        this.saveUsed(ctx.uid, used)
      }
      // 接口有频率限制，逐个之间停一下
      if (todo.indexOf(code) < todo.length - 1) await new Promise((res) => setTimeout(res, 6000))
    }

    const ok = results.filter((r) => r.ok)
    void setMsgEmojiLike(e, ok.length ? EMOJI.PARTY : EMOJI.OK)
    const lines = [
      `【一键兑换完成】UID ${ctx.uid}`,
      `成功 ${ok.length} / 共 ${results.length}`,
      "",
      ...results.map((r) => `${r.ok ? "✓" : "·"} ${r.code}　${r.label}${r.ok ? "" : `：${r.detail}`}`)
    ]
    return e.reply(lines.join("\n"), false, { at: false })
  }
  /** p签到 */
  async dailySign(e) {
    if (!this.enabled) return false
    const ctx = await this.resolveCookie(e)
    if (!ctx) return e.reply("还没绑定 Cookie，发 p绑定ck <Cookie> 先绑定。", false, { at: false })

    const { signHyg } = await import("../src/mys/hygApi.js")
    try {
      const r = await signHyg(ctx.ck, ctx.uid, ctx.region || "prod_gf_cn")
      void setMsgEmojiLike(e, r.already ? EMOJI.OK : EMOJI.PARTY)
      return e.reply(
        [
          r.already ? "今天已经签过啦～" : "签到成功！",
          `UID ${ctx.uid}　第 ${r.day} 天`,
          r.reward ? `今日奖励：${r.reward}` : ""
        ].filter(Boolean).join("\n"),
        false,
        { at: false }
      )
    } catch (err) {
      void setMsgEmojiLike(e, EMOJI.NO)
      return e.reply(`签到失败：${err.message}`, false, { at: false })
    }
  }

  /** p签到奖励 */
  async signCalendar(e) {
    if (!this.enabled) return false
    const ctx = await this.resolveCookie(e)
    if (!ctx) return e.reply("还没绑定 Cookie，发 p绑定ck <Cookie> 先绑定。", false, { at: false })

    const { signHome } = await import("../src/mys/hygApi.js")
    try {
      const awards = await signHome(ctx.ck)
      if (!awards.length) return e.reply("取不到本月签到奖励。", false, { at: false })
      const lines = ["【本月签到奖励】"]
      awards.forEach((a, i) => lines.push(`第 ${i + 1} 天：${a.name} ×${a.cnt}`))
      return e.reply(lines.join("\n"), false, { at: false })
    } catch (err) {
      return e.reply(`取奖励失败：${err.message}`, false, { at: false })
    }
  }
}
