/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-26 02:13:53
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 00:16:14
 * @FilePath: /petit-plugin/apps/community.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import { PlanetApp, rule, PREFIX } from "../src/app/base.js"
import {
  priceCard, rankCard, activityCard, communityText, priceRankText, shopText, shopGalleryCard, shopStarCodesText,
  featuredFlowersCard, featuredFlowersText, workshopCard, workshopText
} from "../src/render/communityCard.js"
import { marketPriceCard, marketText, myMarketCard, myMarketText } from "../src/render/marketCard.js"
import { vegetablePrices, shopItems, rankings, activities, wantedItems, consignmentItems, featuredFlowers, planetShare } from "../src/site/api.js"
import {
  publishPrice,
  publishShopItem,
  publishConsignment,
  publishWanted,
  publishTeam,
  publishInvite
} from "../src/site/publish.js"
import { getStarCode, setStarCode, removeStarCode, isValidStarCode } from "../src/site/starcode.js"
import { parseShopArgs, parseTeamArgs } from "../src/site/query.js"
import { resolveCodexAlias } from "../src/codex/aliases.js"
import { collectPrices, groupPricesByCrop, groupShopByCode, dedupeShopGroups, paginateGroups, groupFeaturedFlowers } from "../src/site/transform.js"
import { fillIcons } from "../src/site/icons.js"
import { getHygToken, fetchMarketHomeForAccount, fetchGoodsList, fetchOfficialCropPrices } from "../src/mys/marketApi.js"
import {
  publishLimiter,
  validatePricePairs,
  validateTradeItem,
  validateTeamPayload,
  validateInviteCode
} from "../src/site/ugcGuard.js"
import { resolveHygAccount, boundRecord } from "../src/mys/context.js"
import { parseQueryTarget, resolveTargetSelfIdentity, resolveTargetAccount } from "../src/mys/target.js"
import { log } from "../src/utils/logger.js"
import { EMOJI, setMsgEmojiLike, extractMessageIds } from "../src/utils/message.js"
import { canQueryOthers, othersDeniedMessage } from "../src/utils/permission.js"

/**
 * 星谷社区与市集指令
 * 市集：p菜价 / p商店 / p我的商店 / p社区商店 / p排行 / p社区活动
 * 绑定：p绑定星空码 <码> / p我的星空码 / p解绑星空码
 * 发布：p菜价 发布 / p商店 发布 / p寄售 发布 / p求购 发布 / p组队 发布 / p邀请码 <码>
 */
export class Community extends PlanetApp {
  constructor() {
    super({
      name: "星布谷地社区",
      dsc: "菜价、商店、排行、活动查询与发布",
      rule: [
        { reg: rule("(?:绑定|设置)星空码\\s*([A-Za-z0-9]{6,12})$"), fnc: "bindStarCode" },
        { reg: rule("我的星空码$"), fnc: "myStarCode" },
        { reg: rule("解绑星空码$"), fnc: "unbindStarCode" },

        { reg: rule("(?:今日)?菜价\\s*发布\\s+(.+)$"), fnc: "publishPrice" },
        { reg: rule("(?:社区)?商店\\s*发布\\s+(.+)$"), fnc: "publishShop" },
        { reg: rule("寄售\\s*发布\\s+(.+)$"), fnc: "publishConsign" },
        { reg: rule("求购\\s*发布\\s+(.+)$"), fnc: "publishWant" },
        { reg: rule("组队\\s*发布\\s+(.+)$"), fnc: "publishTeam" },
        { reg: rule("邀请码\\s+([A-Za-z0-9]{4,20})$"), fnc: "publishInvite" },

        { reg: rule("(?:今日)?菜价(?:榜|排行)(?:\\s+(\\d+))?$"), fnc: "priceRank" },
        { reg: rule("(?:今日)?菜价(?:\\s+(.+))?$"), fnc: "price" },
        { reg: rule("(?:寄售|求购)(?:\\s+(\\S+))?$"), fnc: "tradeList" },
        { reg: rule("(?:花卉种子|特色花卉)(?:\\s+(.+))?$"), fnc: "featuredFlowers" },
        { reg: rule("(?:谷地工坊|星球分享)(?:\\s+(.+))?$"), fnc: "planetWorkshop" },
        { reg: rule("(?:(?:社区)?商店\\s*小栖地|小栖地商店)(?:\\s+(.+))?$"), fnc: "habitatShop" },
        { reg: rule("社区商店(?:\\s+(.+))?$"), fnc: "communityShop" },
        { reg: rule("(?:(?:我的|自己|他的|她的|[Tt][Aa]的|别人|他人)(?:的)?|(?:查看|看))?(?:格[连林])?商店(?:\\s*(.+))?$"), fnc: "myShop" },
        { reg: rule("排行(?:\\s+(\\S+))?$"), fnc: "ranking" },
        { reg: rule("社区活动(?:\\s+(.+))?$"), fnc: "activity" }
      ]
    })
  }

  qq(e) {
    return String(e.user_id || e.sender?.user_id || "")
  }

  /** 本机 p绑定ck 记录里的角色信息 */
  boundAccount(e) {
    return boundRecord(this.qq(e))
  }

  /** 发布所需的身份：星空码 + UID + 昵称 */
  /**
   * 发布所需的身份：星空码 + UID + 昵称
   * 星空码优先用官方市集的访问码（就是账号自己的码），取不到才用手动绑定的。
   */
  async identity(e) {
    const acc = await resolveHygAccount(this.qq(e))
    let starCode = getStarCode(this.qq(e))?.starCode || ""

    if (!starCode && acc) {
      const home = await this.marketHome(e)
      if (home?.visitCode) {
        starCode = home.visitCode
        setStarCode(this.qq(e), starCode, acc.nickname || home.player?.nickname || "", acc.uid || home.player?.uid || "")
      }
    }

    if (!starCode) return null
    return {
      starCode,
      uid: acc?.uid || getStarCode(this.qq(e))?.uid || "",
      gameName: acc?.nickname || getStarCode(this.qq(e))?.gameName || ""
    }
  }

  /** 官方商品柜全服挂单，转成社区数据结构；取不到返回空数组 */
  async officialGoods(e) {
    try {
      const acc = await resolveHygAccount(this.qq(e))
      if (!acc) return []
      const token = await getHygToken(acc.ck, acc.uid, acc.region)
      if (!token) return []
      const list = await fetchGoodsList(token)
      return list.map((g) => ({
        item_name: g.name,
        item_count: g.count ?? 1,
        star_code: g.visitCode,
        author_name: g.nickname,
        author_uid: g.uid,
        catalog_category: g.category,
        _official: true
      }))
    } catch {
      return []
    }
  }

  /** 拉官方市集首页数据（带 60s 内存缓存），拿不到返回 null */
  async marketHome(e) {
    const acc = await resolveHygAccount(this.qq(e))
    if (!acc) return null
    return fetchMarketHomeForAccount(acc)
  }

  /** 没有星空码时的统一提示 */
  async needStarCode(e) {
    return e.reply(
      [
        "发布需要先绑定星空码。",
        "",
        "星空码在游戏内「星球 → 分享」里，是一串 8 位字母数字。",
        "米游社接口不返回星空码，只能手动填。",
        "",
        "绑定：p绑定星空码 <你的星空码>"
      ].join("\n"),
      false,
      { at: false }
    )
  }

  // ── 星空码 ───────────────────────────────────────

  async bindStarCode(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:绑定|设置)星空码\\s*([A-Za-z0-9]{6,12})$"))
    const code = (m?.[1] || "").trim().toUpperCase()
    if (!isValidStarCode(code)) {
      return e.reply("星空码格式不对，应该是 8 位字母数字，例如 p绑定星空码 VVD7MADJ", false, { at: false })
    }
    const acc = this.boundAccount(e)
    const rec = setStarCode(this.qq(e), code, acc?.nickname || "", acc?.uid || "")
    void setMsgEmojiLike(e, EMOJI.OK)
    return e.reply(
      [
        "星空码绑定成功",
        `星空码：${rec.starCode}`,
        acc?.nickname ? `角色：${acc.nickname}` : "",
        acc?.uid ? `UID：${acc.uid}` : "",
        "",
        "现在可以发布：p菜价 发布 辣椒 18",
        "撤销绑定：p解绑星空码"
      ]
        .filter(Boolean)
        .join("\n"),
      false,
      { at: false }
    )
  }

  async myStarCode(e) {
    if (!this.enabled) return false

    // 官方市集能直接给出访问码（星空码），优先用它
    const home = await this.marketHome(e)
    if (home?.visitCode) {
      const cur = getStarCode(this.qq(e))
      if (cur?.starCode !== home.visitCode) {
        setStarCode(this.qq(e), home.visitCode, home.player?.nickname || "", home.player?.uid || "")
      }
      return e.reply(
        [
          `星空码：${home.visitCode}`,
          home.player?.nickname ? `角色：${home.player.nickname}` : "",
          home.player?.uid ? `UID：${home.player.uid}` : "",
          "",
          "已从官方市集自动获取并绑定。"
        ].filter(Boolean).join("\n"),
        false,
        { at: false }
      )
    }

    const star = getStarCode(this.qq(e))
    if (!star) {
      return e.reply("还没绑定星空码。发 p绑定星空码 <码> 绑定。", false, { at: false })
    }
    const acc = this.boundAccount(e)
    return e.reply(
      [
        `星空码：${star.starCode}`,
        acc?.nickname ? `角色：${acc.nickname}` : "",
        acc?.uid ? `UID：${acc.uid}` : "",
        `绑定时间：${String(star.boundAt || "").slice(0, 16).replace("T", " ")}`
      ]
        .filter(Boolean)
        .join("\n"),
      false,
      { at: false }
    )
  }

  async unbindStarCode(e) {
    if (!this.enabled) return false
    const ok = removeStarCode(this.qq(e))
    void setMsgEmojiLike(e, ok ? EMOJI.OK : EMOJI.SHRUG)
    return e.reply(ok ? "已解绑星空码。" : "你还没绑定星空码。", false, { at: false })
  }

  // ── 查询 ─────────────────────────────────────────

  /** p菜价榜 [前N名] —— 优先官方全服市集，回退星光小站各作物最高价前 N 的星空码 */
  async priceRank(e) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      const m = this.match(e, rule("(?:今日)?菜价(?:榜|排行)(?:\\s+(\\d+))?$"))
      const topN = Math.min(10, Math.max(1, Number(m?.[1] || 5)))

      let items = []
      let fromOfficial = false
      const acc = await resolveHygAccount(this.qq(e)).catch(() => null)
      if (acc) {
        items = await fetchOfficialCropPrices(acc)
        if (items.length) fromOfficial = true
      }

      if (!items.length) {
        try {
          items = await vegetablePrices()
        } catch (err) {
          return e.reply(`取菜价失败：${err.message}`, false, { at: false })
        }
      }
      if (!items.length) return e.reply("暂时没有菜价数据。", false, { at: false })

      const groups = groupPricesByCrop(items)
      if (!groups.length) return e.reply("暂时没有菜价数据。", false, { at: false })

      // 官方 QQBot 走 markdown（每码一个代码块），其余适配器走合并转发（每码一个节点）
      if (isQBot(e)) {
        return e.reply(priceRankMarkdown(groups, topN), false)
      }

      const nodes = []
      for (const g of groups) {
        const tie = g.maxCount > 1 ? `（${g.maxCount} 人并列，取最新）` : ""
        // 价格作标题，下面只放星空码
        nodes.push(`${g.crop}　${g.maxPrice} 碎钱${tie}`)
        g.rows.slice(0, topN).forEach((r) => nodes.push(r.starCode))
      }
      nodes.push(fromOfficial ? "数据来自米游社官方「好星友市集」" : "数据来自星谷社区玩家提交，价格以游戏内为准")

      try {
        const { default: common } = await import("../../../lib/common/common.js")
        const forward = await common.makeForwardMsg(e, nodes, "菜价榜")
        return await e.reply(forward, false)
      } catch (err) {
        log.e(`菜价榜转发失败，改发文本：${err?.message || err}`)
        return e.reply(priceRankText(groups, topN), false, { at: false })
      }
    })
  }

  async price(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:今日)?菜价(?:\\s+(.+))?$"))
    const rawKw = (m?.[1] || "").trim()
    const kw = rawKw ? resolveCodexAlias(rawKw).canonical : ""

    // 优先读官方市集；官方为空时回退社区数据
    const home = await this.marketHome(e)
    if (home && home.crops.length) {
      const crops = kw ? home.crops.filter((c) => c.name.includes(kw)) : home.crops
      if (kw && !crops.length) {
        return e.reply(`你的市集里没有「${rawKw}」。发 p菜价 看全部。`, false, { at: false })
      }
      const data = { ...home, crops }
      return this.sendCard(e, marketPriceCard(data), { tag: "market-price", text: marketText(data, "price") })
    }

    let items
    try {
      items = await vegetablePrices()
    } catch (err) {
      return e.reply(`取菜价失败：${err.message}`, false, { at: false })
    }
    if (!items.length) return e.reply("暂时没有菜价数据。", false, { at: false })

    const data = kw ? items.filter((i) => `${i.crops_data || ""}${i.related_name || ""}${i.title || ""}`.includes(kw)) : items
    if (!data.length) return e.reply(`没有找到「${rawKw}」的菜价记录。发 p菜价 看全部。`, false, { at: false })

    return this.sendCard(e, priceCard(data), { tag: "price", text: communityText("price", collectPrices(data)) })
  }

  /** p商店 / p我的商店 / p格连商店 [@群友 / QQ / UID / 星空码] —— 看自己或他人的官方市集 */
  async myShop(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:(?:我的|自己|他的|她的|[Tt][Aa]的|别人|他人)(?:的)?|(?:查看|看))?(?:格[连林])?商店(?:\\s*(.+))?$"))
    const selfQQ = this.qq(e)
    const target = parseQueryTarget(e, m?.[1] || "")
    const askedOther = /(?:他的|她的|ta的|别人|他人)/i.test(this.parse(e))
    if (target.kind === "invalid" || (askedOther && target.kind === "self")) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      const tip =
        target.kind === "invalid"
          ? [
              "用法：p商店 [@群友 / QQ / UID / 星空码]（查看官方市集）",
              `若要按关键词搜索全服社区商店，请发：p社区商店 ${target.value}`
            ].join("\n")
          : "用法：p商店 [@群友 / QQ / UID / 星空码]\n例如：p商店 @群友 或 p商店 VVD7MADJ"
      return e.reply(tip, false, { at: false })
    }

    const { isSelf, ownerQQ } = resolveTargetSelfIdentity(target, selfQQ)
    if (!isSelf && !canQueryOthers(e, ownerQQ || target.value, this.conf?.query?.others)) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      return e.reply(othersDeniedMessage(this.conf?.query?.others, "查看他人商店"), false, { at: false })
    }

    const resolved = await resolveTargetAccount(target, { selfQQ, conf: this.conf })
    if (resolved.account) {
      const home = await fetchMarketHomeForAccount(resolved.account)
      if (!home) {
        void setMsgEmojiLike(e, EMOJI.NO)
        return e.reply(
          isSelf
            ? "取不到市集数据。可能是 Cookie 失效或米游社接口异常，稍后再试。"
            : "取不到对方的市集数据，可能是对方 Cookie 已失效或米游社接口异常。",
          false,
          { at: false }
        )
      }
      // 顺手回写最新访问码到 starcode.json，方便后续直接按星空码查到
      const recordQQ = isSelf ? selfQQ : resolved.ownerQQ
      if (recordQQ && home.visitCode && getStarCode(recordQQ)?.starCode !== home.visitCode) {
        setStarCode(recordQQ, home.visitCode, home.player?.nickname || resolved.account.nickname || "", home.player?.uid || resolved.account.uid || "")
      }
      return this.sendCard(e, myMarketCard(home, { isOther: !isSelf }), {
        tag: isSelf ? "my-market" : "other-market",
        text: myMarketText(home, { isOther: !isSelf })
      })
    }

    if (isSelf) {
      return e.reply(
        "还没绑定米游社账号。私聊发 p绑定ck <Cookie> 即可看自己的官方市集；想逛全服社区商店请发 p社区商店。",
        false,
        { at: false }
      )
    }

    void setMsgEmojiLike(e, EMOJI.SHRUG)
    return e.reply(
      target.kind === "starcode"
        ? `未在本机找到星空码 ${target.value} 对应的已绑定米游社账号。`
        : target.kind === "number"
          ? "未在本机找到该账号（如按 UID 查询，请先让对方发一次 p商店 / p名片，或直接 @群友）。"
          : "对方尚未在本机绑定米游社账号，无法读取其官方市集。",
      false,
      { at: false }
    )
  }

  /** p寄售 / p求购 [物品] —— 看别人挂的寄售或求购 */
  async tradeList(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("(?:寄售|求购)(?:\\s+(\\S+))?$"))
    const kind = this.rawMsg(e).replace(new RegExp(PREFIX), "").trim().startsWith("求购") ? "wanted" : "consignment"
    const kw = (m?.[1] || "").trim()
    const label = kind === "wanted" ? "求购" : "寄售"

    let items
    try {
      items = kind === "wanted" ? await wantedItems() : await consignmentItems()
    } catch (err) {
      return e.reply(`取${label}失败：${err.message}`, false, { at: false })
    }
    if (!items.length) return e.reply(`暂时没有${label}信息。`, false, { at: false })

    const data = kw
      ? items.filter((i) => `${i.item_name || ""}${i.star_code || ""}${i.author_name || ""}`.includes(kw))
      : items
    if (!data.length) return e.reply(`没有找到「${kw}」相关的${label}。发 p${label} 看全部。`, false, { at: false })

    // 按星空码分组
    const map = new Map()
    for (const it of data) {
      const code = String(it.star_code || "").trim().toUpperCase() || "未知"
      if (!map.has(code)) map.set(code, { code, author: it.author_name || "", items: [] })
      const g = map.get(code)
      if (!g.author && it.author_name) g.author = it.author_name
      const price = Number(it.price)
      g.items.push({
        name: it.item_name || "?",
        count: Number(it.item_count) || 1,
        price: Number.isFinite(price) && price > 0 ? price : null
      })
    }
    const groups = [...map.values()].sort((a, b) => b.items.length - a.items.length).slice(0, 10)

    if (isQBot(e)) {
      const lines = [`${label} · ${data.length} 条 · ${groups.length} 个星空码`, ""]
      for (const g of groups) {
        lines.push(`${g.code}${g.author ? `　${g.author}` : ""}`)
        for (const i of g.items) {
          lines.push(`  ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}${i.price ? `　${i.price} 碎钱` : ""}`)
        }
        lines.push("")
      }
      return e.reply(lines.join("\n"), false, { at: false })
    }

    const nodes = []
    for (const g of groups) {
      nodes.push(`${g.code}${g.author ? `　${g.author}` : ""}　${g.items.length} 件`)
      for (const i of g.items) {
        nodes.push(`${i.name}${i.count > 1 ? ` ×${i.count}` : ""}${i.price ? `　${i.price} 碎钱` : ""}`)
      }
    }
    nodes.push(`数据来自星谷社区玩家提交，交易请在游戏内完成`)

    try {
      const { default: common } = await import("../../../lib/common/common.js")
      return await e.reply(await common.makeForwardMsg(e, nodes, label), false)
    } catch (err) {
      log.e(`${label}转发失败：${err?.message || err}`)
      return e.reply(`${label}共 ${data.length} 条`, false, { at: false })
    }
  }

  /** p花卉种子 [花名] —— 查看星光小站今日特色花卉种子 */
  async featuredFlowers(e) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      const m = this.match(e, rule("(?:花卉种子|特色花卉)(?:\\s+(.+))?$"))
      const rawKw = (m?.[1] || "").trim()
      const kw = rawKw ? resolveCodexAlias(rawKw).canonical : ""

      let items
      try {
        items = await featuredFlowers()
      } catch (err) {
        return e.reply(`取花卉种子失败：${err.message}`, false, { at: false })
      }
      if (!items.length) return e.reply("暂时没有花卉种子数据。", false, { at: false })

      const filtered = kw
        ? items.filter((i) => `${i.flower || ""}${i.star_code || ""}`.includes(kw))
        : items
      const groups = groupFeaturedFlowers(filtered)
      if (!groups.length) {
        return e.reply(`没有找到「${rawKw}」相关的花卉种子。发 p花卉种子 看全部。`, false, { at: false })
      }

      return this.sendCard(e, featuredFlowersCard(groups, { kw }), {
        tag: "featured-flowers",
        text: featuredFlowersText(groups, { kw })
      })
    })
  }

  /** p商店 小栖地 [页码] [关键词] —— 查看小栖地相关社区商店商品 */
  async habitatShop(e) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      const m = this.match(e, rule("(?:(?:社区)?商店\\s*小栖地|小栖地商店)(?:\\s+(.+))?$"))
      const { page: pageNo, kw } = parseShopArgs((m?.[1] || "").trim())

      let items
      try {
        items = await shopItems(100, { habitat: true, maxPages: 3 })
      } catch (err) {
        return e.reply(`取小栖地商店失败：${err.message}`, false, { at: false })
      }
      if (!items.length) return e.reply("暂时没有小栖地商店商品。", false, { at: false })

      const data = kw
        ? items.filter((i) => `${i.item_name || ""}${i.star_code || ""}${i.catalog_category || ""}${i.author_name || ""}`.includes(kw))
        : items
      if (!data.length) return e.reply(`没有找到「${kw}」相关的小栖地商品。发 p商店 小栖地 看全部。`, false, { at: false })

      const all = groupShopByCode(data)
      fillIcons(all)
      const groups = dedupeShopGroups(all)
      if (!groups.length) return e.reply("商品去重后为空。", false, { at: false })

      const PAGE_SIZE = 100
      const pages = paginateGroups(groups, PAGE_SIZE)
      const page = Math.min(Math.max(1, pageNo), pages.length)
      const pageGroups = pages[page - 1]
      const pageTotal = pageGroups.reduce((n, g) => n + g.items.length, 0)
      const total = groups.reduce((n, g) => n + g.items.length, 0)
      const pageHint = pages.length > 1 ? `第 ${page}/${pages.length} 页　翻页：p商店 小栖地 <页码>${kw ? ` ${kw}` : ""}` : ""

      const card = shopGalleryCard(pageGroups, {
        total,
        pageTotal,
        pageHint,
        title: "小栖地商店",
        small: "小栖地"
      })
      const codesText = shopStarCodesText(pageGroups, { page, totalPages: pages.length, kw, pageCmd: "p商店 小栖地" })
      return this.sendCard(e, card, {
        tag: "habitat-shop",
        text: shopText(pageGroups, pageHint, "小栖地商店"),
        onImageSent: async (sent) => {
          if (!codesText) return
          const imgMsgId = extractMessageIds(sent)[0]
          if (!isQBot(e) && imgMsgId && typeof globalThis.segment?.reply === "function") {
            try {
              await e.reply([globalThis.segment.reply(imgMsgId), codesText], false, { at: false })
              return
            } catch (err) {
              log.d(`小栖地商店星空码引用回复失败，改发普通文本：${err?.message || err}`)
            }
          }
          await e.reply(codesText, false, { at: false })
        }
      })
    })
  }

  /** p谷地工坊 [页码] [关键词] —— 浏览与筛选星谷社区星球造景分享 */
  async planetWorkshop(e) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      const m = this.match(e, rule("(?:谷地工坊|星球分享)(?:\\s+(.+))?$"))
      const { page: pageNo, kw } = parseShopArgs((m?.[1] || "").trim())

      let items
      try {
        items = await planetShare()
      } catch (err) {
        return e.reply(`取谷地工坊失败：${err.message}`, false, { at: false })
      }
      if (!items.length) return e.reply("暂时没有谷地工坊分享。", false, { at: false })

      const filtered = kw
        ? items.filter((i) => `${i.title || ""}${i.description || ""}${i.author || ""}${i.uploaderName || ""}`.includes(kw))
        : items
      if (!filtered.length) return e.reply(`没有找到「${kw}」相关的谷地工坊分享。发 p谷地工坊 看全部。`, false, { at: false })

      const PAGE_SIZE = 6
      const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
      const page = Math.min(Math.max(1, pageNo), totalPages)
      const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

      return this.sendCard(e, workshopCard(slice, { page, totalPages, total: filtered.length, kw }), {
        tag: "planet-workshop",
        text: workshopText(slice, { page, totalPages, total: filtered.length, kw })
      })
    })
  }

  /** p社区商店 [页码] [关键词] —— 查全服玩家共享的格连商店商品 */
  async communityShop(e) {
    if (!this.enabled) return false
    return this.withPendingEmoji(e, async () => {
      const m = this.match(e, rule("社区商店(?:\\s+(.+))?$"))
      const arg = (m?.[1] || "").trim()
      // 支持「p社区商店 2」「p社区商店 2 关键词」「p社区商店 关键词 2」
      const { page: pageNo, kw } = parseShopArgs(arg)

      let items
      try {
        // 先试官方商品柜全服挂单，有数据就用官方的；无数据时读星光小站社区商店
        const officialGoods = await this.officialGoods(e)
        items = officialGoods.length ? officialGoods : await shopItems()
      } catch (err) {
        return e.reply(`取社区商店失败：${err.message}`, false, { at: false })
      }
      if (!items.length) return e.reply("暂时没有社区商店商品。", false, { at: false })

      // 剔除种子类，只留家具 / 服饰这类能在图鉴里找到图的
      const isSeed = (i) => /种子|苗$/.test(String(i.item_name || "")) || /种子/.test(String(i.catalog_category || ""))
      const usable = items.filter((i) => !isSeed(i))
      const data = kw
        ? usable.filter((i) => `${i.item_name || ""}${i.star_code || ""}${i.catalog_category || ""}${i.author_name || ""}`.includes(kw))
        : usable
      if (!data.length) return e.reply(`没有找到「${kw}」相关的商品。发 p社区商店 看全部。`, false, { at: false })

      // 按星空码分组，补图标，再做全局同名去重
      const all = groupShopByCode(data)
      fillIcons(all)
      const groups = dedupeShopGroups(all)

      if (!groups.length) return e.reply("商品去重后为空。", false, { at: false })

      // 分页：按件数切，不拆散同一个星空码
      const PAGE_SIZE = 100
      const pages = paginateGroups(groups, PAGE_SIZE)
      const page = Math.min(Math.max(1, pageNo), pages.length)
      const pageGroups = pages[page - 1]
      const pageTotal = pageGroups.reduce((n, g) => n + g.items.length, 0)
      const total = groups.reduce((n, g) => n + g.items.length, 0)
      const pageHint = pages.length > 1 ? `第 ${page}/${pages.length} 页　翻页：p社区商店 <页码>${kw ? ` ${kw}` : ""}` : ""

      // 全适配器统一出商品图卡，出图成功后附发可复制纯文本星空码（优先引用图卡消息）
      const card = shopGalleryCard(pageGroups, {
        total,
        pageTotal,
        pageHint
      })
      const codesText = shopStarCodesText(pageGroups, { page, totalPages: pages.length, kw })
      return this.sendCard(e, card, {
        tag: "shop-gallery",
        text: shopText(pageGroups, pageHint),
        onImageSent: async (sent) => {
          if (!codesText) return
          const imgMsgId = extractMessageIds(sent)[0]
          if (!isQBot(e) && imgMsgId && typeof globalThis.segment?.reply === "function") {
            try {
              await e.reply([globalThis.segment.reply(imgMsgId), codesText], false, { at: false })
              return
            } catch (err) {
              log.d(`社区商店星空码引用回复失败，改发普通文本：${err?.message || err}`)
            }
          }
          await e.reply(codesText, false, { at: false })
        }
      })
    })
  }

  async ranking(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("排行(?:\\s+(\\S+))?$"))
    const kw = (m?.[1] || "").trim()

    let groups
    try {
      groups = await rankings(5)
    } catch (err) {
      return e.reply(`取排行失败：${err.message}`, false, { at: false })
    }
    if (!groups.length) return e.reply("暂时没有排行数据。", false, { at: false })

    const data = kw ? groups.filter((g) => JSON.stringify(g).includes(kw)) : groups
    if (!data.length) return e.reply(`没有找到「${kw}」的排行。发 p排行 看全部。`, false, { at: false })

    return this.sendCard(e, rankCard(data), { tag: "rank", text: communityText("rank", data) })
  }

  async activity(e) {
    if (!this.enabled) return false
    let items
    try {
      items = await activities()
    } catch (err) {
      return e.reply(`取活动失败：${err.message}`, false, { at: false })
    }
    if (!items.length) return e.reply("暂时没有社区活动。", false, { at: false })
    return this.sendCard(e, activityCard(items), { tag: "activity", text: communityText("activity", items) })
  }

  // ── 发布 ─────────────────────────────────────────

  checkPublishCooldown(e, action) {
    const cd = publishLimiter.check(this.qq(e), action)
    if (!cd.ok) {
      void setMsgEmojiLike(e, EMOJI.SHRUG)
      e.reply(cd.message, false, { at: false })
      return false
    }
    return true
  }

  /** p菜价 发布 辣椒 18 水稻 11 */
  async publishPrice(e) {
    if (!this.enabled) return false
    const idt = await this.identity(e)
    if (!idt) return this.needStarCode(e)

    const m = this.match(e, rule("(?:今日)?菜价\\s*发布\\s+(.+)$"))
    const raw = (m?.[1] || "").trim()
    const tokens = raw.split(/[\s,，、]+/).filter(Boolean)

    const pairs = []
    for (let i = 0; i < tokens.length; i += 2) {
      const crop = tokens[i]
      const price = Number(tokens[i + 1])
      if (!crop || !Number.isFinite(price)) continue
      pairs.push({ crop, price })
    }
    const err = validatePricePairs(pairs)
    if (err) return e.reply(`${err}\n用法：p菜价 发布 <作物> <价格> [作物 价格 …]`, false, { at: false })
    if (!this.checkPublishCooldown(e, "price")) return true

    publishLimiter.record(this.qq(e), "price")
    const results = await publishPrice(idt, pairs)
    const ok = results.filter((r) => r.ok)
    return e.reply(
      [
        `菜价提交完成：成功 ${ok.length} / ${results.length}`,
        ...results.map((r) => `${r.ok ? "✓" : "✗"} ${r.crop} ${r.price}${r.ok ? "" : `　${r.err}`}`),
        "",
        "提交后需要站点审核才会公开。"
      ].join("\n"),
      false,
      { at: false }
    )
  }

  /** p商店 发布 学院白皮鞋 */
  async publishShop(e) {
    if (!this.enabled) return false
    const idt = await this.identity(e)
    if (!idt) return this.needStarCode(e)

    const m = this.match(e, rule("(?:社区)?商店\\s*发布\\s+(.+)$"))
    const itemName = (m?.[1] || "").trim()
    const err = validateTradeItem({ itemName })
    if (err) return e.reply(`${err}\n用法：p商店 发布 <商品名>`, false, { at: false })
    if (!this.checkPublishCooldown(e, "shop")) return true

    publishLimiter.record(this.qq(e), "shop")
    try {
      await publishShopItem(idt, itemName)
      return e.reply(`已提交商店商品：${itemName}\n星空码 ${idt.starCode}　审核后公开。`, false, { at: false })
    } catch (err) {
      return e.reply(`提交失败：${err.message}`, false, { at: false })
    }
  }

  /** p寄售 发布 陨星 120 2 */
  async publishConsign(e) {
    if (!this.enabled) return false
    const idt = await this.identity(e)
    if (!idt) return this.needStarCode(e)

    const m = this.match(e, rule("寄售\\s*发布\\s+(.+)$"))
    const parts = (m?.[1] || "").trim().split(/\s+/).filter(Boolean)
    const itemName = parts[0]
    const price = parts[1] !== undefined ? Number(parts[1]) : undefined
    const count = parts[2] !== undefined ? Number(parts[2]) : undefined
    const err = validateTradeItem({ itemName, price, count })
    if (err) return e.reply(`${err}\n用法：p寄售 发布 <物品> [价格] [数量]`, false, { at: false })
    if (!this.checkPublishCooldown(e, "consign")) return true

    publishLimiter.record(this.qq(e), "consign")
    try {
      await publishConsignment(idt, itemName, price, count)
      return e.reply(
        `已提交寄售：${itemName}${Number.isFinite(price) ? `　${price} 碎钱` : ""}${Number.isFinite(count) ? ` ×${count}` : ""}\n星空码 ${idt.starCode}　审核后公开。`,
        false,
        { at: false }
      )
    } catch (err) {
      return e.reply(`提交失败：${err.message}`, false, { at: false })
    }
  }

  /** p求购 发布 陨星 2 */
  async publishWant(e) {
    if (!this.enabled) return false
    const idt = await this.identity(e)
    if (!idt) return this.needStarCode(e)

    const m = this.match(e, rule("求购\\s*发布\\s+(.+)$"))
    const parts = (m?.[1] || "").trim().split(/\s+/).filter(Boolean)
    const itemName = parts[0]
    const count = parts[1] !== undefined ? Number(parts[1]) : undefined
    const err = validateTradeItem({ itemName, count })
    if (err) return e.reply(`${err}\n用法：p求购 发布 <物品> [数量]`, false, { at: false })
    if (!this.checkPublishCooldown(e, "want")) return true

    publishLimiter.record(this.qq(e), "want")
    try {
      await publishWanted(idt, itemName, count)
      return e.reply(
        `已提交求购：${itemName}${Number.isFinite(count) ? ` ×${count}` : ""}\n星空码 ${idt.starCode}　审核后公开。`,
        false,
        { at: false }
      )
    } catch (err) {
      return e.reply(`提交失败：${err.message}`, false, { at: false })
    }
  }

  /** p组队 发布 <标题> <玩法> <人数> <时间> */
  async publishTeam(e) {
    if (!this.enabled) return false
    const idt = await this.identity(e)
    if (!idt) return this.needStarCode(e)

    const m = this.match(e, rule("组队\\s*发布\\s+(.+)$"))
    const raw = (m?.[1] || "").trim()
    const team = parseTeamArgs(raw)
    if (!team) {
      return e.reply("用法：p组队 发布 <标题> <玩法> <人数> <开始时间>\n例如：p组队 发布 浇水互助 浇水互助 4 12-20 20:00", false, { at: false })
    }
    const err = validateTeamPayload(team)
    if (err) return e.reply(err, false, { at: false })
    if (!this.checkPublishCooldown(e, "team")) return true

    publishLimiter.record(this.qq(e), "team")
    const { title, game, maxPlayers, startAt } = team

    try {
      await publishTeam(idt, { title, game, maxPlayers, startAt })
      return e.reply(`已提交组队：${title}\n玩法 ${game}　${maxPlayers} 人　${startAt}\n星空码 ${idt.starCode}`, false, { at: false })
    } catch (err) {
      return e.reply(`提交失败：${err.message}`, false, { at: false })
    }
  }

  /** p邀请码 <码> */
  async publishInvite(e) {
    if (!this.enabled) return false
    const m = this.match(e, rule("邀请码\\s+([A-Za-z0-9]{4,20})$"))
    const code = (m?.[1] || "").trim()
    const err = validateInviteCode(code)
    if (err) return e.reply(`${err}\n用法：p邀请码 <邀请码>`, false, { at: false })
    if (!this.checkPublishCooldown(e, "invite")) return true

    publishLimiter.record(this.qq(e), "invite")
    const idt = await this.identity(e)
    try {
      await publishInvite(code, idt)
      return e.reply(`已分享邀请码：${code}`, false, { at: false })
    } catch (err) {
      return e.reply(`提交失败：${err.message}`, false, { at: false })
    }
  }
}

/** 判断是否官方 QQBot 适配器 */
function isQBot(e) {
  const adapter = e?.bot?.adapter || e?.adapter || e?.group?.bot?.adapter
  const name = String(adapter?.name || "")
  const id = String(adapter?.id || "")
  return name === "QQBot" || id === "QQBot"
}