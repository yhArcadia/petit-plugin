/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-26 23:56:34
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 15:33:34
 * @FilePath: /petit-plugin/src/mys/target.js
 * @Description: 解析查询目标（支持 @群友 / QQ / 游戏 UID / 星空码 / 本人）
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { mentionedUserId } from "../utils/message.js"
import { isValidStarCode, findStarCodeOwner } from "../site/starcode.js"
import { boundRecord, resolveHygAccount, findBoundByUid, findAccountByUid, getUidIndexRecord } from "./context.js"

/**
 * 解析查询目标（支持 @群友 / QQ / 游戏 UID / 星空码 / 本人）
 * @returns {{ kind: "self"|"qq"|"number"|"starcode"|"invalid", value: string, isSelf: boolean }}
 */
export function parseQueryTarget(e, rawArg = "") {
  const selfQQ = String(e?.user_id ?? e?.sender?.user_id ?? "")
  const atQQ = mentionedUserId(e)
  if (atQQ) {
    return { kind: "qq", value: atQQ, isSelf: Boolean(selfQQ && atQQ === selfQQ) }
  }

  // 去掉适配器可能残留在文本中的 @昵称 前缀或零宽字符
  const arg = String(rawArg || "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .trim()

  if (!arg) {
    return { kind: "self", value: selfQQ, isSelf: true }
  }

  // 纯数字（5~12 位）：可能是 QQ 号或游戏 UID
  if (/^\d{5,12}$/.test(arg)) {
    return { kind: "number", value: arg, isSelf: Boolean(selfQQ && arg === selfQQ) }
  }

  // 6~12 位含字母的字母数字串：星空码（如 VVD7MADJ）
  if (/[A-Za-z]/.test(arg) && isValidStarCode(arg)) {
    return { kind: "starcode", value: arg.toUpperCase(), isSelf: false }
  }

  return { kind: "invalid", value: arg, isSelf: false }
}

/**
 * 判断解析出的目标是否实际指向发送者本人（例如本人 UID 或本人星空码）
 */
export function resolveTargetSelfIdentity(target, selfQQ, deps = {}) {
  if (!target || target.isSelf) return { isSelf: true, ownerQQ: selfQQ }
  const getBound = deps.boundRecord || boundRecord
  const getUidRec = deps.getUidIndexRecord || getUidIndexRecord
  const getOwner = deps.findStarCodeOwner || findStarCodeOwner

  if (target.kind === "number") {
    const selfRec = getBound(selfQQ)
    if (selfRec?.uid && String(selfRec.uid) === target.value) {
      return { isSelf: true, ownerQQ: selfQQ }
    }
    const idxRec = getUidRec(target.value)
    if (idxRec?.qq && String(idxRec.qq) === String(selfQQ)) {
      return { isSelf: true, ownerQQ: String(idxRec.qq) }
    }
    return { isSelf: false, ownerQQ: idxRec?.qq ? String(idxRec.qq) : "" }
  }

  if (target.kind === "starcode") {
    const owner = getOwner(target.value)
    if (owner?.qq && String(owner.qq) === String(selfQQ)) {
      return { isSelf: true, ownerQQ: String(owner.qq) }
    }
    return { isSelf: false, ownerQQ: owner?.qq ? String(owner.qq) : "" }
  }

  return { isSelf: false, ownerQQ: target.kind === "qq" ? target.value : "" }
}

/**
 * 按目标解析对应的米游社星布谷地账号（用于 p我的商店 / p资料 等）
 */
export async function resolveTargetAccount(target, { selfQQ, conf, deps = {} } = {}) {
  const resolveAcc = deps.resolveHygAccount || resolveHygAccount
  const getBound = deps.boundRecord || boundRecord
  const byBoundUid = deps.findBoundByUid || findBoundByUid
  const byAnyUid = deps.findAccountByUid || findAccountByUid
  const getOwner = deps.findStarCodeOwner || findStarCodeOwner

  if (!target || target.kind === "self") {
    const account = await resolveAcc(selfQQ)
    return { account, ownerQQ: selfQQ, starCode: "" }
  }

  if (target.kind === "qq") {
    const account = await resolveAcc(target.value)
    return { account, ownerQQ: target.value, starCode: "" }
  }

  if (target.kind === "starcode") {
    const owner = getOwner(target.value)
    let account = null
    if (owner?.qq) account = await resolveAcc(owner.qq)
    if (!account && owner?.uid) account = (await byBoundUid(owner.uid)) || (await byAnyUid(conf, owner.uid))
    return { account, ownerQQ: owner?.qq || "", starCode: target.value }
  }

  if (target.kind === "number") {
    // 1) 若该数字刚好是本机绑定了 CK 的 QQ，优先按 QQ 解析
    if (getBound(target.value)?.ck) {
      return { account: await resolveAcc(target.value), ownerQQ: target.value, starCode: "" }
    }
    // 2) 其次尝试按 QQ 从本机 Yunzai 账号解析
    const asQQ = await resolveAcc(target.value)
    if (asQQ) return { account: asQQ, ownerQQ: target.value, starCode: "" }
    // 3) 再按游戏 UID 从本地已知索引解析（bind.json -> data/uid-index.json，零全库盲扫）
    const asUid = (await byBoundUid(target.value)) || (await byAnyUid(conf, target.value))
    const idxOwner = (deps.getUidIndexRecord || getUidIndexRecord)(target.value)?.qq || ""
    return { account: asUid, ownerQQ: idxOwner, starCode: "" }
  }

  return { account: null, ownerQQ: "", starCode: "" }
}
