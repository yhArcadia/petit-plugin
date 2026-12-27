/*
 * @Author: 渔火Arcadia  https://github.com/yhArcadia
 * @Date: 2026-12-27 17:53:09
 * @LastEditors: 渔火Arcadia
 * @LastEditTime: 2026-12-27 17:57:33
 * @FilePath: /petit-plugin/src/codex/suggest.js
 * @Description: 无依赖轻量错别字兜底（Node Intl.Collator 拼音 + 模糊音归一 + 编辑距离）
 * 
 * Copyright (c) 2026 by 渔火Arcadia 1761869682@qq.com, All Rights Reserved. 
 */

import { normalizeCodexKey as norm } from "./aliases.js"

const HAN_RE = /^[\u4e00-\u9fff]$/

/**
 * 标准普通话 ~400 音节边界字表（按拼音字典序排列，每个音节取声调最前的代表字）。
 * 运行时会基于 Intl.Collator("zh-CN-u-co-pinyin") 做自检与按 ICU 真实序校准。
 */
const RAW_SYLLABLE_ANCHORS = [
  ["a", "阿"], ["ai", "哎"], ["an", "安"], ["ang", "肮"], ["ao", "凹"],
  ["ba", "八"], ["bai", "掰"], ["ban", "班"], ["bang", "帮"], ["bao", "包"],
  ["bei", "杯"], ["ben", "奔"], ["beng", "崩"], ["bi", "逼"], ["bian", "边"],
  ["biao", "标"], ["bie", "憋"], ["bin", "宾"], ["bing", "冰"], ["bo", "波"],
  ["bu", "逋"],
  ["ca", "擦"], ["cai", "猜"], ["can", "餐"], ["cang", "仓"], ["cao", "操"],
  ["ce", "册"], ["cen", "参"], ["ceng", "曾"], ["cha", "叉"], ["chai", "拆"],
  ["chan", "搀"], ["chang", "昌"], ["chao", "抄"], ["che", "车"], ["chen", "尘"],
  ["cheng", "称"], ["chi", "吃"], ["chong", "充"], ["chou", "抽"], ["chu", "出"],
  ["chuai", "揣"], ["chuan", "川"], ["chuang", "窗"], ["chui", "吹"], ["chun", "春"],
  ["chuo", "戳"], ["ci", "疵"], ["cong", "聪"], ["cou", "凑"], ["cu", "粗"],
  ["cuan", "蹿"], ["cui", "催"], ["cun", "村"], ["cuo", "搓"],
  ["da", "搭"], ["dai", "呆"], ["dan", "单"], ["dang", "当"], ["dao", "刀"],
  ["de", "德"], ["dei", "得"], ["deng", "灯"], ["di", "低"], ["dian", "颠"],
  ["diao", "雕"], ["die", "爹"], ["ding", "丁"], ["diu", "丢"], ["dong", "东"],
  ["dou", "都"], ["du", "督"], ["duan", "端"], ["dui", "堆"], ["dun", "吨"],
  ["duo", "多"],
  ["e", "阿"], ["ei", "诶"], ["en", "恩"], ["er", "儿"],
  ["fa", "发"], ["fan", "番"], ["fang", "方"], ["fei", "飞"], ["fen", "分"],
  ["feng", "风"], ["fo", "佛"], ["fou", "否"], ["fu", "夫"],
  ["ga", "咖"], ["gai", "该"], ["gan", "干"], ["gang", "刚"], ["gao", "高"],
  ["ge", "哥"], ["gei", "给"], ["gen", "根"], ["geng", "耕"], ["gong", "工"],
  ["gou", "勾"], ["gu", "姑"], ["gua", "瓜"], ["guai", "乖"], ["guan", "关"],
  ["guang", "光"], ["gui", "归"], ["gun", "滚"], ["guo", "锅"],
  ["ha", "哈"], ["hai", "嗨"], ["han", "酣"], ["hang", "夯"], ["hao", "蒿"],
  ["he", "喝"], ["hei", "黑"], ["hen", "痕"], ["heng", "哼"], ["hong", "轰"],
  ["hou", "侯"], ["hu", "呼"], ["hua", "花"], ["huai", "怀"], ["huan", "欢"],
  ["huang", "荒"], ["hui", "灰"], ["hun", "昏"], ["huo", "豁"],
  ["ji", "机"], ["jia", "加"], ["jian", "尖"], ["jiang", "江"], ["jiao", "交"],
  ["jie", "阶"], ["jin", "斤"], ["jing", "京"], ["jiong", "窘"], ["jiu", "揪"],
  ["ju", "居"], ["juan", "捐"], ["jue", "撅"], ["jun", "军"],
  ["ka", "咖"], ["kai", "开"], ["kan", "刊"], ["kang", "康"], ["kao", "尻"],
  ["ke", "科"], ["ken", "肯"], ["keng", "坑"], ["kong", "空"], ["kou", "抠"],
  ["ku", "枯"], ["kua", "夸"], ["kuai", "块"], ["kuan", "宽"], ["kuang", "筐"],
  ["kui", "亏"], ["kun", "昆"], ["kuo", "扩"],
  ["la", "拉"], ["lai", "来"], ["lan", "兰"], ["lang", "郎"], ["lao", "捞"],
  ["le", "乐"], ["lei", "勒"], ["leng", "棱"], ["li", "哩"], ["lia", "俩"],
  ["lian", "连"], ["liang", "良"], ["liao", "撩"], ["lie", "咧"], ["lin", "林"],
  ["ling", "伶"], ["liu", "溜"], ["long", "龙"], ["lou", "搂"], ["lu", "撸"],
  ["lv", "驴"], ["luan", "峦"], ["lue", "略"], ["lun", "抡"], ["luo", "啰"],
  ["ma", "妈"], ["mai", "埋"], ["man", "蛮"], ["mang", "忙"], ["mao", "猫"],
  ["me", "么"], ["mei", "眉"], ["men", "门"], ["meng", "蒙"], ["mi", "咪"],
  ["mian", "眠"], ["miao", "喵"], ["mie", "咩"], ["min", "民"], ["ming", "名"],
  ["miu", "谬"], ["mo", "摸"], ["mou", "谋"], ["mu", "模"],
  ["na", "那"], ["nai", "奶"], ["nan", "男"], ["nang", "囊"], ["nao", "挠"],
  ["ne", "呢"], ["nei", "内"], ["nen", "嫩"], ["neng", "能"], ["ni", "妮"],
  ["nian", "年"], ["niang", "娘"], ["niao", "鸟"], ["nie", "捏"], ["nin", "您"],
  ["ning", "宁"], ["niu", "妞"], ["nong", "农"], ["nou", "耨"], ["nu", "奴"],
  ["nv", "女"], ["nuan", "暖"], ["nue", "虐"], ["nuo", "挪"],
  ["o", "喔"], ["ou", "欧"],
  ["pa", "趴"], ["pai", "拍"], ["pan", "潘"], ["pang", "乓"], ["pao", "抛"],
  ["pei", "胚"], ["pen", "喷"], ["peng", "烹"], ["pi", "批"], ["pian", "偏"],
  ["piao", "飘"], ["pie", "撇"], ["pin", "拼"], ["ping", "乒"], ["po", "坡"],
  ["pou", "剖"], ["pu", "扑"],
  ["qi", "七"], ["qia", "掐"], ["qian", "千"], ["qiang", "枪"], ["qiao", "敲"],
  ["qie", "切"], ["qin", "亲"], ["qing", "青"], ["qiong", "穷"], ["qiu", "丘"],
  ["qu", "区"], ["quan", "圈"], ["que", "缺"], ["qun", "群"],
  ["ran", "然"], ["rang", "嚷"], ["rao", "饶"], ["re", "惹"], ["ren", "人"],
  ["reng", "扔"], ["ri", "日"], ["rong", "荣"], ["rou", "柔"], ["ru", "如"],
  ["ruan", "软"], ["rui", "瑞"], ["run", "润"], ["ruo", "若"],
  ["sa", "撒"], ["sai", "腮"], ["san", "三"], ["sang", "桑"], ["sao", "骚"],
  ["se", "色"], ["sen", "森"], ["seng", "僧"], ["sha", "沙"], ["shai", "筛"],
  ["shan", "山"], ["shang", "伤"], ["shao", "烧"], ["she", "奢"], ["shen", "申"],
  ["sheng", "升"], ["shi", "诗"], ["shou", "收"], ["shu", "书"], ["shua", "刷"],
  ["shuai", "衰"], ["shuan", "栓"], ["shuang", "双"], ["shui", "水"], ["shun", "顺"],
  ["shuo", "说"], ["si", "丝"], ["song", "松"], ["sou", "搜"], ["su", "苏"],
  ["suan", "酸"], ["sui", "虽"], ["sun", "孙"], ["suo", "缩"],
  ["ta", "他"], ["tai", "胎"], ["tan", "摊"], ["tang", "汤"], ["tao", "涛"],
  ["te", "特"], ["teng", "疼"], ["ti", "梯"], ["tian", "天"], ["tiao", "挑"],
  ["tie", "贴"], ["ting", "厅"], ["tong", "通"], ["tou", "偷"], ["tu", "凸"],
  ["tuan", "湍"], ["tui", "推"], ["tun", "吞"], ["tuo", "拖"],
  ["wa", "挖"], ["wai", "歪"], ["wan", "弯"], ["wang", "汪"], ["wei", "威"],
  ["wen", "温"], ["weng", "翁"], ["wo", "窝"], ["wu", "乌"],
  ["xi", "西"], ["xia", "虾"], ["xian", "先"], ["xiang", "香"], ["xiao", "消"],
  ["xie", "些"], ["xin", "心"], ["xing", "星"], ["xiong", "兄"], ["xiu", "休"],
  ["xu", "虚"], ["xuan", "宣"], ["xue", "靴"], ["xun", "勋"],
  ["ya", "丫"], ["yan", "烟"], ["yang", "央"], ["yao", "腰"], ["ye", "耶"],
  ["yi", "一"], ["yin", "音"], ["ying", "应"], ["yo", "哟"], ["yong", "拥"],
  ["you", "优"], ["yu", "迂"], ["yuan", "冤"], ["yue", "约"], ["yun", "晕"],
  ["za", "扎"], ["zai", "灾"], ["zan", "簪"], ["zang", "赃"], ["zao", "遭"],
  ["ze", "则"], ["zei", "贼"], ["zen", "怎"], ["zeng", "增"], ["zha", "渣"],
  ["zhai", "斋"], ["zhan", "占"], ["zhang", "张"], ["zhao", "招"], ["zhe", "遮"],
  ["zhen", "真"], ["zheng", "争"], ["zhi", "之"], ["zhong", "中"], ["zhou", "周"],
  ["zhu", "猪"], ["zhua", "抓"], ["zhuai", "拽"], ["zhuan", "专"], ["zhuang", "装"],
  ["zhui", "追"], ["zhun", "准"], ["zhuo", "捉"], ["zi", "资"], ["zong", "宗"],
  ["zou", "邹"], ["zu", "租"], ["zuan", "钻"], ["zui", "堆"], ["zun", "尊"],
  ["zuo", "作"]
]

/** 少量常见多音字 / 边界字例外表（偏向游戏图鉴常见读音） */
const POLYPHONE_OVERRIDES = Object.freeze({
  阿: "a",
  乐: "le",
  长: "chang",
  重: "chong",
  行: "xing",
  露: "lu",
  茄: "qie",
  绿: "lv",
  薄: "bo",
  壳: "ke",
  蛤: "ge",
  参: "shen",
  冠: "guan",
  秘: "mi",
  奇: "qi",
  鲜: "xian",
  藏: "cang",
  落: "luo",
  萝: "luo",
  罗: "luo",
  调: "tiao",
  蔓: "man",
  苋: "xian",
  茜: "qian",
  都: "dou",
  得: "de",
  咖: "ka",
  扎: "zha",
  堆: "dui",
  最: "zui",
  醉: "zui",
  嘴: "zui",
  罪: "zui",
  作: "zuo",
  左: "zuo",
  坐: "zuo",
  座: "zuo",
  佐: "zuo"
})

let collator = null
let pinyinSupported = null
let sortedAnchors = null
const charPinyinCache = new Map()

/** 检测当前 Node ICU 是否完整支持 zh-CN-u-co-pinyin（规避 small-icu 退化） */
export function hasPinyinSupport() {
  if (pinyinSupported !== null) return pinyinSupported
  try {
    collator = new Intl.Collator("zh-CN-u-co-pinyin")
    const ok =
      collator.compare("阿", "八") < 0 &&
      collator.compare("八", "擦") < 0 &&
      collator.compare("擦", "搭") < 0 &&
      collator.compare("杂", "阿") > 0 &&
      collator.compare("番", "高") < 0
    pinyinSupported = ok
    if (ok) {
      // 过滤掉与前一项顺序冲突的边界字，确保二分严格单调
      const pairs = RAW_SYLLABLE_ANCHORS.map(([syl, ch]) => [syl, ch]).filter(
        ([syl, ch]) => !(syl === "e" && ch === "阿") && !(syl === "zui" && ch === "堆")
      )
      pairs.push(["e", "鹅"], ["zui", "最"])
      pairs.sort((a, b) => collator.compare(a[1], b[1]))
      // 去重相同排序位的锚点
      const dedup = []
      for (const p of pairs) {
        if (!dedup.length || collator.compare(dedup[dedup.length - 1][1], p[1]) < 0) {
          dedup.push(p)
        }
      }
      sortedAnchors = dedup
    }
  } catch {
    pinyinSupported = false
  }
  return pinyinSupported
}

/** 单字转无声调拼音（非汉字原样小写返回；small-icu 回退原字符） */
export function charToPinyin(ch) {
  if (!ch) return ""
  if (POLYPHONE_OVERRIDES[ch]) return POLYPHONE_OVERRIDES[ch]
  if (!HAN_RE.test(ch)) return ch.toLowerCase()
  if (!hasPinyinSupport()) return ch

  const cached = charPinyinCache.get(ch)
  if (cached !== undefined) return cached

  let lo = 0
  let hi = sortedAnchors.length - 1
  let idx = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const cmp = collator.compare(ch, sortedAnchors[mid][1])
    if (cmp >= 0) {
      idx = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  const syl = sortedAnchors[idx]?.[0] || ch
  charPinyinCache.set(ch, syl)
  return syl
}

/** 常见模糊音归一（平翘舌 zh/ch/sh、前后鼻音 ang/eng/ing、n/l） */
export function fuzzySyllable(syl) {
  let s = String(syl || "")
  if (s.startsWith("zh")) s = "z" + s.slice(2)
  else if (s.startsWith("ch")) s = "c" + s.slice(2)
  else if (s.startsWith("sh")) s = "s" + s.slice(2)
  else if (s.startsWith("l")) s = "n" + s.slice(1)
  if (s.endsWith("ang")) s = s.slice(0, -1)
  else if (s.endsWith("eng")) s = s.slice(0, -1)
  else if (s.endsWith("ing")) s = s.slice(0, -1)
  return s
}

/** 字符串转音节数组 */
export function toPinyinTokens(str) {
  const s = norm(str)
  const out = []
  for (const ch of s) out.push(charToPinyin(ch))
  return out
}

/** Damerau-Levenshtein 编辑距离（支持相邻换位算 1 步，如 鱼虾 ↔ 虾鱼） */
function editDistance(a, b) {
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = v
    }
  }
  return dp[m][n]
}

function similarity(a, b) {
  const maxLen = Math.max(a.length, b.length)
  if (!maxLen) return 0
  return 1 - editDistance(a, b) / maxLen
}

/** 当候选名比查询词更长时，滑窗寻找最佳子串相似度 */
function bestWindowSimilarity(qArr, cArr) {
  const qLen = qArr.length
  const cLen = cArr.length
  if (qLen < 2 || cLen <= qLen) return 0
  let best = 0
  for (let i = 0; i <= cLen - qLen; i++) {
    const sub = cArr.slice(i, i + qLen)
    const s = similarity(qArr, sub)
    if (s > best) best = s
    if (best === 1) break
  }
  return best
}

/**
 * 为未命中的查询生成「你可能想找」错别字建议列表。
 *
 * @param {string} rawQuery 用户原始输入
 * @param {Array<string|{name:string, priority?:number}>} candidates 候选词列表
 * @param {{ limit?: number, forceNoPinyin?: boolean }} opts
 * @returns {string[]} 按相似度排序的建议名（最多 limit 条）
 */
export function suggestCodexNames(rawQuery, candidates, { limit = 5, forceNoPinyin = false } = {}) {
  const qNorm = norm(rawQuery)
  if (qNorm.length < 2) return []

  const usePy = !forceNoPinyin && hasPinyinSupport()
  const qChars = [...qNorm]
  const qPy = usePy ? qChars.map((c) => charToPinyin(c)) : null
  const qFuzzy = usePy ? qPy.map(fuzzySyllable) : null
  const minScore = qChars.length <= 2 ? 0.72 : 0.62

  const seen = new Set()
  const scored = []

  for (const item of candidates || []) {
    const name = typeof item === "string" ? item : item?.name
    const priority = typeof item === "object" ? (item?.priority ?? 0) : 0
    const cNorm = norm(name)
    if (!cNorm || cNorm === qNorm || seen.has(cNorm)) continue
    seen.add(cNorm)

    const cChars = [...cNorm]
    const lenDiff = Math.abs(qChars.length - cChars.length)
    const tooLongForFull = lenDiff > Math.max(2, Math.floor(qChars.length * 0.6))

    let score = 0
    if (!tooLongForFull) {
      const charSim = similarity(qChars, cChars)
      score = Math.max(score, charSim)

      if (usePy) {
        const cPy = cChars.map((c) => charToPinyin(c))
        const pySim = similarity(qPy, cPy)
        score = Math.max(score, pySim * 0.98)

        const cFuzzy = cPy.map(fuzzySyllable)
        const fpySim = similarity(qFuzzy, cFuzzy)
        score = Math.max(score, fpySim * 0.92)
      }
    }

    // 滑窗匹配（如「冰林花」命中「白冰凌花」；仅当窗口匹配极高时生效，避免短词误触）
    if (cChars.length > qChars.length && cChars.length <= qChars.length + 4) {
      const charWin = bestWindowSimilarity(qChars, cChars)
      if (charWin >= 0.75) {
        score = Math.max(score, charWin * 0.86 - (cChars.length - qChars.length) * 0.02)
      }
      if (usePy) {
        const cPy = cChars.map((c) => charToPinyin(c))
        const pyWin = bestWindowSimilarity(qPy, cPy)
        if (pyWin >= 0.9) {
          score = Math.max(score, pyWin * 0.88 - (cChars.length - qChars.length) * 0.02)
        } else {
          const cFuzzy = cPy.map(fuzzySyllable)
          const fpyWin = bestWindowSimilarity(qFuzzy, cFuzzy)
          if (fpyWin >= 0.95) {
            score = Math.max(score, fpyWin * 0.84 - (cChars.length - qChars.length) * 0.02)
          }
        }
      }
    }

    if (score >= minScore) {
      scored.push({ name, score, priority, lenDiff })
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.015) return b.score - a.score
    if (a.priority !== b.priority) return a.priority - b.priority
    return a.lenDiff - b.lenDiff
  })

  return scored.slice(0, limit).map((x) => x.name)
}
