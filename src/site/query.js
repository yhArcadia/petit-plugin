/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-25 17:25:15
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 19:33:02
 * @FilePath: /petit-plugin/src/site/query.js
 * @Description: 社区指令的参数解析与过滤（纯函数，便于单测）
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

/**
 * p社区商店 的参数：支持「<页码>」「<页码> <关键词>」「<关键词> <页码>」「<关键词>」
 * @returns {{page:number, kw:string}}
 */
export function parseShopArgs(arg) {
  const s = String(arg || "").trim()
  if (!s) return { page: 1, kw: "" }
  let m = /^(\d+)(?:\s+(.+))?$/.exec(s)
  if (m) return { page: Number(m[1]), kw: (m[2] || "").trim() }
  m = /^(.+?)\s+(\d+)$/.exec(s)
  if (m) return { page: Number(m[2]), kw: m[1].trim() }
  return { page: 1, kw: s }
}

const DATE_RE = /^(?:\d{4}[-/])?\d{1,2}[-/]\d{1,2}$/
const TIME_RE = /^\d{1,2}[:：]\d{2}$/

/**
 * p组队 发布 的参数：<标题…> <玩法> <人数> <开始时间>
 * 开始时间可以带空格，如「12-20 20:00」。
 * @returns {{title:string, game:string, maxPlayers:number, startAt:string}|null}
 */
export function parseTeamArgs(raw) {
  const parts = String(raw || "").trim().split(/\s+/).filter(Boolean)
  let startAt = ""
  if (parts.length >= 2 && TIME_RE.test(parts[parts.length - 1]) && DATE_RE.test(parts[parts.length - 2])) {
    startAt = `${parts[parts.length - 2]} ${parts[parts.length - 1]}`
    parts.length -= 2
  } else if (parts.length) {
    startAt = parts.pop()
  }
  startAt = startAt.replace("：", ":")
  if (parts.length < 3) return null
  const maxPlayers = Number(parts.pop())
  const game = parts.pop()
  const title = parts.join(" ")
  if (!title || !game || !startAt || !Number.isFinite(maxPlayers)) return null
  return { title, game, maxPlayers, startAt }
}
