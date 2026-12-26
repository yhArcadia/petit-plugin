/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:00:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-26 23:15:02
 * @FilePath: /petit-plugin/src/utils/version.js
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..")

let cachedInfo = null

/** 读取并缓存插件 package.json 的名称与版本号 */
export function getPluginInfo() {
  if (cachedInfo) return cachedInfo
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(pluginRoot, "package.json"), "utf8"))
    cachedInfo = {
      name: String(raw?.name || "petit-plugin"),
      version: String(raw?.version || "")
    }
  } catch {
    cachedInfo = { name: "petit-plugin", version: "" }
  }
  return cachedInfo
}

export function getPluginVersion() {
  return getPluginInfo().version
}
