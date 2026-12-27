/*
 * @Author: wq154  https://github.com/wq154
 * @Date: 2026-12-26 01:23:27
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:08:27
 * @FilePath: /petit-plugin/src/render/communityCard.js
 * @Description: 
 * 
 * Copyright (c) 2026 by wq154, All Rights Reserved. 
 */

import { shell, esc, suiqianIcon } from "./theme.js"
import { siteUrl } from "../site/api.js"

/** 星谷社区卡片：菜价 / 商店 / 排行 / 活动（基于新设计语言统一换装） */

const CSS = `
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.pcell{
  min-width:0;
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-md);
  padding:20px 22px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.88);
}
.pcell .nm{
  font-size:30px;
  font-weight:700;
  color:var(--pp-ink-1);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.pcell .vl{
  display:inline-flex;
  align-items:center;
  gap:6px;
  margin-top:12px;
  padding:8px 18px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-charcoal);
  color:var(--pp-ink-on-dark);
  font-size:30px;
  font-weight:800;
  font-variant-numeric:tabular-nums;
  line-height:1.15;
}
.pcell .vl .coin{color:var(--pp-gold);font-size:21px}
.pcell .vl small{font-size:18px;color:rgba(250,248,234,.75);font-weight:600;margin-left:2px}
.pcell .sub{font-size:20px;font-weight:600;color:var(--pp-ink-3);margin-top:10px;font-variant-numeric:tabular-nums}

.crow-item{
  display:flex;
  gap:20px;
  align-items:center;
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-md);
  padding:18px 22px;
  margin-bottom:14px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.85);
}
.crow-item .code{
  flex:0 0 240px;
  font-size:27px;
  font-weight:800;
  color:var(--pp-gold);
  background:var(--pp-charcoal);
  border-radius:16px;
  padding:10px 16px;
  letter-spacing:1.2px;
  text-align:center;
  white-space:nowrap;
  overflow:hidden;
  font-variant-numeric:tabular-nums;
}
.crow-item .bd{flex:1;min-width:0}
.crow-item .nm{font-size:29px;font-weight:700;color:var(--pp-ink-1);line-height:1.35}
.crow-item .sub{font-size:23px;font-weight:500;color:var(--pp-ink-3);margin-top:6px;line-height:1.5}

.rankline{
  display:flex;
  gap:18px;
  align-items:center;
  padding:16px 0;
  border-bottom:2px dotted var(--pp-divider-dot);
  font-size:28px;
}
.rankline:last-child{border-bottom:none}
.rankline .no{
  width:44px;
  height:44px;
  flex:none;
  border-radius:50%;
  background:var(--pp-paper-base);
  color:var(--pp-ink-2);
  display:grid;
  place-items:center;
  font-size:24px;
  font-weight:800;
  font-variant-numeric:tabular-nums;
}
.rankline.top1 .no{background:var(--pp-gold);color:var(--pp-ink-1)}
.rankline.top2 .no{background:var(--pp-charcoal);color:var(--pp-gold)}
.rankline .nm{flex:1;font-weight:700;color:var(--pp-ink-1)}
.rankline .vl{
  flex:none;
  font-weight:800;
  color:var(--pp-ink-1);
  background:var(--pp-paper-base);
  padding:6px 16px;
  border-radius:var(--pp-r-pill);
  font-variant-numeric:tabular-nums;
}
.rankline .who{flex:0 0 180px;text-align:right;font-size:22px;color:var(--pp-ink-3);font-weight:600}
`

function hero(title, sub) {
  return `<div class="hero"><div class="inner">
    <div>
      <div class="t">${esc(title)}</div>
      <div class="s">${esc(sub)}</div>
    </div>
  </div></div>`
}

const fmtTime = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  return m ? `${m[2]}-${m[3]} ${m[4]}:${m[5]}` : ""
}

/** 菜价：按作物聚合，取最新价 */
export function priceCard(items = []) {
  const map = new Map()
  for (const it of items) {
    // crops_data 形如 "辣椒:18"，也可能有多个
    const pairs = String(it.crops_data || "").split(/[;；,，]/)
    let recorded = false
    for (const p of pairs) {
      const m = p.match(/^\s*([^:：]+)[:：]\s*(\d+(?:\.\d+)?)\s*$/)
      if (!m) continue
      recorded = true
      const name = m[1].trim()
      const val = Number(m[2])
      const prev = map.get(name)
      const at = it.published_at || it.created_at || ""
      if (!prev || at > prev.at) map.set(name, { name, val, at })
    }
    if (!recorded && it.related_name && it.related_value != null) {
      const name = String(it.related_name).trim()
      const val = Number(it.related_value)
      const at = it.published_at || it.created_at || ""
      const prev = map.get(name)
      if (!prev || at > prev.at) map.set(name, { name, val, at })
    }
  }

  const rows = [...map.values()].sort((a, b) => b.val - a.val)
  const cells = rows
    .map(
      (r) => `<div class="pcell">
      <div class="nm">${esc(r.name)}</div>
      <div class="vl">${suiqianIcon("28px")}<span>${r.val}</span></div>
      <div class="sub">${esc(fmtTime(r.at)) || "—"}</div>
    </div>`
    )
    .join("")

  const body = `
  <div class="main">
    ${hero("今日菜价", `共 ${rows.length} 种作物 · 数据来自玩家提交，仅供参考`)}
    <div class="grid3">${cells || `<div class="kcard"><div class="n">暂时没有菜价数据</div></div>`}</div>
    <div class="footnote">菜价由玩家手动提交，实际价格以游戏内为准</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "菜价",
    side: `共 ${rows.length} 种`,
    scene: "market",
    body,
    width: 1180,
    extraCss: CSS
  })
}

/** 商店：按星空码分组 */
export function shopCard(items = []) {
  const groups = new Map()
  for (const it of items) {
    const key = String(it.star_code || "未知").trim()
    if (!groups.has(key)) groups.set(key, { code: key, author: it.author_name || "", items: [] })
    groups.get(key).items.push(it)
  }

  const rows = [...groups.values()]
    .map((g) => {
      const names = g.items
        .map((i) => {
          const n = i.item_name || "?"
          const c = i.item_count && i.item_count > 1 ? ` ×${i.item_count}` : ""
          return esc(n) + c
        })
        .join("、")
      const kinds = [...new Set(g.items.map((i) => i.catalog_category).filter(Boolean))].join("/")
      return `<div class="crow-item">
      <div class="code">${esc(g.code)}</div>
      <div class="bd">
        <div class="nm">${names}</div>
        <div class="sub">${esc(g.author || "匿名")}${kinds ? ` · ${esc(kinds)}` : ""}　共 ${g.items.length} 件</div>
      </div>
    </div>`
    })
    .join("")

  const body = `
  <div class="main">
    ${hero("格连商店", `共 ${items.length} 件商品 · ${groups.size} 个星空码`)}
    ${rows || `<div class="kcard"><div class="n">暂时没有商品</div></div>`}
    <div class="footnote">商品由玩家发布，交易请在游戏内完成</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "商店",
    side: `${groups.size} 个星空码`,
    scene: "market",
    body,
    width: 1180,
    extraCss: CSS
  })
}

/** 巨物排行 */
export function rankCard(groups = []) {
  const blocks = groups
    .map((g) => {
      const list = g.size?.items || g.count?.items || []
      if (!list.length) return ""
      const lines = list
        .slice(0, 5)
        .map((it, i) => {
          const unit = it.unit || ""
          const cls = i === 0 ? " top1" : i === 1 ? " top2" : ""
          return `<div class="rankline${cls}">
          <span class="no">${i + 1}</span>
          <span class="nm">${esc(it.related_name || it.title || "?")}</span>
          <span class="vl">${esc(String(it.related_value ?? "—"))}${esc(unit)}</span>
          <span class="who">${esc(it.author_name || "")}</span>
        </div>`
        })
        .join("")
      return `<div class="panel"><div class="sec-title">${esc(g.category || "排行")}</div>${lines}</div>`
    })
    .filter(Boolean)
    .join("")

  const body = `
  <div class="main">
    ${hero("巨物排行", "按物种体型排名，数据来自玩家提交")}
    ${blocks || `<div class="kcard"><div class="n">暂时没有排行数据</div></div>`}
  </div>`

  return shell({
    title: "星布谷地",
    small: "排行",
    scene: "forest",
    body,
    width: 1180,
    extraCss: CSS
  })
}

/** 社区活动 */
export function activityCard(items = []) {
  const rows = items
    .map(
      (it) => `<div class="crow-item">
      <div class="bd">
        <div class="nm">${esc(it.title || "未命名活动")}</div>
        <div class="sub">${esc(it.start_time || "")}${it.end_time ? ` ~ ${esc(it.end_time)}` : ""}${it.organizer ? ` · 主办 ${esc(it.organizer)}` : ""}</div>
        ${it.reward ? `<div class="sub">奖励：${esc(String(it.reward).replace(/\n/g, " / "))}</div>` : ""}
      </div>
    </div>`
    )
    .join("")

  const body = `
  <div class="main">
    ${hero("社区活动", `共 ${items.length} 个活动 · 来自星谷社区`)}
    ${rows || `<div class="kcard"><div class="n">暂时没有活动</div></div>`}
    <div class="footnote">活动由玩家或社群组织，与官方无关</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "活动",
    side: `共 ${items.length} 项`,
    scene: "order",
    body,
    width: 1180,
    extraCss: CSS
  })
}

/** 纯文本兜底 */
export function communityText(kind, data) {
  if (kind === "price") {
    const lines = ["【今日菜价】"]
    for (const it of data) lines.push(`${it.name}　${it.val} 碎钱`)
    return lines.join("\n")
  }
  if (kind === "shop") {
    return ["【格连商店】", ...data.map((i) => `${i.star_code || "?"}　${i.item_name || "?"}${i.item_count > 1 ? ` ×${i.item_count}` : ""}`)].join("\n")
  }
  if (kind === "rank") {
    const lines = ["【巨物排行】"]
    for (const g of data) {
      lines.push(`\n${g.category || "排行"}`)
      for (const it of (g.size?.items || []).slice(0, 5)) {
        lines.push(`  ${it.related_name}　${it.related_value}${it.unit || ""}`)
      }
    }
    return lines.join("\n")
  }
  if (kind === "activity") {
    return ["【社区活动】", ...data.map((i) => `${i.title}　${i.start_time || ""}~${i.end_time || ""}`)].join("\n")
  }
  return ""
}

export { siteUrl }

/** 各作物最高价前 N 的星空码（表格，星空码可长按复制） */
export function priceRankCard(groups = [], topN = 5) {
  const blocks = groups
    .map((g) => {
      const rows = g.rows
        .slice(0, topN)
        .map(
          (r, i) => `<div class="crow${i === 0 ? " is-first" : ""}">
        <span class="no">${i + 1}</span>
        <span class="code">${esc(r.starCode)}</span>
        <span class="pr">${suiqianIcon("28px")}<span>${r.price}</span></span>
      </div>`
        )
        .join("")
      const tie = g.maxCount > 1 ? ` · ${g.maxCount} 人并列，取最新` : ""
      return `<div class="pcard">
      <div class="phead">
        <span>${esc(g.crop)}</span>
        <span class="pmeta">最高 ${g.maxPrice} 碎钱${esc(tie)}</span>
      </div>
      ${rows}
    </div>`
    })
    .filter(Boolean)
    .join("")

  const body = `
  <div class="main">
    ${hero("菜价榜", `各作物报价最高的星空码 · 共 ${groups.length} 种作物`)}
    ${blocks || `<div class="kcard"><div class="n">暂时没有菜价数据</div></div>`}
    <div class="footnote">数据来自星谷社区玩家提交，价格以游戏内为准</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "菜价榜",
    side: `共 ${groups.length} 种`,
    scene: "market",
    body,
    width: 1180,
    extraCss: CSS + RANK_CSS
  })
}

const RANK_CSS = `
.pcard{
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-lg);
  padding:16px 24px 10px;
  box-shadow:var(--pp-shadow-card);
  margin-bottom:14px;
}
.phead{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:14px;
  font-size:30px;
  font-weight:700;
  color:var(--pp-ink-1);
  padding:10px 18px;
  border-radius:16px;
  background:var(--pp-group-tan);
  margin-bottom:8px;
}
.pmeta{font-size:21px;font-weight:600;color:var(--pp-ink-2);font-variant-numeric:tabular-nums}
.crow{
  display:flex;
  gap:16px;
  align-items:center;
  padding:10px 4px;
  border-bottom:2px dotted var(--pp-divider-dot);
}
.crow:last-child{border-bottom:none}
.crow .no{
  width:38px;
  height:38px;
  flex:none;
  border-radius:50%;
  background:var(--pp-paper-base);
  color:var(--pp-ink-2);
  display:grid;
  place-items:center;
  font-size:22px;
  font-weight:800;
  font-variant-numeric:tabular-nums;
}
.crow.is-first .no{background:var(--pp-gold);color:var(--pp-ink-1)}
.crow .code{
  flex:0 0 320px;
  font-size:27px;
  font-weight:800;
  color:var(--pp-gold);
  background:var(--pp-charcoal);
  border-radius:14px;
  padding:6px 16px;
  letter-spacing:2px;
  text-align:center;
  white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
.crow .pr{
  flex:1;
  display:inline-flex;
  align-items:center;
  justify-content:flex-end;
  gap:6px;
  font-size:30px;
  font-weight:800;
  color:var(--pp-ink-1);
  white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
.crow .pr .coin{color:var(--pp-ink-coin);font-size:22px}
.crow .pr small{font-size:20px;color:var(--pp-ink-3);font-weight:600;margin-left:2px}
`

/** 商店 markdown，给官方 QQBot 用：星空码单独一格，商品列在下面 */
export function shopMarkdown(groups = [], maxCode = 8, maxItem = 8) {
  const BT = "```"
  let md = "格连商店\n"
  md += `# 在售商品 · ${groups.reduce((n, g) => n + g.items.length, 0)} 件\n\n`
  for (const g of groups.slice(0, maxCode)) {
    const who = g.author ? `　${g.author}` : ""
    md += `**${g.code}**${who}　${g.items.length} 件\n\n`
    md += `${BT}${g.code}\n${BT}\n\n`
    const shown = g.items.slice(0, maxItem).map((i) => `${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`)
    if (g.items.length > maxItem) shown.push(`…还有 ${g.items.length - maxItem} 件`)
    md += `${shown.join("\n")}\n\n`
  }
  if (groups.length > maxCode) md += `…还有 ${groups.length - maxCode} 个星空码\n\n`
  md += "数据来自星谷社区玩家提交，交易请在游戏内完成"
  return md
}

/** 商店图片卡：左侧星空码，右侧带图标的商品网格 */
export function shopGalleryCard(
  groups = [],
  { total = 0, pageTotal = 0, pageHint = "", title = "格连商店", small = "商店" } = {}
) {
  const rows = groups
    .map((g) => {
      const items = g.items
        .map(
          (i) => `<div class="item">
        <div class="ic">${i.icon ? `<img src="${esc(i.icon)}" alt="">` : esc(i.emoji || "📦")}</div>
        <div class="nm">${esc(i.name)}${i.count > 1 ? `<span class="ct">×${i.count}</span>` : ""}</div>
      </div>`
        )
        .join("")
      return `<div class="srow">
      <div class="left">
        <div class="code">${esc(g.code)}</div>
        <div class="who">${esc(g.author || "匿名")}</div>
        <div class="cnt">${g.items.length} 件在售</div>
      </div>
      <div class="prods">${items}</div>
    </div>`
    })
    .join("")

  const body = `
  <div class="main">
    ${hero(title, `${total} 件在售 · ${groups.length} 个星空码${pageTotal && pageTotal !== total ? ` · 本页 ${pageTotal} 件` : ""}`)}
    ${rows || `<div class="kcard"><div class="n">暂无商品</div></div>`}
    <div class="footnote">${esc(pageHint || "数据来自星谷社区玩家提交，交易请在游戏内完成")}</div>
  </div>`

  return shell({
    title: "星布谷地",
    small,
    side: `${total} 件在售`,
    scene: "market",
    body,
    width: 1180,
    extraCss: CSS + GALLERY_CSS
  })
}

const GALLERY_CSS = `
.srow{
  display:flex;
  gap:20px;
  align-items:flex-start;
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-lg);
  padding:18px 22px;
  margin-bottom:14px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.85);
}
.srow .left{flex:0 0 220px;min-width:0;padding-top:2px}
.srow .code{
  font-size:25px;
  font-weight:800;
  color:var(--pp-gold);
  background:var(--pp-charcoal);
  border-radius:14px;
  padding:9px 12px;
  letter-spacing:1.8px;
  text-align:center;
  white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
.srow .who{
  font-size:23px;
  font-weight:700;
  color:var(--pp-ink-1);
  margin-top:10px;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.srow .cnt{
  display:inline-block;
  margin-top:6px;
  padding:3px 12px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-paper-base);
  font-size:19px;
  font-weight:600;
  color:var(--pp-ink-2);
}
.prods{flex:1;display:grid;grid-template-columns:repeat(8,1fr);gap:10px}
.item{text-align:center}
.item .ic{
  width:100%;
  aspect-ratio:1;
  border-radius:16px;
  background:var(--pp-paper-base);
  display:grid;
  place-items:center;
  overflow:hidden;
  padding:5px;
  font-size:36px;
  box-shadow:inset 0 0 0 2px rgba(255,250,217,.9), 0 1px 4px rgba(53,46,42,.06);
}
.item .ic img{width:100%;height:100%;object-fit:contain}
.item .nm{
  font-size:18px;
  font-weight:700;
  color:var(--pp-ink-1);
  line-height:1.28;
  margin-top:5px;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.item .ct{display:inline-block;margin-left:3px;font-size:17px;color:var(--pp-ink-3)}
`

/** 商店纯文本，星空码独占一行 */
export function shopText(groups = [], pageHint = "", title = "格连商店") {
  const lines = [`【${title}】`]
  for (const g of groups) {
    lines.push("", `${g.code}${g.author ? `　${g.author}` : ""}　${g.items.length} 件`)
    for (const i of g.items) lines.push(`  ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`)
  }
  lines.push("", pageHint || "数据来自星谷社区玩家提交，交易请在游戏内完成")
  return lines.join("\n")
}

/** 社区商店出图后附发的可复制纯文本星空码清单（按大写去重） */
export function shopStarCodesText(groups = [], { page = 1, totalPages = 1, kw = "", pageCmd = "p社区商店" } = {}) {
  const seen = new Set()
  const rows = []
  for (const g of groups || []) {
    const raw = String(g?.code || "").trim()
    const key = raw.toUpperCase()
    if (!key || key === "未知" || seen.has(key)) continue
    seen.add(key)
    const author = String(g?.author || "").trim()
    const count = Array.isArray(g?.items) ? g.items.length : 0
    rows.push({ code: key, author, count })
  }
  if (!rows.length) return ""

  const meta = [`共 ${rows.length} 个`]
  if (totalPages > 1) meta.push(`第 ${page}/${totalPages} 页`)
  if (kw) meta.push(`筛选「${kw}」`)

  const lines = [`📋 本页星空码（${meta.join(" · ")}）`]
  for (const r of rows) {
    const detail = [r.author, r.count ? `${r.count} 件` : ""].filter(Boolean).join(" · ")
    lines.push(detail ? `${r.code}　${detail}` : r.code)
  }
  if (totalPages > 1) {
    const next = page < totalPages ? page + 1 : 1
    lines.push(`翻页：${pageCmd} ${next}${kw ? ` ${kw}` : ""}`)
  }
  return lines.join("\n")
}

/** 菜价榜纯文本，星空码独占一行 */
export function priceRankText(groups = [], topN = 5) {
  const lines = ["【菜价榜】各作物报价最高的星空码", ""]
  for (const g of groups) {
    const tie = g.maxCount > 1 ? `（${g.maxCount} 人并列，取最新）` : ""
    lines.push(`${g.crop}　最高 ${g.maxPrice} 碎钱${tie}`)
    g.rows.slice(0, topN).forEach((r, i) => {
      lines.push(`${i + 1}. ${r.starCode}`)
      lines.push(`   ${r.price} 碎钱`)
    })
    lines.push("")
  }
  lines.push("数据来自星谷社区玩家提交，价格以游戏内为准")
  return lines.join("\n")
}

/** 菜价榜 markdown，给官方 QQBot 用：价格作标题，每个星空码单独一格 */
export function priceRankMarkdown(groups = [], topN = 5) {
  const BT = "```"
  let md = "菜价榜\n"
  md += "# 各作物报价最高的星空码\n\n"
  for (const g of groups) {
    const tie = g.maxCount > 1 ? `（${g.maxCount} 人并列，取最新）` : ""
    md += `**${g.crop}**　${g.maxPrice} 碎钱${tie}\n\n`
    for (const [i, r] of g.rows.slice(0, topN).entries()) {
      md += `${BT}${g.crop}${i + 1}\n${r.starCode}\n${BT}\n\n`
    }
  }
  md += "数据来自星谷社区玩家提交，价格以游戏内为准"
  return md
}

const EXTRA_SITE_CSS = `
.ff-card{
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-lg);
  padding:20px 24px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.88);
  margin-bottom:16px;
}
.ff-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:14px;
  padding:10px 18px;
  border-radius:16px;
  background:var(--pp-group-tan);
  margin-bottom:14px;
}
.ff-name{font-size:30px;font-weight:800;color:var(--pp-ink-1)}
.ff-cnt{font-size:21px;font-weight:700;color:var(--pp-ink-2);font-variant-numeric:tabular-nums}
.ff-codes{display:flex;flex-wrap:wrap;gap:10px}
.ff-code{
  display:inline-flex;
  align-items:center;
  gap:8px;
  padding:8px 18px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-charcoal);
  color:var(--pp-gold);
  font-size:24px;
  font-weight:800;
  letter-spacing:1.2px;
  font-variant-numeric:tabular-nums;
}
.ff-code small{color:rgba(250,248,234,.72);font-size:17px;font-weight:600;letter-spacing:0}

.ws-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.ws-card{
  background:var(--pp-paper-pure);
  border-radius:var(--pp-r-lg);
  overflow:hidden;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.88);
  display:flex;
  flex-direction:column;
}
.ws-cover{
  width:100%;
  aspect-ratio:16/9;
  background:var(--pp-paper-base);
  overflow:hidden;
  display:grid;
  place-items:center;
  font-size:56px;
}
.ws-cover img{width:100%;height:100%;object-fit:cover}
.ws-bd{padding:18px 22px 20px;flex:1;display:flex;flex-direction:column;gap:10px}
.ws-title{
  font-size:28px;
  font-weight:800;
  color:var(--pp-ink-1);
  line-height:1.3;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.ws-desc{
  font-size:22px;
  font-weight:500;
  color:var(--pp-ink-2);
  line-height:1.55;
  display:-webkit-box;
  -webkit-line-clamp:3;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.ws-meta{
  margin-top:auto;
  padding-top:10px;
  border-top:2px dotted var(--pp-divider-dot);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  font-size:20px;
  font-weight:600;
  color:var(--pp-ink-3);
}
.ws-code{
  padding:4px 12px;
  border-radius:var(--pp-r-pill);
  background:var(--pp-charcoal);
  color:var(--pp-gold);
  font-size:19px;
  font-weight:800;
  letter-spacing:1px;
  font-variant-numeric:tabular-nums;
}
`

/** 特色花卉种子卡片 */
export function featuredFlowersCard(groups = [], { kw = "" } = {}) {
  const totalCodes = groups.reduce((n, g) => n + g.codes.length, 0)
  const blocks = groups
    .map((g) => {
      const chips = g.codes
        .slice(0, 12)
        .map((c) => `<span class="ff-code">${esc(c.code)}${c.at ? `<small>${esc(fmtTime(c.at))}</small>` : ""}</span>`)
        .join("")
      const more = g.codes.length > 12 ? `<span class="chip">等共 ${g.codes.length} 个</span>` : ""
      return `<div class="ff-card">
        <div class="ff-head">
          <span class="ff-name">🌸 ${esc(g.flower)}</span>
          <span class="ff-cnt">${g.codes.length} 个星空码</span>
        </div>
        <div class="ff-codes">${chips}${more}</div>
      </div>`
    })
    .join("")

  const title = kw ? `花卉种子 · ${kw}` : "今日特色花卉种子"
  const body = `
  <div class="main">
    ${hero(title, `共 ${groups.length} 种花卉 · ${totalCodes} 个星空码 · 来自星谷社区玩家分享`)}
    ${blocks || `<div class="kcard"><div class="n">暂时没有花卉种子记录</div></div>`}
    <div class="footnote">发「p花卉种子 <花名>」筛选指定花种 · 实际库存以游戏内为准</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "花卉种子",
    side: `${groups.length} 种花卉`,
    scene: "forest",
    body,
    width: 1180,
    extraCss: CSS + EXTRA_SITE_CSS
  })
}

export function featuredFlowersText(groups = [], { kw = "" } = {}) {
  const lines = [`【${kw ? `花卉种子 · ${kw}` : "今日特色花卉种子"}】`]
  for (const g of groups) {
    lines.push("", `🌸 ${g.flower}（${g.codes.length} 个）`)
    lines.push(`  ${g.codes.slice(0, 10).map((c) => c.code).join(" / ")}`)
  }
  lines.push("", "数据来自星谷社区玩家提交，实际库存以游戏内为准")
  return lines.join("\n")
}

function extractStarCodeFromText(text) {
  const m = String(text || "").match(/\b([A-Z0-9]{8})\b/)
  return m ? m[1] : ""
}

/** 谷地工坊 / 星球分享卡片 */
export function workshopCard(items = [], { page = 1, totalPages = 1, total = items.length, kw = "" } = {}) {
  const cards = items
    .map((it) => {
      const img = siteUrl(it.thumbUrl || it.originalUrl || "")
      const who = it.author || it.uploaderName || "匿名星友"
      const code = extractStarCodeFromText(`${it.title || ""} ${it.description || ""}`)
      const desc = String(it.description || "").replace(/\r\n/g, "\n").trim()
      return `<div class="ws-card">
        <div class="ws-cover">${img ? `<img src="${esc(img)}" alt="">` : "🏝️"}</div>
        <div class="ws-bd">
          <div class="ws-title">${esc(it.title || "未命名星球分享")}</div>
          ${desc ? `<div class="ws-desc">${esc(desc)}</div>` : ""}
          <div class="ws-meta">
            <span>${esc(who)}${it.created_at ? ` · ${esc(fmtTime(it.created_at))}` : ""}</span>
            ${code ? `<span class="ws-code">${esc(code)}</span>` : ""}
          </div>
        </div>
      </div>`
    })
    .join("")

  const title = kw ? `谷地工坊 · ${kw}` : "谷地工坊"
  const pager = totalPages > 1
    ? `第 ${page}/${totalPages} 页 · 发「p谷地工坊 ${page < totalPages ? page + 1 : 1}${kw ? ` ${kw}` : ""}」翻页`
    : "发「p谷地工坊 <关键词>」筛选造景 / 花田 / 建筑灵感"

  const body = `
  <div class="main">
    ${hero(title, `共 ${total} 条星球分享${totalPages > 1 ? ` · 第 ${page}/${totalPages} 页` : ""}`)}
    <div class="ws-grid">${cards || `<div class="kcard"><div class="n">暂时没有谷地工坊分享</div></div>`}</div>
    <div class="footnote">${esc(pager)}</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "谷地工坊",
    side: totalPages > 1 ? `第 ${page}/${totalPages} 页` : `共 ${total} 条`,
    scene: "forest",
    body,
    width: 1180,
    extraCss: CSS + EXTRA_SITE_CSS
  })
}

export function workshopText(items = [], { page = 1, totalPages = 1, total = items.length, kw = "" } = {}) {
  const lines = [`【${kw ? `谷地工坊 · ${kw}` : "谷地工坊"}】共 ${total} 条${totalPages > 1 ? `（第 ${page}/${totalPages} 页）` : ""}`]
  for (const it of items) {
    const who = it.author || it.uploaderName || "匿名"
    const desc = String(it.description || "").replace(/\s+/g, " ").trim().slice(0, 60)
    lines.push("", `· ${it.title || "未命名"}（${who}）`)
    if (desc) lines.push(`  ${desc}`)
  }
  if (totalPages > 1) {
    lines.push("", `翻页：p谷地工坊 ${page < totalPages ? page + 1 : 1}${kw ? ` ${kw}` : ""}`)
  }
  return lines.join("\n")
}
