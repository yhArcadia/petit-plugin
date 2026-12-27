/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 16:17:00
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 18:32:05
 * @FilePath: /petit-plugin/src/codex/aliases.js
 * @Description: 图鉴口语别名表与关键词归一化
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

/** 关键词归一化：NFKC、小写、去空白与常见标点 */
export function normalizeCodexKey(s) {
  return String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, "")
    .replace(/[「」『』【】《》"'`·・、,，.。:：;；!！?？~～\-—_/\\|()（）[\]{}]/g, "")
}

/**
 * 玩家高频口语 / 简称 → 图鉴正式名（仅收录无歧义的一对一映射）
 * 键会在运行时按 normalizeCodexKey() 归一化，避免大小写和标点差异。
 */
export const CODEX_ALIASES = Object.freeze({
  // 作物口语
  西红柿: "番茄",
  马铃薯: "土豆",
  洋芋: "土豆",
  包菜: "卷心菜",
  圆白菜: "卷心菜",
  高丽菜: "卷心菜",
  甘蓝: "卷心菜",
  麦子: "小麦",
  大米: "水稻",
  稻子: "水稻",
  稻谷: "水稻",
  凤梨: "菠萝",
  蒜头: "大蒜",
  青瓜: "黄瓜",
  红萝卜: "胡萝卜",
  香瓜: "甜瓜",
  哈密瓜: "甜瓜",
  包谷: "玉米",
  海椒: "辣椒",

  // 友邻昵称 / 简称
  果果: "云果",
  朵莉: "绵朵莉",
  绵绵: "绵朵莉",
  棉朵莉: "绵朵莉",
  小雪: "幻雪",
  佐奇: "伊佐奇",
  杰朗: "多杰朗",
  飞里: "萨飞里",
  佩诺: "哈佩诺",
  贝尔: "热贝尔",
  蕾娜: "纳蕾娜",

  // 常见生物 / 花卉口语与高频错字
  鲩鱼: "草鱼",
  牵牛花: "矮牵牛",
  马齿苋: "大花马齿苋",
  马齿笕: "大花马齿苋",
  大花马齿笕: "大花马齿苋",
  马齿见: "大花马齿苋",
  大花马齿见: "大花马齿苋",

  // 星屿区域简称
  禾夏: "禾夏H83区",
  h83: "禾夏H83区",
  禾夏h83: "禾夏H83区",
  沐雪: "沐雪季·禾夏H84区",
  h84: "沐雪季·禾夏H84区",
  禾夏h84: "沐雪季·禾夏H84区",
  塔法: "塔法T31区",
  t31: "塔法T31区",
  塔法t31: "塔法T31区"
})

const NORMALIZED_ALIASES = new Map(
  Object.entries(CODEX_ALIASES).map(([k, v]) => [normalizeCodexKey(k), v])
)

/**
 * 解析口语别名与高频形近错字（如 马齿笕 -> 马齿苋 / 白马齿笕 -> 白大花马齿苋）
 * @returns {{ raw: string, canonical: string, aliased: boolean }}
 */
export function resolveCodexAlias(input) {
  const raw = String(input || "").trim()
  const key = normalizeCodexKey(raw)
  const hit = key ? NORMALIZED_ALIASES.get(key) : null
  if (hit && normalizeCodexKey(hit) !== key) {
    return { raw, canonical: hit, aliased: true }
  }
  if (/马齿[笕见]/.test(raw) || (raw.includes("马齿苋") && !raw.includes("大花马齿苋"))) {
    let fixed = raw.replace(/马齿[笕见]/g, "马齿苋")
    if (fixed.endsWith("马齿苋") && !fixed.endsWith("大花马齿苋")) {
      fixed = fixed.replace(/马齿苋$/, "大花马齿苋")
    }
    if (normalizeCodexKey(fixed) !== key) {
      return { raw, canonical: fixed, aliased: true }
    }
  }
  return { raw, canonical: raw, aliased: false }
}
