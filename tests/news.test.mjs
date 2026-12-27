/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:37:31
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 20:07:37
 * @FilePath: /petit-plugin/tests/news.test.mjs
 * @Description: 米游社公开资讯与群级定时提醒单元测试
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parseValidTimestampSec, fetchBbsNews, fetchBbsNotices, parseStructuredContent, fetchBbsPostDetail } from "../src/mys/bbsApi.js"
import { newsListCard, newsListText, newsDetailCard, newsDetailText } from "../src/render/newsCard.js"
import {
  loadReminderState,
  saveReminderState,
  getGroupReminders,
  setGroupReminders,
  subscribedGroups,
  isAlreadySent,
  markSent,
  pruneSentMap,
  parseReminderTarget,
  selectNewNotices,
  getReminderFile,
  setReminderFile
} from "../src/reminder/store.js"
import { News } from "../apps/news.js"

test("parseValidTimestampSec rejects missing, pre-2020, and far-future timestamps", () => {
  const nowMs = Date.UTC(2026, 11, 27, 12, 0, 0)
  const validSec = Math.floor(nowMs / 1000) - 3600
  assert.equal(parseValidTimestampSec(validSec, { nowMs }), validSec)
  assert.equal(parseValidTimestampSec(String(validSec), { nowMs }), validSec)
  assert.equal(parseValidTimestampSec(validSec * 1000, { nowMs }), validSec)
  assert.equal(parseValidTimestampSec(0, { nowMs }), 0)
  assert.equal(parseValidTimestampSec(1500000000, { nowMs }), 0) // 2017 < 2020
  assert.equal(parseValidTimestampSec(Math.floor(nowMs / 1000) + 48 * 3600, { nowMs }), 0) // > +24h
})

test("fetchBbsNews and fetchBbsNotices merge official home + forum posts and deduplicate by postId", async () => {
  const nowMs = Date.UTC(2026, 11, 27, 12, 0, 0)
  const t1 = Math.floor(nowMs / 1000) - 7200
  const t2 = Math.floor(nowMs / 1000) - 3600
  const mockFetcher = async (url) => {
    if (url.includes("/home/new")) {
      return {
        official: {
          data: [
            { post_id: "1001", title: "置顶公告", date: String(t1), label: "公告", is_top: true, image_url: "https://example.com/a.jpg" }
          ]
        }
      }
    }
    return {
      list: [
        { post: { post_id: "1001", subject: "置顶公告", content: "详细说明", created_at: t1 }, user: { nickname: "星布谷地" }, stat: { like_num: 120, reply_num: 30 } },
        { post: { post_id: "1002", subject: "商店功能上线", content: "欢迎体验", created_at: t2 }, user: { nickname: "星布谷地" }, stat: { like_num: 50, reply_num: 10 } },
        { post: { post_id: "1003", subject: "玩家闲聊", content: "大家好", created_at: t2 }, user: { nickname: "路人甲" }, stat: { like_num: 5, reply_num: 1 } }
      ]
    }
  }

  const news = await fetchBbsNews({ fetcher: mockFetcher, nowMs, useCache: false })
  assert.equal(news.length, 3)
  assert.equal(news[0].postId, "1001")
  assert.equal(news[0].isTop, true)
  assert.equal(news[0].likes, 120)

  const notices = await fetchBbsNotices({ fetcher: mockFetcher, nowMs, useCache: false })
  assert.equal(notices.length, 2)
  assert.ok(notices.every((p) => p.isOfficial))

  const html = newsListCard({ kind: "notice", title: "官方公告", posts: notices })
  assert.match(html, /置顶公告/)
  assert.match(html, /#1001/)
  assert.match(newsListText({ title: "官方公告", posts: notices }), /https:\/\/www\.miyoushe\.com\/hyg\/article\/1001/)
})

test("reminder store refuses to overwrite corrupt JSON, prunes by TTL, and defends notice watermarks", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "petit-reminder-"))
  const file = path.join(tmpDir, "reminders.json")
  const prev = getReminderFile()
  setReminderFile(file)
  try {
    // 1) 默认全群关闭
    const init = getGroupReminders("123456")
    assert.equal(init.ok, true)
    assert.deepEqual(init.config, { notice: false, price: false, activity: false })

    // 2) 开启与查询订阅群
    const setRes = setGroupReminders("123456", ["notice", "price"], true)
    assert.equal(setRes.ok, true)
    assert.deepEqual(subscribedGroups("notice"), ["123456"])
    assert.deepEqual(subscribedGroups("price"), ["123456"])
    assert.deepEqual(subscribedGroups("activity"), [])

    // 3) 首次公告静默建立基线，后续新公告放行，异常未来时间戳不污染基准线
    const loaded = loadReminderState()
    assert.equal(loaded.ok, true)
    const nowMs = Date.UTC(2026, 11, 27, 12, 0, 0)
    const baseSec = Math.floor(nowMs / 1000) - 600
    const seed = selectNewNotices(
      [{ postId: "p1", title: "旧公告", createdAt: baseSec }],
      loaded.state,
      { nowMs }
    )
    assert.equal(seed.seeded, true)
    assert.equal(seed.fresh.length, 0)

    const next = selectNewNotices(
      [
        { postId: "p1", title: "旧公告", createdAt: baseSec },
        { postId: "p2", title: "新公告", createdAt: baseSec + 120 },
        { postId: "p3", title: "未来异常时间公告", createdAt: Math.floor(nowMs / 1000) + 99999 }
      ],
      loaded.state,
      { nowMs }
    )
    assert.equal(next.seeded, false)
    assert.equal(next.fresh.length, 2)
    assert.equal(loaded.state.watermarks.noticeAt, baseSec + 120, "异常未来时间戳不得污染 watermark")

    // 4) 按业务时间窗淘汰过期去重键
    markSent(loaded.state, "price", "old-day", nowMs - 8 * 24 * 3600 * 1000)
    markSent(loaded.state, "notice", "valid-notice", nowMs - 10 * 24 * 3600 * 1000)
    pruneSentMap(loaded.state, nowMs)
    assert.equal(isAlreadySent(loaded.state, "price", "old-day", nowMs), false)
    assert.equal(isAlreadySent(loaded.state, "notice", "valid-notice", nowMs), true)
    assert.equal(saveReminderState(loaded.state, file, nowMs), true)

    // 5) 文件损坏时拒绝覆写原文件
    fs.writeFileSync(file, "{corrupt json", "utf8")
    const broken = loadReminderState(file)
    assert.equal(broken.ok, false)
    const refused = setGroupReminders("123456", ["notice"], false, file)
    assert.equal(refused.ok, false)
    assert.equal(fs.readFileSync(file, "utf8"), "{corrupt json")
  } finally {
    setReminderFile(prev)
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("News app rules and parseReminderTarget match expected commands", () => {
  assert.deepEqual(parseReminderTarget("全部"), ["notice", "price", "activity"])
  assert.deepEqual(parseReminderTarget("公告"), ["notice"])
  assert.deepEqual(parseReminderTarget("菜价 活动"), ["price", "activity"])

  const app = new News()
  const matchRule = (msg) => app.rule.find((r) => new RegExp(r.reg, "i").test(msg))?.fnc
  assert.equal(matchRule("p资讯"), "news")
  assert.equal(matchRule("p公告"), "notices")
  assert.equal(matchRule("p热帖"), "hotPosts")
  assert.equal(matchRule("p攻略帖"), "guides")
  assert.equal(matchRule("p提醒"), "reminderStatus")
  assert.equal(matchRule("p开启提醒 公告"), "toggleReminder")
  assert.equal(matchRule("p关闭提醒 全部"), "toggleReminder")
  assert.equal(matchRule("p帖子 80511362"), "postDetail")
  assert.equal(matchRule("p公告 1"), "notices")
  assert.equal(matchRule("p资讯 80511362"), "news")
})

test("fetchBbsPostDetail parses structured_content, cleans comment emojis, and renders detail card", async () => {
  const nowMs = Date.UTC(2026, 11, 27, 12, 0, 0)
  const ts = Math.floor(nowMs / 1000) - 1800
  const structured = JSON.stringify([
    { insert: "功能亮点\n", attributes: { bold: true } },
    { insert: { image: "https://upload-bbs.miyoushe.com/sample.jpg" } },
    { insert: "现在可以查格连商店啦_(吃惊)\n" }
  ])

  const parsed = parseStructuredContent(structured)
  assert.equal(parsed.blocks.length, 3)
  assert.equal(parsed.blocks[0].bold, true)
  assert.equal(parsed.blocks[1].type, "image")
  assert.equal(parsed.blocks[2].text, "现在可以查格连商店啦")

  const mockFetcher = async (url) => {
    if (url.includes("getPostFull")) {
      return {
        post: {
          post: { post_id: "80511362", subject: "商店查询上线", structured_content: structured, created_at: ts },
          user: { nickname: "星布谷地" },
          stat: { like_num: 188, reply_num: 42 }
        }
      }
    }
    return {
      list: [
        {
          reply: { content: "终于上线了_(偶像姬_糖葫芦)", created_at: ts + 60 },
          user: { nickname: "星友A" },
          stat: { like_num: 35 }
        }
      ]
    }
  }

  const detail = await fetchBbsPostDetail("80511362", { fetcher: mockFetcher, nowMs, useCache: false })
  assert.equal(detail.postId, "80511362")
  assert.equal(detail.replies.length, 1)
  assert.equal(detail.replies[0].content, "终于上线了")

  const html = newsDetailCard(detail)
  assert.match(html, /商店查询上线/)
  assert.match(html, /热门评论（1）/)
  assert.match(html, /星友A/)
  assert.match(newsDetailText(detail), /【热门评论】/)
})

test("PlanetApp.withPendingEmoji sticks TEA before slow work, dedups nested calls, and removes it after", async () => {
  const app = new News()
  const calls = []
  const e = {
    isGroup: true,
    group_id: 123456,
    seq: 99,
    group: {
      setReaction: async (seq, id) => {
        calls.push(["set", seq, id])
        return { retcode: 0 }
      },
      delReaction: async (seq, id) => {
        calls.push(["del", seq, id])
        return { retcode: 0 }
      }
    }
  }

  await app.withPendingEmoji(e, async () => {
    // 嵌套调用不应重复贴表情
    await app.withPendingEmoji(e, async () => {
      calls.push(["work"])
    })
  })
  // 等待 finally 里的 fire-and-forget delMsgEmojiLike 微任务完成
  await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(calls, [
    ["set", 99, 171],
    ["work"],
    ["del", 99, 171]
  ])
  assert.equal(e._petitPendingEmoji, undefined)
})
