/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:56:33
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 00:17:39
 * @FilePath: /petit-plugin/src/utils/permission.js
 * @Description: 
 * 
  * 四档查询他人权限策略（兼容旧版布尔配置 false -> off / true -> all）
 *   - off    仅允许查询自己
 *   - master 仅允许 Bot 主人查询他人
 *   - admin  允许群主 / 群管理员 / Bot 主人查询他人
 *   - all    允许所有人查询他人
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

export const QUERY_OTHERS_POLICIES = Object.freeze(["off", "admin", "master", "all"])

export function normalizeOthersPolicy(raw) {
  if (raw === true || raw === undefined || raw === null || raw === "") return "all"
  if (raw === false) return "off"
  const s = String(raw).trim().toLowerCase()
  return QUERY_OTHERS_POLICIES.includes(s) ? s : "off"
}

export function canQueryOthers(e, targetUserId, rawPolicy) {
  const selfId = String(e?.user_id ?? e?.sender?.user_id ?? "")
  const targetId = String(targetUserId ?? "")
  if (selfId && targetId && targetId === selfId) return true

  const policy = normalizeOthersPolicy(rawPolicy)
  if (policy === "all") return true
  if (policy === "master") return e?.isMaster === true
  if (policy === "admin") {
    return (
      e?.isMaster === true ||
      e?.member?.is_owner === true ||
      e?.member?.is_admin === true ||
      ["owner", "admin"].includes(String(e?.sender?.role || "").toLowerCase())
    )
  }
  return false
}

export function othersDeniedMessage(rawPolicy, label = "查询他人信息") {
  const policy = normalizeOthersPolicy(rawPolicy)
  if (policy === "master") return `当前仅允许 Bot 主人${label}。`
  if (policy === "admin") return `当前仅允许群主、管理员或 Bot 主人${label}。`
  return `当前已关闭${label}，仅支持查询自己（管理员可在 config/config.yaml 中将 query.others 设为 admin / master / all）。`
}
