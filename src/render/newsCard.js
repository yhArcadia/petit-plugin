/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:36:10
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 19:44:59
 * @FilePath: /petit-plugin/src/render/newsCard.js
 * @Description: 米游社公开资讯 / 公告 / 热帖 / 攻略帖卡片与纯文本回退
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { shell, esc } from "./theme.js"

const NEWS_CSS = `
.n-item{
  display:flex;
  gap:20px;
  align-items:stretch;
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-lg);
  padding:18px 22px;
  margin-bottom:14px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.88);
}
.n-cover{
  flex:0 0 216px;
  height:122px;
  border-radius:16px;
  overflow:hidden;
  background:var(--pp-paper-base);
  display:grid;
  place-items:center;
  font-size:44px;
}
.n-cover img{width:100%;height:100%;object-fit:cover}
.n-bd{
  flex:1;
  min-width:0;
  display:flex;
  flex-direction:column;
  gap:8px;
}
.n-head{
  display:flex;
  align-items:flex-start;
  gap:10px;
}
.n-tag{
  flex:none;
  padding:4px 12px;
  border-radius:var(--pp-r-pill);
  font-size:18px;
  font-weight:800;
  margin-top:4px;
}
.n-tag.top{background:var(--pp-charcoal);color:var(--pp-gold)}
.n-tag.off{background:var(--pp-gold);color:var(--pp-ink-1)}
.n-tag.soft{background:var(--pp-paper-base);color:var(--pp-ink-2)}
.n-title{
  flex:1;
  min-width:0;
  font-size:28px;
  font-weight:800;
  color:var(--pp-ink-1);
  line-height:1.35;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.n-sum{
  font-size:21px;
  font-weight:500;
  color:var(--pp-ink-2);
  line-height:1.5;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.n-meta{
  margin-top:auto;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  font-size:19px;
  font-weight:600;
  color:var(--pp-ink-3);
  font-variant-numeric:tabular-nums;
}
.n-id{
  padding:2px 10px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-paper-base);
  color:var(--pp-ink-2);
  font-size:17px;
  font-weight:700;
}
`

function fmtCstTime(sec) {
  if (!sec) return ""
  const d = new Date((sec + 8 * 3600) * 1000)
  const pad = (n) => String(n).padStart(2, "0")
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

function safeUrl(u) {
  const s = String(u || "").trim()
  return /^https?:\/\//i.test(s) ? esc(s) : ""
}

const SCENE_BY_KIND = {
  news: "order",
  notice: "order",
  hot: "market",
  guide: "forest"
}

/** 渲染米游社公开资讯列表卡片 */
export function newsListCard({ kind = "news", title = "星布谷地资讯", subtitle = "", posts = [] } = {}) {
  const rows = posts
    .map((p) => {
      const cover = safeUrl(p.cover)
      const tag = p.isTop
        ? `<span class="n-tag top">置顶</span>`
        : p.label
          ? `<span class="n-tag ${p.isOfficial ? "off" : "soft"}">${esc(p.label)}</span>`
          : ""
      const stats = [
        p.author,
        fmtCstTime(p.createdAt),
        p.likes ? `👍 ${p.likes}` : "",
        p.replies ? `💬 ${p.replies}` : ""
      ]
        .filter(Boolean)
        .join(" · ")
      return `<div class="n-item">
        ${cover ? `<div class="n-cover"><img src="${cover}" alt=""></div>` : ""}
        <div class="n-bd">
          <div class="n-head">${tag}<div class="n-title">${esc(p.title)}</div></div>
          ${p.summary ? `<div class="n-sum">${esc(p.summary)}</div>` : ""}
          <div class="n-meta">
            <span>${esc(stats || "米游社 · 星布谷地")}</span>
            <span class="n-id">#${esc(p.postId)}</span>
          </div>
        </div>
      </div>`
    })
    .join("")

  const body = `
  <div class="main">
    <div class="hero">
      <div class="inner">
        <div>
          <div class="t">📰 ${esc(title)}</div>
          <div class="s">${esc(subtitle || `共 ${posts.length} 篇 · 免 Cookie 公开版区资讯`)}</div>
        </div>
      </div>
    </div>
    ${rows || `<div class="kcard"><div class="n">暂时没有获取到相关帖子</div></div>`}
    <div class="footnote">来源：米游社星布谷地公开版区 · 可发 p公告 / p热帖 / p攻略帖 切换</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: title.replace(/^星布谷地/, "") || "资讯",
    side: `共 ${posts.length} 篇`,
    scene: SCENE_BY_KIND[kind] || "order",
    body,
    width: 1180,
    extraCss: NEWS_CSS
  })
}

/** 纯文本回退（附直达链接） */
export function newsListText({ title = "星布谷地资讯", posts = [] } = {}) {
  const lines = [`【${title}】`]
  for (const p of posts) {
    const tag = p.isTop ? "[置顶] " : p.label ? `[${p.label}] ` : ""
    const meta = [p.author, fmtCstTime(p.createdAt)].filter(Boolean).join(" · ")
    lines.push("", `${tag}${p.title}${meta ? `（${meta}）` : ""}`)
    if (p.url) lines.push(`  ${p.url}`)
  }
  return lines.join("\n")
}
