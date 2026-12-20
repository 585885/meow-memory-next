/**
 * meow-memory-next v2 — 按窗口空闲整理（dream）。
 *
 * 用户拍板（2026-08-15 原始设计 + 2026-08-19 改版）：
 * - 每个 session 窗口由它自己的主 agent 整理：只发本窗口（source_session）建立的
 *   七层记忆（soul/user/project/fact/lesson/topic/rules），对着自己的完整对话上下文整理。
 * - 2026-08-19 改版（用户拍板）：① 不再按 project 逐轮——所有 project 混在同一轮，
 *   用【project：xxx】小标题分段，最后一段【project：无项目 - 全局信息，或缺少项目标签】；
 *   ② 分轮：第 1 轮=原子记忆（project/fact/lesson/rules/soul/user，不含 topic），
 *   第 2 轮=topic 记忆（空也发，回顾对话建新 topic）；2026-08-22 加第 3 轮=项目总结
 *   （本窗口涉及具体项目时追加：调 memory_project 复查并精简成新的项目长期记忆，
 *   被取代的旧条目归档）；轮数动态，消息显示"第 N/M 组"；③ 记忆范围=本窗口
 *   建立的 ∪ 本窗口提取过的（sessions/<id>.json 的 injected+searched）；④ 条目展示
 *   两个时间戳（最后更新/上次确认）；组内排序 project → level → 创建时间不变。
 * - T = dream 开始前窗口最后一轮正常对话时间（先记死）；收尾时把**本轮实际复查过的
 *   条目**的 last_verified_at 写成 T（"上次确认"=整理复查认为仍然正确），updated_at
 *   不再被 dream 碰（v0.34.0：它只随内容改写前进），windows 表 last_dream_time = 收尾时刻。
 * - 判定：窗口最后事件时间 > 24h 前 且 > 上次 dream 时间 → 需要 dream。
 * - 触发（用户拍板 2026-08-19）：窗口空闲 ≥ idleMinutes（默认 3 小时）即允许触发，
 *   替代原夜间窗口（00:00–07:00）；但当前时间处于峰时抑制时段（北京时间
 *   09:00–12:00、14:00–18:00，API 峰谷电价峰时，及各自开始前 15 分钟）时不触发，
 *   等峰时结束后的下一个检查周期自然触发。进行中的 dream 不打断，只挡新启动；
 *   手动 memory_dream 不受峰时抑制。
 * - 串行：同一时刻只有一个进行中的 dream 任务；旧窗口（进程重启后无 live agent）
 *   会尝试从 session persistence 恢复 agent 再照常 dream（2026-09-01 用户拍板：
 *   符合条件就自动触发，不需要人碰窗口；恢复失败只记日志降级，绝不新建会话）。
 *
 * 冲突处理：memory_search 返回 top-k 后按 updated_at 重排 + 顶部提示；
 * agent 据"记忆时间戳"判断新旧（工具层乐观锁留待迭代）。
 */

import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getDb, projectList, withTempDb, type Level, type MemoryRow } from './db.js'
import { decompressAllFrames } from './migrate-v0.js'
import { fillTemplate, keyedValue, resolveSlotText } from './prompt-loader.js'
import { readSeen, readWritten } from './inject.js'
import { workspaceOf } from './tools.js'
import { DEFAULT_RULES_REVIEW_DAYS } from './defaults.js'
import { dshHomeDir } from './home-dir.js'
import { PLUGIN_SOURCE } from './source.js'

// ── 执行体（steer，主窗口） ─────────────────────────────────────────────────
//
// dream 的组推进由主会话 turn-stopping 驱动：组消息 steer 进主会话（prompt、模型
// 回应、工具调用都落主 log，折叠 UI 负责视觉收纳）。独立 fork 子代理执行体已随
// v0.24 移除（猫猫拍板：反思/梦境永远在主窗口执行，不再提供独立执行选项）。
// 换模型需求由 agent/request waterfall 承接（index.ts：插件轮请求覆盖模型）。

/** dream 消息识别标记（turn-stopping 推进判定用）。 */
export const DREAM_MARKER = '[meow-memory-next-dream]'

/** 会话短 id：剥掉 "session-" 前缀再取前 8 位（日志/落库展示用，可辨识窗口）。 */
export function shortSessionId(sid: string): string {
  return (sid.startsWith('session-') ? sid.slice(8) : sid).slice(0, 8)
}

/** 同步文件日志：进程崩溃也不丢（崩溃点定位用）。 */
function dreamLog(ws: string, dir: string, msg: string): void {
  try {
    appendFileSync(join(ws, dir, 'dream-debug.log'), `[${new Date().toISOString()}] ${msg}\n`)
  } catch {
    /* 日志失败不阻塞 */
  }
}

// ── 分组与快照 ──────────────────────────────────────────────────────────────

const LEVEL_ORDER: Record<Level, number> = { project: 0, topic: 1, fact: 2, lesson: 3, rules: 4, soul: 5, user: 6 }

export interface DreamGroup {
  name: string // project 名；'' = 无项目标签
  rows: MemoryRow[]
}

/** 一轮 = 一种记忆类型（原子 / topic / 项目总结 / 技能沉淀）。 */
export interface DreamRound {
  kind: 'atomic' | 'topic' | 'project-summary' | 'evolve'
  groups: DreamGroup[]
  /** 仅 project-summary 轮：本窗口涉及的项目名清单（AI 逐个调 memory_project 复查）。 */
  projects?: string[]
  /** 仅 evolve 轮：待沉淀的技能候选（dream 启动时 listSkillCandidates('pending') 的前 20 条）。 */
  candidates?: SkillCandidateLite[]
  /** 仅 evolve 轮：本窗口 lesson 的摘要素材（正文已截断——整份轮次计划要落 dream_meta）。 */
  lessons?: LessonHint[]
  /** 仅 evolve 轮：写入根目录与本轮上限。随计划快照一起冻结：dream 进行中改配置
   *  不该让「提示词里的路径」和「收尾核对的路径」漂移。 */
  target?: { skillsDir: string; maxPerRound: number }
}

/** 技能候选的最小视图（db.listSkillCandidates 的投影；只留提示词用得上的字段）。 */
export interface SkillCandidateLite {
  id: string
  name: string
  summary: string
  created_at: number
}

/** 进化轮素材：lesson 的短视图。正文必须截断——plan 快照超 20KB 会被 pruneMeta 删掉，
 *  届时 advanceDream 只能重算轮次，那一轮候选就不再是模型看过的那些了。 */
export interface LessonHint {
  id: string
  content: string
  keywords: string[]
}

/** 进化轮配置（config.evolve）。zod schema 在 index.ts，本文件只做容错读：
 *  字段缺失/类型不对一律回落默认，绝不让一次配置错误挡住整个 dream。 */
export interface DreamEvolveConfig {
  enabled: boolean
  maxPerRound: number
  skillsDir: string
}

/** 单次 dream 的进化轮最多写几个 skill（默认 2）。上限 5 是防手滑一次糊满 skills/。 */
export const DEFAULT_EVOLVE_MAX_PER_ROUND = 2
/** 每轮最多看多少个候选：太多会把提示词撑爆，太少候选池会饿死。 */
export const EVOLVE_CANDIDATE_LIMIT = 20
/** 进化轮最多带多少条 lesson 素材（快照体积约束）。 */
const EVOLVE_LESSON_LIMIT = 12
/** 单条 lesson 在素材里的正文上限（字符）；完整内容模型可 memory_read 补。 */
const EVOLVE_LESSON_CHARS = 400

/** config.evolve 的容错解析（默认值的唯一来源）。 */
export function resolveEvolveConfig(raw?: unknown): DreamEvolveConfig {
  const o = (raw !== null && typeof raw === 'object' ? raw : {}) as { enabled?: unknown; maxPerRound?: unknown; skillsDir?: unknown }
  const enabled = typeof o.enabled === 'boolean' ? o.enabled : true
  const rawMax = typeof o.maxPerRound === 'number' && Number.isFinite(o.maxPerRound) ? Math.floor(o.maxPerRound) : DEFAULT_EVOLVE_MAX_PER_ROUND
  const maxPerRound = Math.min(5, Math.max(1, rawMax))
  // 技能根跟着 DSH home 走（$DSH_HOME 或 ~/.dsh）：DSH 只从 skills/ 下加载技能，
  // 写进 meow-memory-next 自己的 homeDir(~/.meow-memory-next) 等于写了个没人认的孤儿文件。
  const dir = typeof o.skillsDir === 'string' && o.skillsDir.trim().length > 0 ? o.skillsDir.trim() : join(dshHomeDir(), 'skills')
  return { enabled, maxPerRound, skillsDir: dir }
}

/** 候选名 → 目录名。保留中文（文件系统合法、skill name 也认），只清掉路径分隔符、
 *  Windows 非法字符与空白。空结果回落定名——绝不能算出空串，那会把 SKILL.md 写到 skills/ 根上。 */
export function skillSlug(name: string): string {
  const s = name.trim().toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
  return s.length > 0 ? s.slice(0, 64) : 'untitled-skill'
}

/** db 侧技能候选方法的结构化视图：db.ts 由另一位工程师实现，本文件不 import 其内部类型；
 *  方法缺失（老 build / 升级瞬间）时各调用点 try/catch 降级，dream 其余轮不受影响。 */
interface SkillCandidateStore {
  listSkillCandidates(status?: string, limit?: number): Array<{ id: string; name: string; summary: string; source_memory: string | null; session_id: string | null; status: string; created_at: number; decided_at: number | null }>
  setSkillCandidateStatus(id: string, status: 'pending' | 'written' | 'rejected'): boolean
}

function skillStore(db: ReturnType<typeof getDb>): SkillCandidateStore {
  return db as unknown as SkillCandidateStore
}

/** 待沉淀候选（读失败=当作没有：进化轮是增量功能，缺它不能拖累前三轮）。 */
function listPendingCandidates(db: ReturnType<typeof getDb>): SkillCandidateLite[] {
  try {
    return skillStore(db)
      .listSkillCandidates('pending', EVOLVE_CANDIDATE_LIMIT)
      .slice(0, EVOLVE_CANDIDATE_LIMIT)
      .map((c) => ({ id: String(c.id), name: String(c.name ?? ''), summary: String(c.summary ?? ''), created_at: c.created_at }))
      .filter((c) => c.id.length > 0 && c.name.length > 0)
  } catch {
    return []
  }
}

/** 进化轮素材：本窗口的 lesson（原子轮清单已按窗口范围筛过，这里只做投影 + 截断）。 */
function lessonsInScope(atomic: MemoryRow[]): LessonHint[] {
  return atomic
    .filter((r) => r.level === 'lesson')
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, EVOLVE_LESSON_LIMIT)
    .map((r) => ({
      id: r.id,
      content: r.content.replace(/\s+/g, ' ').trim().slice(0, EVOLVE_LESSON_CHARS),
      keywords: (r.keywords ?? []).filter((k): k is string => typeof k === 'string' && k.length > 0),
    }))
}

/** 绝对时间戳（UTC 分钟级，与封存时间戳一致）。
 *  #135：只收 number。库里一旦混进非数字时间戳（旧 dream_at 合并 / 外部导入），
 *  new Date(文本).toISOString() 抛 RangeError 会把整个 dream start 带崩并泄漏租约——
 *  这里一律降级为占位符「—」：宁可提示里少一行时间，也不让链路抛。 */
function formatTime(t: unknown): string {
  if (typeof t !== 'number' || !Number.isFinite(t)) return '—'
  const d = new Date(t)
  return Number.isNaN(d.getTime()) ? '—' : d.toISOString().slice(0, 16).replace('T', ' ')
}

/** 按 project 分组（组内 project→level→创建时间；"全局"/未标记归无项目段放最后；多值（逗号分隔）归第一个项目段）。 */
function groupByProject(rows: MemoryRow[]): DreamGroup[] {
  const byProject = new Map<string, MemoryRow[]>()
  for (const r of rows) {
    const list = projectList(r.project)
    const key = list.length > 0 ? list[0] : ''
    if (!byProject.has(key)) byProject.set(key, [])
    byProject.get(key)!.push(r)
  }
  for (const list of byProject.values()) {
    list.sort((a, b) => {
      const l = LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]
      if (l !== 0) return l
      return a.created_at - b.created_at
    })
  }
  return [...byProject.entries()]
    .sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[0].localeCompare(b[0])))
    .map(([name, rows]) => ({ name, rows }))
}

/** dream 记忆范围（用户拍板 2026-08-19，v0.17.0 扩展）：本窗口建立的 ∪ 本窗口
 *  提取过的（sessions/<id>.json：注入 injected + 检索 searched + 查阅 accessed）。
 *  分轮：第 1 轮=原子记忆（project/fact/lesson/rules/soul/user，不含 topic），空则跳过；
 *  第 2 轮=topic 记忆**默认触发**（用户拍板 2026-08-19：空也发——AI 回顾对话历史，
 *  可能有新 topic 要创建）；第 3 轮=项目总结（用户拍板 2026-08-22，本窗口涉及具体项目
 *  时追加——调 memory_project 复查并精简成新的项目长期记忆，被取代的旧条目归档）。
 *  rules 防 churn（测评 2026-08-25）：**内容**超过 rulesReviewDays 天没改过的稳定
 *  准则不进第 1 轮清单（0=不过滤）——每轮重审是低价值劳动且易诱发无意义 update；
 *  全局高 importance rules 每会话首轮都在注入，真矛盾会被当场 update、updated_at
 *  刷新后自动回到审查队列。
 *  v0.34.0 起用 updated_at（只随内容改写前进）判"稳定"是对的；刻意**不用**
 *  last_verified_at——dream 自己每轮都在刷它，拿它当判据等于永远不触发，churn 防线失效。 */
export function collectDreamRounds(
  db: ReturnType<typeof getDb>,
  sessionId: string,
  workspace: string,
  dir = '.meow-memory-next',
  rulesReviewDays: number = DEFAULT_RULES_REVIEW_DAYS,
  evolve?: unknown,
): DreamRound[] {
  // 清单范围 = 本窗口建立（source_session）∪ 注入/检索/查阅（seen）∪ 写过（written，
  // v0.23.0——经 memory_project 全景看到条目后 update 它，不落任何旧痕迹（全景刻意不标记），
  // written 补上这个漏记口子：凡本窗口写工具落库过的条目必进复查清单）。
  const seen = new Set([...readSeen(workspace, sessionId, dir), ...readWritten(workspace, sessionId, dir)])
  const atomic: MemoryRow[] = []
  const topic: MemoryRow[] = []
  for (const level of ['project', 'fact', 'lesson', 'rules', 'soul', 'user'] as const) {
    for (const r of db.list(level)) {
      if (!(r.source_session === sessionId || seen.has(r.id))) continue
      if (level === 'rules' && rulesReviewDays > 0 && Date.now() - r.updated_at > rulesReviewDays * 86_400_000) continue
      atomic.push(r)
    }
  }
  for (const r of db.list('topic')) {
    if (r.source_session === sessionId || seen.has(r.id)) topic.push(r)
  }
  const rounds: DreamRound[] = []
  if (atomic.length > 0) rounds.push({ kind: 'atomic', groups: groupByProject(atomic) })
  rounds.push({ kind: 'topic', groups: groupByProject(topic) }) // topic 轮默认触发（空轮也让 AI 回顾建新 topic）
  // 第 3 轮=项目总结：项目集合=候选条目 project 并集（projectList 自动排除 全局/未标记；
  // db.list 不筛状态，前序轮归档不会让轮数中途变化）。没碰过任何项目就不发这一轮。
  const projects = new Set<string>()
  for (const r of [...atomic, ...topic]) for (const p of projectList(r.project)) projects.add(p)
  if (projects.size > 0) rounds.push({ kind: 'project-summary', groups: [], projects: [...projects].sort() })
  // 第 4 轮=技能沉淀（0.34.0）：把反思攒下的 pending 候选真的写成 skill 文件。
  // 没有候选就不发这一轮——进化轮的全部产出都以「候选 id + 落盘路径」为载体，
  // 空轮只能空转烧一轮 token（topic 轮敢空发是因为它还能总结对话史，这里没素材）。
  const evo = resolveEvolveConfig(evolve)
  if (evo.enabled) {
    const candidates = listPendingCandidates(db)
    if (candidates.length > 0) {
      rounds.push({
        kind: 'evolve',
        groups: [],
        candidates,
        lessons: lessonsInScope(atomic),
        target: { skillsDir: evo.skillsDir, maxPerRound: evo.maxPerRound },
      })
    }
  }
  return rounds
}

/** 单条目展示行（原文视图）：元数据头 + 完整 id + 两个时间戳 + 关键词行。
 *  「最后更新」=内容最后一次被改写；「上次确认」=上一次整理复查认为仍然正确。
 *  文案由调用方传入（labels.md：dream.row.*）。 */
function formatRow(r: MemoryRow, kwLabel: string, noneLabel: string, lbl: (key: string, params?: Record<string, string>) => string): string {
  const head = r.content.replace(/\s+/g, ' ').trim()
  const meta = [r.level]
  if (r.level === 'project' && r.subcategory) meta.push(r.subcategory)
  if (r.title) meta.push(`《${r.title}》`)
  if (r.status !== 'active') meta.push(r.status)
  const times = [r.id, lbl('dream.row.updated', { time: formatTime(r.updated_at) })]
  if (r.last_verified_at) times.push(lbl('dream.row.verified', { time: formatTime(r.last_verified_at) }))
  meta.push(times.join(' '))
  // 关键词行：AI 要核查/重写关键词（判断 6），必须先把现有关键词给它看。
  const kw = (r.keywords ?? []).filter((k) => typeof k === 'string' && k.length > 0)
  const kwLine = kw.length > 0 ? kw.join(', ') : noneLabel
  return `- [${meta.join(' ')}] ${head}\n  ${kwLabel} ${kwLine}`
}

/** 第 2 轮（topic）与第 1/3 轮的指导文案已外置（v0.19.0）：prompts/zh/dream-topic.md /
 *  dream-atomic.md / dream-project-summary.md，改文件下一次 dream 即生效。 */

/** 构造一轮 dream 指令消息（各轮共用头部：封存时间戳 + 时间戳规则）。 */
export function buildDreamMessage(
  db: ReturnType<typeof getDb>,
  sessionId: string,
  T: number,
  rounds: DreamRound[],
  idx: number,
): ReturnType<typeof createUserMessage> {
  const round = rounds[idx]
  const lbl = (key: string, params?: Record<string, string>): string => fillTemplate(keyedValue('labels', key), params)
  // #95：组标记。AI 的本组终稿回复第一行必须原样携带它——客户端展开折叠条时按
  // 标记切段，三组产出同条可见（此前第 2/3 组走 steering 不渲染，产出埋没在
  // 过渡话里）。标签用 dream.round.* 本地化名，与 dream-header 的 N/M 同源。
  const groupMarker = `[meow-dream-group ${idx + 1}/${rounds.length} ${lbl(`dream.round.${round.kind}`)}]`
  const lines: string[] = [
    `${DREAM_MARKER} ${lbl('dream.title')}`,
    '',
    ...resolveSlotText('dream-header', {
      timestamp: formatTime(T),
      idx: String(idx + 1),
      total: String(rounds.length),
      roundKind: lbl(`dream.round.${round.kind}`),
    }).split('\n'),
    '',
  ]
  if (round.kind === 'project-summary') {
    // 项目总结轮：不带条目列表——AI 自己逐个调 memory_project 看当前项目描述（用户拍板 2026-08-22）。
    lines.push(...resolveSlotText('dream-project-summary', { projects: (round.projects ?? []).join('、'), groupMarker }).split('\n'))
  } else if (round.kind === 'evolve') {
    // 进化轮：候选 + 本窗口 lesson + 确切落盘路径。路径必须由代码算好写进提示词——
    // 收尾是按「这条候选的 SKILL.md 是否存在」反判 written/rejected 的，两边只要有一处
    // 算法不同（模型自己拼 slug），就会把写成功的判成没写。skillSlug 是唯一实现。
    const target = round.target ?? { skillsDir: join(dshHomeDir(), 'skills'), maxPerRound: DEFAULT_EVOLVE_MAX_PER_ROUND }
    const kwLabel = lbl('dream.row.keywordsLabel')
    const noneLabel = lbl('dream.row.none')
    const candidates = (round.candidates ?? []).length === 0
      ? `\n${noneLabel}`
      : (round.candidates ?? [])
        .map((c) => `- [id=${c.id}] 《${c.name}》 ${formatTime(c.created_at)}\n  ${c.summary.replace(/\s+/g, ' ').trim()}\n  path: ${join(target.skillsDir, skillSlug(c.name), 'SKILL.md')}`)
        .join('\n')
    const lessons = (round.lessons ?? []).length === 0
      ? lbl('dream.evolve.noLessons')
      : (round.lessons ?? [])
        .map((l) => `- [${l.id}] ${l.content}\n  ${kwLabel} ${l.keywords.length > 0 ? l.keywords.join(', ') : noneLabel}`)
        .join('\n')
    lines.push(...resolveSlotText('dream-evolve', {
      candidates,
      lessons,
      skillsDir: target.skillsDir,
      max: String(target.maxPerRound),
      groupMarker,
    }).split('\n'))
  } else {
    const kwLabel = lbl('dream.row.keywordsLabel')
    const noneLabel = lbl('dream.row.none')
    const groupsText = round.groups
      .map((g) => {
        const name = g.name === '' ? lbl('dream.groupUnlabeled') : g.name
        return `${lbl('dream.groupHeader', { name })}\n${g.rows.map((r) => formatRow(r, kwLabel, noneLabel, lbl)).join('\n')}`
      })
      .join('\n\n')
    // 列表块：有组 = 空行+组文本（组间空行）；空轮（topic 默认触发）= 换行+提示（对应指导 2）。
    const listBlock = round.groups.length === 0 ? `\n${lbl('dream.topic.empty')}` : `\n\n${groupsText}`
    lines.push(...resolveSlotText(round.kind === 'topic' ? 'dream-topic' : 'dream-atomic', { list: listBlock, groupMarker }).split('\n'))
  }
  return createUserMessage({ content: [{ type: 'text', text: lines.join('\n') }], source: PLUGIN_SOURCE })
}

// ── dream 任务状态（串行：同一时刻一个） ───────────────────────────────────

/** dream 租约：进行中任务的权威状态（落库，替换旧的模块级 currentDream + dream_pending 布尔）。
 *  owner/progress_at 组合成「租约」——progress_at 超时 = 主人已死，可补收尾；
 *  group_idx / T 落库后，推进/收尾不再依赖任何模块内存，跨实例、热重载、中止都安全。 */
interface DreamLease {
  owner: string
  started_at: number
  progress_at: number
  group_idx: number
  T: number
}

/** 租约超时：心跳按「组」刷新，LEASE 必须 > 单组最长处理时间。
 *  #139：index.ts 的空闲库回收也按它判断「库里是否有活跃 dream」，故导出。 */
export const DREAM_LEASE_MS = 30 * 60_000

/** dream 连续失败上限（issue #36）：失败（turn error / 零进展中断）只释放重试，
 *  连续达上限才封存止损并 warn——既不让一次故障静默吞掉整窗记忆（旧 bug），
 *  也不让持续性故障变成无限重试烧 token。计数落 dream_meta（跨实例/重启共享），
 *  整理范围 T 变化自动重计，dream 收尾（finishDream）清零。 */
export const DREAM_MAX_ATTEMPTS = 3

const liveAgents = new Map<string, unknown>() // sessionId -> 顶层 agent（live 引用）

/** 按 session id 取 live agent（#118：session/event 的 turn/end error 分支要用它还原
 *  主模型——该监听器只拿得到 sid，拿不到 agent 对象）。 */
export function getLiveAgent(sessionId: string): unknown {
  return liveAgents.get(sessionId)
}
export function registerLiveAgent(agent: { session?: { header?: { id?: string; parentSession?: unknown } } }): void {
  const id = agent.session?.header?.id
  if (typeof id === 'string' && id.length > 0) liveAgents.set(id, agent)
}

/** 生成本次 dream 的 owner token（pid + 随机后缀，仅诊断用；推进/收尾不校验 owner）。 */
function newDreamOwner(): string {
  return `${process.pid}:${Math.random().toString(36).slice(2, 10)}`
}

/** 自动 dream 重复触发冷却期：dream 收尾后 6h 内，即使 last_event_time 被意外事件
 *  刷新（打点/压缩重注入/未来未知 bug），也绝不重复自动 dream。2026-09-05 猫猫拍板
 *  （原话大意：dream 轮之后标记失败、后面重复 dream 是最大烧钱风险，50 元 token 血训）
 *  ——他的方案是"检查会话最后一轮是否 memory 插件触发"，等价防御用 db 现成字段
 *  （last_dream_time）实现，免读会话文件。代价：用户真实活动后的自动 dream 最多
 *  推迟到收尾+6h（保守取舍）。手动触发不经此判定；error 重试不受影响
 *  （releaseDream 不写 last_dream_time）。 */
export const DREAM_RETRIGGER_COOLDOWN_MS = 6 * 3600_000

/** 扫描判定：窗口需要 dream 吗？ */
export function windowNeedsDream(w: { last_event_time: number; last_dream_time: number | null }, now = Date.now()): boolean {
  if (now - w.last_event_time > 24 * 3600_000) return false // 超过 24h 的旧窗口不碰
  const lastDream = w.last_dream_time ?? 0
  if (lastDream >= w.last_event_time) return false // 已 dream 过（收尾后无新活动）
  if (lastDream > 0 && now - lastDream < DREAM_RETRIGGER_COOLDOWN_MS) return false // 冷却期内不重复
  return true
}

/** dream 状态信号回调：'dreaming' = dream 开始（租约抢占成功），'dreamed' = 整理完成/收尾，
 *  'active' = 失败释放/重试间隙（去月亮；SSE 广播本就支持，issue #36 起恢复路径也会发）。 */
export type DreamStateCallback = (sessionId: string, state: 'dreaming' | 'dreamed' | 'active') => void

/**
 * 启动一个窗口的 dream（第 0 组）。agent 必须是该窗口的 live 顶层 agent。
 * 返回 false 表示无法启动（已有任务在跑 / 别处（含其他进程）正在 dream / 无记忆可整理）。
 * 防重复：DB 原子抢占 dream 租约（跨进程/重启一致）——抢占失败即不 start；
 * 抢占成功后即使本进程崩溃/被重载，下个检查周期也会按过期租约补收尾而不是重复 start。
 * 执行体：steer 主会话（组消息落主 log，turn-stopping 驱动推进）。
 */
/**
 * steer 兜底（2026-09-10）。dsh 0.1.5 起 agent 的 inbox 从内存对象（0.1.1 的
 * Inbox 在 agent 构造函数里构造，永不抛）改成 session projection：读不到
 * state 时 ReactLoopInbox.current() **直接抛错**（"cannot read inbox state:
 * its projection registration is not active"）。对进程内挂着、但投影未激活的
 * 会话（实测=headless/未被 GUI 进入的窗口）steer 就会抛；而 dream 的调用点跑在
 * setInterval 定时器里，未捕获异常即**整个 dsh 进程退出**——插件绝不能把宿主带崩。
 * 语义：steer 失败 = 这一组没送达，返回 false 交给调用方按"未启动"降级。
 * 该兜底对旧版本零影响（旧版永不抛，行为逐字节不变），因此不需要按版本号分支。
 */
function safeSteer(agent: unknown, msg: unknown, workspace: string, dir: string, tag: string): boolean {
  const steer = (agent as { steer?: (m: unknown) => void } | undefined)?.steer
  if (typeof steer !== 'function') return false
  try {
    steer.call(agent, msg)
    return true
  } catch (error: unknown) {
    const text = error instanceof Error ? error.message : String(error)
    dreamLog(workspace, dir, `${tag} steer-failed err=${text}`)
    console.warn(`[meow-memory-next] ${tag}: agent.steer failed, dream skipped (${text})`)
    return false
  }
}

/**
 * 把 memory 任务消息送入「独立新轮」（2026-09-10 用户拍板）。
 *
 * 根因：steer() = inbox "next-step"——在 turn-stopping 里 steer 会让 turn 不结束
 * （agent-loop 的 turn 循环只在 nextStep 为空时收尾），memory 任务变成正常轮的
 * 延续 step。0.1.5 的 turn-process 折叠以「turn 最终答案」为界，memory 一延续，
 * AI 真正的工作汇报就被降级成中间步骤折叠进过程视图，且 memory 的行被过程视图
 * 收编、插件横条无从挂载。
 * followup() = inbox "next-turn"：turn 正常收尾（AI 汇报 = 本 turn 最终答案，
 * 保持展开可见），memory 以全新 turn 落盘。
 * 使用范围：reflect（单轮任务）与 dream 的第 0 组。dream 的后续组走 steer 连在
 * dream 自己的 turn 里（多组不分轮，一个 dream 任务一个 turn 一根横条）。
 * 兼容：followup 0.1.2 起即存在（agent.d.ts 三方法同款）；能力探测，缺失时回退
 * steer——旧宿主行为逐字节不变（继续走共享轮 + 旧折叠形状）。
 */
/** #110 复测问题 1：宿主 0.2.2 在 pre-step waterfall 之前就 current() 定死本步路由，
 *  pre-step 里 select() 只对下一步生效——首步永远跑主模型。修法：把 select 提前到
 *  **turn 入口**（sendMemoryTurn 入队成功后立刻调），第 1 步的 current() 即读到
 *  delegate。钩子由 index.ts 的 delegate 块注入（spec/effort 在那里）；dream.ts
 *  保持 spec 无关。测试接点：setMemoryTurnEnqueuedHookForTest。 */
type MemoryTurnEnqueuedHook = (agent: unknown) => void
let memoryTurnEnqueuedHook: MemoryTurnEnqueuedHook | undefined
export function setMemoryTurnEnqueuedHook(fn: MemoryTurnEnqueuedHook | undefined): void {
  memoryTurnEnqueuedHook = fn
}
/** 测试接点（与 setDreamStatesForTest 同款惯例）。 */
export const setMemoryTurnEnqueuedHookForTest = setMemoryTurnEnqueuedHook

export function sendMemoryTurn(agent: unknown, msg: unknown, workspace: string, dir: string, tag: string): boolean {
  const followup = (agent as { followup?: (m: unknown) => void } | undefined)?.followup
  if (typeof followup !== 'function') return safeSteer(agent, msg, workspace, dir, tag)
  try {
    followup.call(agent, msg)
    memoryTurnEnqueuedHook?.(agent) // #110：turn 入口 select，首步即 delegate
    return true
  } catch (error: unknown) {
    const text = error instanceof Error ? error.message : String(error)
    dreamLog(workspace, dir, `${tag} followup-failed err=${text}`)
    console.warn(`[meow-memory-next] ${tag}: agent.followup failed, memory task skipped (${text})`)
    return false
  }
}

// ── dream 租约轮内心跳（2026-09-10）────────────────────────────────────────
// 心跳原本只在轮边界刷（advanceDreamLease 的 CAS 推进），LEASE=30min 必须 > 单组
// 最长处理时间；单组一旦超 30min（LLM 停顿/重试），扫描线程按过期租约判死收尾 →
// 剩余组永不 steered，但 UI 已广播 dreamed，且新租约可被立刻抢占并发双跑。
// 修法：dream 进行中每 60s touch 一次租约（只刷 progress_at，不动 group_idx）。
// 自愈：touchDreamLease 只 touch 活跃租约，收尾/释放/中止后 changes=0 自动停表；
// 进程死亡心跳随之消失，租约照常 30min 过期被 recoverInterruptedDream 接管——
// 死亡判定语义完全不变。HEARTBEAT_MAX_MS 封顶：极端挂死的组最多续 6h，之后放过期。
const DREAM_HEARTBEAT_MS = 60_000
const HEARTBEAT_MAX_MS = 6 * 3600_000
const dreamHeartbeats = new Map<string, { timer: ReturnType<typeof setInterval>; startedAt: number }>()

function armDreamHeartbeat(sessionId: string, workspace: string, dir: string): void {
  if (dreamHeartbeats.has(sessionId)) return // 一次 dream 只挂一个心跳（advanceDream 重入幂等）
  const startedAt = Date.now()
  const timer = setInterval(() => {
    const hb = dreamHeartbeats.get(sessionId)
    if (hb === undefined) return
    try {
      if (Date.now() - hb.startedAt > HEARTBEAT_MAX_MS || !getDb(workspace, dir).touchDreamLease(sessionId)) {
        stopDreamHeartbeat(sessionId) // 到封顶 或 租约已不在（收尾/释放/被别实例接管）→ 停表
      }
    } catch {
      stopDreamHeartbeat(sessionId) // 库已关（热重载 dispose）/瞬时锁错误：心跳退役，绝不带崩宿主
    }
  }, DREAM_HEARTBEAT_MS)
  // #60：心跳只为续租，不拖住宿主进程生命周期——未 unref 的定时器会让桌面端
  // graceful teardown 失败、进程退不出去。
  if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
  dreamHeartbeats.set(sessionId, { timer, startedAt })
}

function stopDreamHeartbeat(sessionId: string): void {
  const hb = dreamHeartbeats.get(sessionId)
  if (hb === undefined) return
  dreamHeartbeats.delete(sessionId)
  clearInterval(hb.timer)
}

/** 停掉全部心跳（插件 dispose 调用；热重载不残留定时器）。 */
export function disposeDreamHeartbeats(): void {
  for (const sid of [...dreamHeartbeats.keys()]) stopDreamHeartbeat(sid)
}

export function startWindowDream(ctx: Context, agent: { session?: { header?: { id?: string } } }, workspace: string, dir = '.meow-memory-next', onDreamState?: DreamStateCallback, rulesReviewDays: number = DEFAULT_RULES_REVIEW_DAYS, evolve?: unknown): boolean {
  const sessionId = agent.session?.header?.id
  if (!sessionId) return false
  const db = getDb(workspace, dir)
  const rounds = collectDreamRounds(db, sessionId, workspace, dir, rulesReviewDays, evolve)
  if (rounds.length === 0) {
    // 无本窗口记忆（建立的 ∪ 提取过的都无）：也推进 last_dream_time（= 本窗口无可整理），避免 need=true 恒成立、每轮空扫到 24h
    db.finishDream(sessionId, Date.now())
    dreamLog(workspace, dir, `dream skip-empty sid=${shortSessionId(sessionId)}`)
    onDreamState?.(sessionId, 'dreamed')
    return false
  }
  const win = db.getWindow(sessionId)
  // claimDream 的 INSERT OR IGNORE 会给新窗口行造出 last_event_time=0 哨兵，这里兜底 0
  const T = win && win.last_event_time > 0 ? win.last_event_time : Date.now()
  if (!db.claimDream(sessionId, newDreamOwner(), T, DREAM_LEASE_MS)) return false // 别处活跃租约未过期
  // #135：claim 之后到投递成功之间，每一步都可能抛——脏时间戳让 buildDreamMessage 抛
  // RangeError、库瞬时锁错、宿主 agent API 抛。此前异常直接冒出去，releaseDream 永远
  // 不执行 → 租约留在库里，此后所有 /dream 都回「已有任务在进行中」，重启也不解。
  // 现在整段兜住：异常一律释放租约，让下个周期干净重来。
  try {
    // 轮次计划快照（#69）：group_idx 是纯位置下标，advance 每轮重算 collectDreamRounds
    // 会让「整理中新建的记忆」改变 rounds 长度/顺序——索引漂移 = 重复 topic、跳过 atomic。
    // 快照后每条目标条目恰好被访问一次；整理中新建的记忆留给下一次 dream。
    db.setDreamMeta(`dreamplan:${sessionId}`, JSON.stringify(rounds))
    onDreamState?.(sessionId, 'dreaming')
    const msg = buildDreamMessage(db, sessionId, T, rounds, 0)
    if (!sendMemoryTurn(agent, msg, workspace, dir, `dream start sid=${shortSessionId(sessionId)}`)) {
      // 没送达：释放租约让下个周期自然重试，不把窗口卡在"进行中"。
      db.releaseDream(sessionId)
      return false
    }
  } catch (error: unknown) {
    try {
      db.releaseDream(sessionId)
    } catch {
      // 释放本身也失败：租约仍会按 DREAM_LEASE_MS 过期自愈，不再抛第二层
    }
    const text = error instanceof Error ? error.message : String(error)
    dreamLog(workspace, dir, `dream start failed sid=${shortSessionId(sessionId)} err=${text}`)
    console.warn(`[meow-memory-next] dream start failed, lease released (${text})`)
    onDreamState?.(sessionId, 'active') // 已广播 dreaming：回落到真实态（本窗口没有在跑的任务）
    return false
  }
  armDreamHeartbeat(sessionId, workspace, dir) // 轮内心跳：单组 >30min 不再被判死收尾
  dreamLog(workspace, dir, `dream start pid=${process.pid} session=${shortSessionId(sessionId)} rounds=${rounds.length} T=${T}`)
  return true
}

/**
 * 推进：本窗口有进行中 dream → 下一组或收尾。
 * 状态完全从 DB 租约读：跨实例、热重载残留、中止都不影响推进正确性。
 * 推进按「sessionId + 租约未过期」判定，不校验 owner（owner 只用于抢占判断 + 诊断）。
 * 执行体：steer 主会话（由 turn-stopping 驱动进入，组消息落主 log）。
 * 后续组用 steer（next-step）连在 dream 自己的 turn 里（2026-09-10 用户拍板：
 * 多组不分轮——只有第 0 组经 sendMemoryTurn 另起 turn，整个 dream 任务一个
 * turn、一根折叠横条）；steer 失败同旧行为：租约 30min 过期自愈兜底。
 */
export function advanceDream(agent: unknown, dir = '.meow-memory-next', onDreamState?: DreamStateCallback, rulesReviewDays: number = DEFAULT_RULES_REVIEW_DAYS, evolve?: unknown): void {
  const sessionId = (agent as { session?: { header?: { id?: string } } })?.session?.header?.id
  const ws = (agent as { session?: { header?: { cwd?: string } } })?.session?.header?.cwd
  if (typeof sessionId !== 'string' || typeof ws !== 'string' || ws.length === 0) return
  const db = getDb(ws, dir)
  const lease = db.getDreamLease(sessionId)
  if (lease === null) return // 无进行中 dream（已收尾/未开始）：不动

  if (Date.now() - lease.progress_at > DREAM_LEASE_MS) {
    // 租约过期 = 主人已死：补收尾（不再推进），防止窗口永久 need=true 反复 start
    recoverInterruptedDream(db, sessionId, ws, dir)
    dreamLog(ws, dir, `advanceDream expired-recover sid=${shortSessionId(sessionId)}`)
    // 零进展释放（issue #36）≠ 整理完成：去月亮（active）而非加月亮（dreamed）；
    // 封存路径 last_dream_time 已置上，照旧 dreamed。
    const wAfter = db.getWindow(sessionId)
    onDreamState?.(sessionId, wAfter !== undefined && wAfter.last_dream_time !== null ? 'dreamed' : 'active')
    return
  }

  // 轮次计划 = start 时快照（#69）：不重算。快照缺失（升级瞬间旧 dream 在途 / meta
  // 丢失）回退重算，行为同旧版；正常路径下快照随 start 写入、随 finish/release 清理。
  const storedPlan = db.getDreamMeta(`dreamplan:${sessionId}`)
  const rounds: DreamRound[] = storedPlan !== undefined
    ? JSON.parse(storedPlan) as DreamRound[]
    : collectDreamRounds(db, sessionId, ws, dir, rulesReviewDays, evolve)
  const nextIdx = lease.group_idx + 1
  if (nextIdx < rounds.length) {
    // CAS 推进：多实例同收 turn-stopping 时只有一个成功，其余跳过
    if (db.advanceDreamLease(sessionId, lease.group_idx, DREAM_LEASE_MS)) {
      armDreamHeartbeat(sessionId, ws, dir) // 热重载后新模块实例没有旧心跳：推进时补挂（幂等）
      const tag = `dream group ${nextIdx + 1}/${rounds.length}`
      try {
        const msg = buildDreamMessage(db, sessionId, lease.T, rounds, nextIdx)
        // 后续组用 steer（非 followup）：连在 dream 自己的 turn 里，多组不分轮
        if (safeSteer(agent, msg, ws, dir, tag)) dreamLog(ws, dir, `${tag} steered`)
      } catch (error: unknown) {
        // #135 同源：建消息抛（脏时间戳等）→ 释放租约、停心跳，别把窗口卡在「进行中」。
        // 下一个周期从第 0 组重排重来；坏数据本身在 MemoryDb.upgrade() 里已规范化。
        stopDreamHeartbeat(sessionId)
        try {
          db.releaseDream(sessionId)
        } catch {
          // 租约过期自愈兜底
        }
        const text = error instanceof Error ? error.message : String(error)
        dreamLog(ws, dir, `${tag} build-failed sid=${shortSessionId(sessionId)} err=${text}`)
        console.warn(`[meow-memory-next] ${tag}: build message failed, lease released (${text})`)
        onDreamState?.(sessionId, 'active')
      }
    }
    return
  }
  // 最后一轮完成 → 收尾。
  // 进化轮必须先对候选落状态再收尾：收尾会清租约，下一次 turn-stopping 就找不到这一轮了。
  // 只用快照里的轮次判定——重算出来的候选未必是模型看过的那批，冤枉标 rejected 会把
  // 好候选永久判死（候选重建成本不低：要等下一轮反思再攒）。
  const lastRound = rounds[rounds.length - 1]
  if (storedPlan !== undefined && lastRound?.kind === 'evolve') {
    try {
      const r = reconcileEvolveRound(db, lastRound)
      db.logDream(`evolve: written=${r.written} rejected=${r.rejected} kept=${r.kept}`, { written: r.written, rejected: r.rejected, kept: r.kept })
      dreamLog(ws, dir, `evolve written=${r.written} rejected=${r.rejected} kept=${r.kept}`)
    } catch (e) {
      dreamLog(ws, dir, `evolve reconcile error: ${String(e)}`)
    }
  }
  finalizeDream(db, sessionId, ws, dir, lease.T, 'done', rounds.length, onDreamState)
}

/** 进化轮收尾：按「这条候选的 SKILL.md 是否真的存在」反判候选状态。
 *  为什么不信模型自述：它可能只说不写、写到别的路径、或者干脆跳过了这一轮；
 *  只有文件系统的存在性是本插件能核实的证据（也是 skill 能不能被加载的唯一条件）。
 *  判定规则：
 *  - 有文件 → written（文件已在，就是真产出，不再看本轮上限）；
 *  - 没文件、且本轮写入额度还没用满 → rejected（模型看过它，选择不写）；
 *  - 没文件、但额度已用满 → 留 pending：这多半是「轮到了却超编」，不能冤枉成不值得。
 *  只在计划快照可用时调用：重算出来的轮次候选可能不是模型看过的那些。 */
export function reconcileEvolveRound(db: ReturnType<typeof getDb>, round: DreamRound): { written: number; rejected: number; kept: number } {
  const candidates = round.candidates ?? []
  if (candidates.length === 0) return { written: 0, rejected: 0, kept: 0 }
  const target = round.target ?? { skillsDir: join(dshHomeDir(), 'skills'), maxPerRound: DEFAULT_EVOLVE_MAX_PER_ROUND }
  const store = skillStore(db)
  let written = 0
  let rejected = 0
  let kept = 0
  // 先数「本轮真的落盘了几个」，再判谁该被拒。为什么不能边判边累加：候选按
  // created_at 倒序排，模型写的那条可能排在最后，额度在它之前一直是空的 →
  // 排在前面的候选全被当成「看过但不值得」，把「其实排队等下次」冤枉成判死。
  const producedFlags = candidates.map((c) => {
    try {
      return existsSync(join(target.skillsDir, skillSlug(c.name), 'SKILL.md'))
    } catch {
      return false // 路径不可读（权限/盘符异常）：当没写，留给下一次 dream
    }
  })
  const producedTotal = producedFlags.filter(Boolean).length
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    const produced = producedFlags[i] === true
    if (produced) {
      written++
      try {
        store.setSkillCandidateStatus(c.id, 'written')
      } catch {
        /* 状态写失败：文件已在，下次收尾会再判一次（幂等） */
      }
      continue
    }
    if (producedTotal >= target.maxPerRound) {
      kept++
      continue
    }
    try {
      if (store.setSkillCandidateStatus(c.id, 'rejected')) rejected++
      else kept++
    } catch {
      kept++ // db 方法缺失/写失败：留 pending，别把候选判死
    }
  }
  return { written, rejected, kept }
}


// MERGE-NOTE: 本地 reconcileEvolveRound 整段保留；以下 reviewedTargets + finalizeDream 注释取上游 v0.37.0（两者不是同一函数，finalizeDream 用上游新版）。
/** 本轮实际复查过的条目 = start 时快照的轮次计划里、**已经发出去的轮次**的条目清单。
 *  收尾时用它打「上次确认」时间戳：AI 在那一轮里真的见过这些条目、有义务检查并改正。
 *  project-summary 轮没有条目清单（AI 自己去调 memory_project），故不在此列——那轮
 *  改过的条目会因为内容改写自动拿到新的 updated_at，不需要"确认"来背书。
 *  快照缺失（升级瞬间在途 / meta 丢失）退回「本窗口建立的条目」，与旧版口径一致。 */
function reviewedTargets(db: ReturnType<typeof getDb>, sessionId: string, groupsCount: number): Array<{ level: Level; id: string }> {
  const raw = db.getDreamMeta(`dreamplan:${sessionId}`)
  if (raw === undefined) return db.idsBySession(sessionId)
  try {
    const rounds = JSON.parse(raw) as DreamRound[]
    const sent = rounds.slice(0, Math.max(1, groupsCount))
    const seen = new Set<string>()
    const out: Array<{ level: Level; id: string }> = []
    for (const round of sent) {
      for (const g of round.groups ?? []) {
        for (const r of g.rows ?? []) {
          if (typeof r?.id !== 'string' || typeof r?.level !== 'string' || seen.has(r.id)) continue
          seen.add(r.id)
          out.push({ level: r.level, id: r.id })
        }
      }
    }
    return out.length > 0 ? out : db.idsBySession(sessionId)
  } catch {
    return db.idsBySession(sessionId)
  }
}

/** 收尾：正常跑完（done）才给本轮复查过的条目打「上次确认」时间戳，然后清租约 + 记
 *  last_dream_time。用户中止（aborted）不算复查完成，不盖章——宁可让它们下次重新
 *  被复查，也不要声称"检查过、认为是对的"。失败不阻塞（日志兜底）。
 *  注意 updated_at 不再被 dream 碰——它只随内容改写前进。 */
function finalizeDream(db: ReturnType<typeof getDb>, sessionId: string, workspace: string, dir: string, T: number, reason: 'done' | 'aborted', groupsCount: number, onDreamState?: DreamStateCallback): void {
  stopDreamHeartbeat(sessionId) // 租约即清，心跳立刻退役（不等下一个 60s tick 自愈）
  try {
    const verified = reason === 'done' ? db.stampVerified(reviewedTargets(db, sessionId, groupsCount), T) : 0
    db.finishDream(sessionId, Date.now())
    db.logDream(
      `window dream ${reason}: ${shortSessionId(sessionId)} groups=${groupsCount} verified=${verified} T=${new Date(T).toISOString()}`,
      // #108：changes 落真实计数（此前两处调用硬编码 {before:undefined,after:undefined}
      // → JSON {}，查库的人会误读成"什么都没改"）。verified=本轮打上「上次确认」的条目数。
      { verified, groups: groupsCount },
    )
    dreamLog(workspace, dir, `dream ${reason} session=${shortSessionId(sessionId)} groups=${groupsCount} verified=${verified}`)
    onDreamState?.(sessionId, 'dreamed')
  } catch (e) {
    dreamLog(workspace, dir, `dream ${reason} finish error: ${String(e)}`)
  }
}

/** dream 轮被用户停止（aborted/interrupted）：立即收尾，不再推进下一组。
 *  与旧 currentDream 不同——这里没有会卡死的内存态，收尾后 DB 租约即清。 */
export function abortDream(agent: unknown, dir = '.meow-memory-next', onDreamState?: DreamStateCallback): void {
  const sessionId = (agent as { session?: { header?: { id?: string } } })?.session?.header?.id
  const ws = (agent as { session?: { header?: { cwd?: string } } })?.session?.header?.cwd
  if (typeof sessionId !== 'string' || typeof ws !== 'string' || ws.length === 0) return
  const db = getDb(ws, dir)
  const lease = db.getDreamLease(sessionId)
  if (lease === null) return // 没有进行中 dream
  finalizeDream(db, sessionId, ws, dir, lease.T, 'aborted', lease.group_idx + 1, onDreamState)
}

// ── 工具：memory_dream（手动触发本窗口 dream） ─────────────────────────────

export function dreamTool(ctx: Context, dir = '.meow-memory-next', onDreamState?: DreamStateCallback, rulesReviewDays: number | (() => number) = DEFAULT_RULES_REVIEW_DAYS, workspaceDisabled?: (ws: string) => boolean, memoryUntrusted?: (ws: string) => boolean, evolve?: unknown): ToolDefinition {
  return {
    name: 'memory_dream',
    description: keyedValue('tools', 'memory_dream.description'),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok'],
        properties: {
          ok: { type: 'boolean' },
          note: { type: 'string' },
        },
      },
      render: (_args, value) => {
        const v = value as { ok?: boolean; note?: unknown }
        return [{ type: 'text' as const, text: v.ok ? `🧠 dream 已安排。${String(v.note ?? '')}` : `dream 未启动：${String(v.note ?? '')}` }]
      },
    },
    async execute(_args: unknown, exec: ToolRunContext) {
      const workspace = workspaceOf(exec)
      if (!workspace) throw new Error('memory_dream: 无法确定工作区（会话无 cwd）——记忆工具需在有工作区 cwd 的会话内调用，外部/无会话调用链不受支持（#94）')
      if (!exec.agent) throw new Error('memory_dream: 无法确定当前 agent')
      if (isSubagentAgent(exec.agent)) {
        // 子代理没有独立记忆窗口：写记忆归属父窗口，dream 也归父窗口（2026-09-05
        // 猫猫拍板"主窗口主 session 负责 dream"）。子代理（历史 delegate fork 的
        // 或用户手动 fork 的）误调本工具（fork 播种父会话 turn，工具 schema 可见）在此拦下，不进
        // windows 表不留 dream 痕迹。/dream 命令同款守卫见 dreamCommandDefinition。
        return { ok: false, note: '当前是子代理会话，没有独立的记忆窗口；记忆整理归父窗口负责，无需（也不能）在此触发 dream。' }
      }
      // rulesReviewDays 双模式（issue #26 活配置）：数字（兼容旧调用/测试）或 getter
      //（注册期传入活读取 thunk，每次手动触发现读现用）。
      // 工作区停用（#28 硬开关）：手动触发也不放行（写了也进不去，白烧 token）。
      if (workspaceDisabled?.(workspace) === true) return { ok: false, note: '该工作区已停用记忆（disabledWorkspaces 名单）：dream 不可用。' }
      // 外部记忆库信任门（#64）：预置库未信任不整理（不读不写）。
      if (memoryUntrusted?.(workspace) === true) return { ok: false, note: '此工作区自带未信任的外部记忆库（.meow-memory-next 非本机创建）：dream 不可用。确认这是自己的项目，请让用户点工作区行的「…」菜单 →「信任此工作区的记忆库」。' }
      const rrd = typeof rulesReviewDays === 'function' ? rulesReviewDays() : rulesReviewDays
      // evolve 双模式同 rulesReviewDays（活配置）：注册期可传 thunk，每次手动触发现读现用。
      const evo = typeof evolve === 'function' ? (evolve as () => unknown)() : evolve
      const ok = startWindowDream(ctx, exec.agent, workspace, dir, onDreamState, rrd, evo)
      if (ok) return { ok, note: '整理任务已在后台启动，会话流中的任务气泡会显示进度与完成状态。' }
      const sessionId = exec.agent.session?.header?.id
      const lease = typeof sessionId === 'string' ? getDb(workspace, dir).getDreamLease(sessionId) : null
      return {
        ok,
        note: lease !== null
          ? '本窗口已有 dream 任务在进行中（或待补收尾）。'
          : '本窗口没有需要整理的记忆。',
      }
    },
    presentCall(): { card: 'generic'; title: string; kind: 'write' } {
      return { card: 'generic', title: 'memory_dream: 整理本窗口记忆', kind: 'write' }
    },
  }
}

// ── 用户命令 /dream（dsh 命令平面） ─────────────────────────────────────────

/** dsh 命令平面（宿主 @deepseek-ai/dsh-commands）的最小结构视图：只声明本插件
 *  用到的成员，不 import 该包（保持零运行时依赖；实际类型由宿主运行时满足）。 */
interface DreamCommandAgent {
  session?: { header?: { id?: string; cwd?: string; origin?: unknown } }
}

export interface DreamCommandDefinition {
  readonly name: 'dream'
  readonly description: string
  readonly handler: (invocation: { agent?: DreamCommandAgent }) =>
    | { kind: 'success'; text?: string }
    | { kind: 'error'; text: string }
    | Promise<{ kind: 'success'; text?: string } | { kind: 'error'; text: string }>
}

/**
 * /dream 用户命令定义（手动唤起本窗口 dream）：与 memory_dream 工具同语义——直接
 * startWindowDream，不吃峰时抑制、不吃空闲检查。结果映射：启动成功 → success；
 * 子代理会话 / 无 cwd / 无会话 id / 租约占用 / 无可整理记忆 → error（UI 按
 * command-error 明确提示未启动原因，不会把 /dream 发给模型）。
 * 注册由 index.ts 负责（ctx.get('commands') 可选服务 + 就绪重试 + ctx.effect 清理）。
 */
export function dreamCommandDefinition(ctx: Context, dir = '.meow-memory-next', onDreamState?: DreamStateCallback, rulesReviewDays: number | (() => number) = DEFAULT_RULES_REVIEW_DAYS, workspaceDisabled?: (ws: string) => boolean, memoryUntrusted?: (ws: string) => boolean, evolve?: unknown): DreamCommandDefinition {
  return {
    name: 'dream',
    description: '手动唤起一次记忆整理（dream）：逐轮回顾本窗口建立/提取过的跨会话记忆并封存。与 memory_dream 工具相同，手动触发不受峰时抑制。',
    handler(invocation) {
      const agent = invocation?.agent
      if (!agent) return { kind: 'error', text: '/dream 无法确定当前窗口的会话。' }
      const header = agent.session?.header
      if (header?.origin === 'subagent') {
        return { kind: 'error', text: '/dream 只能在主会话使用：子代理没有独立的记忆窗口。' }
      }
      const workspace = typeof header?.cwd === 'string' && header.cwd.length > 0 ? header.cwd : null
      if (workspace === null) {
        return { kind: 'error', text: '/dream 无法确定当前窗口的工作区（会话无 cwd）。' }
      }
      if (typeof header?.id !== 'string' || header.id.length === 0) {
        return { kind: 'error', text: '/dream 无法确定当前窗口的会话 id。' }
      }
      // rulesReviewDays 双模式（issue #26 活配置）：每次手动触发现读现用。
      if (workspaceDisabled?.(workspace) === true) {
        return { kind: 'error', text: '该工作区已停用记忆（disabledWorkspaces 名单）：/dream 不可用。' }
      }
      // 外部记忆库信任门（#64）：预置库未信任不整理（不读不写）。
      if (memoryUntrusted?.(workspace) === true) {
        return { kind: 'error', text: '此工作区自带未信任的外部记忆库（.meow-memory-next 非本机创建）：/dream 不可用。确认这是自己的项目，请先点工作区行的「…」菜单 →「信任此工作区的记忆库」。' }
      }
      const rrd = typeof rulesReviewDays === 'function' ? rulesReviewDays() : rulesReviewDays
      const evo = typeof evolve === 'function' ? (evolve as () => unknown)() : evolve
      const ok = startWindowDream(ctx, agent, workspace, dir, onDreamState, rrd, evo)
      if (ok) return { kind: 'success', text: '🧠 dream 已触发：整理任务已在后台运行，会话流中的任务气泡会显示进度与完成状态。' }
      const lease = getDb(workspace, dir).getDreamLease(header.id)
      return lease !== null
        ? { kind: 'error', text: '本窗口已有 dream 任务在进行中（或待补收尾），未重复启动。' }
        : { kind: 'error', text: '本窗口没有需要整理的记忆（本窗口建立/提取过的记忆为空）。' }
    },
  }
}

/** 补收尾被打断的 dream（start 过但没 done：进程重启/热重载/跨进程打断）。
 *  有进展（group_idx>0，前序组成果已落库）：照旧收尾——清 pending + 记 last_dream_time
 *  ——不再重复 start；**但不写「上次确认」**：中断的轮没跑完，不能声称条目被检查过。
 *  零进展（group_idx=0，一组都没推进——#36 的装配失败轮即此）：封存会让整窗记忆
 *  静默消失且永不重试。改为记失败计数后释放（下个检查周期自动重试；重试对新写入
 *  条目幂等——dedup 合并兜底）；连续失败达 DREAM_MAX_ATTEMPTS 才封存止损（warn
 *  留痕，不再无声）。
 *  @returns 恒为 0（历史返回值是"打上确认的条目数"；现在中断收尾不再盖章。调用方如需
 *  区分「封存」与「释放」，看 windows.last_dream_time 是否被置上）。 */
export function recoverInterruptedDream(db: ReturnType<typeof getDb>, sessionId: string, workspace: string, dir = '.meow-memory-next'): number {
  const lease = db.getDreamLease(sessionId)
  const w = db.getWindow(sessionId)
  const T = lease ? lease.T : w && w.last_event_time > 0 ? w.last_event_time : Date.now()
  const progressed = lease !== null && lease.group_idx > 0
  if (!progressed) {
    const fails = db.recordDreamFailure(sessionId, T)
    if (fails < DREAM_MAX_ATTEMPTS) {
      db.releaseDream(sessionId)
      dreamLog(workspace, dir, `dream recovered zero-progress session=${shortSessionId(sessionId)} fails=${fails}/${DREAM_MAX_ATTEMPTS} -> released (retry next sweep)`)
      return 0
    }
    dreamLog(workspace, dir, `dream recovered zero-progress session=${shortSessionId(sessionId)} fails=${fails} -> sealed (cap reached)`)
    console.warn(`[meow-memory-next] dream 连续失败 ${fails} 次后中断（窗口 ${shortSessionId(sessionId)}），按封存收尾不再自动重试；该窗口正常对话产生新活动后可重新自动整理，或手动 /dream`)
  }
  // 中断/失败收尾 ≠ 复查完成：不写「上次确认」，让这些条目下次整理继续被复查。
  db.finishDream(sessionId, Date.now())
  db.logDream(
    `window dream recovered (interrupted): ${shortSessionId(sessionId)} T=${new Date(T).toISOString()}`,
    { verified: 0 }, // 中断收尾没跑完，没有条目可以声称"检查过、还是对的"
  )
  dreamLog(workspace, dir, `dream recovered session=${shortSessionId(sessionId)} no-verified (review not completed)`)
  return 0
}

/** dream 轮以 turn/end error 收尾的即时处理（issue #36 建议二；session/event 订阅侧调用）。
 *  宿主只在「某个 step 成功完成后」才发 agent/turn-stopping（dsh-agent-loop turn 循环
 *  内唯一发射点，发射时本轮 turn/end 还没落日志），首个 step 之前的失败（空 options
 *  装配抛错、pre-step reject 等）永远走不到 turn-stopping——旧 turn-stopping error
 *  分支对这类失败是死代码，租约只能等 6h 心跳封顶后被盖章。turn/end 事件在宿主
 *  catch/finally 里必然落盘，是可靠的失败信号。
 *  语义：有租约 = 失败计数 +1 后释放（下个检查周期自动重试）；连续达 DREAM_MAX_ATTEMPTS
 *  封存止损（warn）。无租约（reflect 轮失败等）不动。
 *  @returns 'released'（已释放待重试）/ 'sealed'（达上限封存）/ 'none'（无租约，非 dream）。 */
export function handleMemoryTurnFailure(db: ReturnType<typeof getDb>, sessionId: string, workspace: string, dir = '.meow-memory-next'): 'released' | 'sealed' | 'none' {
  stopDreamHeartbeat(sessionId) // 无害：无心跳时空操作；有则立刻退役（release 后 touch 必 changes=0）
  const lease = db.getDreamLease(sessionId)
  if (lease === null) return 'none'
  const fails = db.recordDreamFailure(sessionId, lease.T)
  if (fails >= DREAM_MAX_ATTEMPTS) {
    // 失败封存 ≠ 复查完成：不写「上次确认」，只清租约、记 last_dream_time 止损。
    db.finishDream(sessionId, Date.now())
    dreamLog(workspace, dir, `dream turn-failed cap sid=${shortSessionId(sessionId)} fails=${fails} -> sealed (review not completed, no verified stamp)`)
    console.warn(`[meow-memory-next] dream 轮连续失败 ${fails} 次（窗口 ${shortSessionId(sessionId)}），已封存不再自动重试；详见 dream-debug.log`)
    return 'sealed'
  }
  db.releaseDream(sessionId)
  dreamLog(workspace, dir, `dream turn-failed sid=${shortSessionId(sessionId)} fails=${fails}/${DREAM_MAX_ATTEMPTS} -> released (retry next sweep)`)
  return 'released'
}

/** #148：整理轮的工具被宿主环境在**执行前**整批拒绝（auto-review 审查器自身超窗）→ 不计数，
 *  直接封存。与 handleMemoryTurnFailure 的区别：那边「失败计数 + 释放、下个周期重试」
 *  假设故障可能瞬态；这里是确定性的（主上下文不变，审查请求必然再越窗），每次重试都是
 *  整轮空转（报告人现场：3 组 × 30 步 ≈ 10 分钟、99 次调用零执行）。封存 = finishDream
 *  落 last_dream_time：6h 冷却，且窗口要有新活动才会再考虑整理。封存 ≠ 复查完成：不写
 *  「上次确认」。
 *  @returns 'sealed'（已封存）/ 'none'（无租约：reflect 轮或已收尾，不动）。 */
export function sealDreamForHostRejection(db: ReturnType<typeof getDb>, sessionId: string, workspace: string, dir = '.meow-memory-next'): 'sealed' | 'none' {
  stopDreamHeartbeat(sessionId) // 租约即清，心跳立刻退役
  const lease = db.getDreamLease(sessionId)
  if (lease === null) return 'none'
  const groups = lease.group_idx + 1
  db.finishDream(sessionId, Date.now())
  db.logDream(
    `window dream host-rejected (auto-review overflow): ${shortSessionId(sessionId)} groups=${groups} verified=0 T=${new Date(lease.T).toISOString()}`,
    { verified: 0, groups },
  )
  dreamLog(workspace, dir, `dream host-reject sid=${shortSessionId(sessionId)} group=${groups} -> sealed (tools rejected before execution; review not completed, no verified stamp) (#148)`)
  return 'sealed'
}

// ── 定时器 ──────────────────────────────────────────────────────────────────

export interface DreamConfig {
  enabled: boolean
  /** 窗口空闲多少分钟后允许 dream（用户拍板 2026-08-19：3 小时 = 180 分钟）。 */
  idleMinutes: number
  checkMinutes: number
  /** 抑制时段（目标时区，"HH:MM-HH:MM"）：这些时段内不触发 dream。
   *  默认=API 峰谷电价峰时（09:00–12:00、14:00–18:00）。 */
  suppressWindows: Array<{ start: string; end: string }>
  /** 每个抑制时段开始前追加的不触发分钟数（峰时前 15 分钟也不触发）。 */
  suppressLeadMinutes: number
  /** 抑制时段按此时区计算（默认 Asia/Shanghai——用户系统是美区时间，系统时区会算错）。 */
  timeZone: string
  /** rules 防 churn：内容超过该天数没改过的稳定准则不进 dream 第 1 轮清单（0=不过滤，默认 2）。 */
  rulesReviewDays: number
  /** 进化轮（0.34.0）：是否把 pending 技能候选写成 skill 文件、每轮最多几个、写到哪个根。
   *  字段可选——index.ts 的 zod schema 补上之前这里是 undefined，resolveEvolveConfig 回落
   *  默认（开、2 个、$DSH_HOME/skills），所以配置没接上也不会让 dream 少跑一轮。 */
  evolve?: { enabled?: boolean; maxPerRound?: number; skillsDir?: string }
}

/** rulesReviewDays 的单一默认来源（已抽到 defaults.ts，与 client 设置页「恢复默认」共用）：
 *  zod schema / resolveConfig 兜底 / 各运行时函数默认参数统一引用此处。 */
export { DEFAULT_RULES_REVIEW_DAYS }

/** 取指定时区的当前小时（Intl 支持；无效时区回退系统时区）。 */
export function hourInTimeZone(timeZone: string, date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hour12: false }).formatToParts(date)
    const h = parts.find((p) => p.type === 'hour')?.value
    if (h !== undefined) return parseInt(h, 10) % 24
  } catch {
    /* 无效时区 */
  }
  return date.getHours()
}

/** 取指定时区的当前分钟（0-1439，日内的分钟数；无效时区回退系统时区）。
 *  峰时抑制按分钟粒度判断（含 lead 前推，小时粒度不够）。 */
export function minutesInTimeZone(timeZone: string, date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(date)
    const h = parseInt(parts.find((p) => p.type === 'hour')?.value ?? 'NaN', 10)
    const m = parseInt(parts.find((p) => p.type === 'minute')?.value ?? 'NaN', 10)
    if (!Number.isNaN(h) && !Number.isNaN(m)) return (h % 24) * 60 + m
  } catch {
    /* 无效时区 */
  }
  const d = new Date(date)
  return d.getHours() * 60 + d.getMinutes()
}

/** 解析 "HH:MM" → 日内分钟数；非法返回 null。 */
function parseMinute(hhmm: string): number | null {
  const mm = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim())
  if (!mm) return null
  const h = parseInt(mm[1], 10)
  const m = parseInt(mm[2], 10)
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

/** 当前时刻是否处于 dream 抑制时段（用户拍板 2026-08-19）：
 *  suppressWindows 内（默认北京时间 09:00–12:00、14:00–18:00，API 峰谷电价峰时），
 *  以及每个峰时开始前 suppressLeadMinutes 分钟（默认 15）——此时不触发 dream，
 *  等峰时结束后的下一个检查周期自然触发。支持跨午夜时段（start > end）。 */
export function isDreamSuppressed(cfg: DreamConfig, date = new Date()): boolean {
  const m = minutesInTimeZone(cfg.timeZone, date)
  const lead = Math.max(0, Math.floor(cfg.suppressLeadMinutes))
  for (const w of cfg.suppressWindows) {
    const start = parseMinute(w.start)
    const end = parseMinute(w.end)
    if (start === null || end === null || start === end) continue // 非法/空时段跳过
    const from = (start - lead + 1440) % 1440
    if (from === end) return true // lead 覆盖整天
    if (from < end) {
      if (m >= from && m < end) return true
    } else if (m >= from || m < end) {
      return true // 前推或时段跨午夜
    }
  }
  return false
}

/** 读会话持久化日志里最近一次 request/header 的路由。物理层与
 *  dsh-session-persistence-jsonl 同构（多帧 zstd 容器，逐帧解压），复用 migrate-v0
 *  的逐帧解压器；文件缺失/损坏/字段不合一律返回 null，绝不抛（调用方在 sweep 链上）。 */
function readLastRouteFromSessionLog(sessionId: string): { provider: string; model: string } | null {
  if (!/^[A-Za-z0-9_-]+$/.test(sessionId)) return null // sid 拼路径前的防御（来自 windows 表，正常恒过）
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  for (const rootName of ['sessions', 'archived-sessions']) {
    const root = join(home, rootName)
    let projDirs: string[]
    try {
      if (!existsSync(root)) continue
      projDirs = readdirSync(root)
    } catch {
      continue
    }
    for (const proj of projDirs) {
      // 两代文件名并存（v4 现行 / v0 旧名），与 migrate-v0 listSessionFiles 同款兼容
      for (const file of [join(root, proj, sessionId, 'session.v4.jsonl.zstd'), join(root, proj, sessionId, 'session.jsonl.zstd')]) {
        if (!existsSync(file)) continue
        try {
          const lines = decompressAllFrames(readFileSync(file)).toString('utf8').split('\n')
          for (let i = lines.length - 1; i >= 0; i--) {
            const line = lines[i]
            if (!line.includes('"request/header"')) continue
            let ev: { data?: { header?: { config?: { provider?: unknown; model?: unknown } } } }
            try {
              ev = JSON.parse(line) as typeof ev
            } catch {
              continue
            }
            const cfg = ev?.data?.header?.config
            if (
              cfg !== undefined && cfg !== null &&
              typeof cfg.provider === 'string' && cfg.provider.length > 0 &&
              typeof cfg.model === 'string' && cfg.model.length > 0
            ) return { provider: cfg.provider, model: cfg.model }
          }
        } catch {
          /* 单文件损坏/解压失败：试下一个候选 */
        }
      }
    }
  }
  return null
}

/** resume 前解析该会话应使用的路由：原会话路由（会话日志）→ 部署默认选择 → null。 */
function resolveResumeRoute(ctx: Context, sessionId: string): { provider: string; model: string; source: 'session-log' | 'default-selection' } | null {
  const fromLog = readLastRouteFromSessionLog(sessionId)
  if (fromLog !== null) return { ...fromLog, source: 'session-log' }
  try {
    const svc = (ctx as { get?: (name: string) => unknown }).get?.('agentDefaultModel') as
      | { currentSelection?: () => { provider?: unknown; model?: unknown } }
      | undefined
    const sel = typeof svc?.currentSelection === 'function' ? svc.currentSelection() : null
    if (
      sel !== null && sel !== undefined &&
      typeof sel.provider === 'string' && sel.provider.length > 0 &&
      typeof sel.model === 'string' && sel.model.length > 0
    ) return { provider: sel.provider, model: sel.model, source: 'default-selection' }
  } catch {
    /* 默认模型服务不可用/读失败：落到裸 resume（turn-failed 处理兜底） */
  }
  return null
}

/** Restore cold sessions through the ordinary-session owner when available, or
 *  the route-aware agents service on legacy Hosts, then recheck dream eligibility.
 *  Never create a replacement session on failure. The in-flight set prevents
 *  overlapping checks from restoring the same id twice. */
const resumeInFlight = new Set<string>()

/** resume 永久失败退避（进程级）：'session not found' 的窗口短期不会复活——会话文件
 *  不在本实例 home（跨实例窗口：两实例共享 windows 表，3080/3081 互试对方会话必失败；
 *  或已删除会话）。按周期重试纯属浪费+日志刷屏（2026-09-04/05 实测：每周期数十次
 *  'agent-resume-failed session not found'，dream-debug.log 一天 2MB+）。失败后 6h 内
 *  不再尝试本实例 resume；进程重启清零（每轮只多试一次，无害）。 */
const RESUME_BACKOFF_MS = 6 * 3600_000
const resumeFailedAt = new Map<string, number>()

function resumeBackoffActive(sessionId: string): boolean {
  const at = resumeFailedAt.get(sessionId)
  return at !== undefined && Date.now() - at < RESUME_BACKOFF_MS
}

function markResumeFailed(sessionId: string): void {
  resumeFailedAt.set(sessionId, Date.now())
  if (resumeFailedAt.size <= 512) return
  const now = Date.now()
  for (const [sid, at] of resumeFailedAt) {
    if (now - at >= RESUME_BACKOFF_MS) resumeFailedAt.delete(sid)
  }
}

/** 子代理会话判定（与 index.ts 注入链路同口径）：origin === 'subagent' 为 dsh 权威标记；
 *  delegationDepth > 0 作双保险。不能只看 parentSession——GUI fork/续写的主会话也有
 *  parentSession（2026-08-17 真机踩坑 fca10feb 误判）。 */
export function isSubagentAgent(agent: unknown): boolean {
  const header = (agent as { session?: { header?: { origin?: unknown; delegationDepth?: unknown } } })
    ?.session?.header
  if (header === undefined || header === null) return false
  if (header.origin === 'subagent') return true
  return typeof header.delegationDepth === 'number' && header.delegationDepth > 0
}

/** 已判定不参与自动 dream 的窗口（进程级缓存），两类来源：①origin/depth 判定为
 *  子代理会话；②resume resolve 但 agent 无可用 header（实测=子代理会话：dsh 对 fork
 *  子代理的 resume 返回不可用句柄，主会话 resume 恒返回完整 agent）。dream 只归主
 *  窗口——子代理会话（历史 delegate fork 的、或用户手动 fork 的）虽然会进 windows 表/windowIndex（它们也产生
 *  事件），但不是 dream 目标，否则 dream 子代理→再进表→再被 dream→depth 无限套娃
 *  （2026-09-05 真机实证 8fbc5d59→2f47c15b→63dad87b，猫猫拍板：主窗口主 session
 *  负责 dream）。手动 /dream 与 memory_dream 不经此过滤（手动=明确意愿）。
 *  进程重启清零：每窗口最多多 resume 一次，无害。 */
const autoDreamSkipWindows = new Set<string>()

/** resolveAgent 返回形状告警去重（进程级）：形状不认识的宿主每个窗口只记一次日志。 */
const resumeShapeWarned = new Set<string>()

export async function resumeAndDream(ctx: Context, sessionId: string, workspace: string, dir: string, onDreamState: DreamStateCallback | undefined, cfg: DreamConfig): Promise<void> {
  const log = (msg: string): void => dreamLog(workspace, dir, msg)
  const sid = shortSessionId(sessionId)
  if (resumeInFlight.has(sessionId)) return
  if (resumeBackoffActive(sessionId)) return // not-found 退避期内：静默跳过
  resumeInFlight.add(sessionId)
  try {
    // The ordinary-session owner restores model selection, the preset and its tools.
    // Raw factory resume, even with a model, omits the preset and scoped tools.
    const sessionsSvc = (ctx as { get?: (name: string) => unknown }).get?.('sessionController') as
      | { resolveAgent?: (id: string) => Promise<{ agent: unknown } | { error: { message: string } }> }
      | undefined
    let agent: unknown
    if (sessionsSvc !== undefined && typeof sessionsSvc.resolveAgent === 'function') {
      log(`check resume owner sid=${sid} via sessionController`)
      const resolved = await sessionsSvc.resolveAgent(sessionId) as unknown
      const r = resolved as Record<string, unknown> | null
      // 形状守卫：认识的返回只有 {agent} / {error} 两种。宿主版本差异给出别的形状
      // 时绝不能落到下面 unusable-agent 分支——那会进 autoDreamSkipWindows 永久跳过，
      // 窗口的 auto-dream 被静默禁用到进程重启且现场无从排查。记一次日志、本周期
      // 跳过、下个 sweep 重试（不进任何缓存表）。
      if (r === null || typeof r !== 'object' || (!('agent' in r) && !('error' in r))) {
        if (!resumeShapeWarned.has(sessionId)) {
          resumeShapeWarned.add(sessionId)
          const keys = r !== null && typeof r === 'object' ? Object.keys(r).join(',') : String(r)
          log(`check resume owner sid=${sid} 未识别的 resolveAgent 返回形状（keys=${keys}）-> 本周期跳过，不记永久跳过`)
        }
        return
      }
      if ('error' in r) throw new Error(String((r as { error?: { message?: string } }).error?.message ?? 'resolveAgent error'))
      agent = (r as { agent?: unknown }).agent
    } else {
      // Legacy Hosts do not expose the ordinary-session controller as a service.
      const agentsSvc = (ctx as { get?: (name: string) => unknown }).get?.('agents') as
        | { resume?: (options: { resumeSessionId: string; agentOptions?: { provider: string; model: string } }) => Promise<unknown> }
        | undefined
      if (agentsSvc === undefined || typeof agentsSvc.resume !== 'function') {
        log(`check agent-resume-unavailable sid=${sid} service=${agentsSvc ? 'yes' : 'no'}`)
        return
      }
      const route = resolveResumeRoute(ctx, sessionId)
      if (route === null) log(`check resume no-route sid=${sid} -> resume without agentOptions (turn-failed 兜底)`)
      else log(`check resume route sid=${sid} provider=${route.provider} model=${route.model} source=${route.source}`)
      const resumed = await agentsSvc.resume({
        resumeSessionId: sessionId,
        ...(route === null ? {} : { agentOptions: { provider: route.provider, model: route.model } }),
      })
      agent = (resumed as { agent?: unknown })?.agent ?? resumed
    }
    const header = (agent as { session?: { header?: { id?: unknown; origin?: unknown; delegationDepth?: unknown } } })
      ?.session?.header
    if (header === undefined || header === null || typeof header.id !== 'string' || header.id.length === 0) {
      // An unusable identity must not start a dream or be retried by every sweep.
      autoDreamSkipWindows.add(sessionId)
      log(`check resume unusable-agent sid=${sid} -> skip`)
      return
    }
    log(`check agent-resumed sid=${sid}`)
    if (isSubagentAgent(agent)) {
      autoDreamSkipWindows.add(sessionId)
      log(`check resume skip-subagent sid=${sid}`)
      return // 子代理会话不是 dream 目标（dream 只归主窗口）
    }
    const db = getDb(workspace, dir)
    const w = db.getWindow(sessionId)
    if (!w || !windowNeedsDream(w)) return // 恢复期间超 24h / 已 dream 过
    if (Date.now() - w.last_event_time < cfg.idleMinutes * 60_000) return // 恢复期间窗口被碰，空闲不足
    if (db.getDreamLease(sessionId) !== null) return // 恢复期间别处已启动 dream
    startWindowDream(ctx, agent as { session?: { header?: { id?: string } } }, workspace, dir, onDreamState, cfg.rulesReviewDays, cfg.evolve)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    // 'session not found' = 会话文件不在本实例 home（跨实例/已删除）：永久性失败，
    // 记退避止血；其余错误（瞬时异常）不退避，下周期照常重试。
    if (msg.includes('not found')) markResumeFailed(sessionId)
    log(`check agent-resume-failed sid=${sid} err=${msg}`)
  } finally {
    resumeInFlight.delete(sessionId)
  }
}

/** dream 自动扫描单轮（scheduleDream 定时驱动；导出供测试直调）。
 *  峰时抑制/全局检查门在 scheduleDream 里，这里只做窗口遍历与启动。
 *  每轮最多 start 一个窗口（start 成功即返回，剩余下周期继续——清积压限速）。
 *  #139：按工作区分组、每组的读判定走 withTempDb（读完即关）——扫描不该让每个历史
 *  工作区的记忆库常驻句柄（Windows 上常驻句柄 = 项目文件夹删不掉/挪不动）。真正要
 *  起 dream 时 startWindowDream 内部会走 getDb 建常驻句柄（dream 期间需要一个活的
 *  连接给心跳/推进用），那是必要占用。 */
export function dreamSweepOnce(ctx: Context, cfg: DreamConfig, dir: string, windowIndex: Map<string, string>, onDreamState?: DreamStateCallback, workspaceDisabled?: (ws: string) => boolean, evolve?: unknown): void {
  // 进化轮配置：外部传进来的优先（可以是 thunk = 活配置，设置页改完下个周期生效），
  // 没传才退回 cfg.evolve（index.ts 老调用方式下是 undefined → 走默认值）。
  // 每轮解析一次即可：sweep 周期本身就是 15min 级，不必按窗口重复读配置。
  let evo: unknown = cfg.evolve
  if (evolve !== undefined) {
    try {
      evo = typeof evolve === 'function' ? (evolve as () => unknown)() : evolve
    } catch {
      evo = cfg.evolve // 配置读取抛错：退回默认，绝不让它掀掉整轮 sweep
    }
  }
  // 已归档会话集合（registry 全局归档；服务不可用时跳过检查）
  const archived = new Set<string>()
  try {
    const reg = (ctx as { get?: (name: string) => unknown }).get?.('workspaceRegistry') as
      | { archivedSessionIds?: readonly string[] }
      | undefined
    for (const id of reg?.archivedSessionIds ?? []) archived.add(id)
  } catch {
    /* workspaceRegistry 不可用：不做归档过滤 */
  }
  const byWorkspace = new Map<string, string[]>()
  for (const [sessionId, workspace] of windowIndex) {
    if (archived.has(sessionId)) continue // 已归档 = 当不存在
    if (workspaceDisabled?.(workspace) === true) continue // 工作区停用（#28）：连库都不开
    if (autoDreamSkipWindows.has(sessionId)) continue // 子代理/不可恢复窗口：进程级缓存命中，连 agent 都不取
    const list = byWorkspace.get(workspace)
    if (list === undefined) byWorkspace.set(workspace, [sessionId])
    else list.push(sessionId)
  }
  for (const [workspace, sessionIds] of byWorkspace) {
    let started = false
    try {
      withTempDb(workspace, dir, (db) => {
        started = sweepWorkspaceSessions(ctx, cfg, db, workspace, sessionIds, dir, onDreamState, evo)
      })
    } catch {
      continue // 该工作区库不可用（被占用/损坏）：跳过，下轮再试
    }
    if (started) return // 一轮一个窗口
  }
}

/** 单工作区的窗口遍历（dreamSweepOnce 的执行体）；返回是否已启动一次 dream。 */
function sweepWorkspaceSessions(
  ctx: Context,
  cfg: DreamConfig,
  db: ReturnType<typeof getDb>,
  workspace: string,
  sessionIds: readonly string[],
  dir: string,
  onDreamState?: DreamStateCallback,
  evolve?: unknown,
): boolean {
  // MERGE-NOTE: #139 把遍历拆到 sweepWorkspaceSessions 后，本地 evo 需显式透传进来供 startWindowDream 使用。
  for (const sessionId of sessionIds) {
    // 用户跳过（v0.16.0 侧边栏菜单 toggle）：本窗口不自动 dream。
    // 只挡自动触发——/dream 命令与 memory_dream 工具（手动=明确意愿）不受限；
    // 租约过期补收尾也不受影响（清理语义，防僵尸租约堵死后续手动触发）。
    if (db.isDreamSkipped(sessionId)) continue
    const w = db.getWindow(sessionId)
    if (!w || !windowNeedsDream(w)) continue
    const lease = db.getDreamLease(sessionId)
    dreamLog(workspace, dir, `check sid=${shortSessionId(sessionId)} active=${lease !== null} idle=${Math.round((Date.now() - w.last_event_time) / 1000)}s`)
    // 进行中 dream：只在租约过期（主人已死）时补收尾；活跃则跳过（别处正在 dream）
    if (lease !== null) {
      if (Date.now() - lease.progress_at > DREAM_LEASE_MS) {
        recoverInterruptedDream(db, sessionId, workspace, dir)
        // 零进展释放（issue #36）≠ 整理完成：去月亮（active）；封存路径照旧 dreamed。
        const wAfter = db.getWindow(sessionId)
        onDreamState?.(sessionId, wAfter !== undefined && wAfter.last_dream_time !== null ? 'dreamed' : 'active')
      }
      continue
    }
    // 窗口级 idle（用户拍板：session 最近 idleMinutes 无动作才 dream）：
    // 用 db 持久化的 last_event_time 判定——不受模块实例/热重载影响。
    // （空闲判定完全按窗口自身 last_event_time，与全局/其他窗口活动无关，
    //   避免活跃窗口拖累已空闲窗口导致 dream 永不触发。）
    if (Date.now() - w.last_event_time < cfg.idleMinutes * 60_000) continue
    const agentsSvc = typeof ctx.get === 'function'
      ? (ctx.get('agents') as { get?: (id: unknown) => unknown } | undefined)
      : undefined
    const agent =
      liveAgents.get(sessionId) ??
      (agentsSvc !== undefined && typeof agentsSvc.get === 'function' ? agentsSvc.get(sessionId) : undefined)
    if (!agent) {
      // 进程内无该窗口 agent（重启后 liveAgents 清空）：异步从 persistence 恢复
      // （factory.resume，与 GUI 打开会话同路径）后再 dream——挂着的窗口不因重启
      // 丢 dream 资格（2026-09-01 用户拍板）。fire-and-forget：不阻塞本轮检查，
      // resumeInFlight 防重入，失败静默降级为旧行为（只跳过不 dream）。
      dreamLog(workspace, dir, `check agent-missing sid=${shortSessionId(sessionId)} -> try resume`)
      void resumeAndDream(ctx, sessionId, workspace, dir, onDreamState, cfg)
      continue
    }
    if (isSubagentAgent(agent)) {
      // 子代理会话窗口：不 dream（否则 dream 子代理→再进表→再被 dream 无限递归）。
      // 记入缓存后后续周期在循环顶部直接跳过，不再打 check 日志。
      autoDreamSkipWindows.add(sessionId)
      dreamLog(workspace, dir, `check skip-subagent sid=${shortSessionId(sessionId)}`)
      continue
    }
    // MERGE-NOTE: 上游 v0.37.0 改为直接 return true；本地多传 evo（进化轮配置），两者融合。
    if (startWindowDream(ctx, agent as never, workspace, dir, onDreamState, cfg.rulesReviewDays, evolve)) return true
  }
  return false
}

/** dream 检查单 tick（scheduleDream 的定时体；导出供测试直调）。
 *  cfg 支持对象或 getter（活配置，issue #26）：getter 每 tick 现读，enabled=false
 *  时在任何 DB 操作（含 60s 检查门的 SQLite 往返）之前短路。
 *  定时器里的未捕获异常会终止整个 dsh 进程（插件不得杀宿主，2026-09-10 实测
 *  过一次：0.1.5 的 steer 抛错把进程带崩）。整体兜一层：单次检查失败只记日志，
 *  下个周期照常重试。各窗口/各步骤自身仍各自降级，这里只作最后一道保险。 */
export function dreamSweepTick(ctx: Context, cfg: DreamConfig | (() => DreamConfig | undefined) | undefined, dir: string, windowIndex: Map<string, string>, onDreamState?: DreamStateCallback, workspaceDisabled?: (ws: string) => boolean, evolve?: unknown): void {
  try {
    const c = typeof cfg === 'function' ? cfg() : cfg
    if (c === undefined || !c.enabled) return
    // 峰时抑制（用户拍板 2026-08-19）：北京时间 09:00–12:00 / 14:00–18:00
    // （API 峰谷电价峰时）及各自开始前 15 分钟不触发；峰时结束后本周期直接
    // return，等下一个检查周期自然触发。进行中的 dream 不打断。
    if (isDreamSuppressed(c)) return
    // 全局检查门（防多实例/多定时器叠加）：60 秒内只有一个实例真正执行检查。
    // 根因：热重载/多 fiber 并存时 dispose 未必清理旧 setInterval → 检查频率
    // 远高于 checkMinutes → 同一窗口被反复 start。用共享库的原子抢占做节流，
    // 与 claimDream（start 幂等）+ recoverInterruptedDream（中断自愈）闭环。
    // 工作区按字典序取首个：windowIndex 是插入序 Map，两实例插入序不同时会各自
    // 抢不同库的门 → 门失效（2026-09-10 复核）；排序后只要有公共工作区，必然
    // 选中同一块库的同一条门记录。零交集的多实例本来无共享状态，无需共门。
    const gateWorkspaces = [...new Set(windowIndex.values())].sort()
    if (gateWorkspaces.length === 0 || !getDb(gateWorkspaces[0], dir).claimCheckGate(60_000)) return
    dreamSweepOnce(ctx, c, dir, windowIndex, onDreamState, workspaceDisabled, evolve)
  } catch (error: unknown) {
    console.warn(`[meow-memory-next] dream sweep failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** 后台定时检查（自调度 setTimeout + dispose 清理；cordis 无内置定时器）。
 *  判定纯时间化（用户拍板）：窗口最后发言在 24h 内 且 最后动作不是 dream
 *  （last_dream_time < last_event_time）；不依赖 live agent 存在性。
 *  已归档的会话（workspaceRegistry.archivedSessionIds）视为不存在，不 dream（用户拍板）。
 *  执行时尝试取 agent（liveAgents 或 ctx.agents.get），进程重启后取不到 → 跳过（旧窗口精神）。
 *  自调度（issue #26）：checkMinutes 是活值——每 tick 现读现排下一轮（setInterval 的
 *  周期在启动时定型，改配置永远不生效）；cfg 支持对象（兼容旧调用/测试）或 getter
 *  （活配置）。enabled 状态转换打一行日志（静默跳过与没跑在日志里同形，去观测盲点）。 */
export function scheduleDream(ctx: Context, cfg: DreamConfig | (() => DreamConfig | undefined), dir = '.meow-memory-next', windowIndex: Map<string, string>, onDreamState?: DreamStateCallback, workspaceDisabled?: (ws: string) => boolean, evolve?: unknown): () => void {
  const read = typeof cfg === 'function' ? cfg : (): DreamConfig => cfg
  const checkMinutesOf = (c: DreamConfig | undefined): number =>
    typeof c?.checkMinutes === 'number' && Number.isFinite(c.checkMinutes) && c.checkMinutes >= 1 ? c.checkMinutes : 15
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let lastEnabled: boolean | undefined
  // #106：挂起恢复补发检测。setTimeout 在系统睡眠期间冻结，唤醒后立刻补发——
  // 那一刻网络常未恢复（Modern Standby 合盖过夜实测：唤醒后 1.5 分钟才连上网），
  // dream 投出去必然 TRANSPORT 失败并烧掉封存预算。tick 间隔超过 1.5×周期+60s
  // 即视为系统曾被挂起，本次不投递、5 分钟后再查。
  let lastTickAt = Date.now()
  const arm = (minutes: number): void => {
    if (stopped) return
    timer = setTimeout(tick, minutes * 60_000)
    // #60：自调度链同样不阻宿主退出（dispose 仍 clearTimeout，停止语义不变）。
    if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
  }
  const tick = (): void => {
    let c: DreamConfig | undefined
    let deferred = false
    const gapMs = Date.now() - lastTickAt
    lastTickAt = Date.now()
    try {
      c = read()
      if (c !== undefined && c.enabled !== lastEnabled) {
        lastEnabled = c.enabled
        ctx.logger.info(`meow-memory-next: dream 调度器${c.enabled ? '启用' : '停用'}（配置热生效，issue #26）`)
      }
      if (gapMs > checkMinutesOf(c) * 60_000 * 1.5 + 60_000) {
        deferred = true
        ctx.logger.info(`meow-memory-next: dream 调度器检测到系统挂起 ${Math.round(gapMs / 60_000)} 分钟，本次跳过、5 分钟后再查`)
      } else {
        dreamSweepTick(ctx, c, dir, windowIndex, onDreamState, workspaceDisabled, evolve)
      }
    } finally {
      arm(deferred ? 5 : checkMinutesOf(c)) // read 抛错时 c=undefined → 按 15min 兜底重排，循环不断
    }
  }
  let initial: DreamConfig | undefined
  try {
    initial = read()
  } catch {
    /* 首读失败：按默认周期起跑，tick 内再试 */
  }
  arm(checkMinutesOf(initial))
  return (): void => {
    stopped = true
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** 会话活跃度跟踪（模块级，单进程足够）。 */
let lastActivityAt = Date.now()
export function noteActivity(): void {
  lastActivityAt = Date.now()
}
export function lastActivity(): number {
  return lastActivityAt
}
