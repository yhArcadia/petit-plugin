/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-25 17:25:15
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 15:25:52
 * @FilePath: /petit-plugin/tests/communityFix.test.mjs
 * @Description: 测试社区指令的参数解析与过滤
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */
import test from "node:test"
import assert from "node:assert/strict"
import { cstDate, gameDay, isExpired } from "../src/site/time.js"
import { parseShopArgs, parseTeamArgs } from "../src/site/query.js"

const utc = (s) => Date.parse(s)

test("cstDate uses UTC+8 calendar day", () => {
  // UTC 12-20 17:00 == 北京 12-21 01:00
  assert.equal(cstDate(utc("2026-12-20T17:00:00Z")), "2026-12-21")
  assert.equal(cstDate(utc("2026-12-20T15:59:59Z")), "2026-12-20")
})

test("gameDay flips at 06:00 Beijing time", () => {
  // 北京 05:59 / 06:00 == UTC 21:59 / 22:00（前一天）
  assert.equal(gameDay(utc("2026-12-20T21:59:00Z")), "2026-12-20")
  assert.equal(gameDay(utc("2026-12-20T22:00:00Z")), "2026-12-21")
  assert.equal(gameDay(utc("2026-12-21T05:59:00Z")), "2026-12-21")
})

test("isExpired compares against Beijing date; expiry day is still valid", () => {
  const now = utc("2026-12-20T17:00:00Z") // 北京 12-21 01:00
  assert.equal(isExpired("2026-12-20", now), true)
  assert.equal(isExpired("2026-12-21", now), false)
  assert.equal(isExpired("", now), false)
})

test("parseShopArgs supports page/keyword in both orders", () => {
  assert.deepEqual(parseShopArgs(""), { page: 1, kw: "" })
  assert.deepEqual(parseShopArgs("2"), { page: 2, kw: "" })
  assert.deepEqual(parseShopArgs("2 白皮鞋"), { page: 2, kw: "白皮鞋" })
  assert.deepEqual(parseShopArgs("白皮鞋 2"), { page: 2, kw: "白皮鞋" })
  assert.deepEqual(parseShopArgs("白皮鞋"), { page: 1, kw: "白皮鞋" })
})

test("parseTeamArgs handles start time with a space", () => {
  assert.deepEqual(parseTeamArgs("浇水互助 浇水互助 4 12-20 20:00"), {
    title: "浇水互助",
    game: "浇水互助",
    maxPlayers: 4,
    startAt: "12-20 20:00"
  })
  assert.deepEqual(parseTeamArgs("一起 挖矿 挖矿 3 2026-12-20 20：00"), {
    title: "一起 挖矿",
    game: "挖矿",
    maxPlayers: 3,
    startAt: "2026-12-20 20:00"
  })
  assert.equal(parseTeamArgs("标题 玩法 4 今晚8点")?.startAt, "今晚8点")
  assert.equal(parseTeamArgs("标题 玩法 4"), null)
  assert.equal(parseTeamArgs("标题 玩法 四 12-20 20:00"), null)
})
