/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:00:38
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-26 23:14:19
 * @FilePath: /petit-plugin/src/utils/logger.js
 * @Description: 
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */
import { getPluginInfo } from "./version.js"

const SECRET_KV_RE =
  /((?:cookie_token(?:_v2)?|ltoken(?:_v2)?|stoken(?:_v2)?|e_hyg_token|ltmid(?:_v2)?|stmid|account_mid(?:_v2)?)\s*[=＝:：]\s*)([^;\s"'`,\r\n]+)/gi
const BEARER_RE = /(\b(?:authorization\s*[=＝:：]\s*)?bearer\s+)([^\s"'`,;\r\n]+)/gi
const COOKIE_SIGNATURE_RE =
  /(?:^|[\s;；,，"'`])(?:cookie_token(?:_v2)?|ltoken(?:_v2)?|stoken(?:_v2)?|ltuid(?:_v2)?|account_id(?:_v2)?|stuid|e_hyg_token)\s*[=＝]/i

const info = getPluginInfo()
export const LOG_PREFIX = info.version ? `[${info.name} v${info.version}]` : `[${info.name}]`

/** 脱敏日志中的 Cookie / Token / Bearer 等敏感凭据 */
export function redactSecrets(input) {
  if (input == null) return input
  if (input instanceof Error) {
    const msg = redactSecrets(input.message || String(input))
    return input.name ? `${input.name}: ${msg}` : msg
  }
  if (typeof input !== "string") return input
  return input.replace(SECRET_KV_RE, "$1[REDACTED]").replace(BEARER_RE, "$1[REDACTED]")
}

/** 判断文本是否包含米游社 Cookie 敏感特征 */
export function containsCookieSecret(text) {
  const s = String(text || "")
  return Boolean(s && COOKIE_SIGNATURE_RE.test(s))
}

function sanitizeArgs(args) {
  return args.map((arg) => (typeof arg === "string" || arg instanceof Error ? redactSecrets(arg) : arg))
}

function write(level, ...args) {
  const target = globalThis.logger
  const method = target?.[level]
  if (typeof method !== "function") return

  const clean = sanitizeArgs(args)
  if (typeof clean[0] === "string") {
    method.call(target, `${LOG_PREFIX} ${clean[0]}`, ...clean.slice(1))
    return
  }
  method.call(target, LOG_PREFIX, ...clean)
}

export const log = {
  d: (...args) => write("debug", ...args),
  i: (...args) => write("info", ...args),
  w: (...args) => write("warn", ...args),
  e: (...args) => write("error", ...args),
  m: (...args) => write("mark", ...args),

  debug: (...args) => write("debug", ...args),
  info: (...args) => write("info", ...args),
  warn: (...args) => write("warn", ...args),
  error: (...args) => write("error", ...args),
  mark: (...args) => write("mark", ...args)
}
