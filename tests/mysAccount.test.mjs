/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-25 17:25:15
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 15:33:41
 * @FilePath: /petit-plugin/tests/mysAccount.test.mjs
 * @Description: 测试mys账号相关函数
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { rolesByCookie } from "../src/mys/account.js"
import {
  setUidIndexFile,
  recordUidIndex,
  getUidIndexRecord,
  removeUidIndexByQQ,
  findAccountByUid
} from "../src/mys/context.js"
import { bizOfRegion, deviceIdOf, fetchPlanetAll } from "../src/mys/hygApi.js"
import { fetchMarketHomeForAccount, clearTokenCache } from "../src/mys/marketApi.js"
import { parseQueryTarget, resolveTargetSelfIdentity, resolveTargetAccount } from "../src/mys/target.js"
import { myMarketCard, myMarketText } from "../src/render/marketCard.js"
import { APP_VERSION } from "../src/mys/constants.js"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

/** 临时替换 fetch */
async function withFetch(impl, fn) {
  const old = globalThis.fetch
  globalThis.fetch = impl
  try {
    return await fn()
  } finally {
    globalThis.fetch = old
  }
}
const json = (obj) => ({ ok: true, status: 200, text: async () => JSON.stringify(obj), json: async () => obj })

test("rolesByCookie keeps nickname", async () => {
  const roles = await withFetch(
    async () =>
      json({
        retcode: 0,
        data: { list: [{ game_biz: "hyg_cn", region: "prod_gf_cn", game_uid: "123456", nickname: "小星", level: 5 }] }
      }),
    () => rolesByCookie("ltuid=10001; ltoken=x")
  )
  assert.equal(roles[0].nickname, "小星")
  assert.equal(roles[0].uid, "123456")
})

test("bizOfRegion maps region to game_biz", () => {
  assert.equal(bizOfRegion("prod_gf_cn"), "hyg_cn")
  assert.equal(bizOfRegion("prod_qd_cn"), "hyg_cn")
  assert.equal(bizOfRegion("prod_gf_us"), "hyg_global")
  assert.equal(bizOfRegion("prod_gf_jp"), "hyg_global")
  assert.equal(bizOfRegion(undefined), "hyg_cn")
})

test("deviceIdOf is stable per account and differs across accounts", () => {
  const a = deviceIdOf("ltuid=10001; ltoken=aaa")
  assert.match(a, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  assert.equal(a, deviceIdOf("ltuid=10001; ltoken=bbb"))
  assert.notEqual(a, deviceIdOf("ltuid=10002; ltoken=aaa"))
  assert.notEqual(a, "cb1987c5-e39a-ede3-8138-fe3f50cbb8c3")
})

test("fetchPlanetAll reports loginExpired when cookie is invalid", async () => {
  const r = await withFetch(
    async () => json({ retcode: -100, message: "请先登录" }),
    () => fetchPlanetAll("ltuid=10001; ltoken=bad", "123456", "prod_gf_cn", "10001")
  )
  assert.equal(r.index, null)
  assert.equal(r.roleInfo, null)
  assert.equal(r.card, null)
  assert.equal(r.loginExpired, true)
})

test("fetchPlanetAll is not marked loginExpired on non-login failures", async () => {
  const r = await withFetch(
    async () => json({ retcode: -500, message: "busy" }),
    () => fetchPlanetAll("ltuid=10001; ltoken=x", "123456", "prod_gf_cn", "10001")
  )
  assert.equal(r.loginExpired, false)
  assert.ok(r.errors.length > 0)
})

test("bind.json is only read/written in src/mys/context.js", () => {
  for (const f of ["apps/mys.js", "apps/community.js", "src/mys/hygApi.js", "src/mys/marketApi.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8")
    assert.doesNotMatch(src, /bind\.json/, `${f} should not touch bind.json`)
  }
  assert.match(fs.readFileSync(path.join(ROOT, "src/mys/context.js"), "utf8"), /bind\.json/)
})

test("APP_VERSION is defined once and not hard-coded elsewhere", () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/)
  for (const f of ["src/mys/hygApi.js", "src/mys/marketApi.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8")
    assert.doesNotMatch(src, /miHoYoBBS\/\d/, `${f} should use constants.js`)
    assert.doesNotMatch(src, /"2\.\d+\.\d+"/, `${f} should use constants.js`)
  }
})

test("exchangeCdkey no longer hard-codes hyg_cn", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/mys/hygApi.js"), "utf8")
  assert.doesNotMatch(src, /GAME_BIZ_CN/)
  assert.match(src, /bizOfRegion\(region\)/)
})

test("parseQueryTarget and resolveTargetAccount support @mention, QQ, UID, starcode, and self detection", async () => {
  assert.deepEqual(parseQueryTarget({ user_id: "1001" }, ""), { kind: "self", value: "1001", isSelf: true })
  assert.deepEqual(parseQueryTarget({ user_id: "1001", self_id: "9000", at: "2002" }, "@小明"), {
    kind: "qq",
    value: "2002",
    isSelf: false
  })
  assert.deepEqual(parseQueryTarget({ user_id: "1001" }, "vvd7madj"), {
    kind: "starcode",
    value: "VVD7MADJ",
    isSelf: false
  })
  assert.deepEqual(parseQueryTarget({ user_id: "1001" }, "123456789"), {
    kind: "number",
    value: "123456789",
    isSelf: false
  })
  assert.equal(parseQueryTarget({ user_id: "1001" }, "不是合法目标!").kind, "invalid")

  // 本人 UID / 本人星空码自动识别为 isSelf
  const selfByUid = resolveTargetSelfIdentity(
    { kind: "number", value: "123456789", isSelf: false },
    "1001",
    { boundRecord: () => ({ uid: "123456789" }) }
  )
  assert.equal(selfByUid.isSelf, true)

  const selfByCode = resolveTargetSelfIdentity(
    { kind: "starcode", value: "VVD7MADJ", isSelf: false },
    "1001",
    { findStarCodeOwner: () => ({ qq: "1001", starCode: "VVD7MADJ" }) }
  )
  assert.equal(selfByCode.isSelf, true)

  // 按星空码与 UID 解析目标账号
  const fakeAcc = { ck: "ltuid=2; ltoken=x", uid: "888888", region: "prod_gf_cn", nickname: "星友" }
  const byStar = await resolveTargetAccount(
    { kind: "starcode", value: "VVD7MADJ", isSelf: false },
    {
      selfQQ: "1001",
      deps: {
        findStarCodeOwner: () => ({ qq: "2002", starCode: "VVD7MADJ" }),
        resolveHygAccount: async (qq) => (qq === "2002" ? fakeAcc : null)
      }
    }
  )
  assert.equal(byStar.account?.uid, "888888")
  assert.equal(byStar.ownerQQ, "2002")

  const byUid = await resolveTargetAccount(
    { kind: "number", value: "888888", isSelf: false },
    {
      selfQQ: "1001",
      deps: {
        boundRecord: () => null,
        resolveHygAccount: async () => null,
        findBoundByUid: (uid) => (uid === "888888" ? fakeAcc : null),
        findAccountByUid: async () => null
      }
    }
  )
  assert.equal(byUid.account?.uid, "888888")
})

test("fetchMarketHomeForAccount caches responses per account and myMarketCard supports isOther", async () => {
  clearTokenCache()
  let homeHits = 0
  const acc = { ck: "ltuid=3001; ltoken=tok", uid: "777001", region: "prod_gf_cn", nickname: "邻星" }

  await withFetch(
    async (url) => {
      if (String(url).includes("/common/badge/v1/login/account")) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "set-cookie": "e_hyg_token=test_hyg_tok; Path=/" }),
          json: async () => ({ retcode: 0 })
        }
      }
      homeHits++
      return json({
        retcode: 0,
        data: {
          player: { uid: "777001", nickname: "邻星", avatar_url: "" },
          crops: [{ item_id: 1, name: "番茄", price: 180, icon_url: "" }],
          seeds: [],
          goods: [{ item_id: 2, name: "小木桌", price: 600, count: 1, icon_url: "" }],
          visit_code: { code: "ABCD1234", available: true },
          crop_countdown: { remain_seconds: 3600 },
          goods_countdown: { remain_seconds: 7200 }
        }
      })
    },
    async () => {
      const [h1, h2] = await Promise.all([
        fetchMarketHomeForAccount(acc),
        fetchMarketHomeForAccount(acc)
      ])
      const h3 = await fetchMarketHomeForAccount(acc)
      assert.equal(homeHits, 1)
      assert.equal(h1?.visitCode, "ABCD1234")
      assert.equal(h2?.visitCode, "ABCD1234")
      assert.equal(h3?.visitCode, "ABCD1234")

      const otherHtml = myMarketCard(h1, { isOther: true })
      assert.match(otherHtml, /他人商店/)
      assert.match(otherHtml, /邻星/)
      const otherText = myMarketText(h1, { isOther: true })
      assert.match(otherText, /【邻星的市集】/)
      assert.match(otherText, /ABCD1234/)
    }
  )
  clearTokenCache()
})

test("shop rules route p商店/p我的商店 to myShop and p社区商店 to communityShop without conflict", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/community.js"), "utf8")
  const pubMatch = src.match(/rule\("([^"]+)"\),\s*fnc:\s*"publishShop"/)
  const commMatch = src.match(/rule\("([^"]+)"\),\s*fnc:\s*"communityShop"/)
  const myMatch = src.match(/rule\("([^"]+)"\),\s*fnc:\s*"myShop"/)
  assert.ok(pubMatch && commMatch && myMatch)

  const prefix = String.raw`^(?:p(?![A-Za-z])|P(?![A-Za-z])|planet(?![A-Za-z])|Planet(?![A-Za-z])|#星布谷地|#星布|#星谷|#杏鲍菇)`
  const toRe = (body) => new RegExp(`${prefix}\\s*${body.replace(/\\\\/g, "\\")}`)
  const rules = [
    ["publishShop", toRe(pubMatch[1])],
    ["communityShop", toRe(commMatch[1])],
    ["myShop", toRe(myMatch[1])]
  ]
  const route = (msg) => rules.find(([, re]) => re.test(msg))?.[0] || null

  assert.equal(route("p商店 发布 沙发"), "publishShop")
  assert.equal(route("p社区商店 发布 沙发"), "publishShop")
  assert.equal(route("p社区商店"), "communityShop")
  assert.equal(route("p社区商店 2 沙发"), "communityShop")
  assert.equal(route("p商店"), "myShop")
  assert.equal(route("p商店 VVD7MADJ"), "myShop")
  assert.equal(route("p我的商店"), "myShop")
  assert.equal(route("p我的商店 VVD7MADJ"), "myShop")
  assert.equal(route("p他的商店 123456"), "myShop")
  assert.equal(route("p她的商店"), "myShop")
  assert.equal(route("p TA的商店"), "myShop")
  assert.equal(route("#星布TA的商店"), "myShop")
  assert.equal(route("p查看商店 VVD7MADJ"), "myShop")
})

test("lazy UID index resolves known UIDs locally and rejects unknown UIDs with zero network calls", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "petit-uid-index-"))
  const indexFile = path.join(dir, "uid-index.json")
  setUidIndexFile(indexFile)
  try {
    recordUidIndex({
      uid: "10086001",
      qq: "20001",
      ltuid: "55001",
      region: "prod_gf_cn",
      nickname: "星友甲"
    })

    // 确认落盘仅含元数据，不含 Cookie 且不残留 .tmp
    const rawText = fs.readFileSync(indexFile, "utf8")
    assert.doesNotMatch(rawText, /ltoken|cookie_token|stoken/)
    assert.equal(fs.readdirSync(dir).some((f) => f.endsWith(".tmp")), false)
    assert.equal(getUidIndexRecord("10086001")?.qq, "20001")

    // resolveTargetSelfIdentity 能通过懒索引识别本人 UID
    const selfHit = resolveTargetSelfIdentity(
      { kind: "number", value: "10086001", isSelf: false },
      "20001",
      { boundRecord: () => null }
    )
    assert.equal(selfHit.isSelf, true)

    await withFetch(
      async () => {
        throw new Error("findAccountByUid must never make network requests")
      },
      async () => {
        // 1) 已知 UID 通过用户自身 Cookie 精确命中，零网络请求
        const acc = await findAccountByUid(
          {},
          "10086001",
          {
            findBoundByUid: () => null,
            cookiesForUser: (qq) =>
              qq === "20001"
                ? [
                    { ltuid: "55000", ck: "ltuid=55000; ltoken=other" },
                    { ltuid: "55001", ck: "ltuid=55001; ltoken=mine" }
                  ]
                : [],
            cookieByLtuid: () => ""
          }
        )
        assert.equal(acc?.uid, "10086001")
        assert.equal(acc?.ltuid, "55001")
        assert.equal(acc?.ck, "ltuid=55001; ltoken=mine")
        assert.equal(acc?.nickname, "星友甲")

        // 2) 若 QQ 下未找到则按 ltuid 单行精确回退
        const accByLtuid = await findAccountByUid(
          {},
          "10086001",
          {
            findBoundByUid: () => null,
            cookiesForUser: () => [],
            cookieByLtuid: (lt) => (lt === "55001" ? "ltuid=55001; ltoken=direct" : "")
          }
        )
        assert.equal(accByLtuid?.ck, "ltuid=55001; ltoken=direct")

        // 3) 未知 UID 直接返回 null，绝不发起全库 Cookie 盲扫
        const miss = await findAccountByUid(
          {},
          "999999999",
          {
            findBoundByUid: () => null,
            cookiesForUser: () => [],
            cookieByLtuid: () => ""
          }
        )
        assert.equal(miss, null)
      }
    )

    // 按 QQ 清理索引
    assert.equal(removeUidIndexByQQ("20001"), 1)
    assert.equal(getUidIndexRecord("10086001"), null)

    // 架构护栏：context.js 不再引入或调用 localCookies 盲扫
    const ctxSrc = fs.readFileSync(path.join(ROOT, "src/mys/context.js"), "utf8")
    assert.doesNotMatch(ctxSrc, /localCookies/)
  } finally {
    setUidIndexFile()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
