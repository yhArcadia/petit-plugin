/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 18:39:17
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:47:25
 * @FilePath: /petit-plugin/src/render/islandCard.js
 * @Description: 星海 36 岛纯内联 SVG 地图卡片与单岛详情高亮卡
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { shell, esc } from "./theme.js"

/** 岛屿类型元信息（纯矢量标签 + 低饱和莫兰迪配色） */
const ISLAND_TYPE_META = Object.freeze({
  Ore: { label: "矿物", icon: "⛏", color: "#908d80", bg: "#e5e2d3" },
  Fish: { label: "河鱼", icon: "🐟", color: "#83b4ba", bg: "#ddeced" },
  SeaFish: { label: "海鱼", icon: "🐠", color: "#6a9fb5", bg: "#d7e8f0" },
  SPFish: { label: "特产鱼", icon: "🐡", color: "#5cad91", bg: "#d8e6de" },
  Seafood: { label: "海鲜", icon: "🦀", color: "#cc8a68", bg: "#f3e2d7" },
  Insect: { label: "昆虫", icon: "🦋", color: "#9f84a6", bg: "#e8dfeb" },
  Crops: { label: "作物", icon: "🌾", color: "#b69844", bg: "#f4ebc8" },
  LocalSpecialties: { label: "特产", icon: "✦", color: "#d3a63c", bg: "#f7ecc8" },
  TidesStar: { label: "潮汐", icon: "★", color: "#7f8ec4", bg: "#dfe5f5" },
  Station: { label: "星站", icon: "⚑", color: "#352e2a", bg: "#f4c85d" },
  StarDoor: { label: "星门", icon: "◎", color: "#7e5c35", bg: "#e7dec0" }
})

/** 1 阶段（近环基础岛）vs 2 阶段（外环进阶/特产岛）配色 */
const STAGE_STYLE = Object.freeze({
  1: { fill: "#d8e6de", stroke: "#5cad91", text: "#355e50", label: "一阶段近环" },
  2: { fill: "#e8dfeb", stroke: "#9f84a6", text: "#533f5a", label: "二阶段外环" }
})

function typeMeta(type) {
  return ISLAND_TYPE_META[type] || { label: type || "星屿", icon: "🏝", color: "#83b4ba", bg: "#ddeced" }
}

function isRealIsland(i) {
  return i && i.type !== "Station" && i.type !== "StarDoor"
}

function shortIslandName(name) {
  return String(name || "").replace(/(?:之屿|露屿)$/, "")
}

/** 12 岛双环极坐标分布：内环 6 岛（1 阶段）+ 外环 6 岛（2 阶段），错开 30° 避免文字重叠 */
function ringOffsets(innerRx, innerRy, outerRx, outerRy) {
  const pts = []
  for (let i = 0; i < 6; i++) {
    const a = (-90 + i * 60) * (Math.PI / 180)
    pts.push({ dx: Math.cos(a) * innerRx, dy: Math.sin(a) * innerRy, stage: 1 })
  }
  for (let i = 0; i < 6; i++) {
    const a = (-60 + i * 60) * (Math.PI / 180)
    pts.push({ dx: Math.cos(a) * outerRx, dy: Math.sin(a) * outerRy, stage: 2 })
  }
  return pts
}

/** 绘制背景点点星光装饰 */
function starFieldSvg(w, h) {
  const stars = [
    [52, 44, 1], [168, 28, 0.7], [312, 56, 0.9], [488, 34, 0.8], [670, 48, 1],
    [840, 32, 0.75], [992, 54, 0.95], [94, 210, 0.7], [970, 230, 0.8],
    [44, h - 52, 0.85], [240, h - 38, 0.7], [520, h - 42, 0.9], [810, h - 36, 0.75], [1010, h - 54, 0.9]
  ]
  return stars
    .map(([x, y, s]) => {
      const r = (4 * s).toFixed(1)
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="#faf8ea" opacity="${(0.55 * s).toFixed(2)}"/>`
    })
    .join("")
}

/**
 * 单星区高清纯 SVG 星座地图（用于 p星屿 <岛名> 单岛详情高亮）
 */
export function renderRegionMapSvg(region, focusIslandName = "") {
  const W = 1040
  const H = 480
  const cx = W / 2
  const cy = H / 2 + 6
  const real = (region?.islands || []).filter(isRealIsland)
  const doors = (region?.islands || []).filter((i) => i.type === "StarDoor")
  const offsets = ringOffsets(225, 118, 405, 188)

  const lines = []
  const nodes = []

  real.forEach((isl, idx) => {
    const pt = offsets[idx % offsets.length]
    const x = Math.round(cx + pt.dx)
    const y = Math.round(cy + pt.dy)
    const st = STAGE_STYLE[pt.stage]
    const tm = typeMeta(isl.type)
    const isFocus = focusIslandName && isl.name === focusIslandName

    // 航线连到中心星站
    lines.push(
      `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${isFocus ? "#f4c85d" : st.stroke}" stroke-width="${isFocus ? 3.5 : 1.8}" stroke-dasharray="${isFocus ? "none" : "5 5"}" opacity="${isFocus ? 1 : 0.48}"/>`
    )

    const pillW = Math.max(122, Math.min(184, isl.name.length * 18 + 38))
    const pillH = 38
    const rx = pillH / 2
    const fill = isFocus ? "#352e2a" : st.fill
    const stroke = isFocus ? "#f4c85d" : st.stroke
    const textFill = isFocus ? "#faf8ea" : st.text
    const ring = isFocus
      ? `<rect x="${x - pillW / 2 - 5}" y="${y - pillH / 2 - 5}" width="${pillW + 10}" height="${pillH + 10}" rx="${rx + 5}" fill="none" stroke="#f4c85d" stroke-width="4" opacity="0.85"/>`
      : ""

    nodes.push(
      `${ring}<rect x="${x - pillW / 2}" y="${y - pillH / 2}" width="${pillW}" height="${pillH}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${isFocus ? 3 : 2}"/>`,
      `<text x="${x}" y="${y + 1}" text-anchor="middle" dominant-baseline="central" fill="${textFill}" font-size="${isFocus ? 17 : 15}" font-weight="800">${esc(tm.icon)} ${esc(isl.name)}</text>`
    )
  })

  // 星门角标
  const doorSvg = doors
    .map((d, i) => {
      const dx = i === 0 ? 118 : W - 118
      const dy = 36
      const lbl = String(d.name || "").replace(/^由此前往/, "⇄ ")
      return `<rect x="${dx - 100}" y="${dy - 16}" width="200" height="32" rx="16" fill="#352e2a" opacity="0.86"/>
      <text x="${dx}" y="${dy + 1}" text-anchor="middle" dominant-baseline="central" fill="#f4c85d" font-size="14" font-weight="700">${esc(lbl)}</text>`
    })
    .join("")

  // 中心星站
  const stationFocused = focusIslandName && focusIslandName === region?.name
  const hubSvg = `
    ${stationFocused ? `<rect x="${cx - 96}" y="${cy - 28}" width="192" height="56" rx="28" fill="none" stroke="#f4c85d" stroke-width="4"/>` : ""}
    <rect x="${cx - 90}" y="${cy - 23}" width="180" height="46" rx="23" fill="#352e2a" stroke="#f4c85d" stroke-width="2.5"/>
    <text x="${cx}" y="${cy + 1}" text-anchor="middle" dominant-baseline="central" fill="#f4c85d" font-size="17" font-weight="800">★ ${esc(region?.name || region?.id || "星区")}</text>
  `

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(region?.name || "星屿地图")}">
    <defs>
      <linearGradient id="starseaBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#d5e5ec"/>
        <stop offset="50%" stop-color="#e3ece6"/>
        <stop offset="100%" stop-color="#ebe8d5"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="${W}" height="${H}" rx="22" fill="url(#starseaBg)"/>
    ${starFieldSvg(W, H)}
    <ellipse cx="${cx}" cy="${cy}" rx="225" ry="118" fill="none" stroke="#5cad91" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.35"/>
    <ellipse cx="${cx}" cy="${cy}" rx="405" ry="188" fill="none" stroke="#9f84a6" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.35"/>
    ${lines.join("")}
    ${doorSvg}
    ${hubSvg}
    ${nodes.join("")}
    <g transform="translate(24, ${H - 34})">
      <circle cx="8" cy="8" r="6" fill="#d8e6de" stroke="#5cad91" stroke-width="2"/>
      <text x="20" y="13" fill="#5a4732" font-size="14" font-weight="700">一阶段近环</text>
      <circle cx="116" cy="8" r="6" fill="#e8dfeb" stroke="#9f84a6" stroke-width="2"/>
      <text x="128" y="13" fill="#5a4732" font-size="14" font-weight="700">二阶段外环</text>
      <circle cx="224" cy="8" r="6" fill="#352e2a" stroke="#f4c85d" stroke-width="2"/>
      <text x="236" y="13" fill="#5a4732" font-size="14" font-weight="700">当前选中</text>
    </g>
  </svg>`
}

/**
 * 三区 36 岛全景纯 SVG 地图（用于 p星屿列表 / p星屿地图）
 */
export function renderStarseaOverviewSvg(regions = []) {
  const W = 1040
  const H = 370
  const centers = [
    { x: 176, y: 192 },
    { x: 520, y: 192 },
    { x: 864, y: 192 }
  ]
  const offsets = ringOffsets(68, 66, 122, 118)

  const warpLines = centers.length >= 3
    ? `<line x1="${centers[0].x}" y1="${centers[0].y}" x2="${centers[1].x}" y2="${centers[1].y}" stroke="#d3a63c" stroke-width="3" stroke-dasharray="8 6" opacity="0.72"/>
       <line x1="${centers[1].x}" y1="${centers[1].y}" x2="${centers[2].x}" y2="${centers[2].y}" stroke="#d3a63c" stroke-width="3" stroke-dasharray="8 6" opacity="0.72"/>`
    : ""

  const clusters = regions.slice(0, 3).map((reg, ri) => {
    const c = centers[ri]
    const real = (reg.islands || []).filter(isRealIsland)
    const parts = [
      `<ellipse cx="${c.x}" cy="${c.y}" rx="68" ry="66" fill="none" stroke="#5cad91" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.38"/>`,
      `<ellipse cx="${c.x}" cy="${c.y}" rx="122" ry="118" fill="none" stroke="#9f84a6" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.38"/>`
    ]
    real.forEach((isl, idx) => {
      const pt = offsets[idx % offsets.length]
      const x = Math.round(c.x + pt.dx)
      const y = Math.round(c.y + pt.dy)
      const st = STAGE_STYLE[pt.stage]
      const short = shortIslandName(isl.name).slice(0, 4)
      parts.push(
        `<line x1="${c.x}" y1="${c.y}" x2="${x}" y2="${y}" stroke="${st.stroke}" stroke-width="1.2" opacity="0.4"/>`,
        `<rect x="${x - 36}" y="${y - 12}" width="72" height="24" rx="12" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.6"/>`,
        `<text x="${x}" y="${y + 1}" text-anchor="middle" dominant-baseline="central" fill="${st.text}" font-size="12" font-weight="800">${esc(short)}</text>`
      )
    })

    const regTitle = String(reg.name || reg.id || "").replace(/^沐雪季·/, "")
    parts.push(
      `<rect x="${c.x - 62}" y="${c.y - 17}" width="124" height="34" rx="17" fill="#352e2a" stroke="#f4c85d" stroke-width="2"/>`,
      `<text x="${c.x}" y="${c.y + 1}" text-anchor="middle" dominant-baseline="central" fill="#f4c85d" font-size="14" font-weight="800">★ ${esc(regTitle)}</text>`
    )
    return parts.join("")
  })

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="星海 36 岛全景图">
    <defs>
      <linearGradient id="starseaOverviewBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#d5e5ec"/>
        <stop offset="50%" stop-color="#e3ece6"/>
        <stop offset="100%" stop-color="#ebe8d5"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="${W}" height="${H}" rx="22" fill="url(#starseaOverviewBg)"/>
    ${starFieldSvg(W, H)}
    ${warpLines}
    ${clusters.join("")}
    <g transform="translate(24, 16)">
      <circle cx="8" cy="8" r="5" fill="#d8e6de" stroke="#5cad91" stroke-width="1.8"/>
      <text x="19" y="12" fill="#5a4732" font-size="13" font-weight="700">一阶段 (18岛)</text>
      <circle cx="122" cy="8" r="5" fill="#e8dfeb" stroke="#9f84a6" stroke-width="1.8"/>
      <text x="133" y="12" fill="#5a4732" font-size="13" font-weight="700">二阶段 (18岛)</text>
      <line x1="230" y1="8" x2="254" y2="8" stroke="#d3a63c" stroke-width="2.5" stroke-dasharray="5 4"/>
      <text x="262" y="12" fill="#5a4732" font-size="13" font-weight="700">星门航线</text>
    </g>
  </svg>`
}

const ISLAND_CSS = `
.isl-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.isl-chip{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding:11px 16px;
  border-radius:16px;
  background:var(--pp-paper-base);
}
.isl-chip .nm{
  font-size:22px;
  font-weight:700;
  color:var(--pp-ink-1);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.isl-chip .tp{
  flex:none;
  padding:3px 10px;
  border-radius:var(--pp-r-pill);
  font-size:16px;
  font-weight:700;
}
.isl-kvs{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  column-gap:32px;
  padding:12px 30px;
}
.isl-kvs .kv{
  gap:16px;
  padding:15px 0;
  font-size:27px;
  line-height:1.5;
}
.isl-kvs .kv .k{flex:0 0 120px;font-size:24px}
.isl-kvs .kv.kv-wide{grid-column:1 / -1}
`

/** p星屿列表 / p星屿地图 —— 三区 36 岛 SVG 全景卡 */
export function islandListCard(regions = []) {
  const realTotal = regions.reduce((n, r) => n + (r.islands || []).filter(isRealIsland).length, 0)
  const overviewSvg = renderStarseaOverviewSvg(regions)

  const regionPanels = regions
    .map((r) => {
      const real = (r.islands || []).filter(isRealIsland)
      const chips = real
        .map((isl) => {
          const tm = typeMeta(isl.type)
          return `<div class="isl-chip">
            <span class="nm">${esc(isl.name)}</span>
            <span class="tp" style="background:${tm.bg};color:${tm.color}">${esc(tm.label)}</span>
          </div>`
        })
        .join("")
      return `<div class="panel">
        <div class="sec-title">${esc(r.name || r.id)}（${real.length} 岛）</div>
        <div class="isl-grid">${chips}</div>
      </div>`
    })
    .join("")

  const body = `
  <div class="main">
    <div class="hero">
      <div class="inner">
        <div>
          <div class="t">🗺️ 星海星屿总览</div>
          <div class="s">共 ${regions.length} 大星区 · ${realTotal} 座星屿 · 纯矢量星海航图</div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="sec-title">三区 36 岛星海航图</div>
      ${overviewSvg}
    </div>
    ${regionPanels}
    <div class="footnote">发「p星屿 &lt;岛名&gt;」查单岛定位与产出 · 发「p星屿特产 &lt;特产&gt;」反查星屿</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "星屿地图",
    side: `${realTotal} 座星屿`,
    scene: "codex",
    body,
    width: 1180,
    extraCss: ISLAND_CSS
  })
}

/** p星屿 <岛名> —— 单岛高亮地图 + 详情属性卡 */
export function islandDetailCard({ region, island, extra = {} } = {}) {
  const tm = typeMeta(island?.type)
  const mapSvg = renderRegionMapSvg(region, island?.name || "")

  const fields = []
  const seen = new Set()
  const push = (k, v) => {
    if (v === undefined || v === null || String(v).trim() === "") return
    if (seen.has(k)) return
    seen.add(k)
    fields.push([k, String(v)])
  }

  push("区域", region?.name || region?.id)
  push("类型", `${tm.icon} ${tm.label}`)
  push("特产", island?.specialty)
  push("产出", island?.produce)
  push("树木", island?.trees)
  push("花卉", island?.flowers)
  push("生物", island?.creatures)
  push("备注", island?.note)

  for (const [k, v] of Object.entries(extra?.fields || {})) {
    if (["区域", "生物", "特产", "类型"].includes(k)) continue
    push(k, v)
  }

  const kvHtml = fields
    .map(([k, v]) => {
      const wide = v.length > 14 || v.includes("\n") ? " kv-wide" : ""
      return `<div class="kv${wide}"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`
    })
    .join("")

  const body = `
  <div class="main">
    <div class="hero">
      <div class="inner">
        <div>
          <div class="t">🏝️ ${esc(island?.name || "未知星屿")}</div>
          <div class="s">${esc(region?.name || region?.id || "")} · ${esc(tm.icon)} ${esc(tm.label)}</div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="sec-title">星区航图定位</div>
      ${mapSvg}
    </div>
    ${kvHtml ? `<div class="kvs isl-kvs">${kvHtml}</div>` : ""}
    <div class="footnote">发「p星屿列表」查看全部三区 36 岛星海航图</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "星屿详情",
    side: tm.label,
    scene: "codex",
    body,
    width: 1180,
    extraCss: ISLAND_CSS
  })
}
