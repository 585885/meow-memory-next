/**
 * meow-memory-next v2 — 检索层。
 *
 * 分词（类别路由 v0.20.0，语言无关）：CJK（汉字+假名）连续段相邻 bigram + Unicode
 * 字母/数字（\p{L}\p{N}）整词；NFKC 归一化；标点/符号/emoji 丢弃。
 * en 语言包贡献（PR #6）：en 模式下对产出 tokens 追加英语归一化（停用词过滤 +
 * Porter 词干还原，见下方 EN 段）；其他语言维持基线（stemming 扩展点见 prompts/README.md）。
 * 打分：标准 BM25 × 艾宾浩斯近期权重；importance≥3 或超级匹配（≥0.85×本轮
 *       最高原始分）时豁免衰减。
 * 偏离信号：turn 文本向量 vs 各 topic 质心（title+goal+content+keywords 词频
 *       向量）的余弦相似度；top1 相似度过低 → "疑似新话题"提示。topic 数 < 3
 *       （冷启动）不提示。信号只提醒不拍板，归属判定由模型用目标句测试完成。
 */

import { getPromptLang } from './prompt-loader.js'

export interface Doc {
  id: string
  level: string
  title: string | null
  content: string
  keywords: string[]
  importance: number
  created_at: number
  /** 记忆时间戳 = 最后更新时间（只有内容被改写才前进；整理复查打的是 last_verified_at）。 */
  updated_at: number
  /** #91：最后使用时间（自动注入/检索命中时刷新）。衰减按"多久没用过"而非
   *  "多久没被编辑"——从未被用（null/缺省）回退 updated_at。 */
  last_accessed_at?: number | null
  /** v0.34.0 主观层：泠晞对这条记忆的理解/判断。参与检索但权重低（stance ×1），
   *  它的作用是让"我怎么想"也能被搜到，而不是替代事实匹配。 */
  stance?: string | null
  /** v0.34.0 反向索引：3-5 条「什么样的提问该命中我」。写入时由模型自己拟，
   *  权重高于正文（×2）——它就是用查询侧的措辞写的，天然对齐。 */
  triggers?: string[]
  /** v0.34.0 受控命名空间标签（dsh:插件 / 游戏:拉格朗日 / 文档:签名）。×2 加权，
   *  让同域提问优先命中同域记忆，而不是被同词异义拉走。 */
  domain?: string | null
  /** v0.34.0 分词缓存键：id + updated_at。同一条记忆在多次检索间不变 → 命中缓存；
   *  改了记忆（updated_at 变）自然换键，不会读到旧 token。 */
  cacheKey?: string
}

// CJK 类：汉字（\p{Script=Han} 覆盖基本区+Ext A~I）+ 假名 + 日文词内符号（々 叠字 / ー
// 长音符——script=Common，但必须随 CJK run，"人々/タワー"才能整体成词）
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3005\u30fc]/u
// 字母/数字类：é ü ñ、西里尔、希腊、谚文、全角英数（NFKC 后）……一切语言的字母数字
const WORD = /[\p{L}\p{N}]/u

type CharClass = 'cjk' | 'word' | 'skip'

/** 单字符分类：CJK → bigram 路径；字母/数字 → 整词路径；其余（标点/符号/emoji）→ 丢弃。 */
function classify(cp: string): CharClass {
  if (CJK.test(cp)) return 'cjk'
  if (WORD.test(cp)) return 'word'
  return 'skip'
}

/** 切词（类别路由，v0.20.0，语言无关——promptLang 不再影响分词；唯一例外：en 语言包
 *  贡献的英语归一化（停用词+Porter）在产出后追加，见 normalizeEn）：
 * - CJK 类（汉字+假名）：连续段相邻 bigram——中文稳定零依赖，日文 n-gram 基线；
 *   run<2 单字不成词丢弃防噪音；汉字-假名交界不断 run，"行く/食べる"自然成词；
 * - 字母/数字类（\p{L}\p{N}）：连续段整词 + 小写化（café/привет/한국어/全角英数…）；
 * - 其余（标点/空白/符号/emoji）：跳过——信息量为零，不污染 IDF。
 * 文本先 NFKC 归一化（全角ＢＭ２５→bm25、半角片假名→全角）；Array.from 按 code point
 * 迭代，emoji/Ext B 汉字等 surrogate pair 不切半。其他语言的词形归一化/stemming 仍是
 * 语言包贡献者的扩展点（见 prompts/README.md）；打分本体（BM25/艾宾浩斯/余弦）语言无关。 */
export function tokenize(text: string): string[] {
  // 主语言码（'en-US' → 'en'）：只用于 en 归一化钩子，分词主干仍语言无关
  const lang = getPromptLang().toLowerCase().split(/[-_]/)[0]
  const cps = Array.from(text.normalize('NFKC'))
  const out: string[] = []
  let i = 0
  while (i < cps.length) {
    const cls = classify(cps[i])
    if (cls === 'skip') {
      i++
      continue
    }
    let j = i + 1
    while (j < cps.length && classify(cps[j]) === cls) j++
    const run = cps.slice(i, j)
    if (cls === 'cjk') {
      // 连续 CJK → 相邻 bigram（单字不成词，避免噪音）
      if (run.length >= 2) {
        for (let k = 0; k + 1 < run.length; k++) out.push(run[k] + run[k + 1])
      }
    } else {
      out.push(run.join('').toLowerCase())
    }
    i = j
  }
  return lang === 'en' ? normalizeEn(out) : out
}

// ── 英语归一化（en 分支） ────────────────────────────────────────────────────
//
// 检索命中要求 query 与记忆条目走同一套分词，所以归一化只做在 tokenize 里，
// 写入侧与检索侧天然一致（关键词原文照旧原样存库，只有匹配时才归一）。
//
// 两步，都是英语特有、中文不需要的：
// 1. 停用词过滤：英语功能词（the/of/is…）在每条记忆里都出现，BM25 的 idf 已经压得很低，
//    但命中链路的覆盖率分母（keywordHitScore 的 coverage）会被它们稀释，且撇号切分
//    （"user's" → user + s）会漏出 s/t/ll 这类碎片，一并在此丢弃。
// 2. Porter 词干还原：英语有屈折变化，caches/caching/cached 必须归到同一词干，
//    否则用户 prompt 写复数、记忆条目写单数就永远命中不了（中文无屈折，故 zh 分支不做）。
//    含数字的 token（2024 / v0 / sha256）跳过——词干规则只对纯字母词有意义。

/** 英语停用词（含撇号切分碎片 s/t/d/ll/ve/re/m）。功能词不承载检索意义。 */
const EN_STOPWORDS = new Set<string>([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
  'can', 'cannot', 'could', 'd', 'did', 'do', 'does', 'doing', 'don', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers',
  'herself', 'him', 'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself',
  'just', 'll', 'm', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'now',
  'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
  're', 's', 'same', 'she', 'should', 'so', 'some', 'such', 't', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too',
  'under', 'until', 'up', 've', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while',
  'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves',
])

/** 停用词丢弃 + 词干还原（纯字母词才还原；数字/混合 token 原样保留）。 */
function normalizeEn(tokens: string[]): string[] {
  const out: string[] = []
  for (const t of tokens) {
    if (EN_STOPWORDS.has(t)) continue
    out.push(/^[a-z]+$/.test(t) ? stemEn(t) : t)
  }
  return out
}

// ── #122 中文命中链路准入 ────────────────────────────────────────────────────
// 命中链路（keywordHitScore）与检索（memory_search/findSimilar）共用 tokenize——
// 过滤器只挂命中链路两侧，检索语义一字不动。中文 bigram 恒为 2 字符，#103 的
// length>=2 对中文恒真：任意两句 20 字以上的中文，两字交集是必然事件；raw>0 即入
// 候选 + 无最低分阈值 = 「必有命中」。#122 实测 91% 命中是字面碎片，命中链路需要
// 「宁缺毋滥」。命中链路专用过滤（两侧同滤）：
// 1. 纯数字 token（版本号/参数，不是话题）；
// 2. 中文高频功能词——对称 EN_STOPWORDS 的**最小保守集**：只收无歧义功能词，
//    领域流程词（如「拍板」「测试」）经 hitStopwords 配置扩展，不硬编码领域词。
const ZH_HIT_STOPWORDS = new Set<string>([
  '自己', '什么', '有点', '不是', '还是', '还有', '已经', '这个', '那个', '现在',
  '然后', '所以', '但是', '如果', '可以', '需要', '怎么', '继续', '时候', '地方',
  '没有', '就是', '只是', '只有', '关于', '因为', '应该', '可能', '一下', '一点',
  '直接', '开始', '最后', '接着', '其他', '其它', '当前', '以及', '并且', '或者',
  '两个', '我们', '你们', '他们', '她们', '它们',
])

/** #122 命中链路专用过滤器：长度 <2（#103）∪ 1-2 位纯数字（参数/数量词，不是话题；
 *  ≥3 位是端口/版本/型号等标识符，保留）∪ 中文功能词 ∪ 配置扩展。 */
function makeHitKeep(stopwords: ReadonlySet<string>): (ts: string[]) => string[] {
  return (ts: string[]): string[] =>
    ts.filter((t) => t.length >= 2 && !/^\d{1,2}$/.test(t) && !ZH_HIT_STOPWORDS.has(t) && !stopwords.has(t))
}

/**
 * 标识符关键词是否整词出现在用户消息里（#140 报告第 3 点，实测确认真实缺口）。
 * 含 ASCII 字母或数字的关键词（型号7 / X7 / dsh / 3081）自带边界，整词出现即强信号放行。
 * 边界要求：命中处左右都不能是字母数字——避免「ai」蹭到「said」、「X7」蹭到「X70」。
 * 不进这条通道的两类：
 * - 1-2 位纯数字（「7」会匹配一切，仍按 #122 拦下）；
 * - 纯 CJK 关键词（#126 已否决子串匹配：中文无词边界，「测试」会被「压力测试」蹭到）。
 * 背景：tokenize('型号7') = ['型号','7']，命中链路把「7」当纯数字滤掉、只剩「型号」，
 * 单关键词单 token 过不了「≥2 个关键词命中 / 任一命中 token≥3 字符」的门槛，于是
 * 「型号7」这种最自然的标识符写法反而永远命中不了。
 */
function identifierInQuery(keyword: string, query: string): boolean {
  const k = keyword.trim().toLowerCase()
  if (k.length < 2) return false
  if (!/[a-z0-9]/.test(k)) return false
  if (/^\d{1,2}$/.test(k)) return false
  const hay = query.toLowerCase()
  let from = 0
  while (from <= hay.length - k.length) {
    const i = hay.indexOf(k, from)
    if (i < 0) return false
    const before = i === 0 ? '' : hay[i - 1]
    const after = i + k.length >= hay.length ? '' : hay[i + k.length]
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true
    from = i + 1
  }
  return false
}

// Porter stemmer（Porter 1980 原始算法，零依赖移植）。词干只用于匹配，不入库、不展示，
// 所以"cach"这类非词形态无所谓——两侧同函数即可命中。
const PORTER_STEP2: Record<string, string> = {
  ational: 'ate', tional: 'tion', enci: 'ence', anci: 'ance', izer: 'ize', bli: 'ble',
  alli: 'al', entli: 'ent', eli: 'e', ousli: 'ous', ization: 'ize', ation: 'ate',
  ator: 'ate', alism: 'al', iveness: 'ive', fulness: 'ful', ousness: 'ous', aliti: 'al',
  iviti: 'ive', biliti: 'ble', logi: 'log',
}
const PORTER_STEP3: Record<string, string> = {
  icate: 'ic', ative: '', alize: 'al', iciti: 'ic', ical: 'ic', ful: '', ness: '',
}

const CONS = '[^aeiou]'
const VOW = '[aeiouy]'
const CONS_SEQ = `${CONS}[^aeiouy]*`
const VOW_SEQ = `${VOW}[aeiou]*`
const MGR0 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}`)
const MEQ1 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}(${VOW_SEQ})?$`)
const MGR1 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}${VOW_SEQ}${CONS_SEQ}`)
const HAS_VOWEL = new RegExp(`^(${CONS_SEQ})?${VOW}`)

/** Porter 词干还原（小写纯字母词；长度 ≤2 原样返回）。 */
export function stemEn(word: string): string {
  let w = word
  if (w.length <= 2) return w

  // Step 1a — 复数
  if (/(ss|i)es$/.test(w)) w = w.replace(/(ss|i)es$/, '$1')
  else if (/([^s])s$/.test(w)) w = w.replace(/([^s])s$/, '$1')

  // Step 1b — 过去式/进行时
  if (/eed$/.test(w)) {
    const stem = w.slice(0, -3)
    if (MGR0.test(stem)) w = w.slice(0, -1)
  } else if (/(ed|ing)$/.test(w)) {
    const stem = w.replace(/(ed|ing)$/, '')
    if (HAS_VOWEL.test(stem)) {
      w = stem
      if (/(at|bl|iz)$/.test(w)) w += 'e'
      else if (/([^aeiouylsz])\1$/.test(w)) w = w.slice(0, -1) // 双写辅音还原
      else if (new RegExp(`^${CONS_SEQ}${VOW}[^aeiouwxy]$`).test(w)) w += 'e' // *o 条件
    }
  }

  // Step 1c — y → i
  if (/y$/.test(w)) {
    const stem = w.slice(0, -1)
    if (HAS_VOWEL.test(stem)) w = `${stem}i`
  }

  // Step 2 / 3 — 派生后缀归并
  for (const [suffix, repl] of Object.entries(PORTER_STEP2)) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length)
      if (MGR0.test(stem)) w = stem + repl
      break
    }
  }
  for (const [suffix, repl] of Object.entries(PORTER_STEP3)) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length)
      if (MGR0.test(stem)) w = stem + repl
      break
    }
  }

  // Step 4 — 剥离剩余派生后缀（m>1）
  const step4 = /(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/
  if (step4.test(w)) {
    const stem = w.replace(step4, '')
    if (MGR1.test(stem)) w = stem
  } else if (/(s|t)(ion)$/.test(w)) {
    const stem = w.replace(/(s|t)(ion)$/, '$1')
    if (MGR1.test(stem)) w = stem
  }

  // Step 5 — 收尾 e / 双写 l
  if (/e$/.test(w)) {
    const stem = w.slice(0, -1)
    if (MGR1.test(stem) || (MEQ1.test(stem) && !new RegExp(`^${CONS_SEQ}${VOW}[^aeiouwxy]$`).test(stem))) w = stem
  }
  if (/ll$/.test(w) && MGR1.test(w)) w = w.slice(0, -1)

  return w
}

function docText(d: Doc): string {
  return [d.title ?? '', d.content, ...d.keywords].join(' ')
}

/**
 * v0.34.0 字段加权分词（检索链路专用）。
 *
 * 为什么不能简单 join：实测「升级」把游戏建筑拉进「升级插件」的查询、「签名」把
 * project_cards 的 API 签名拉进「字体签名」——纯字面 BM25 分不出"这个词是关键词
 * 还是正文里顺嘴带的"。字段权重让"写方精选过的词"（keywords/triggers/domain）
 * 在长度归一化后仍然占优势，正文退成背景。
 *
 * 权重：keywords ×3 > triggers ×2 = domain ×2 > content ×1 = title/stance ×1。
 */
function weightedTokens(d: Doc): string[] {
  const out: string[] = []
  const push = (times: number, text: string): void => {
    if (!text) return
    const toks = tokenize(text)
    for (let i = 0; i < times; i++) out.push(...toks)
  }
  push(3, (d.keywords ?? []).join(' '))
  push(2, (d.triggers ?? []).join(' '))
  push(2, d.domain ?? '')
  push(1, [d.title ?? '', d.stance ?? ''].join(' '))
  push(1, d.content)
  return out
}

/** 一条文档的分词结果 + 词频表。tf 一起缓存是 v0.34.0 性能的关键：
 *  每次查询重建 751 条文档的 tf Map（约 45 万次 Map.set）曾占掉单次检索 120ms 里的绝大部分，
 *  而 tokenize 本身只占小头（缓存 token 数组几乎不提速，实测 pass0 496ms / pass1 505ms）。 */
export interface DocEntry {
  toks: string[]
  tf: Map<string, number>
  len: number
  /** 命中链路专用：只含 title 的词，供 titleHit 判定（search 不填）。 */
  titleToks?: string[]
}

function makeEntry(toks: string[], titleToks?: string[]): DocEntry {
  const tf = new Map<string, number>()
  for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1)
  return { toks, tf, len: toks.length, ...(titleToks === undefined ? {} : { titleToks }) }
}

/** 按记忆版本（id+updated_at）缓存分词与词频，写入侧改记忆时键变化 → 自动失效。
 *  FIFO 半清而不是 LRU：这里命中率主要由"记忆条数稳定"决定，代价比维护链表低。 */
export class TokenCache {
  private map = new Map<string, DocEntry>()
  constructor(private readonly cap = 4000) {}
  get(key: string, build: () => DocEntry): DocEntry {
    const hit = this.map.get(key)
    if (hit !== undefined) return hit
    const entry = build()
    if (this.map.size >= this.cap) {
      // 半清：保留最近一半（Map 迭代序 = 插入序），避免每次到顶都全清导致缓存抖动
      const drop = Math.floor(this.cap / 2)
      let i = 0
      for (const k of this.map.keys()) {
        if (i++ >= drop) break
        this.map.delete(k)
      }
    }
    this.map.set(key, entry)
    return entry
  }
  get size(): number {
    return this.map.size
  }
}

const DOC_ENTRIES = new TokenCache(4000)
/** 命中链路另开一份缓存：它的分词面是 keywords/内容片段且额外过了 hitKeep 过滤，与 search 不同键。 */
const HIT_ENTRIES = new TokenCache(4000)

/** 艾宾浩斯复习间隔分桶（年龄天数 → 权重）。 */
export function recencyWeight(ageMs: number): number {
  const days = ageMs / 86_400_000
  if (days < 1) return 1.0
  if (days < 2) return 0.9
  if (days < 4) return 0.8
  if (days < 7) return 0.65
  if (days < 15) return 0.5
  if (days < 30) return 0.35
  if (days < 60) return 0.25
  if (days < 180) return 0.15
  return 0.08
}

/** #140（v0.34.0）：衰减里"使用时间"的权重（剩下 0.75 给内容时间）。
 *  #91 原口径只按"最后使用时间"算年龄——被搜到一次年龄就归零、权重回满 1.0，
 *  于是"被反复挖出来的错误记忆"能永远压住"写得更新、但没人搜的正确教训"（#140 报告人实证）。
 *  现在两段加权：内容年龄（这条信息多旧）占 75%，使用年龄（最近多常被用）占 25%。
 *  "被搜到"仍然有用（最多把权重往上抬 25%），但救不活一条老条目。
 *  从未被用过时 last_accessed_at 为空，两段同值 → 权重 = 纯内容年龄。 */
export const ACCESS_WEIGHT = 0.25

/** 衰减权重 = (1-ACCESS_WEIGHT)×内容年龄档 + ACCESS_WEIGHT×使用年龄档（见 ACCESS_WEIGHT）。 */
export function decayWeight(now: number, updatedAt: number, accessedAt: number | null | undefined): number {
  const wContent = recencyWeight(now - updatedAt)
  const wAccess = recencyWeight(now - (accessedAt ?? updatedAt))
  return (1 - ACCESS_WEIGHT) * wContent + ACCESS_WEIGHT * wAccess
}

export interface RankedHit {
  id: string
  level: string
  title: string | null
  content: string
  importance: number
  updated_at: number
  score: number
  /** 分项得分（#51，explain=true 时才有）：bm25=关键词原始分、importance=条目重要度、
   *  recencyWeight=艾宾浩斯权重（importance≥3 或分数贴近榜首时不衰减，恒 1）、
   *  score=最终分（bm25 × recencyWeight）。状态过滤（active/stale）是检索前的二值
   *  过滤、不进打分，工具层在 explain 里补 status 字段。 */
  explain?: { bm25: number; importance: number; recencyWeight: number; score: number }
}

export interface SearchOptions {
  k?: number
  /** 相对当前时间；null 表示不衰减（测试/手动检索不受影响）。 */
  now?: number | null
  /** 附带每条命中的分项得分（#51 可解释检索）：只加字段，不改排序。 */
  explain?: boolean
  /** #122：命中链路停用词扩展（内置中文功能词表拦不住的领域流程词，如「拍板」「测试」）。 */
  stopwords?: string[]
  /** v0.34.0 相关性门槛：没有门槛时 3.04 分与 54.71 分并列输出（实测），
   *  用户看到的就是「翻出不相干的」。见 applyGate。 */
  gate?: SearchGate
}

/** v0.34.0 相关性门槛。三个旋钮都是保守侧默认值：宁可少给两条，也别拿 38% 的无关条目
 *  去干扰模型判断。minKeep 是兜底——门槛再高也不能让检索突然变空。 */
export interface SearchGate {
  /** 绝对分下限（BM25 原始分口径，实测「插件」全库 LIKE 命中 33.6%，此值以下基本是噪音） */
  minScore?: number
  /** 相对分下限：只保留 ≥ 首名 × 该比例 的条目 */
  minRatio?: number
  /** 无论分数多低，至少保留前几条（保证「确实只有一两条相关」时仍有输出） */
  minKeep?: number
}

export const DEFAULT_GATE: Required<SearchGate> = { minScore: 6, minRatio: 0.45, minKeep: 3 }

/**
 * 按门槛裁剪已排序命中。返回被保留的数组（顺序不变，仍是分数降序）。
 * 抽成独立函数是为了让工具层能同时拿到「丢了几个」，在 note 里如实说明。
 */
export function applyGate(hits: RankedHit[], gate: SearchGate = {}): { kept: RankedHit[]; dropped: number } {
  const g = { ...DEFAULT_GATE, ...gate }
  if (hits.length === 0) return { kept: [], dropped: 0 }
  const top = hits[0].score
  const floor = Math.max(g.minScore, top * g.minRatio)
  const kept = hits.filter((h, i) => i < g.minKeep || h.score >= floor)
  return { kept, dropped: hits.length - kept.length }
}

/**
 * BM25 × 近期权重检索。docs 中 importance≥3 或原始分 ≥0.85×本轮最高分的
 * 条目豁免衰减。返回按最终分降序。
 */
export function search(query: string, docs: Doc[], opts: SearchOptions = {}): RankedHit[] {
  const k = opts.k ?? 5
  const now = opts.now === undefined ? Date.now() : opts.now
  const q = tokenize(query)
  if (q.length === 0 || docs.length === 0) return []

  const n = docs.length
  // v0.34.0：字段加权分词 + 按记忆版本缓存（cacheKey 缺省时退回 docText 全拼）
  const entries = docs.map((d) =>
    d.cacheKey !== undefined
      ? DOC_ENTRIES.get(d.cacheKey, () => makeEntry(weightedTokens(d)))
      : makeEntry(weightedTokens(d)),
  )
  const avgdl = entries.reduce((s, e) => s + e.len, 0) / n || 1

  // df 只对查询词数一遍：老写法把语料里每个词都数进 df（45 万次 Map 写入）才拿到几个查询词的 df。
  const qTerms = [...new Set(q)]
  const df = new Map<string, number>()
  for (const term of qTerms) {
    let c = 0
    for (const e of entries) if (e.tf.has(term)) c++
    df.set(term, c)
  }

  const k1 = 1.5
  const b = 0.75
  const raw: number[] = docs.map((_, di) => {
    let s = 0
    const len = entries[di].len
    for (const term of qTerms) {
      const f = entries[di].tf.get(term)
      if (!f) continue
      const idf = Math.log(1 + (n - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5))
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * len) / avgdl)))
    }
    return s
  })

  const maxRaw = Math.max(...raw)
  const hits: RankedHit[] = []
  for (let di = 0; di < docs.length; di++) {
    if (raw[di] <= 0) continue
    let w = 1
    if (now !== null && docs[di].importance < 3 && !(raw[di] >= 0.85 * maxRaw)) {
      // #91/#140：内容年龄为主、使用年龄为辅（见 decayWeight）——被搜到仍加分，
      // 但不再"命中即回满"，错误条目无法靠反复被挖出长期钉在头部。
      w = decayWeight(now, docs[di].updated_at, docs[di].last_accessed_at)
    }
    hits.push({
      id: docs[di].id,
      level: docs[di].level,
      title: docs[di].title,
      content: docs[di].content,
      importance: docs[di].importance,
      updated_at: docs[di].updated_at,
      score: raw[di] * w,
      ...(opts.explain === true
        ? { explain: { bm25: Math.round(raw[di] * 1000) / 1000, importance: docs[di].importance, recencyWeight: Math.round(w * 1000) / 1000, score: Math.round(raw[di] * w * 1000) / 1000 } }
        : {}),
    })
  }
  hits.sort((a, b) => b.score - a.score)
  // v0.34.0：先过门槛再截 k——顺序反了就成了「取前 k 再丢」，门槛等于没设。
  const gated = opts.gate === undefined ? hits : applyGate(hits, opts.gate).kept
  return gated.slice(0, k)
}

/**
 * 关键词命中打分（每消息命中链路专用）：
 *   score = 交集分 × 覆盖率 × 艾宾浩斯(内容 80% + 使用 20%) × importance 权重 × title 加成
 * - 匹配面 = 调用方准备的 docs.content（记忆 keywords 串，或旧条目回退的内容片段）+ title；
 *   query = 用户消息全文 bigram；
 * - 交集分 = Σ(命中的词条 × query 词频 × idf)——稀有词命中含金量高；
 * - 覆盖率 = 命中词条数 / 该记忆匹配面词条总数——防"一个词碰瓷上榜"；
 * - 艾宾浩斯衰减按「内容年龄 80% + 使用年龄 20%」加权（#140；使用年龄缺省回退内容年龄），
 *   importance≥3 或超级匹配（≥0.85×本轮最高交集分）豁免；
 * - importance 权重 = 1 + (importance-1)×0.25（3 星 ×1.5）；title 被命中 ×1.2。
 */
export function keywordHitScore(query: string, docs: Doc[], opts: SearchOptions = {}): RankedHit[] {
  const k = opts.k ?? 2
  const now = opts.now === undefined ? Date.now() : opts.now
  const hitKeep = makeHitKeep(new Set(opts.stopwords ?? []))
  // #126：关键词词项 token 集按文本缓存（同库关键词大量跨条目复用，防每候选逐关键词重切）
  const kwTokCache = new Map<string, string[]>()
  const kwTokensOf = (k: string): string[] => {
    let ts = kwTokCache.get(k)
    if (ts === undefined) {
      ts = hitKeep(tokenize(k))
      kwTokCache.set(k, ts)
    }
    return ts
  }
  // #103：过滤单字符 token（en 碎片）；#122：命中链路再滤纯数字 + 中文功能词
  //（两侧同滤：query 侧防字面碎片撞库，doc 侧防数字/功能词关键词占分母与假词项）。
  const q = hitKeep(tokenize(query))
  if (q.length === 0 || docs.length === 0) return []
  const qTf = new Map<string, number>()
  for (const t of q) qTf.set(t, (qTf.get(t) ?? 0) + 1)

  const n = docs.length
  // v0.34.0：分词面按记忆版本缓存（同样的 751 条文档、同样的词表，每条消息重算一次纯浪费）
  const buildHit = (d: Doc): DocEntry =>
    makeEntry(
      hitKeep(tokenize([d.content, d.title ?? ''].join(' '))),
      hitKeep(tokenize(d.title ?? '')),
    )
  const entries = docs.map((d) =>
    d.cacheKey !== undefined ? HIT_ENTRIES.get(d.cacheKey, () => buildHit(d)) : buildHit(d),
  )
  // df 只数查询词（老写法把语料全词表都塞进 df，是一条消息里最贵的一步）
  const df = new Map<string, number>()
  for (const t of qTf.keys()) {
    let c = 0
    for (const e of entries) if (e.tf.has(t)) c++
    df.set(t, c)
  }
  const idf = (t: string): number =>
    Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5))

  const raw: number[] = docs.map((_, di) => {
    let s = 0
    for (const [t, f] of qTf) {
      if (entries[di].tf.has(t)) s += idf(t) * f
    }
    return s
  })
  const maxRaw = Math.max(...raw)
  const out: RankedHit[] = []
  const qLen = q.length
  for (let di = 0; di < docs.length; di++) {
    if (raw[di] <= 0) continue
    // #126 规则 D（与上游、与 fork 首版 HEAD 一致）：有 keywords 的条目按「命中的不同关键词个数」计门槛，
    // 不数 token——中文 bigram 让一个三字词自带 2 个 token（看起来→看起+起来），数 token 等价于「撞上 1 个三字词」。
    // 本地工作区 12-11 的未提交改写把这里退回成 token 计数 + strongSingle（overlap<2 也放行），实测会让
    // 纯中文关键词被正文子串蹭中（上游 #140 回归用例「压力测试」失败），故恢复规则 D；本地字段加权分词/缓存优化保留。
    let overlap = 0
    let anyLong = false
    for (const t of qTf.keys()) if (entries[di].tf.has(t)) { overlap++; if (t.length >= 3) anyLong = true }
    const kws = docs[di].keywords ?? []
    let pass: boolean
    if (kws.length > 0) {
      let kwHit = 0
      let idKw = false
      for (const k of kws) {
        const ts = kwTokensOf(k)
        if (ts.length > 0 && ts.some((t) => qTf.has(t))) kwHit++
        // #140：标识符关键词（含 ASCII 字母/数字）整词出现在消息里 → 同「强信号」放行（型号7 / X7；纯数字「7」仍拦）。
        if (!idKw && identifierInQuery(k, query)) idKw = true
      }
      pass = kwHit >= 2 || anyLong || idKw
    } else {
      // 无关键词旧条目（匹配面=正文前 100 字）：#122 原 token 门槛不动（#126 确认对它们无增量收益）。
      pass = overlap >= 2 || anyLong
    }
    if (!pass) continue
    const len = entries[di].len
    const coverage = len > 0 ? overlap / Math.min(len, qLen) : 0
    let w = 1
    if (now !== null && docs[di].importance < 3 && !(raw[di] >= 0.85 * maxRaw)) {
      w = decayWeight(now, docs[di].updated_at, docs[di].last_accessed_at) // #140：内容 80% + 使用 20%
    }
    const impW = 1 + (docs[di].importance - 1) * 0.25
    const titleHit = (entries[di].titleToks ?? []).some((t) => qTf.has(t))
    out.push({
      id: docs[di].id,
      level: docs[di].level,
      title: docs[di].title,
      content: docs[di].content,
      importance: docs[di].importance,
      updated_at: docs[di].updated_at,
      score: raw[di] * coverage * w * impW * (titleHit ? 1.2 : 1),
    })
  }
  out.sort((a, b) => b.score - a.score)
  return out.slice(0, k)
}

// ── topic 偏离信号 & find_similar ─────────────────────────────────────────

function tfVector(toks: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1)
  return m
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (const v of a.values()) na += v * v
  for (const v of b.values()) nb += v * v
  if (na === 0 || nb === 0) return 0
  const [small, big] = a.size <= b.size ? [a, b] : [b, a]
  for (const [k, v] of small) {
    const w = big.get(k)
    if (w) dot += v * w
  }
  return dot / Math.sqrt(na * nb)
}

export interface SimilarHit {
  id: string
  level: string
  title: string | null
  content: string
  similarity: number
}

/**
 * find_similar：按条目 id 找内容相似的条目（bigram 词频向量余弦）。
 * 实时计算：全库 ~百条、每条几百字，<5ms——数据量小，不做预处理；
 * 等条目上千后再考虑"写入时增量更新向量缓存"（也是写入同步，不做定时任务，
 * 定时任务会有数据一致性窗口）。
 */
export function findSimilar(target: string, docs: Doc[], k = 5): SimilarHit[] {
  const targetVec = tfVector(tokenize(target))
  if (targetVec.size === 0) return []
  const scored: SimilarHit[] = []
  for (const d of docs) {
    const v = tfVector(tokenize(docText(d)))
    const s = cosine(targetVec, v)
    if (s <= 0) continue
    scored.push({
      id: d.id,
      level: d.level,
      title: d.title,
      content: d.content,
      similarity: Math.round(s * 1000) / 1000,
    })
  }
  scored.sort((a, b) => b.similarity - a.similarity)
  return scored.slice(0, k)
}

export interface DriftSignal {
  /** 最相关 topic（若有）。 */
  topTopic: Doc | null
  /** 与 topTopic 的余弦相似度。 */
  topScore: number
  /** 是否提示"疑似新话题"。 */
  suggestsNew: boolean
  /** 冷启动（topic 太少）时信号不可靠。 */
  coldStart: boolean
}

const DRIFT_THRESHOLD = 0.3

/** turn 文本 vs 各 active topic 质心。只提醒不拍板。 */
export function topicDrift(turnText: string, topics: Doc[]): DriftSignal {
  if (topics.length === 0) return { topTopic: null, topScore: 0, suggestsNew: false, coldStart: true }
  const coldStart = topics.length < 3
  const q = tfVector(tokenize(turnText))
  if (q.size === 0) return { topTopic: null, topScore: 0, suggestsNew: false, coldStart }
  let best: Doc | null = null
  let bestScore = 0
  for (const t of topics) {
    const v = tfVector(tokenize(docText(t)))
    const s = cosine(q, v)
    if (s > bestScore) {
      bestScore = s
      best = t
    }
  }
  return {
    topTopic: best,
    topScore: bestScore,
    suggestsNew: !coldStart && bestScore < DRIFT_THRESHOLD,
    coldStart,
  }
}
