/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 18:38:26
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:57:46
 * @FilePath: /petit-plugin/src/render/flowerGraph.js
 * @Description: 花卉杂交树状流程图
 *
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved.
 */

import { shell, esc } from "./theme.js"
import { qualityInfo } from "./codexCard.js"

const GRADE_COL = { C: 0, 白色: 0, B: 1, 蓝色: 1, A: 2, 紫色: 2, S: 3, 金色: 3 }
const GRADE_META = [
  { key: "C", label: "C · 基础", color: "#908d80", bg: "#e5e2d3", fg: "#5a4732" },
  { key: "B", label: "B · 稀有", color: "#83b4ba", bg: "#ddeced", fg: "#375e63" },
  { key: "A", label: "A · 史诗", color: "#9f84a6", bg: "#e8dfeb", fg: "#5b4462" },
  { key: "S", label: "S · 传说", color: "#d3a63c", bg: "#f7ecc8", fg: "#6e5113" }
]

function gradeIndex(g) {
  return GRADE_COL[String(g || "").trim()] ?? 0
}

/**
 * 收集单朵花的聚焦子图：
 *   - 向上递归追踪所有合成该花的祖先配方
 *   - 向下收集一层以该花为亲本的产出配方
 */
export function collectFocusedCrossbreeds(focusName, allCrossbreeds = []) {
  if (!focusName || !allCrossbreeds.length) return []
  const picked = new Map()
  const queue = [focusName]
  const visited = new Set([focusName])

  while (queue.length) {
    const target = queue.shift()
    for (const c of allCrossbreeds) {
      if (c.result !== target) continue
      const key = `${c.parent1}+${c.parent2}->${c.result}`
      if (!picked.has(key)) picked.set(key, c)
      for (const p of [c.parent1, c.parent2]) {
        if (p && !visited.has(p)) {
          visited.add(p)
          queue.push(p)
        }
      }
    }
  }

  for (const c of allCrossbreeds) {
    if (c.parent1 === focusName || c.parent2 === focusName) {
      const key = `${c.parent1}+${c.parent2}->${c.result}`
      if (!picked.has(key)) picked.set(key, c)
    }
  }

  return [...picked.values()]
}

/** 将折线点列转成带圆角（二次贝塞尔 Q）的平滑 SVG 路径 */
function roundedPolylinePath(points, radius = 14) {
  if (points.length < 2) return ""
  const clean = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1]
    if (Math.hypot(points[i][0] - prev[0], points[i][1] - prev[1]) > 0.5) {
      clean.push(points[i])
    }
  }
  if (clean.length < 2) return ""
  let d = `M ${clean[0][0].toFixed(1)} ${clean[0][1].toFixed(1)}`
  for (let i = 1; i < clean.length - 1; i++) {
    const p0 = clean[i - 1]
    const p1 = clean[i]
    const p2 = clean[i + 1]
    const v1x = p0[0] - p1[0]
    const v1y = p0[1] - p1[1]
    const v2x = p2[0] - p1[0]
    const v2y = p2[1] - p1[1]
    const l1 = Math.hypot(v1x, v1y)
    const l2 = Math.hypot(v2x, v2y)
    const r = Math.min(radius, l1 / 2, l2 / 2)
    const ax = p1[0] + (v1x / l1) * r
    const ay = p1[1] + (v1y / l1) * r
    const bx = p1[0] + (v2x / l2) * r
    const by = p1[1] + (v2y / l2) * r
    d += ` L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${p1[0].toFixed(1)} ${p1[1].toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`
  }
  const last = clean[clean.length - 1]
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`
  return d
}

/** 相邻列柔滑 S 曲线 */
function smoothCurvePath(x1, y1, x2, y2) {
  const dx = Math.max(24, (x2 - x1) * 0.55)
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)} ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

/**
 * 渲染纯内联 SVG 花卉杂交树状流程图
 * - 相邻列：柔滑 S 形贝塞尔曲线，同节点多出线自动微错开端口
 * - 跨列连线（如 C → A / C → S）：自动走顶部或底部专属圆角外轨通道，绝不穿越中间列节点
 * - 交叉处带纸面底色护边，层次清晰不打结
 */
export function renderFlowerCrossbreedSvg({ flowers = [], recipes = [], focusName = "" } = {}) {
  if (!Array.isArray(recipes) || !recipes.length) return ""

  const gradeMap = new Map()
  for (const f of flowers) {
    if (f?.name) gradeMap.set(f.name, gradeIndex(f.grade || f.quality))
  }
  for (const r of recipes) {
    if (r.result && !gradeMap.has(r.result)) gradeMap.set(r.result, gradeIndex(r.grade || "B"))
    if (r.parent1 && !gradeMap.has(r.parent1)) gradeMap.set(r.parent1, 0)
    if (r.parent2 && !gradeMap.has(r.parent2)) gradeMap.set(r.parent2, 0)
  }

  const nodeNames = new Set()
  for (const r of recipes) {
    if (r.parent1) nodeNames.add(r.parent1)
    if (r.parent2) nodeNames.add(r.parent2)
    if (r.result) nodeNames.add(r.result)
  }

  const colBuckets = [[], [], [], []]
  const order = new Map(flowers.map((f, i) => [f.name, i]))
  const sortedNames = [...nodeNames].sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
  for (const name of sortedNames) {
    const col = Math.min(3, Math.max(0, gradeMap.get(name) ?? 0))
    colBuckets[col].push(name)
  }

  const activeCols = colBuckets
    .map((list, idx) => ({ idx, list, meta: GRADE_META[idx] }))
    .filter((c) => c.list.length > 0)
  if (!activeCols.length) return ""

  // 统计是否存在跨列连线，以便为顶部/底部外轨预留专属通道高度
  const colPosOf = new Map()
  activeCols.forEach((c, ci) => {
    for (const n of c.list) colPosOf.set(n, ci)
  })
  let topSkipCount = 0
  let botSkipCount = 0
  for (const r of recipes) {
    const rc = colPosOf.get(r.result) ?? 0
    for (const p of r.parent1 === r.parent2 ? [r.parent1] : [r.parent1, r.parent2]) {
      const pc = colPosOf.get(p) ?? 0
      if (rc - pc > 1) {
        const colList = activeCols[pc].list
        const pIdx = colList.indexOf(p)
        if (pIdx < colList.length / 2) topSkipCount++
        else botSkipCount++
      }
    }
  }

  const W = 1040
  const PAD_X = 26
  const HEADER_H = 52
  const TOP_TRACK_H = topSkipCount ? 16 + topSkipCount * 15 : 8
  const BOT_TRACK_H = botSkipCount ? 22 + botSkipCount * 15 : 20
  const NODE_W = activeCols.length >= 4 ? 166 : 200
  const NODE_H = 46
  const ROW_GAP = 26
  const maxRows = Math.max(...activeCols.map((c) => c.list.length))
  const contentH = maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP
  const CONTENT_TOP = HEADER_H + TOP_TRACK_H
  const H = CONTENT_TOP + contentH + BOT_TRACK_H

  const colSpan = activeCols.length > 1 ? (W - PAD_X * 2 - NODE_W) / (activeCols.length - 1) : 0

  const pos = new Map()
  const colXList = []
  activeCols.forEach((col, ci) => {
    const x = Math.round(PAD_X + ci * colSpan)
    colXList.push({ x, meta: col.meta })
    const colH = col.list.length * NODE_H + Math.max(0, col.list.length - 1) * ROW_GAP
    const startY = CONTENT_TOP + Math.round((contentH - colH) / 2)
    col.list.forEach((name, ri) => {
      const y = startY + ri * (NODE_H + ROW_GAP)
      pos.set(name, {
        x,
        y,
        cx: x + NODE_W / 2,
        cy: y + NODE_H / 2,
        right: x + NODE_W,
        left: x,
        colIdx: ci,
        rowIdx: ri,
        colLen: col.list.length,
        gradeIdx: col.idx
      })
    })
  })

  // 统计每个节点的出边总数，用于优雅错开起点 Y（避免重叠）
  const outTotal = new Map()
  const outUsed = new Map()
  for (const r of recipes) {
    const parents = r.parent1 === r.parent2 ? [r.parent1] : [r.parent1, r.parent2]
    for (const p of parents) outTotal.set(p, (outTotal.get(p) || 0) + 1)
  }
  const nextOutY = (name, baseCy) => {
    const total = outTotal.get(name) || 1
    const idx = outUsed.get(name) || 0
    outUsed.set(name, idx + 1)
    if (total <= 1) return baseCy
    const spread = Math.min(18, (total - 1) * 7)
    return baseCy - spread / 2 + (spread * idx) / (total - 1)
  }

  let topLane = 0
  let botLane = 0
  const skipEdgesSvg = []
  const directEdgesSvg = []
  const junctionsSvg = []

  const emitEdge = (bucket, d, stroke, strokeW, opacity, dashed = false) => {
    const dashAttr = dashed ? ' stroke-dasharray="6 4"' : ""
    // 纸面底色护边，交叉处自然断开不显杂乱
    bucket.push(
      `<path d="${d}" fill="none" stroke="#f3f1e1" stroke-width="${Number(strokeW) + 3.5}" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>`,
      `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeW}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`
    )
  }

  recipes.forEach((r) => {
    const p1 = pos.get(r.parent1)
    const p2 = pos.get(r.parent2)
    const res = pos.get(r.result)
    if (!p1 || !p2 || !res) return

    const resMeta = GRADE_META[res.gradeIdx] || GRADE_META[1]
    const isFocusEdge =
      !focusName || r.result === focusName || r.parent1 === focusName || r.parent2 === focusName
    const stroke = isFocusEdge ? resMeta.color : "#cfc9b4"
    const opacity = isFocusEdge ? "0.95" : "0.42"
    const strokeW = isFocusEdge ? "2.8" : "2"

    const jx = res.left - 36
    const jy = res.cy
    const sameParent = r.parent1 === r.parent2
    const parents = sameParent ? [r.parent1] : [r.parent1, r.parent2]

    parents.forEach((pName, pi) => {
      const from = pos.get(pName)
      const startX = from.right
      const startY = nextOutY(pName, from.cy)
      const targetY = sameParent ? jy : jy + (pi === 0 ? -4 : 4)
      const colDiff = res.colIdx - from.colIdx

      if (colDiff === 1) {
        // 相邻列：柔滑 S 曲线
        const d = smoothCurvePath(startX, startY, jx - 10, targetY)
        emitEdge(directEdgesSvg, d, stroke, strokeW, opacity)
      } else if (colDiff > 1) {
        // 跨列连线：走顶部或底部专属圆角外轨，完全避开中间列节点
        const useTop = from.rowIdx < from.colLen / 2
        const laneY = useTop
          ? HEADER_H + 10 + topLane++ * 14
          : CONTENT_TOP + contentH + 14 + botLane++ * 14
        const exitX = startX + 16 + (useTop ? topLane : botLane) * 5
        const enterX = jx - 24 - (useTop ? topLane : botLane) * 4
        const d = roundedPolylinePath(
          [
            [startX, startY],
            [exitX, startY],
            [exitX, laneY],
            [enterX, laneY],
            [enterX, targetY],
            [jx - 10, targetY]
          ],
          14
        )
        emitEdge(skipEdgesSvg, d, stroke, strokeW, opacity)
      } else {
        // 同列或反向兜底：走底部外轨虚线
        const laneY = CONTENT_TOP + contentH + 14 + botLane++ * 14
        const d = roundedPolylinePath(
          [
            [from.cx, from.y + NODE_H],
            [from.cx, laneY],
            [jx - 22, laneY],
            [jx - 22, targetY],
            [jx - 10, targetY]
          ],
          12
        )
        emitEdge(skipEdgesSvg, d, stroke, strokeW, opacity, true)
      }
    })

    // 汇合点到结果节点的短箭头线
    directEdgesSvg.push(
      `<path d="M ${jx + 11} ${jy} H ${res.left - 7}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" stroke-linecap="round" opacity="${opacity}"/>`,
      `<polygon points="${res.left - 1},${jy} ${res.left - 9},${jy - 4.8} ${res.left - 9},${jy + 4.8}" fill="${stroke}" opacity="${opacity}"/>`
    )

    const jBg = isFocusEdge ? "#352e2a" : "#dedcc4"
    const jFg = isFocusEdge ? "#f4c85d" : "#8f8370"
    const sym = sameParent ? "×2" : "+"
    const fontSize = sameParent ? "11" : "15"
    junctionsSvg.push(
      `<circle cx="${jx}" cy="${jy}" r="11" fill="${jBg}" stroke="#faf8ea" stroke-width="2"/>`,
      `<text x="${jx}" y="${jy + 0.5}" text-anchor="middle" dominant-baseline="central" fill="${jFg}" font-size="${fontSize}" font-weight="800">${sym}</text>`
    )
  })

  const colHeadersSvg = colXList
    .map(
      ({ x, meta }) => `
      <rect x="${x}" y="10" width="${NODE_W}" height="32" rx="16" fill="${meta.bg}" stroke="${meta.color}" stroke-width="1.5"/>
      <circle cx="${x + 17}" cy="26" r="5" fill="${meta.color}"/>
      <text x="${x + NODE_W / 2 + 5}" y="27" text-anchor="middle" dominant-baseline="central" fill="${meta.fg}" font-size="15.5" font-weight="800">${esc(meta.label)}</text>`
    )
    .join("")

  const nodesSvg = [...pos.entries()]
    .map(([name, p]) => {
      const meta = GRADE_META[p.gradeIdx] || GRADE_META[0]
      const q = qualityInfo(meta.key)
      const fill = q?.color || meta.color
      const fg = q?.fg || "#faf8ea"
      const isFocus = focusName && name === focusName
      const fontSize = name.length >= 6 ? 16 : name.length >= 5 ? 18 : 20
      const focusRing = isFocus
        ? `<rect x="${p.x - 4}" y="${p.y - 4}" width="${NODE_W + 8}" height="${NODE_H + 8}" rx="${NODE_H / 2 + 4}" fill="none" stroke="#f4c85d" stroke-width="4.5"/>`
        : ""
      return `${focusRing}
      <rect x="${p.x}" y="${p.y}" width="${NODE_W}" height="${NODE_H}" rx="${NODE_H / 2}" fill="${fill}" stroke="#faf8ea" stroke-width="2.5"/>
      <text x="${p.cx}" y="${p.cy + 1}" text-anchor="middle" dominant-baseline="central" fill="${fg}" font-size="${fontSize}" font-weight="800">${esc(name)}</text>`
    })
    .join("")

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="花卉杂交流程图">
    <rect x="0" y="0" width="${W}" height="${H}" rx="20" fill="#ecead4" fill-opacity="0.55"/>
    ${colHeadersSvg}
    ${skipEdgesSvg.join("")}
    ${directEdgesSvg.join("")}
    ${junctionsSvg.join("")}
    ${nodesSvg}
  </svg>`
}

const FAMILY_CARD_CSS = `
.ff-graph-wrap{
  margin-top:4px;
  border-radius:20px;
  overflow:hidden;
}
.it{
  display:flex;
  gap:16px;
  align-items:center;
  background:var(--pp-paper-pure);
  border-radius:22px;
  padding:12px 16px;
  box-shadow:var(--pp-shadow-card), inset 0 0 0 2px rgba(255,250,217,.85);
}
.it .ic-frame{
  flex:none;
  padding:5px;
  border-radius:18px;
  background:var(--pp-paper-cream);
}
.it .ic{
  width:76px;
  height:76px;
  border-radius:14px;
  background:var(--slot-bg, var(--pp-paper-base));
  display:grid;
  place-items:center;
  overflow:hidden;
  padding:4px;
  font-size:34px;
}
.it .ic img{width:100%;height:100%;object-fit:contain}
.it .bd{flex:1;min-width:0}
.it .nm{font-size:28px;font-weight:700;color:var(--pp-ink-1);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.it .sub{font-size:22px;font-weight:600;color:var(--pp-ink-3);margin-top:5px;display:flex;align-items:center;gap:8px}
.it .qdot{width:14px;height:14px;border-radius:50%;flex:none;display:inline-block}
`

function safeImg(url) {
  const s = String(url || "").trim()
  return /^(https?:\/\/|\/|file:\/\/)/i.test(s) ? esc(s) : ""
}

/** 全花系杂交总览卡（顶部 SVG 杂交树 + 下方该花系全部花色一览） */
export function flowerFamilyCard({ family, flowers = [], recipes = [], aliasNote = "" } = {}) {
  const area = flowers.find((f) => f.area)?.area || ""
  const svg = renderFlowerCrossbreedSvg({ flowers, recipes })
  const rows = flowers
    .map((it) => {
      const icon = safeImg(it.icon)
      const q = qualityInfo(it.quality || it.grade)
      const slotBg = q?.slot || "#e5e2d3"
      const color = Array.isArray(it.colors) ? it.colors.join("、") : it.color || ""
      const dot = q ? `<span class="qdot" style="background:${q.color}"></span>` : ""
      return `<div class="it">
        <div class="ic-frame" style="--slot-bg:${slotBg}"><div class="ic">${icon ? `<img src="${icon}" alt="">` : "🌸"}</div></div>
        <div class="bd"><div class="nm">${esc(it.name)}</div><div class="sub">${dot}${esc([q?.label ? `${q.label}品质` : "", color].filter(Boolean).join(" · "))}</div></div>
      </div>`
    })
    .join("")

  const subParts = [`共 ${flowers.length} 种花色`]
  if (recipes.length) subParts.push(`${recipes.length} 条杂交路线`)
  if (area) subParts.push(area)
  const sub = `${subParts.join(" · ")}${aliasNote}`

  const body = `
  <div class="main">
    <div class="hero">
      <div class="inner">
        <div>
          <div class="t">🌸 ${esc(family)}</div>
          <div class="s">${esc(sub)}</div>
        </div>
      </div>
    </div>
    ${svg ? `<div class="panel"><div class="sec-title">杂交培育流程图</div><div class="ff-graph-wrap">${svg}</div></div>` : ""}
    <div class="panel">
      <div class="sec-title">全部花色一览</div>
      <div class="grid2">${rows}</div>
    </div>
    <div class="footnote">发「p花卉 &lt;具体花名&gt;」查看单花详情与种子来源</div>
  </div>`

  return shell({
    title: "星布谷地",
    small: "花卉杂交",
    side: `${flowers.length} 种花色`,
    scene: "forest",
    body,
    width: 1180,
    extraCss: FAMILY_CARD_CSS
  })
}

export function flowerFamilyText({ family, flowers = [], recipes = [] } = {}) {
  const lines = [`【${family}】共 ${flowers.length} 种花色`]
  if (recipes.length) {
    lines.push("", "杂交培育路线：")
    for (const r of recipes) {
      lines.push(`· ${r.parent1} + ${r.parent2} → ${r.result}（${r.grade || ""}）`)
    }
  }
  lines.push("", `花色：${flowers.map((f) => f.name).join("、")}`)
  lines.push("发送「p花卉 <完整花名>」查看详情。")
  return lines.join("\n")
}
