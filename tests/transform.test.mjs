/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 02:13:53
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 00:17:29
 * @FilePath: /petit-plugin/tests/transform.test.mjs
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  collectPrices,
  groupPricesByCrop,
  groupShopByCode,
  dedupeShopGroups,
  paginateGroups,
  groupFeaturedFlowers
} from "../src/site/transform.js"
import {
  shopText,
  shopStarCodesText,
  featuredFlowersCard,
  featuredFlowersText,
  workshopCard,
  workshopText
} from "../src/render/communityCard.js"
import { Community } from "../apps/community.js"
import { HELP_SECTIONS } from "../src/helpSections.js"
import { normalizeMarketCropEntries } from "../src/mys/marketApi.js"
import {
  validateUgcText,
  validatePricePairs,
  validateTradeItem,
  validateTeamPayload,
  validateInviteCode,
  createPublishLimiter
} from "../src/site/ugcGuard.js"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("collectPrices aggregates crops_data and related_name taking max price", () => {
  const rows = collectPrices([
    { crops_data: "土豆:18, 草莓:12" },
    { crops_data: "土豆：24；辣椒:20" },
    { related_name: "草莓", related_value: 15 },
    { related_name: "玉米", related_value: 10 }
  ])
  assert.deepEqual(rows, [
    { name: "土豆", val: 24 },
    { name: "辣椒", val: 20 },
    { name: "草莓", val: 15 },
    { name: "玉米", val: 10 }
  ])
})

test("groupPricesByCrop dedupes per star_code and ranks by maxPrice then latest time", () => {
  const groups = groupPricesByCrop([
    { star_code: "aaa111", crops_data: "土豆:20", published_at: "2026-12-25T10:00:00Z", author_name: "甲" },
    { star_code: "AAA111", crops_data: "土豆:24", published_at: "2026-12-25T11:00:00Z", author_name: "甲" },
    { star_code: "bbb222", crops_data: "土豆:24", published_at: "2026-12-25T12:00:00Z", author_name: "乙" },
    { star_code: "ccc333", related_name: "草莓", related_value: 30, created_at: "2026-12-25T09:00:00Z" }
  ])
  assert.equal(groups.length, 2)
  assert.equal(groups[0].crop, "草莓")
  assert.equal(groups[0].maxPrice, 30)

  const potato = groups[1]
  assert.equal(potato.crop, "土豆")
  assert.equal(potato.maxPrice, 24)
  assert.equal(potato.maxCount, 2)
  assert.equal(potato.rows.length, 2)
  // 同价时较晚提交排前面
  assert.equal(potato.rows[0].starCode, "BBB222")
  assert.equal(potato.rows[1].starCode, "AAA111")
})

test("groupShopByCode groups by uppercase star_code and sorts by item count desc", () => {
  const groups = groupShopByCode([
    { star_code: "ab12", author_name: "", item_name: "台灯", item_count: 1 },
    { star_code: "AB12", author_name: "渔火", item_name: "地板", item_count: 2 },
    { star_code: "cd34", author_name: "无情", item_name: "墙纸" },
    { star_code: "", item_name: "忽略项" }
  ])
  assert.equal(groups.length, 2)
  assert.equal(groups[0].code, "AB12")
  assert.equal(groups[0].author, "渔火")
  assert.equal(groups[0].items.length, 2)
  assert.equal(groups[1].code, "CD34")
  assert.equal(groups[1].items[0].count, 1)
})

test("dedupeShopGroups keeps first occurrence globally and drops emptied groups", () => {
  const deduped = dedupeShopGroups([
    { code: "A", items: [{ name: "台灯" }, { name: "沙发" }] },
    { code: "B", items: [{ name: "台灯" }] },
    { code: "C", items: [{ name: "沙发" }, { name: "花盆" }] }
  ])
  assert.deepEqual(
    deduped.map((g) => ({ code: g.code, items: g.items.map((i) => i.name) })),
    [
      { code: "A", items: ["台灯", "沙发"] },
      { code: "C", items: ["花盆"] }
    ]
  )
})

test("paginateGroups splits by item count without breaking up a group", () => {
  const groups = [
    { code: "A", items: [1, 2, 3] },
    { code: "B", items: [1, 2] },
    { code: "C", items: [1, 2, 3, 4] }
  ]
  const pages = paginateGroups(groups, 5)
  assert.equal(pages.length, 2)
  assert.deepEqual(pages[0].map((g) => g.code), ["A", "B"])
  assert.deepEqual(pages[1].map((g) => g.code), ["C"])
})

test("myShop uses sendCard across all adapters and OCR modules are removed", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/community.js"), "utf8")
  const myShopBlock = src.slice(src.indexOf("async myShop("), src.indexOf("async tradeList("))
  assert.match(myShopBlock, /this\.sendCard\(e,\s*myMarketCard\(home/)
  assert.doesNotMatch(myShopBlock, /isQBot/)
  assert.equal(fs.existsSync(path.join(ROOT, "src/ocr")), false)
  assert.equal(fs.existsSync(path.join(ROOT, "scripts/ocr.py")), false)
  assert.equal(fs.existsSync(path.join(ROOT, "src/site/shops.js")), false)
  assert.equal(fs.existsSync(path.join(ROOT, "src/site/settings.js")), false)
})

test("HELP_SECTIONS covers core commands without duplicate entries", () => {
  const cmds = HELP_SECTIONS.flatMap((s) => s.items.map((i) => i.cmd))
  assert.equal(new Set(cmds).size, cmds.length)
  assert.ok(cmds.some((c) => c.includes("p作物")))
  assert.ok(cmds.some((c) => c.includes("p服饰")))
  assert.ok(cmds.some((c) => c.includes("p寄售 / p求购 [物品]")))
  assert.ok(cmds.some((c) => c.includes("解绑星空码")))
})

test("shopStarCodesText formats deduplicated copyable codes and shopText preserves pageHint", () => {
  const groups = [
    { code: "vvd7madj", author: "小星", items: [{ name: "台灯" }, { name: "沙发" }] },
    { code: "VVD7MADJ", author: "重复", items: [{ name: "花盆" }] },
    { code: "未知", author: "忽略", items: [{ name: "无效" }] },
    { code: "AB12CD34", author: "", items: [{ name: "餐桌" }] }
  ]
  const txt = shopStarCodesText(groups, { page: 1, totalPages: 3, kw: "灯" })
  assert.match(txt, /本页星空码（共 2 个 · 第 1\/3 页 · 筛选「灯」）/)
  assert.match(txt, /^VVD7MADJ　小星 · 2 件$/m)
  assert.match(txt, /^AB12CD34　1 件$/m)
  assert.match(txt, /翻页：p社区商店 2 灯/)
  assert.doesNotMatch(txt, /未知/)

  assert.equal(shopStarCodesText([{ code: "未知", items: [] }]), "")

  const fallback = shopText(groups.slice(0, 1), "第 1/2 页　翻页：p社区商店 <页码>")
  assert.match(fallback, /第 1\/2 页　翻页：p社区商店 <页码>/)
})

test("communityShop sends copyable star codes after image (quoting card on non-QBot, skipping on text fallback)", async () => {
  const sampleGoods = [
    { star_code: "VVD7MADJ", author_name: "小星", item_name: "复古台灯", item_count: 1 },
    { star_code: "AB12CD34", author_name: "月月", item_name: "编织地毯", item_count: 1 }
  ]

  const prevSegment = globalThis.segment
  globalThis.segment = {
    image: (buf) => ({ type: "image", buf }),
    reply: (id) => ({ type: "reply", id })
  }

  try {
    // 1) 非 QQBot 出图成功：引用图卡 message_id 附发纯文本星空码
    const comm = new Community()
    comm.officialGoods = async () => sampleGoods
    comm.sendCard = async (e, html, opts) => {
      assert.match(html, /VVD7MADJ/)
      const sent = await e.reply({ type: "image" })
      await opts.onImageSent?.(sent)
      return sent
    }
    const replies = []
    await comm.communityShop({
      msg: "p社区商店",
      reply: async (msg) => {
        replies.push(msg)
        return { message_id: "img-101" }
      }
    })
    assert.equal(replies.length, 2)
    assert.equal(replies[0].type, "image")
    assert.ok(Array.isArray(replies[1]))
    assert.deepEqual(replies[1][0], { type: "reply", id: "img-101" })
    assert.match(replies[1][1], /VVD7MADJ　小星 · 1 件/)
    assert.match(replies[1][1], /AB12CD34　月月 · 1 件/)

    // 2) 官方 QQBot 出图成功：附发纯文本星空码但不带 segment.reply
    const qbotReplies = []
    await comm.communityShop({
      msg: "p社区商店",
      bot: { adapter: { name: "QQBot" } },
      reply: async (msg) => {
        qbotReplies.push(msg)
        return { message_id: "qbot-1" }
      }
    })
    assert.equal(qbotReplies.length, 2)
    assert.equal(typeof qbotReplies[1], "string")
    assert.match(qbotReplies[1], /VVD7MADJ/)

    // 3) 截图降级为纯文本时：不再重复附发星空码消息
    comm.sendCard = async (e, _html, opts) => e.reply(opts.text)
    const fallbackReplies = []
    await comm.communityShop({
      msg: "p社区商店",
      reply: async (msg) => {
        fallbackReplies.push(msg)
        return { message_id: "txt-1" }
      }
    })
    assert.equal(fallbackReplies.length, 1)
    assert.match(fallbackReplies[0], /【格连商店】/)
  } finally {
    if (prevSegment === undefined) delete globalThis.segment
    else globalThis.segment = prevSegment
  }
})

test("groupFeaturedFlowers, workshopCard, and new community rules work without colliding with myShop", () => {
  const comm = new Community()
  const matchRule = (msg) => comm.rule.find((r) => new RegExp(r.reg, "i").test(msg))?.fnc

  assert.equal(matchRule("p花卉种子"), "featuredFlowers")
  assert.equal(matchRule("p花卉种子 百合"), "featuredFlowers")
  assert.equal(matchRule("p特色花卉 冰凌花"), "featuredFlowers")
  assert.equal(matchRule("p商店 小栖地"), "habitatShop")
  assert.equal(matchRule("p商店 小栖地 2 椅子"), "habitatShop")
  assert.equal(matchRule("p社区商店 小栖地"), "habitatShop")
  assert.equal(matchRule("p小栖地商店"), "habitatShop")
  assert.equal(matchRule("p谷地工坊"), "planetWorkshop")
  assert.equal(matchRule("p谷地工坊 花田 2"), "planetWorkshop")
  assert.equal(matchRule("p星球分享 造景"), "planetWorkshop")
  // 原有商店规则不受影响
  assert.equal(matchRule("p商店"), "myShop")
  assert.equal(matchRule("p商店 VVD7MADJ"), "myShop")
  assert.equal(matchRule("p社区商店"), "communityShop")

  const grouped = groupFeaturedFlowers([
    { flower: "百合", star_code: "twny83qh", created_at: "2026-12-27T08:00:00Z" },
    { flower: "百合", star_code: "TWNY83QH", created_at: "2026-12-27T09:00:00Z" },
    { flower: "百合", star_code: "ABCD1234", created_at: "2026-12-27T08:30:00Z" },
    { flower: "风铃草", star_code: "EFGH5678", created_at: "2026-12-27T09:30:00Z" }
  ])
  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].flower, "百合")
  assert.equal(grouped[0].codes.length, 2)
  assert.equal(grouped[0].codes[0].code, "TWNY83QH")

  const ffHtml = featuredFlowersCard(grouped)
  assert.match(ffHtml, /今日特色花卉种子/)
  assert.match(ffHtml, /TWNY83QH/)
  assert.match(featuredFlowersText(grouped), /百合（2 个）/)

  const wsItems = [
    {
      title: "玄黍（ VEY7JPAT ）",
      description: "大型杂交花田欢迎参观",
      uploaderName: "种星人",
      thumbUrl: "/uploads/sample_thumb.webp",
      created_at: "2026-12-27T09:00:00Z"
    }
  ]
  const wsHtml = workshopCard(wsItems, { page: 1, totalPages: 2, total: 10, kw: "花田" })
  assert.match(wsHtml, /谷地工坊 · 花田/)
  assert.match(wsHtml, /VEY7JPAT/)
  assert.match(wsHtml, /https:\/\/xbgd\.sanha2333\.cn\/uploads\/sample_thumb\.webp/)
  assert.match(wsHtml, /p谷地工坊 2 花田/)
  assert.match(workshopText(wsItems, { page: 1, totalPages: 2, total: 10, kw: "花田" }), /大型杂交花田/)
})

test("ugcGuard validates format, domain whitelist, cookie secrets, and enforces per-user cooldowns", () => {
  // 合法文本与官方域名白名单放行
  assert.equal(validateUgcText("复古台灯", "物品名"), "")
  assert.equal(validateUgcText("参考 https://www.miyoushe.com/hyg/article/1", "标题", { max: 80 }), "")

  // 非官方外链、疑似 Cookie、长度越界拦截
  assert.match(validateUgcText("加群 https://evil.example.com/ad", "标题"), /非官方外链域名/)
  assert.match(validateUgcText("ltuid=1001; ltoken=abc123", "物品名"), /账号凭据/)
  assert.match(validatePricePairs([{ crop: "番茄", price: 99999 }]), /合理范围/)
  assert.match(validateTradeItem({ itemName: "台灯", price: 0 }), /价格需为/)
  assert.match(validateTradeItem({ itemName: "台灯", count: 1.5 }), /数量需为/)
  assert.match(validateTeamPayload({ title: "互助", game: "浇水", maxPlayers: 20, startAt: "20:00" }), /2～16/)
  assert.equal(validateInviteCode("AB12CD34"), "")
  assert.match(validateInviteCode("非法码!"), /格式不对/)

  // 冷却限流
  let clock = 10000
  const limiter = createPublishLimiter({ actionCooldownMs: 30000, globalCooldownMs: 10000, now: () => clock })
  assert.equal(limiter.check("u1", "price").ok, true)
  limiter.record("u1", "price")
  assert.equal(limiter.check("u1", "price").ok, false)
  assert.equal(limiter.check("u1", "shop").ok, false)
  clock += 11000
  assert.equal(limiter.check("u1", "shop").ok, true)
  assert.equal(limiter.check("u1", "price").ok, false)
  clock += 20000
  assert.equal(limiter.check("u1", "price").ok, true)
})

test("normalizeMarketCropEntries converts official market/list entries into groupPricesByCrop rows", () => {
  const rows = normalizeMarketCropEntries({
    entries: [
      {
        visit_code: "vvd7madj",
        publisher: { nickname: "小星" },
        item: { name: "番茄", price: 26 },
        updated_at: "2026-12-27T10:00:00Z"
      },
      {
        visit_code: { code: "AB12CD34" },
        player: { nickname: "月月" },
        crops: [
          { name: "番茄", price: 29 },
          { name: "草莓", price: 42 }
        ]
      }
    ]
  })
  assert.equal(rows.length, 3)
  const grouped = groupPricesByCrop(rows)
  assert.equal(grouped[0].crop, "草莓")
  assert.equal(grouped[0].maxPrice, 42)
  const tomato = grouped.find((g) => g.crop === "番茄")
  assert.equal(tomato.maxPrice, 29)
  assert.equal(tomato.rows[0].starCode, "AB12CD34")
})
