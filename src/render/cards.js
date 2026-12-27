/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-21 19:13:50
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:16:56
 * @FilePath: /petit-plugin/src/render/cards.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import { shell, esc } from "./theme.js"
import { qualityInfo } from "./codexCard.js"

/** 空结果卡 */
export function emptyCard({ title = "没有找到", message = "", suggestions = [] } = {}) {
  const sug = suggestions.length
    ? `<div style="margin-top:28px"><div style="font-size:23px;font-weight:700;color:var(--pp-ink-3);margin-bottom:14px">你可能想找</div><div class="chips" style="justify-content:center;margin-top:0">${suggestions
        .map((item) => {
          const name = typeof item === "string" ? item : item?.name || ""
          const q = typeof item === "object" ? qualityInfo(item?.quality) : null
          if (q) {
            return `<span class="chip" style="background:${q.color};color:${q.fg}">${esc(name)}</span>`
          }
          return `<span class="chip green">${esc(name)}</span>`
        })
        .join("")}</div></div>`
    : ""

  const body = `
  <div class="main">
    <div class="kcard" style="text-align:center;padding:70px 50px">
      <div style="font-size:72px;line-height:1;margin-bottom:20px">🌾</div>
      <h1 class="page-title" style="font-size:54px">${esc(title)}</h1>
      <p class="page-sub" style="margin-bottom:0">${esc(message || "换个关键词试试，或发 p帮助 查看可用指令。")}</p>
      ${sug}
    </div>
  </div>`

  return shell({ title: "星布谷地", small: "没有找到", body, width: 1180 })
}
