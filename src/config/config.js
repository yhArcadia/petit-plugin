/*
 * @Author: wq154 https://github.com/wq154
 * @Date: 2026-12-21 19:13:50
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 01:04:48
 * @FilePath: /petit-plugin/src/config/config.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import YAML from "yaml"
import { log } from "../utils/logger.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
/** 插件根目录（plugins/petit-plugin） */
export const pluginRoot = path.resolve(__dirname, "..", "..")

const CONFIG_DIR = path.join(pluginRoot, "config")
const USER_FILE = path.join(CONFIG_DIR, "config.yaml")
const DEFAULT_FILE = path.join(CONFIG_DIR, "default.yaml")

/** 简单深合并：对象递归，数组/标量直接覆盖 */
function merge(base, extra) {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return extra === undefined ? base : extra
  if (!base || typeof base !== "object" || Array.isArray(base)) return { ...extra }
  const out = { ...base }
  for (const [k, v] of Object.entries(extra)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(base[k] ?? {}, v) : v
  }
  return out
}

function readYaml(file) {
  try {
    return YAML.parse(fs.readFileSync(file, "utf8")) || {}
  } catch (err) {
    log.e(`配置读取失败 ${path.basename(file)}：${err.message}`)
    return {}
  }
}

/** 读取默认配置 + 用户配置（用户覆盖默认） */
export function loadConfig() {
  const defaults = readYaml(DEFAULT_FILE)
  if (!fs.existsSync(USER_FILE)) {
    try {
      fs.writeFileSync(USER_FILE, fs.readFileSync(DEFAULT_FILE, "utf8"), "utf8")
      log.m("已生成 config/config.yaml")
    } catch (err) {
      log.e(`无法生成 config/config.yaml：${err.message}`)
    }
  }
  const user = fs.existsSync(USER_FILE) ? readYaml(USER_FILE) : {}
  return merge(defaults, user)
}

export let cfg = loadConfig()

/** 始终拿到最新配置对象（避免解构后拿到旧值） */
export const getCfg = () => cfg

/** 重新读取配置（供管理命令使用，不重启也能换配置） */
export function reloadConfig() {
  cfg = loadConfig()
  return cfg
}

/** 将配置对象原子写入 config/config.yaml 并联动 reloadConfig() */
export function saveConfig(next, filePath = USER_FILE) {
  const defaults = readYaml(DEFAULT_FILE)
  const merged = merge(defaults, next || {})
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, YAML.stringify(merged), "utf8")
  fs.renameSync(tmp, filePath)
  if (filePath === USER_FILE) reloadConfig()
  return merged
}
