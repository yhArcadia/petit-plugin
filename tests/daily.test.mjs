/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 02:15:48
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 00:50:03
 * @FilePath: /petit-plugin/tests/daily.test.mjs
 * @Description: 日常模块测试
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  createDailyStore,
  splitTaskTokens,
  msUntilNextReset,
  formatResetCountdown
} from "../src/daily/store.js"
import { dailyCard, dailyText } from "../src/render/dailyCard.js"
import { pluginFooter } from "../src/render/footer.js"

function withTempStore(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "planet-daily-"))
  const dailyDir = path.join(dir, "daily")
  try {
    return fn(createDailyStore(dailyDir), dailyDir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test("daily checklist resets naturally at 06:00 Beijing time while preserving long-term ignores", () => {
  withTempStore((store) => {
    const before6 = Date.parse("2026-12-26T05:59:00+08:00")
    const at6 = Date.parse("2026-12-26T06:00:00+08:00")

    // 05:59 属于前一个游戏日 2026-12-25
    const ig = store.setTasksIgnored("u1", ["养花", "堆肥"], true, { now: before6 })
    assert.deepEqual(ig.updated, ["养花", "堆肥"])

    const r1 = store.setTasksDone("u1", ["种田", "砍树", "转盘", "每日交游", "挖土堆", "洛米"], true, { now: before6 })
    assert.deepEqual(r1.updated, ["种田", "砍树", "免费魔术券", "每日交游", "土堆", "电视购"])
    assert.equal(r1.view.day, "2026-12-25")
    assert.equal(r1.view.doneCount, 6)
    assert.equal(r1.view.ignoredTasks.length, 2)

    // 06:00 自动切入新游戏日 2026-12-26：打卡清零，长期忽略依然生效
    const v2 = store.getView("u1", at6)
    assert.equal(v2.day, "2026-12-26")
    assert.equal(v2.doneCount, 0)
    assert.deepEqual(v2.ignoredTasks.map((t) => t.name), ["养花", "堆肥"])

    // 恢复已忽略项
    const restored = store.setTasksIgnored("u1", ["养花"], false, { now: at6 })
    assert.deepEqual(restored.updated, ["养花"])
    assert.equal(restored.view.ignoredTasks.length, 1)
    assert.equal(restored.view.totalCount, v2.totalCount + 1)
  })
})

test("batch matching handles aliases, ambiguity, misses, custom tasks, and 7-day pruning", () => {
  withTempStore((store, file) => {
    const day1 = Date.parse("2026-12-10T10:00:00+08:00")
    const day12 = Date.parse("2026-12-22T10:00:00+08:00")

    assert.deepEqual(splitTaskTokens("种田、砍树，挖矿 堆肥"), ["种田", "砍树", "挖矿", "堆肥"])

    // 模糊歧义（金鱼命中淡水+海水）与未命中提示
    const r = store.setTasksDone("u2", ["金鱼", "果冻", "不存在的项"], true, { now: day1 })
    assert.deepEqual(r.updated, ["街市果冻"])
    assert.equal(r.ambiguous.length, 1)
    assert.deepEqual(r.ambiguous[0].candidates, ["淡水金鱼影", "海水金鱼影"])
    assert.deepEqual(r.missed, ["不存在的项"])

    // 自定义日常增删与防重
    const addOk = store.addCustomTask("u2", "买每日种子", { now: day12 })
    assert.equal(addOk.ok, true)
    assert.equal(store.addCustomTask("u2", "买每日种子", { now: day12 }).ok, false)
    assert.equal(store.addCustomTask("u2", "种田", { now: day12 }).ok, false)

    const doneCustom = store.setTasksDone("u2", ["买每日种子"], true, { now: day12 })
    assert.deepEqual(doneCustom.updated, ["买每日种子"])
    const undoCustom = store.setTasksDone("u2", ["买每日种子"], false, { now: day12 })
    assert.deepEqual(undoCustom.updated, ["买每日种子"])

    // 12 天前的打卡记录已被自动清理，且按用户独立落盘 data/daily/<userId>.json
    const userFile = path.join(file, "u2.json")
    assert.equal(fs.existsSync(userFile), true)
    const persisted = JSON.parse(fs.readFileSync(userFile, "utf8"))
    assert.equal(persisted.done["2026-12-10"], undefined)

    const delOk = store.removeCustomTask("u2", "买每日种子", { now: day12 })
    assert.equal(delOk.ok, true)
    assert.equal(store.removeCustomTask("u2", "种田", { now: day12 }).ok, false)
  })
})

test("applyAutoSync expands resident neighbors, supports 全部友邻, and marks MYS sign", () => {
  withTempStore((store) => {
    const now = Date.parse("2026-12-26T09:00:00+08:00")
    const syncRes = store.applyAutoSync(
      "u3",
      {
        signDone: true,
        neighbors: [
          { id: 1, name: "热贝尔", favorLevel: 7 },
          { id: 2, name: "萨飞里", favorLevel: 5 },
          { id: 3, name: "伊佐奇", favorLevel: 6 }
        ]
      },
      { now }
    )
    assert.equal(syncRes.changed, true)
    assert.equal(syncRes.neighborCount, 3)
    assert.deepEqual(syncRes.syncedDone, ["mys_sign"])
    assert.equal(syncRes.view.hasSyncedNeighbors, true)

    const signItem = syncRes.view.groups.flatMap((g) => g.items).find((t) => t.id === "mys_sign")
    assert.equal(signItem.done, true)
    assert.equal(signItem.source, "mys")

    const allNb = store.setTasksDone("u3", ["全部友邻"], true, { now })
    assert.deepEqual(allNb.updated, ["热贝尔", "萨飞里", "伊佐奇"])
  })
})

test("reset countdown and dailyCard/dailyText render cleanly including stamp and footer", () => {
  const t = Date.parse("2026-12-26T01:30:00+08:00")
  assert.equal(msUntilNextReset(t), 4.5 * 3600 * 1000)
  assert.equal(formatResetCountdown(t), "4 小时 30 分")

  withTempStore((store) => {
    const now = Date.parse("2026-12-26T10:00:00+08:00")
    store.applyAutoSync(
      "u4",
      {
        signDone: true,
        neighbors: [
          { id: 1, name: "热贝尔", favorLevel: 8 },
          { id: 2, name: "萨飞里", favorLevel: 6 },
          { id: 3, name: "云果", favorLevel: 7 }
        ]
      },
      { now }
    )
    store.setTasksIgnored("u4", ["养花"], true, { now })
    const view = store.getView("u4", now)

    const html = dailyCard(view, { playerName: "渔火", mysBound: true })
    assert.match(html, /渔火的日常清单/)
    assert.match(html, /已长期忽略/)
    assert.match(html, /养花/)
    assert.match(html, /米游社/)
    assert.ok(html.includes(pluginFooter().replace(/&/g, "&amp;")))

    const txt = dailyText(view, { playerName: "渔火" })
    assert.match(txt, /【渔火的日常清单】2026-12-26/)
    assert.match(txt, /已长期忽略：养花/)

    // 全部勾选后展示「今日全清」盖章
    const allNames = view.groups.flatMap((g) => g.items.map((i) => i.name))
    const doneAll = store.setTasksDone("u4", allNames, true, { now })
    assert.equal(doneAll.view.allDone, true)
    const fullHtml = dailyCard(doneAll.view, { playerName: "渔火", mysBound: true })
    assert.match(fullHtml, /今日全清/)
  })
})

test("short codes stay sequential with visual order, support ranges/ignore/undo, and match p打卡 rules", () => {
  assert.deepEqual(splitTaskTokens("1 3 5"), ["1", "3", "5"])
  assert.deepEqual(splitTaskTokens("1-4 7~8"), ["1", "2", "3", "4", "7", "8"])
  assert.deepEqual(splitTaskTokens("1～3、砍树"), ["1", "2", "3", "砍树"])

  withTempStore((store) => {
    const now = Date.parse("2026-12-26T10:00:00+08:00")
    store.applyAutoSync(
      "u5",
      {
        neighbors: [
          { id: 1, name: "热贝尔", favorLevel: 7 },
          { id: 2, name: "萨飞里", favorLevel: 5 },
          { id: 3, name: "伊佐奇", favorLevel: 6 }
        ]
      },
      { now }
    )
    store.addCustomTask("u5", "买每日种子", { now })

    const v0 = store.getView("u5", now)
    const flat = v0.groups.flatMap((g) => g.items)
    // 编号必须从 1 连续递增到 N，且自定义分组位于友邻全宽网格之前
    assert.deepEqual(
      flat.map((t) => t.code),
      flat.map((_, idx) => String(idx + 1))
    )
    const customIdx = v0.groups.findIndex((g) => g.id === "custom")
    const nbIdx = v0.groups.findIndex((g) => g.id === "neighbors")
    assert.ok(customIdx >= 0 && nbIdx > customIdx)

    // 短码与区间批量打卡 + 取消打卡
    const doneRes = store.setTasksDone("u5", splitTaskTokens("1 3-4 #5"), true, { now })
    assert.deepEqual(doneRes.updated, [flat[0].name, flat[2].name, flat[3].name, flat[4].name])

    const undoRes = store.setTasksDone("u5", splitTaskTokens("3 5"), false, { now })
    assert.deepEqual(undoRes.updated, [flat[2].name, flat[4].name])

    // 短码批量忽略（同批次不发生偏移）且恢复时不误命中活跃短码
    const igRes = store.setTasksIgnored("u5", splitTaskTokens("2 3"), true, { now })
    assert.deepEqual(igRes.updated, [flat[1].name, flat[2].name])
    const reIgnore = store.setTasksIgnored("u5", [flat[1].name], true, { now })
    assert.deepEqual(reIgnore.unchanged, [flat[1].name])

    const badRestore = store.setTasksIgnored("u5", ["1"], false, { now })
    assert.deepEqual(badRestore.missed, ["1"])

    // 渲染结果包含编号胶囊与纯文本编号，以及 p打卡 提示
    const html = dailyCard(igRes.view, { playerName: "渔火", mysBound: true })
    assert.match(html, /class="dcode">1<\/span>/)
    assert.match(html, /p打卡 1 3 5/)
    const txt = dailyText(igRes.view, { playerName: "渔火" })
    assert.match(txt, /\[1\]/)
    assert.match(txt, /p打卡 1 3 5/)
  })

  // 验证 p打卡1 3 5 / p打卡 1 3 5 / p取消打卡1 3 正则匹配且不误触裸 p1
  const dailySrc = fs.readFileSync(new URL("../apps/daily.js", import.meta.url), "utf8")
  const prefix = String.raw`^(?:p(?![A-Za-z])|P(?![A-Za-z])|planet(?![A-Za-z])|Planet(?![A-Za-z])|#星布谷地|#星布|#星谷|#杏鲍菇)`
  const doneMatch = dailySrc.match(/rule\("([^"]+)"\),\s*fnc:\s*"markDone"/)
  const undoMatch = dailySrc.match(/rule\("([^"]+)"\),\s*fnc:\s*"markUndone"/)
  assert.ok(doneMatch && undoMatch)

  const doneRe = new RegExp(`${prefix}\\s*${doneMatch[1].replace(/\\\\/g, "\\")}`)
  const undoRe = new RegExp(`${prefix}\\s*${undoMatch[1].replace(/\\\\/g, "\\")}`)

  assert.equal(doneRe.exec("p打卡1 3 5")?.[1], "1 3 5")
  assert.equal(doneRe.exec("p打卡 1-4 7")?.[1], "1-4 7")
  assert.equal(doneRe.exec("p日常 完成 1 3")?.[1], "1 3")
  assert.equal(doneRe.test("p1 3 5"), false)
  assert.equal(doneRe.test("p打卡"), false)
  assert.equal(undoRe.exec("p取消打卡1 3")?.[1], "1 3")
  assert.equal(undoRe.exec("p取消打卡 2")?.[1], "2")
  assert.equal(undoRe.exec("p日常 取消 2")?.[1], "2")

  // 校验变更成功时立刻贴表情并发送最新版日常卡片，零变更回纯文本
  assert.match(dailySrc, /async replyBatchMutation\(/)
  assert.match(dailySrc, /if \(res\.updated\.length\)[\s\S]*?setMsgEmojiLike\([\s\S]*?this\.replyCard\(/)
  assert.match(dailySrc, /const note = this\.formatUnmatchedNote\(res\)/)
})
