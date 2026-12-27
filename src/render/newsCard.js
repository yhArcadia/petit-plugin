/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 19:36:10
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 20:08:27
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
.n-idx{
  width:34px;
  height:34px;
  flex:none;
  border-radius:50%;
  background:var(--pp-charcoal);
  color:var(--pp-gold);
  display:grid;
  place-items:center;
  font-size:19px;
  font-weight:800;
  margin-top:2px;
  font-variant-numeric:tabular-nums;
}
.nd-body{
  display:flex;
  flex-direction:column;
  gap:16px;
}
.nd-p{
  font-size:26px;
  font-weight:500;
  color:var(--pp-ink-1);
  line-height:1.75;
  word-break:break-word;
}
.nd-p.is-bold{
  font-size:29px;
  font-weight:800;
  color:var(--pp-ink-1);
  margin-top:6px;
}
.nd-img{
  width:100%;
  border-radius:18px;
  overflow:hidden;
  background:var(--pp-paper-base);
  box-shadow:var(--pp-shadow-soft);
}
.nd-img img{
  width:100%;
  height:auto;
  max-height:760px;
  object-fit:contain;
  display:block;
}
.nd-trunc{
  padding:14px 20px;
  border-radius:16px;
  background:var(--pp-paper-cream);
  border:2px solid rgba(244,200,93,.48);
  font-size:21px;
  font-weight:700;
  color:var(--pp-ink-2);
}
.nd-cmt{
  background:var(--pp-paper-base);
  border-radius:18px;
  padding:16px 20px;
  margin-bottom:12px;
}
.nd-cmt:last-child{margin-bottom:0}
.nd-cmt-hd{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  margin-bottom:8px;
}
.nd-cmt-who{
  font-size:22px;
  font-weight:800;
  color:var(--pp-ink-1);
}
.nd-cmt-stat{
  display:inline-flex;
  align-items:center;
  gap:10px;
  font-size:18px;
  font-weight:700;
  color:var(--pp-ink-3);
  font-variant-numeric:tabular-nums;
}
.nd-cmt-like{
  padding:3px 12px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-charcoal);
  color:var(--pp-gold);
  font-size:18px;
  font-weight:800;
}
.nd-cmt-txt{
  font-size:23px;
  font-weight:500;
  color:var(--pp-ink-2);
  line-height:1.65;
  word-break:break-word;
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

const CMD_BY_KIND = {
  news: "p资讯",
  notice: "p公告",
  hot: "p热帖",
  guide: "p攻略帖"
}

/** 渲染米游社公开资讯列表卡片 */
export function newsListCard({ kind = "news", title = "星布谷地资讯", subtitle = "", posts = [] } = {}) {
  const cmd = CMD_BY_KIND[kind] || "p公告"
  const rows = posts
    .map((p, i) => {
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
          <div class="n-head"><span class="n-idx">${i + 1}</span>${tag}<div class="n-title">${esc(p.title)}</div></div>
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
          <div class="s">${esc(subtitle || `共 ${posts.length} 篇 · 资讯`)}</div>
        </div>
      </div>
    </div>
    ${rows || `<div class="kcard"><div class="n">暂时没有获取到相关帖子</div></div>`}
    <div class="footnote">发「${esc(cmd)} &lt;序号&gt;」或「p帖子 &lt;ID&gt;」看全文与热评</div>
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
  posts.forEach((p, i) => {
    const tag = p.isTop ? "[置顶] " : p.label ? `[${p.label}] ` : ""
    const meta = [p.author, fmtCstTime(p.createdAt)].filter(Boolean).join(" · ")
    lines.push("", `${i + 1}. ${tag}${p.title}${meta ? `（${meta}）` : ""}`)
    if (p.url) lines.push(`   ${p.url}`)
  })
  return lines.join("\n")
}

/** 渲染单篇帖子全文 + 热门评论卡片 */
export function newsDetailCard(post) {
  const meta = [
    post.author,
    fmtCstTime(post.createdAt),
    post.likes ? `👍 ${post.likes}` : "",
    post.replyCount ? `💬 ${post.replyCount}` : ""
  ]
    .filter(Boolean)
    .join(" · ")

  const contentHtml = (post.blocks || [])
    .map((b) => {
      if (b.type === "image") {
        const u = safeUrl(b.url)
        return u ? `<div class="nd-img"><img src="${u}" alt=""></div>` : ""
      }
      return `<div class="nd-p${b.bold ? " is-bold" : ""}">${esc(b.text)}</div>`
    })
    .filter(Boolean)
    .join("")

  const truncHtml = post.truncated
    ? `<div class="nd-trunc">✦ 正文较长，已截断展示；完整图文请访问：${esc(post.url)}</div>`
    : ""

  const repliesHtml = (post.replies || []).length
    ? `<div class="panel">
        <div class="sec-title">热门评论（${post.replies.length}）</div>
        ${post.replies
          .map(
            (r) => `<div class="nd-cmt">
              <div class="nd-cmt-hd">
                <span class="nd-cmt-who">${esc(r.author)}</span>
                <span class="nd-cmt-stat">
                  ${r.createdAt ? `<span>${esc(fmtCstTime(r.createdAt))}</span>` : ""}
                  <span class="nd-cmt-like">👍 ${r.likes}</span>
                </span>
              </div>
              <div class="nd-cmt-txt">${esc(r.content)}</div>
            </div>`
          )
          .join("")}
      </div>`
    : ""

  const body = `
  <div class="main">
    <div class="hero">
      <div class="inner">
        <div>
          <div class="t">${esc(post.title)}</div>
          <div class="s">${esc(meta || "米游社 · 星布谷地")} · #${esc(post.postId)}</div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="sec-title">正文内容</div>
      <div class="nd-body">
        ${contentHtml || `<div class="nd-p">（该帖暂无文字正文，请点击原文查看）</div>`}
        ${truncHtml}
      </div>
    </div>
    ${repliesHtml}
    <div class="footnote">原文链接：${esc(post.url)}</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "帖子全文",
    side: `#${post.postId}`,
    scene: "order",
    body,
    width: 1180,
    extraCss: NEWS_CSS
  })
}

export function newsDetailText(post) {
  const lines = [
    `【${post.title}】`,
    `${post.author || "星布谷地"}${post.createdAt ? ` · ${fmtCstTime(post.createdAt)}` : ""}`,
    ""
  ]
  for (const b of post.blocks || []) {
    if (b.type === "text") lines.push(b.text)
  }
  if (post.truncated) lines.push("…（正文较长，已截断）")
  if (post.replies?.length) {
    lines.push("", "【热门评论】")
    for (const r of post.replies) {
      lines.push(`· ${r.author}（👍${r.likes}）：${r.content}`)
    }
  }
  lines.push("", `原文：${post.url}`)
  return lines.join("\n")
}
