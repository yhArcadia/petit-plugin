/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 22:54:32
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 15:45:02
 * @FilePath: /petit-plugin/tests/codexSyncDir.test.mjs
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import fsp from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  CODEX_SEED_DIR,
  CODEX_SYNC_DIR,
  getCodexDirs,
  setCodexDirs,
  readCodexJson,
  recipes,
  allCodes,
  reload
} from "../src/codex/store.js"
import {
  CODEX_SEED,
  CODEX_SYNC,
  readState,
  shouldSkipJob,
  writeJSON
} from "../scripts/sync-data.mjs"

function makeTempDirs() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "petit-codex-layer-"))
  const seed = path.join(base, "codex")
  const sync = path.join(base, "codex-sync")
  fs.mkdirSync(seed, { recursive: true })
  return { base, seed, sync }
}

test("codex seed and sync directories are separated and aligned between store and sync-data", () => {
  assert.notEqual(CODEX_SEED_DIR, CODEX_SYNC_DIR)
  assert.equal(CODEX_SEED, CODEX_SEED_DIR)
  assert.equal(CODEX_SYNC, CODEX_SYNC_DIR)
  assert.equal(path.basename(path.dirname(CODEX_SEED_DIR)), "resources")
  assert.equal(path.basename(CODEX_SEED_DIR), "codex")
  assert.equal(path.basename(path.dirname(CODEX_SYNC_DIR)), "data")
  assert.equal(path.basename(CODEX_SYNC_DIR), "codex-sync")
})

test("readCodexJson prefers sync dir, falls back to seed dir when missing or corrupt", () => {
  const { base, seed, sync } = makeTempDirs()
  try {
    fs.writeFileSync(path.join(seed, "recipes.json"), JSON.stringify({ items: [{ name: "内置汤" }] }))
    fs.writeFileSync(path.join(seed, "catalog.json"), JSON.stringify({ items: [{ name: "内置椅" }] }))

    // 1) sync 目录不存在时静默回退内置快照
    assert.deepEqual(readCodexJson("recipes", { sync, seed }), { items: [{ name: "内置汤" }] })

    // 2) sync 目录有合法文件时优先读 sync
    fs.mkdirSync(sync, { recursive: true })
    fs.writeFileSync(path.join(sync, "recipes.json"), JSON.stringify({ items: [{ name: "同步新汤" }] }))
    assert.deepEqual(readCodexJson("recipes", { sync, seed }), { items: [{ name: "同步新汤" }] })
    // 未同步的文件仍回退内置快照
    assert.deepEqual(readCodexJson("catalog", { sync, seed }), { items: [{ name: "内置椅" }] })

    // 3) sync 文件损坏或非对象时自动回退内置快照，不崩溃
    fs.writeFileSync(path.join(sync, "recipes.json"), "{broken json")
    assert.deepEqual(readCodexJson("recipes", { sync, seed }), { items: [{ name: "内置汤" }] })

    fs.writeFileSync(path.join(sync, "recipes.json"), "null")
    assert.deepEqual(readCodexJson("recipes", { sync, seed }), { items: [{ name: "内置汤" }] })
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test("store reload picks up newly synced files in codex-sync without touching seed", () => {
  const { base, seed, sync } = makeTempDirs()
  const prevDirs = getCodexDirs()
  try {
    fs.writeFileSync(path.join(seed, "recipes.json"), JSON.stringify({ items: [{ name: "初始菜谱" }] }))
    fs.writeFileSync(path.join(seed, "codes.json"), JSON.stringify({ items: [{ code: "OLD123", reward: "碎钱" }] }))
    fs.writeFileSync(path.join(seed, "codes-holyfox.json"), JSON.stringify({ items: [] }))

    setCodexDirs({ seed, sync })
    assert.deepEqual(recipes().map((r) => r.name), ["初始菜谱"])
    assert.deepEqual(allCodes().map((c) => c.code), ["OLD123"])

    // 模拟同步任务写入 sync 目录
    fs.mkdirSync(sync, { recursive: true })
    fs.writeFileSync(path.join(sync, "recipes.json"), JSON.stringify({ items: [{ name: "同步菜谱A" }, { name: "同步菜谱B" }] }))
    fs.writeFileSync(path.join(sync, "codes.json"), JSON.stringify({ items: [{ code: "NEW999", reward: "新奖励" }] }))

    reload()
    assert.deepEqual(recipes().map((r) => r.name), ["同步菜谱A", "同步菜谱B"])
    assert.deepEqual(allCodes().map((c) => c.code), ["NEW999"])
    // 验证 seed 未被改动
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(seed, "recipes.json"), "utf8")), {
      items: [{ name: "初始菜谱" }]
    })
  } finally {
    setCodexDirs(prevDirs)
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test("sync-data readState and shouldSkipJob handle seed fallback, missing sync files, and atomic writes", async () => {
  const { base, seed, sync } = makeTempDirs()
  try {
    const seedState = { versions: { recipes: "v10" }, updatedAt: "2026-12-12T00:00:00Z" }
    await fsp.writeFile(path.join(seed, "sync-state.json"), JSON.stringify(seedState))
    await fsp.writeFile(path.join(seed, "recipes.json"), JSON.stringify({ version: "v10", items: [] }))

    // 首次同步：sync-state.json 尚未落盘，回退读取 seed state
    const initial = await readState(sync, seed)
    assert.equal(initial.versions.recipes, "v10")

    // 版本与内置快照一致且内置文件存在 -> 可跳过
    assert.equal(
      await shouldSkipJob({
        key: "recipes",
        file: "recipes.json",
        version: "v10",
        state: initial,
        seedState,
        syncDir: sync,
        seedDir: seed
      }),
      true
    )

    // --force 时不跳过
    assert.equal(
      await shouldSkipJob({
        key: "recipes",
        file: "recipes.json",
        version: "v10",
        state: initial,
        seedState,
        force: true,
        syncDir: sync,
        seedDir: seed
      }),
      false
    )

    // sync-state 声称已到 v11，但 sync/recipes.json 被删且 seed 只有 v10 -> 不应跳过，需要补写
    const driftedState = { versions: { recipes: "v11" }, updatedAt: "2026-12-26T00:00:00Z" }
    assert.equal(
      await shouldSkipJob({
        key: "recipes",
        file: "recipes.json",
        version: "v11",
        state: driftedState,
        seedState,
        syncDir: sync,
        seedDir: seed
      }),
      false
    )

    // 原子写入 sync/recipes.json 与 sync-state.json，不残留 .tmp 文件
    await writeJSON(path.join(sync, "recipes.json"), { version: "v11", items: [{ name: "新菜" }] }, { dry: false })
    await writeJSON(path.join(sync, "sync-state.json"), driftedState, { dry: false })

    const files = fs.readdirSync(sync)
    assert.ok(files.includes("recipes.json"))
    assert.ok(files.includes("sync-state.json"))
    assert.equal(files.some((f) => f.endsWith(".tmp")), false)

    // 落盘后再次检查应命中跳过，且 readState 优先返回 sync state
    const syncedState = await readState(sync, seed)
    assert.equal(syncedState.versions.recipes, "v11")
    assert.equal(
      await shouldSkipJob({
        key: "recipes",
        file: "recipes.json",
        version: "v11",
        state: syncedState,
        seedState,
        syncDir: sync,
        seedDir: seed
      }),
      true
    )
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
