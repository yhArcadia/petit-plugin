/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-28 00:57:51
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-28 01:03:14
 * @FilePath: /petit-plugin/guoba.support.js
 * @Description: 锅巴（Guoba-Plugin）V3 可视化配置面板适配
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { getCfg, saveConfig } from "./src/config/config.js"
import { normalizeOthersPolicy } from "./src/utils/permission.js"

const SCHEMAS = [
  { component: "SOFT_GROUP_BEGIN", label: "基础与权限" },
  {
    field: "enabled",
    label: "启用插件",
    bottomHelpMessage: "关闭后本插件所有指令均不响应",
    component: "Switch"
  },
  {
    field: "priority",
    label: "插件优先级",
    bottomHelpMessage: "数字越小越先处理（修改后重启生效）",
    component: "InputNumber",
    componentProps: { min: -10000, max: 100000, placeholder: "720" }
  },
  {
    field: "query.others",
    label: "查询他人权限",
    bottomHelpMessage: "适用于 p商店 / p资料 / p名片 等跨账号查询；公共多群托管大量陌生人 CK 时建议选 admin 或 off",
    component: "Select",
    componentProps: {
      options: [
        { label: "所有人可用（all）", value: "all" },
        { label: "仅群主 / 管理员 / 主人（admin）", value: "admin" },
        { label: "仅 Bot 主人（master）", value: "master" },
        { label: "仅允许查自己（off）", value: "off" }
      ]
    }
  },
  {
    field: "reminder.enabled",
    label: "群定时提醒总开关",
    bottomHelpMessage: "单群默认仍全部关闭，需群管理发「p开启提醒」按群订阅",
    component: "Switch"
  },

  { component: "SOFT_GROUP_BEGIN", label: "卡片渲染" },
  {
    field: "render.enabled",
    label: "启用图片渲染",
    bottomHelpMessage: "关闭后所有指令均直接回复纯文本",
    component: "Switch"
  },
  {
    field: "render.scale",
    label: "清晰度倍率",
    bottomHelpMessage: "1 为标准，2 为高清（越大越清晰但体积更大）",
    component: "InputNumber",
    componentProps: { min: 1, max: 3, step: 0.5 }
  },
  {
    field: "render.timeout",
    label: "渲染超时（毫秒）",
    bottomHelpMessage: "单张卡片截图超时时间，超时后按配置回退纯文本",
    component: "InputNumber",
    componentProps: { min: 3000, max: 60000, step: 1000 }
  },
  {
    field: "render.fallbackText",
    label: "失败回退纯文本",
    bottomHelpMessage: "截图渲染失败时自动发送纯文本兜底",
    component: "Switch"
  },
  {
    field: "render.cache",
    label: "启用 HTML 截图缓存",
    bottomHelpMessage: "相同 HTML 直接复用上次截图结果，默认关闭",
    component: "Switch"
  },
  {
    field: "render.imageCache",
    label: "外链图标本地懒缓存",
    bottomHelpMessage: "按需将图鉴外链图标缓存到 data/img-cache/，加快出图并防图床抖动",
    component: "Switch"
  },

  { component: "SOFT_GROUP_BEGIN", label: "数据同步与米游社" },
  {
    field: "sync.enabled",
    label: "图鉴自动定时同步",
    bottomHelpMessage: "定时同步菜谱 / 友邻 / 花卉 / 星屿 / 兑换码数据到 data/codex-sync/",
    component: "Switch"
  },
  {
    field: "sync.cron",
    label: "同步定时表达式",
    bottomHelpMessage: "标准 6 位 Cron（秒 分 时 日 月 周），默认每天 04:10",
    component: "EasyCron",
    componentProps: { placeholder: "0 10 4 * * ?" }
  },
  {
    field: "sync.githubProxy",
    label: "GitHub 加速代理前缀",
    bottomHelpMessage: "仅用于 MaaPetit raw 拉取（如 https://ghproxy.net/ 或含 {url} 模板），留空直连",
    component: "Input",
    componentProps: { placeholder: "留空直连" }
  },
  {
    field: "mys.cookie",
    label: "公共米游社 Cookie（可选）",
    bottomHelpMessage: "留空即可自动复用本机 Yunzai 已绑定账号；如需单独配置请填含 ltoken / ltuid 的 Cookie",
    component: "InputPassword",
    componentProps: { placeholder: "留空自动读取本机 Yunzai 账号" }
  },
  {
    field: "mys.cookieFile",
    label: "Cookie 文件路径（可选）",
    bottomHelpMessage: "指向单行文本或 YAML Cookie 文件的绝对路径",
    component: "Input",
    componentProps: { placeholder: "留空不启用" }
  },
  {
    field: "mys.cookieDir",
    label: "Cookie 目录路径（可选）",
    bottomHelpMessage: "兼容 xiaoyao-cvs-plugin 等 YAML Cookie 目录的绝对路径",
    component: "Input",
    componentProps: { placeholder: "留空不启用" }
  }
]

/** 读取当前配置供锅巴表单展示 */
export function getConfigData() {
  const c = getCfg()
  return {
    enabled: c.enabled !== false,
    priority: Number(c.priority ?? 720),
    render: {
      enabled: c.render?.enabled !== false,
      timeout: Number(c.render?.timeout ?? 20000),
      fallbackText: c.render?.fallbackText !== false,
      scale: Number(c.render?.scale ?? 2),
      cache: Boolean(c.render?.cache),
      imageCache: c.render?.imageCache !== false
    },
    sync: {
      enabled: c.sync?.enabled !== false,
      cron: String(c.sync?.cron || "0 10 4 * * ?"),
      githubProxy: String(c.sync?.githubProxy || "")
    },
    mys: {
      cookie: String(c.mys?.cookie || ""),
      cookieFile: String(c.mys?.cookieFile || ""),
      cookieDir: String(c.mys?.cookieDir || "")
    },
    query: {
      others: normalizeOthersPolicy(c.query?.others)
    },
    reminder: {
      enabled: c.reminder?.enabled !== false
    }
  }
}

/** 将锅巴提交的扁平或嵌套表单数据写回 config/config.yaml 并热重载 */
export function buildConfigFromGuoba(data = {}) {
  const cur = getConfigData()
  const pick = (nested, flat, fallback) =>
    nested !== undefined ? nested : flat !== undefined ? flat : fallback

  return {
    enabled: Boolean(pick(data.enabled, undefined, cur.enabled)),
    priority: Number(pick(data.priority, undefined, cur.priority)) || 720,
    render: {
      enabled: Boolean(pick(data.render?.enabled, data["render.enabled"], cur.render.enabled)),
      timeout: Number(pick(data.render?.timeout, data["render.timeout"], cur.render.timeout)) || 20000,
      fallbackText: Boolean(pick(data.render?.fallbackText, data["render.fallbackText"], cur.render.fallbackText)),
      scale: Number(pick(data.render?.scale, data["render.scale"], cur.render.scale)) || 2,
      cache: Boolean(pick(data.render?.cache, data["render.cache"], cur.render.cache)),
      imageCache: Boolean(pick(data.render?.imageCache, data["render.imageCache"], cur.render.imageCache))
    },
    sync: {
      enabled: Boolean(pick(data.sync?.enabled, data["sync.enabled"], cur.sync.enabled)),
      cron: String(pick(data.sync?.cron, data["sync.cron"], cur.sync.cron) || "0 10 4 * * ?").trim(),
      githubProxy: String(pick(data.sync?.githubProxy, data["sync.githubProxy"], cur.sync.githubProxy) || "").trim()
    },
    mys: {
      cookie: String(pick(data.mys?.cookie, data["mys.cookie"], cur.mys.cookie) || "").trim(),
      cookieFile: String(pick(data.mys?.cookieFile, data["mys.cookieFile"], cur.mys.cookieFile) || "").trim(),
      cookieDir: String(pick(data.mys?.cookieDir, data["mys.cookieDir"], cur.mys.cookieDir) || "").trim()
    },
    query: {
      others: normalizeOthersPolicy(pick(data.query?.others, data["query.others"], cur.query.others))
    },
    reminder: {
      enabled: Boolean(pick(data.reminder?.enabled, data["reminder.enabled"], cur.reminder.enabled))
    }
  }
}

export async function setConfigData(data, { Result } = {}) {
  const next = buildConfigFromGuoba(data)
  saveConfig(next)
  return Result?.ok ? Result.ok({}, "保存成功，配置已生效~") : { ok: true, data: next }
}

export function supportGuoba() {
  return {
    pluginInfo: {
      name: "petit-plugin",
      title: "星布谷地助手（petit-plugin）",
      author: "渔火Arcadia",
      authorLink: "https://github.com/yhArcadia",
      link: "https://github.com/yhArcadia/petit-plugin",
      isV2: false,
      isV3: true,
      showInMenu: "auto",
      description: "《星布谷地》（Petit Planet）图鉴、星屿、日常打卡、市集、米游社公开资讯与群提醒助手。",
      icon: "mdi:sprout",
      iconColor: "#5cad91"
    },
    configInfo: {
      schemas: SCHEMAS,
      getConfigData,
      setConfigData
    }
  }
}
