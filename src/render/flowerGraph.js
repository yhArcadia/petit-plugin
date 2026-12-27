/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 18:38:26
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:46:51
 * @FilePath: /petit-plugin/src/render/flowerGraph.js
 * @Description: 花卉杂交树状流程图（纯内联 SVG，按 C/B/A/S 品质列自动布局与正交折线）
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

  // 向上追踪培育来源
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

  // 向下收集一层可杂交出
  for (const c of allCrossbreeds) {
    if (c.parent1 === focusName || c.parent2 === focusName) {
      const key = `${c.parent1}+${c.parent2}->${c.result}`
      if (!picked.has(key)) picked.set(key, c)
    }
  }

  return [...picked.values()]
}

/**
 * 渲染纯内联 SVG 花卉杂交树状流程图
 *
 * @param {object} opts
 * @param {Array<{name:string, grade?:string, quality?:string}>} opts.flowers 同花系花卉条目（用于确定品质列）
 * @param {Array<{parent1:string, parent2:string, result:string, grade?:string}>} opts.recipes 杂交配方列表
 * @param {string} [opts.focusName] 单花聚焦高亮名称（可选）
 * @returns {string} SVG 字符串（无配方时返回空字符串）
 */
export function renderFlowerCrossbreedSvg({ flowers = [], recipes = [], focusName = "" } = {}) {
  if (!Array.isArray(recipes) || !recipes.length) return ""

  // 构建名称 -> 品质索引映射
  const gradeMap = new Map()
  for (const f of flowers) {
    if (f?.name) gradeMap.set(f.name, gradeIndex(f.grade || f.quality))
  }
  for (const r of recipes) {
    if (r.result && !gradeMap.has(r.result)) gradeMap.set(r.result, gradeIndex(r.grade || "B"))
    if (r.parent1 && !gradeMap.has(r.parent1)) gradeMap.set(r.parent1, 0)
    if (r.parent2 && !gradeMap.has(r.parent2)) gradeMap.set(r.parent2, 0)
  }

  // 收集参与杂交的所有节点，按品质列分桶
  const nodeNames = new Set()
  for (const r of recipes) {
    if (r.parent1) nodeNames.add(r.parent1)
    if (r.parent2) nodeNames.add(r.parent2)
    if (r.result) nodeNames.add(r.result)
  }

  const colBuckets = [[], [], [], []]
  // 按原始 flowers 顺序优先排列，保持稳定美观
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

  const W = 1040
  const PAD_X = 28
  const TOP_H = 58
  const PAD_B = 26
  const NODE_W = activeCols.length >= 4 ? 176 : 210
  const NODE_H = 48
  const ROW_GAP = 22
  const maxRows = Math.max(...activeCols.map((c) => c.list.length))
  const contentH = maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP
  const H = TOP_H + contentH + PAD_B

  const colSpan = activeCols.length > 1 ? (W - PAD_X * 2 - NODE_W) / (activeCols.length - 1) : 0

  // 计算每个节点的绝对坐标
  const pos = new Map()
  const colXList = []
  activeCols.forEach((col, ci) => {
    const x = Math.round(PAD_X + ci * colSpan)
    colXList.push({ x, meta: col.meta })
    const colH = col.list.length * NODE_H + Math.max(0, col.list.length - 1) * ROW_GAP
    const startY = TOP_H + Math.round((contentH - colH) / 2)
    col.list.forEach((name, ri) => {
      const y = startY + ri * (NODE_H + ROW_GAP)
      pos.set(name, {
        x,
        y,
        cx: x + NODE_W / 2,
        cy: y + NODE_H / 2,
        right: x + NODE_W,
        left: x,
        gradeIdx: col.idx
      })
    })
  })

  // 生成正交折线与汇合点
  const edgesSvg = []
  const junctionsSvg = []

  recipes.forEach((r, idx) => {
    const p1 = pos.get(r.parent1)
    const p2 = pos.get(r.parent2)
    const res = pos.get(r.result)
    if (!p1 || !p2 || !res) return

    const resMeta = GRADE_META[res.gradeIdx] || GRADE_META[1]
    const isFocusEdge =
      !focusName || r.result === focusName || r.parent1 === focusName || r.parent2 === focusName
    const stroke = isFocusEdge ? resMeta.color : "#cfc9b4"
    const opacity = isFocusEdge ? "0.92" : "0.45"
    const strokeW = isFocusEdge ? "3" : "2"

    const jx = res.left - 34
    const jy = res.cy
    const sameParent = r.parent1 === r.parent2

    // 错开不同配方的垂直走线，避免重叠
    const laneOffset = (idx % 4) * 9

    const drawOrthogonal = (from, targetY, extraShift = 0) => {
      const startX = from.right
      const startY = from.cy
      if (startX < jx - 10) {
        const midX = Math.max(startX + 16, jx - 24 - laneOffset - extraShift)
        const d = `M ${startX} ${startY} H ${midX} V ${targetY} H ${jx - 11}`
        edgesSvg.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`
        )
      } else {
        // 同列或反向回环兜底：从节点底部绕行
        const loopY = Math.max(from.y, res.y) + NODE_H + 12 + (idx % 2) * 8
        const d = `M ${from.cx} ${from.y + NODE_H} V ${loopY} H ${jx - 20} V ${targetY} H ${jx - 11}`
        edgesSvg.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`
        )
      }
    }

    if (sameParent) {
      drawOrthogonal(p1, jy, 0)
    } else {
      drawOrthogonal(p1, jy - 4, 0)
      drawOrthogonal(p2, jy + 4, 5)
    }

    // 汇合点到结果节点的短箭头线
    edgesSvg.push(
      `<path d="M ${jx + 11} ${jy} H ${res.left - 6}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" stroke-linecap="round" opacity="${opacity}"/>`,
      `<polygon points="${res.left - 1},${jy} ${res.left - 9},${jy - 5} ${res.left - 9},${jy + 5}" fill="${stroke}" opacity="${opacity}"/>`
    )

    // 汇合符号（+ 或 ×2）
    const jBg = isFocusEdge ? "#352e2a" : "#dedcc4"
    const jFg = isFocusEdge ? "#f4c85d" : "#8f8370"
    const sym = sameParent ? "×2" : "+"
    const fontSize = sameParent ? "11" : "15"
    junctionsSvg.push(
      `<circle cx="${jx}" cy="${jy}" r="11" fill="${jBg}" stroke="#faf8ea" stroke-width="2"/>`,
      `<text x="${jx}" y="${jy + 1}" text-anchor="middle" dominant-baseline="central" fill="${jFg}" font-size="${fontSize}" font-weight="800">${sym}</text>`
    )
  })

  // 列标题胶囊
  const colHeadersSvg = colXList
    .map(
      ({ x, meta }) => `
      <rect x="${x}" y="10" width="${NODE_W}" height="32" rx="16" fill="${meta.bg}" stroke="${meta.color}" stroke-width="1.5"/>
      <circle cx="${x + 18}" cy="26" r="5" fill="${meta.color}"/>
      <text x="${x + NODE_W / 2 + 5}" y="27" text-anchor="middle" dominant-baseline="central" fill="${meta.fg}" font-size="16" font-weight="800">${esc(meta.label)}</text>`
    )
    .join("")

  // 节点胶囊
  const nodesSvg = [...pos.entries()]
    .map(([name, p]) => {
      const meta = GRADE_META[p.gradeIdx] || GRADE_META[0]
      const q = qualityInfo(meta.key)
      const fill = q?.color || meta.color
      const fg = q?.fg || "#faf8ea"
      const isFocus = focusName && name === focusName
      const fontSize = name.length >= 6 ? 17 : name.length >= 5 ? 19 : 21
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
    ${edgesSvg.join("")}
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
