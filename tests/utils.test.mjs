/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:03:08
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 01:05:02
 * @FilePath: /petit-plugin/tests/utils.test.mjs
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { getPluginInfo, getPluginVersion } from "../src/utils/version.js"
import { log, LOG_PREFIX, redactSecrets, containsCookieSecret } from "../src/utils/logger.js"
import {
  EMOJI,
  resolveEmojiType,
  setMsgEmojiLike,
  delMsgEmojiLike,
  recallMessage,
  reactOrReply,
  extractMessageIds,
  mentionedUserId
} from "../src/utils/message.js"
import { normalizeOthersPolicy, canQueryOthers, othersDeniedMessage } from "../src/utils/permission.js"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("version helper reads plugin metadata consistently", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"))
  const info = getPluginInfo()
  assert.equal(info.name, pkg.name)
  assert.equal(info.version, pkg.version)
  assert.equal(getPluginVersion(), pkg.version)
  assert.equal(LOG_PREFIX, `[${pkg.name} v${pkg.version}]`)
})

test("redactSecrets masks cookie tokens, bearer tokens, and Error messages", () => {
  const raw = "Cookie: ltuid=12345; ltoken_v2=v2_secret_abc; cookie_token=xyz999; e_hyg_token=hyg_tok_123"
  const clean = redactSecrets(raw)
  assert.match(clean, /ltuid=12345/)
  assert.match(clean, /ltoken_v2=\[REDACTED\]/)
  assert.match(clean, /cookie_token=\[REDACTED\]/)
  assert.match(clean, /e_hyg_token=\[REDACTED\]/)
  assert.doesNotMatch(clean, /v2_secret_abc|xyz999|hyg_tok_123/)

  const bearer = redactSecrets("Authorization: Bearer sk-super-secret-token")
  assert.match(bearer, /Bearer \[REDACTED\]/i)
  assert.doesNotMatch(bearer, /sk-super-secret-token/)

  const errClean = redactSecrets(new Error("failed with stoken=abc123"))
  assert.match(errClean, /stoken=\[REDACTED\]/)
  assert.doesNotMatch(errClean, /abc123/)
})

test("containsCookieSecret detects Miyoushe cookies without false positives", () => {
  assert.equal(containsCookieSecret("ltuid=10001; ltoken=secret"), true)
  assert.equal(containsCookieSecret("p绑定星空码 cookie_token_v2=abc; account_id_v2=123"), true)
  assert.equal(containsCookieSecret("e_hyg_token=xyz"), true)
  assert.equal(containsCookieSecret("p绑定星空码 VVD7MADJ"), false)
  assert.equal(containsCookieSecret("p图鉴 草鱼"), false)
})

test("log forwards prefixed redacted messages safely with or without global logger", () => {
  const prev = globalThis.logger
  try {
    // 无全局 logger 时静默不报错
    globalThis.logger = undefined
    assert.doesNotThrow(() => log.i("hello"))

    const calls = []
    globalThis.logger = {
      warn(...args) {
        calls.push(["warn", ...args])
      },
      error(...args) {
        calls.push(["error", ...args])
      }
    }

    log.w("登录异常 ltoken=supersecret")
    log.e(new Error("cookie_token=topsecret"))
    log.e({ code: 500 })

    assert.equal(calls.length, 3)
    assert.equal(calls[0][0], "warn")
    assert.equal(calls[0][1], `${LOG_PREFIX} 登录异常 ltoken=[REDACTED]`)
    assert.equal(calls[1][0], "error")
    assert.equal(calls[1][1], `${LOG_PREFIX} Error: cookie_token=[REDACTED]`)
    assert.equal(calls[2][1], LOG_PREFIX)
    assert.deepEqual(calls[2][2], { code: 500 })
  } finally {
    globalThis.logger = prev
  }
})

test("setMsgEmojiLike supports standard setReaction, Milky, OneBot v11, and graceful fallback", async () => {
  // 1) 标准 group.setReaction
  const stdCalls = []
  const ok1 = await setMsgEmojiLike(
    {
      seq: 88,
      group: {
        async setReaction(seq, id) {
          stdCalls.push([seq, id])
          return { retcode: 0 }
        }
      }
    },
    EMOJI.OK
  )
  assert.equal(ok1, true)
  assert.deepEqual(stdCalls, [[88, EMOJI.OK]])

  // 2) Milky 适配器
  const milkyCalls = []
  const ok2 = await setMsgEmojiLike(
    {
      group_id: 10086,
      message_seq: 99,
      bot: {
        async send_group_message_reaction(gid, seq, id, set) {
          milkyCalls.push([gid, seq, id, set])
          return { retcode: 0 }
        }
      }
    },
    EMOJI.PARTY
  )
  assert.equal(ok2, true)
  assert.deepEqual(milkyCalls, [[10086, 99, String(EMOJI.PARTY), true]])

  // 3) 旧版 OneBot v11（emoji_id 统一字符串）
  const obCalls = []
  const ok3 = await setMsgEmojiLike(
    {
      message_id: "m-1",
      bot: {
        async sendApi(action, params) {
          obCalls.push([action, params])
          return { retcode: 0 }
        }
      }
    },
    EMOJI.TEA
  )
  assert.equal(ok3, true)
  assert.deepEqual(obCalls, [["set_msg_emoji_like", { message_id: "m-1", emoji_id: String(EMOJI.TEA), set: true }]])

  // 4) 逐层降级：setReaction 返回 status=failed -> set_msg_emoji_like 抛错 -> 降级到 Lagrange set_group_reaction
  const fallbackCalls = []
  const ok4 = await setMsgEmojiLike(
    {
      group_id: "10086",
      seq: 55,
      message_id: "m-lag",
      group: {
        async setReaction() {
          fallbackCalls.push("setReaction")
          return { status: "failed" }
        }
      },
      bot: {
        async sendApi(action, params) {
          fallbackCalls.push([action, params])
          if (action === "set_msg_emoji_like") throw new Error("unsupported")
          return { retcode: 0 }
        }
      }
    },
    EMOJI.OK
  )
  assert.equal(ok4, true)
  assert.equal(fallbackCalls[0], "setReaction")
  assert.equal(fallbackCalls[1][0], "set_msg_emoji_like")
  assert.deepEqual(fallbackCalls[2], [
    "set_group_reaction",
    { group_id: 10086, message_id: "m-lag", code: String(EMOJI.OK), is_add: true }
  ])

  // 5) 全部不支持或异常时静默返回 false
  assert.equal(await setMsgEmojiLike({}, EMOJI.OK), false)
  assert.equal(
    await setMsgEmojiLike(
      {
        message_id: "m-2",
        bot: {
          async sendApi() {
            throw new Error("boom")
          }
        }
      },
      EMOJI.NO
    ),
    false
  )
})

test("extractMessageIds and reactOrReply support reaction-first, text fallback, delayed recall, and manual recallNow", async () => {
  assert.deepEqual(extractMessageIds({ message_id: 101 }), ["101"])
  assert.deepEqual(extractMessageIds([{ data: { message_id: "abc" } }, { seq: 202 }, { message_id: "abc" }]), [
    "abc",
    "202"
  ])

  // 1) 贴表情成功时不发送回退文本
  let replyCount = 0
  const hit = await reactOrReply(
    {
      seq: 1,
      group: { async setReaction() { return true } },
      async reply() {
        replyCount++
        return { message_id: "never" }
      }
    },
    EMOJI.TEA,
    "正在处理…"
  )
  assert.equal(hit.reacted, true)
  assert.equal(hit.replied, false)
  assert.equal(replyCount, 0)

  // 2) 贴表情失败时改发回退文本，并按 recallAfterMs 自动撤回
  const deleted = []
  const auto = await reactOrReply(
    {
      async reply(text) {
        return { message_id: `sent:${text}` }
      },
      bot: {
        async sendApi(action, params) {
          if (action === "delete_msg") {
            deleted.push(params.message_id)
            return { retcode: 0 }
          }
          return { status: "failed" }
        }
      }
    },
    EMOJI.TEA,
    "正在处理…",
    { recallAfterMs: 25 }
  )
  assert.equal(auto.reacted, false)
  assert.equal(auto.replied, true)
  assert.deepEqual(auto.messageIds, ["sent:正在处理…"])
  assert.equal(deleted.length, 0)
  await new Promise((r) => setTimeout(r, 60))
  assert.deepEqual(deleted, ["sent:正在处理…"])

  // 3) 支持提前 recallNow() 立即撤回且幂等，不重复撤回；recall: false 时不自动撤回
  const manualDeleted = []
  const manual = await reactOrReply(
    {
      async reply() {
        return { message_id: "tmp-99" }
      },
      bot: {
        async sendApi(action, params) {
          if (action === "delete_msg") {
            manualDeleted.push(params.message_id)
            return { retcode: 0 }
          }
          return { retcode: 100 }
        }
      }
    },
    EMOJI.TEA,
    "处理中…",
    { recallSec: 60 }
  )
  assert.equal(await manual.recallNow(), true)
  assert.equal(await manual.recallNow(), false)
  assert.deepEqual(manualDeleted, ["tmp-99"])
})

test("EMOJI constants, resolveEmojiType, delMsgEmojiLike, and reactOrReply.finish work across adapters", async () => {
  assert.equal(EMOJI.COFFEE, 60)
  assert.equal(EMOJI.TEA, 171)
  assert.equal(resolveEmojiType(EMOJI.TEA), 1)
  assert.equal(resolveEmojiType(EMOJI.PARTY_POPPER), 2)
  assert.equal(resolveEmojiType(EMOJI.TEA, 2), 2)

  // Type 2 Unicode Emoji 自动补传第 3 参 type=2 给 group.setReaction / delReaction
  const icqqCalls = []
  const icqqEvt = {
    seq: 77,
    group: {
      async setReaction(...args) {
        icqqCalls.push(["set", ...args])
        return true
      },
      async delReaction(...args) {
        icqqCalls.push(["del", ...args])
        return true
      }
    }
  }
  assert.equal(await setMsgEmojiLike(icqqEvt, EMOJI.SPARKLE), true)
  assert.equal(await delMsgEmojiLike(icqqEvt, EMOJI.SPARKLE), true)
  assert.deepEqual(icqqCalls, [
    ["set", 77, EMOJI.SPARKLE, 2],
    ["del", 77, EMOJI.SPARKLE, 2]
  ])

  // Milky / OneBot v11 / Lagrange 取消贴表情逐层降级
  const delMilky = []
  assert.equal(
    await delMsgEmojiLike(
      {
        group_id: 10086,
        message_seq: 88,
        bot: {
          async send_group_message_reaction(...args) {
            delMilky.push(args)
            return { retcode: 0 }
          }
        }
      },
      EMOJI.TEA
    ),
    true
  )
  assert.deepEqual(delMilky, [[10086, 88, String(EMOJI.TEA), false]])

  const delFallback = []
  assert.equal(
    await delMsgEmojiLike(
      {
        group_id: "10086",
        message_id: "m-del",
        bot: {
          async sendApi(action, params) {
            delFallback.push([action, params])
            if (action === "set_msg_emoji_like") return { status: "failed" }
            return { retcode: 0 }
          }
        }
      },
      EMOJI.COFFEE
    ),
    true
  )
  assert.deepEqual(delFallback, [
    ["set_msg_emoji_like", { message_id: "m-del", emoji_id: String(EMOJI.COFFEE), set: false }],
    ["set_group_reaction", { group_id: 10086, message_id: "m-del", code: String(EMOJI.COFFEE), is_add: false }]
  ])

  // reactOrReply.finish() 贴表情成功时幂等删除过渡表情
  const reactEvents = []
  const ack = await reactOrReply(
    {
      seq: 12,
      group: {
        async setReaction(seq, id) {
          reactEvents.push(["add", seq, id])
          return true
        },
        async delReaction(seq, id) {
          reactEvents.push(["del", seq, id])
          return true
        }
      }
    },
    EMOJI.TEA,
    "处理中…"
  )
  assert.equal(ack.reacted, true)
  assert.equal(await ack.finish(), true)
  assert.equal(await ack.finish(), false)
  assert.deepEqual(reactEvents, [
    ["add", 12, EMOJI.TEA],
    ["del", 12, EMOJI.TEA]
  ])
})

test("recallMessage and mentionedUserId handle adapter variants safely", async () => {
  let deleted = null
  const r1 = await recallMessage(
    {
      message_id: "msg-42",
      bot: {
        async sendApi(action, params) {
          deleted = { action, params }
          return { retcode: 0 }
        }
      }
    }
  )
  assert.equal(r1, true)
  assert.deepEqual(deleted, { action: "delete_msg", params: { message_id: "msg-42" } })

  let recalled = null
  const r2 = await recallMessage({
    message_id: "msg-43",
    group: {
      async recallMsg(id) {
        recalled = id
        return true
      }
    }
  })
  assert.equal(r2, true)
  assert.equal(recalled, "msg-43")

  // mentionedUserId 排除机器人自身与 @all
  assert.equal(mentionedUserId({ self_id: "1000", at: "1000", message: [{ type: "at", qq: "2000" }] }), "2000")
  assert.equal(mentionedUserId({ self_id: "1000", message: [{ type: "at", qq: "all" }, { type: "at", data: { qq: "3000" } }] }), "3000")
  assert.equal(mentionedUserId({ self_id: "1000", at: "1000", message: [{ type: "at", qq: "1000" }] }), "")
})

test("globalThis.logger is centralized in src/utils/logger.js and scripts/install.mjs is removed", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "scripts", "install.mjs")), false)

  const checkFiles = [
    "index.js",
    "src/config/config.js",
    "src/render/shoot.js",
    "src/app/base.js",
    "src/site/api.js",
    "src/codex/store.js",
    "apps/community.js",
    "apps/sync.js",
    "apps/mys.js",
    "apps/daily.js"
  ]
  for (const rel of checkFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8")
    assert.doesNotMatch(src, /globalThis\.logger/, `${rel} should use src/utils/logger.js`)
  }
})

test("permission policy handles 4 tiers, legacy booleans, and self bypass", () => {
  assert.equal(normalizeOthersPolicy(undefined), "all")
  assert.equal(normalizeOthersPolicy(false), "off")
  assert.equal(normalizeOthersPolicy(true), "all")
  assert.equal(normalizeOthersPolicy("ADMIN"), "admin")
  assert.equal(normalizeOthersPolicy("master"), "master")
  assert.equal(normalizeOthersPolicy("unknown"), "off")

  const normalUser = { user_id: "1001", isMaster: false, sender: { role: "member" } }
  const groupAdmin = { user_id: "1002", isMaster: false, sender: { role: "admin" } }
  const masterUser = { user_id: "1003", isMaster: true, sender: { role: "member" } }

  // 查自己永远放行
  assert.equal(canQueryOthers(normalUser, "1001", "off"), true)

  // off / false：全员禁止查他人
  assert.equal(canQueryOthers(masterUser, "9999", "off"), false)
  assert.equal(canQueryOthers(masterUser, "9999", false), false)

  // master：仅主人可查
  assert.equal(canQueryOthers(normalUser, "9999", "master"), false)
  assert.equal(canQueryOthers(groupAdmin, "9999", "master"), false)
  assert.equal(canQueryOthers(masterUser, "9999", "master"), true)

  // admin：群管/群主/主人可查
  assert.equal(canQueryOthers(normalUser, "9999", "admin"), false)
  assert.equal(canQueryOthers(groupAdmin, "9999", "admin"), true)
  assert.equal(canQueryOthers(masterUser, "9999", "admin"), true)

  // all / true：全员可查
  assert.equal(canQueryOthers(normalUser, "9999", "all"), true)
  assert.equal(canQueryOthers(normalUser, "9999", true), true)

  assert.match(othersDeniedMessage("off", "查看他人商店"), /query\.others/)
  assert.match(othersDeniedMessage("master", "查看他人商店"), /Bot 主人/)
  assert.match(othersDeniedMessage("admin", "查看他人商店"), /管理员/)
})

test("guoba.support.js exposes valid V3 schemas and transforms both flat and nested config payloads", async () => {
  const os = await import("node:os")
  const { supportGuoba, getConfigData, buildConfigFromGuoba } = await import("../guoba.support.js")
  const { saveConfig } = await import("../src/config/config.js")

  const guoba = supportGuoba()
  assert.equal(guoba.pluginInfo.name, "petit-plugin")
  assert.equal(guoba.pluginInfo.isV3, true)
  assert.ok(Array.isArray(guoba.configInfo.schemas) && guoba.configInfo.schemas.length >= 15)

  const cur = getConfigData()
  assert.equal(typeof cur.enabled, "boolean")
  assert.ok(["all", "admin", "master", "off"].includes(cur.query.others))

  const next = buildConfigFromGuoba({
    "render.scale": 1.5,
    "query.others": "admin",
    "reminder.enabled": false,
    "sync.githubProxy": "https://ghproxy.net/"
  })
  assert.equal(next.render.scale, 1.5)
  assert.equal(next.query.others, "admin")
  assert.equal(next.reminder.enabled, false)
  assert.equal(next.sync.githubProxy, "https://ghproxy.net/")

  // saveConfig 写入临时文件不污染真实 config.yaml
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "petit-guoba-"))
  try {
    const tmpFile = path.join(tmpDir, "config.yaml")
    const saved = saveConfig(next, tmpFile)
    assert.equal(saved.query.others, "admin")
    assert.equal(fs.existsSync(tmpFile), true)
    assert.match(fs.readFileSync(tmpFile, "utf8"), /others:\s*admin/)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
