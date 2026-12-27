/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 18:38:26
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 19:10:48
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
  const dx = Math.max(20, (x2 - x1) * 0.5)
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)} ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

/** 生成小数组的全排列（单列最多 4 个节点，24 种排列以内直接精确寻优） */
function permutations(arr) {
  if (arr.length <= 1) return [arr]
  if (arr.length > 5) return [arr]
  const out = []
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)]
    for (const p of permutations(rest)) out.push([arr[i], ...p])
  }
  return out
}

/**
 * 为各品质列计算最优上下排序，尽量消除连线交叉并让亲本与子代就近对齐。
 * 花卉每列通常只有 1～3 个节点，逐列贪心 + 双向迭代即可瞬间求得极佳布局。
 */
function optimizeColumnOrder(activeCols, recipes) {
  const colPosOf = new Map()
  activeCols.forEach((c, ci) => {
    for (const n of c.list) colPosOf.set(n, ci)
  })

  // 构造每条有向边 (from -> to)
  const edges = []
  for (const r of recipes) {
    const parents = r.parent1 === r.parent2 ? [r.parent1] : [r.parent1, r.parent2]
    for (const p of parents) {
      if (colPosOf.has(p) && colPosOf.has(r.result)) {
        edges.push({ from: p, to: r.result, cFrom: colPosOf.get(p), cTo: colPosOf.get(r.result) })
      }
    }
  }

  // 生成每列的候选排列（小规模下直接联合枚举精确求全局最优）
  const colPerms = activeCols.map((c) => permutations(c.list))
  const totalCombos = colPerms.reduce((acc, p) => acc * p.length, 1)

  const scoreLayout = (lists) => {
    // 归一化纵向位置 [0, 1]（单节点居中 0.5）
    const yNorm = new Map()
    const rowIdxMap = new Map()
    lists.forEach((list) => {
      list.forEach((name, ri) => {
        rowIdxMap.set(name, ri)
        yNorm.set(name, list.length === 1 ? 0.5 : ri / (list.length - 1))
      })
    })

    let crossings = 0
    // 1) 相邻列连线两两交叉惩罚
    const bySpan = new Map()
    for (const e of edges) {
      if (e.cTo - e.cFrom === 1) {
        const k = e.cFrom
        if (!bySpan.has(k)) bySpan.set(k, [])
        bySpan.get(k).push(e)
      }
    }
    for (const group of bySpan.values()) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i]
          const b = group[j]
          if (a.from === b.from || a.to === b.to) continue
          const dyFrom = yNorm.get(a.from) - yNorm.get(b.from)
          const dyTo = yNorm.get(a.to) - yNorm.get(b.to)
          if (dyFrom * dyTo < 0) crossings += 10
        }
      }
    }

    // 2) 跨列外轨连线穿越同列兄弟节点惩罚：
    //    若某花走顶部外轨（rowIdx < len/2），则其目标结果应尽量靠上（避免穿过多条下方曲线）；
    //    若某花走底部外轨（rowIdx >= len/2），则其目标结果应尽量靠下（避免穿过多条上方曲线）。
    let skipPenalty = 0
    for (const e of edges) {
      if (e.cTo - e.cFrom > 1) {
        const fromList = lists[e.cFrom]
        const toList = lists[e.cTo]
        const useTop = rowIdxMap.get(e.from) < fromList.length / 2
        const toRow = rowIdxMap.get(e.to)
        if (useTop) {
          // 顶部外轨落到越靠下的节点，穿越的同列曲线越多
          skipPenalty += toRow * 8
          // 顶部外轨最好从该列最上方出发，避免绕过同列上方节点
          skipPenalty += rowIdxMap.get(e.from) * 4
        } else {
          // 底部外轨落到越靠上的节点，穿越的同列曲线越多
          skipPenalty += (toList.length - 1 - toRow) * 8
          // 底部外轨最好从该列最下方出发
          skipPenalty += (fromList.length - 1 - rowIdxMap.get(e.from)) * 4
        }
      }
    }

    // 3) 亲本与子代纵向距离总和（保持整体平顺、少折返）
    let dist = 0
    for (const e of edges) {
      dist += Math.abs(yNorm.get(e.from) - yNorm.get(e.to))
    }

    return crossings + skipPenalty + dist
  }

  if (totalCombos <= 2000) {
    let bestScore = Infinity
    let bestLists = activeCols.map((c) => c.list)
    const cur = new Array(activeCols.length)
    const dfs = (ci) => {
      if (ci === activeCols.length) {
        const s = scoreLayout(cur)
        if (s < bestScore) {
          bestScore = s
          bestLists = cur.map((l) => [...l])
        }
        return
      }
      for (const perm of colPerms[ci]) {
        cur[ci] = perm
        dfs(ci + 1)
      }
    }
    dfs(0)
    activeCols.forEach((c, ci) => {
      c.list = bestLists[ci]
    })
  }
}

/**
 * 渲染纯内联 SVG 花卉杂交树状流程图
 * - 自动优化各品质列节点顺序，尽量消除连线交叉并就近对齐
 * - 出线端口与汇合入线端口均按实际纵向来向排序，杜绝进出口自交打结
 * - 跨列连线（如 C → A / C → S）按跨度分层走顶部或底部圆角外轨，不穿越中间节点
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

  // 自动寻优各列上下顺序，最小化连线交叉与外轨穿越
  optimizeColumnOrder(activeCols, recipes)

  const colPosOf = new Map()
  activeCols.forEach((c, ci) => {
    for (const n of c.list) colPosOf.set(n, ci)
  })

  // 预分类所有跨列 / 反向外轨边，并按跨度排序（长跨度走更外层轨道，嵌套零交叉）
  const topSkipKeys = []
  const botSkipKeys = []
  const edgeKey = (ri, pName) => `${ri}:${pName}`

  recipes.forEach((r, ri) => {
    const rc = colPosOf.get(r.result) ?? 0
    const parents = r.parent1 === r.parent2 ? [r.parent1] : [r.parent1, r.parent2]
    for (const p of parents) {
      const pc = colPosOf.get(p) ?? 0
      const colDiff = rc - pc
      if (colDiff > 1) {
        const colList = activeCols[pc].list
        const pIdx = colList.indexOf(p)
        const rec = { key: edgeKey(ri, p), span: colDiff, pc, rc }
        if (pIdx < colList.length / 2) topSkipKeys.push(rec)
        else botSkipKeys.push(rec)
      } else if (colDiff <= 0) {
        botSkipKeys.push({ key: edgeKey(ri, p), span: 99, pc, rc })
      }
    }
  })

  // 长跨度排在更外层（index 0 = 最外层），起点靠左优先拐弯、终点靠右最后汇入，避免同源多条外轨互相交叉
  topSkipKeys.sort((a, b) => b.span - a.span || a.pc - b.pc || b.rc - a.rc)
  botSkipKeys.sort((a, b) => b.span - a.span || a.pc - b.pc || b.rc - a.rc)

  const topLaneOf = new Map(topSkipKeys.map((x, i) => [x.key, i]))
  const botLaneOf = new Map(botSkipKeys.map((x, i) => [x.key, i]))
  const topSkipCount = topSkipKeys.length
  const botSkipCount = botSkipKeys.length

  const W = 1040
  const PAD_X = 26
  const HEADER_H = 52
  const LANE_STEP = 16
  const TOP_TRACK_H = topSkipCount ? 18 + topSkipCount * LANE_STEP : 10
  const BOT_TRACK_H = botSkipCount ? 24 + botSkipCount * LANE_STEP : 22
  const NODE_W = activeCols.length >= 4 ? 166 : 200
  const NODE_H = 46
  const ROW_GAP = 28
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

  // 第一遍：构造所有连线描述符（先确定轨道 Y、来向 Y，再按纵向顺序分配进出口端口）
  const edgePlans = []
  const recipePlans = []
  recipes.forEach((r, ri) => {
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

    const jx = res.left - 38
    const jy = res.cy
    const sameParent = r.parent1 === r.parent2
    const parents = sameParent ? [r.parent1] : [r.parent1, r.parent2]

    const inEdges = parents.map((pName) => {
      const from = pos.get(pName)
      const colDiff = res.colIdx - from.colIdx
      const k = edgeKey(ri, pName)
      let kind = "direct"
      let laneIdx = 0
      let laneY = jy
      if (colDiff > 1) {
        if (topLaneOf.has(k)) {
          kind = "top-skip"
          laneIdx = topLaneOf.get(k)
          // index 0 在最上方（外层），更大 index 靠近内容区（内层）
          laneY = HEADER_H + 12 + laneIdx * LANE_STEP
        } else {
          kind = "bot-skip"
          laneIdx = botLaneOf.get(k) ?? 0
          // index 0 在最下方（外层），更大 index 靠近内容区（内层）
          laneY = CONTENT_TOP + contentH + 16 + (botSkipCount - 1 - laneIdx) * LANE_STEP
        }
      } else if (colDiff <= 0) {
        kind = "back"
        laneIdx = botLaneOf.get(k) ?? 0
        laneY = CONTENT_TOP + contentH + 16 + (botSkipCount - 1 - laneIdx) * LANE_STEP
      }

      const approachY = kind === "direct" ? from.cy : laneY
      const exitGoalY = kind === "direct" ? jy : laneY
      const plan = {
        ri,
        pName,
        from,
        res,
        jx,
        jy,
        kind,
        laneIdx,
        laneY,
        approachY,
        exitGoalY,
        stroke,
        opacity,
        strokeW,
        startY: from.cy,
        targetY: jy
      }
      edgePlans.push(plan)
      return plan
    })

    // 按实际来向（approachY 从上到下）分配汇合点上下入线端口，彻底避免两条入线在 + 号前打叉
    if (!sameParent && inEdges.length === 2) {
      const sortedIn = [...inEdges].sort((a, b) => a.approachY - b.approachY)
      sortedIn[0].targetY = jy - 5
      sortedIn[1].targetY = jy + 5
    }

    recipePlans.push({ r, res, jx, jy, sameParent, isFocusEdge, stroke, opacity, strokeW })
  })

  // 按出线目标方向（exitGoalY 从上到下）分配每个节点右侧出线端口，杜绝出门即交叉
  const outByNode = new Map()
  for (const ep of edgePlans) {
    if (ep.kind === "back") continue
    if (!outByNode.has(ep.pName)) outByNode.set(ep.pName, [])
    outByNode.get(ep.pName).push(ep)
  }
  for (const [pName, list] of outByNode) {
    const node = pos.get(pName)
    list.sort((a, b) => a.exitGoalY - b.exitGoalY || a.targetY - b.targetY)
    if (list.length === 1) {
      list[0].startY = node.cy
    } else {
      const spread = Math.min(22, (list.length - 1) * 8)
      list.forEach((ep, i) => {
        ep.startY = node.cy - spread / 2 + (spread * i) / (list.length - 1)
      })
    }
  }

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

  for (const ep of edgePlans) {
    const startX = ep.from.right
    const endX = ep.jx - 11
    if (ep.kind === "direct") {
      const d = smoothCurvePath(startX, ep.startY, endX, ep.targetY)
      emitEdge(directEdgesSvg, d, ep.stroke, ep.strokeW, ep.opacity)
    } else if (ep.kind === "top-skip" || ep.kind === "bot-skip") {
      // 外层轨道（laneIdx 小）更早垂直拐弯、更晚汇入，形成平行不交叉的嵌套总线
      const exitX = startX + 16 + ep.laneIdx * 10
      const enterX = ep.jx - 22 - ep.laneIdx * 8
      const d = roundedPolylinePath(
        [
          [startX, ep.startY],
          [exitX, ep.startY],
          [exitX, ep.laneY],
          [enterX, ep.laneY],
          [enterX, ep.targetY],
          [endX, ep.targetY]
        ],
        13
      )
      emitEdge(skipEdgesSvg, d, ep.stroke, ep.strokeW, ep.opacity)
    } else {
      const enterX = ep.jx - 22 - ep.laneIdx * 8
      const d = roundedPolylinePath(
        [
          [ep.from.cx, ep.from.y + NODE_H],
          [ep.from.cx, ep.laneY],
          [enterX, ep.laneY],
          [enterX, ep.targetY],
          [endX, ep.targetY]
        ],
        12
      )
      emitEdge(skipEdgesSvg, d, ep.stroke, ep.strokeW, ep.opacity, true)
    }
  }

  for (const rp of recipePlans) {
    const { res, jx, jy, sameParent, isFocusEdge, stroke, opacity, strokeW } = rp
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
  }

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
