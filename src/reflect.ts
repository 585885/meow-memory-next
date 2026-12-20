/**
 * meow-memory-next v2 — ReAct 任务结束后的自动反思。
 *
 * 触发：一次任务（单个 turn）内连续 react（工具）step ≥ reflectTurns（默认 7）
 * 后，在该轮结束时触发一次；单次简单工具调用不触发。顶层会话、本 turn 未反思过、
 * 最后工具非 memory_ 系列。
 * 反思消息（用户拍板 2026-08-19 终稿）：【一】新记忆（project 列表/纠正/偏好等）、
 * 【二】更新判断（过时/错误/完成/关键词不准反推）、【三】通用要求（subcategory/
 * 关键词 8-13/importance/收尾）。topic 归 dream 轮处理，反思不再涉及。
 */

import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { getDb, type MemoryRow } from './db.js'
import { keyedValue, resolveSlotText } from './prompt-loader.js'
import { PLUGIN_SOURCE, isMeowSource, isMeowTaskMessage } from './source.js'

/** 反思消息识别标记（防同 turn 重复反思）。 */
export const REFLECT_MARKER = '[meow-memory-next-reflect]'

export function scanTurn(events: readonly unknown[]): {
  sawToolCall: boolean
  lastToolName?: string
  sawReflect: boolean
  turnText: string
} {
  let startIdx = 0
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i] as { type?: string }
    if (e?.type === 'turn/start') {
      startIdx = i
      break
    }
  }
  let sawToolCall = false
  let lastToolName: string | undefined
  let sawReflect = false
  const texts: string[] = []
  for (let i = startIdx; i < events.length; i++) {
    const e = events[i] as {
      type?: string
      data?: {
        source?: { kind?: string; plugin?: string }
        content?: Array<{ type?: string; text?: string }>
        message?: { content?: Array<{ type?: string; name?: string; text?: string }> }
      }
    }
    if (e?.type === 'user/message') {
      const src = e.data?.source as { kind?: string; plugin?: string } | undefined
      const msgText = (e.data?.content ?? [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text ?? '')
        .join(' ')
      // #146：只认任务消息形态（无 form + 以标记开头）——快照正文引用标记不算本轮已反思
      if (isMeowSource(src) && isMeowTaskMessage(src, msgText, [REFLECT_MARKER])) {
        sawReflect = true
      } else {
        for (const b of e.data?.content ?? []) if (b.type === 'text' && b.text) texts.push(b.text)
      }
    } else if (e?.type === 'assistant/message') {
      for (const block of e.data?.message?.content ?? []) {
        if (block.type === 'tool-call') {
          sawToolCall = true
          lastToolName = block.name
        } else if (block.type === 'text' && block.text) {
          texts.push(block.text)
        }
      }
    } else if (e?.type === 'tool/ptc-dispatch') {
      // PTC（#85）：一个 turn 的顶层工具调用恒为 run_code，真正执行的工具名只在
      // 子调用落定事件里（与 tool/ptc-dispatch-start 的 name 完全一致，取落定事件
      // =「最后一个完成的工具」）。宿主 drainDispatches 保证全部 settle 事件在
      // run_code 外层结果之前落流（dsh-tools ptc.js），turn 收尾时必然可见。
      const name = (e.data as { name?: unknown } | undefined)?.name
      if (typeof name === 'string') {
        sawToolCall = true
        lastToolName = name
      }
    }
  }
  return { sawToolCall, lastToolName, sawReflect, turnText: texts.join('\n').slice(-2000) }
}

/**
 * 统计当前 turn（最后一个 turn/start 之后）内「连续非 memory_ 工具 step」的最大段长。
 * 每个 tool-call 计 1 step（同一 assistant/message 内的并行调用逐个计数）；
 * memory_ 工具调用中断连续段（已主动记忆，不再反思）。用户拍板：一次任务
 * 连续 react ≥7 个工具 step 才在任务结束时触发反思。
 * PTC（#85）：顶层工具恒为 run_code，子调用名在 tool/ptc-dispatch 落定事件里——
 * 子调用不计 step（一个 run_code 可能派发几十个子调用，全算会瞬间打满阈值），
 * 但 memory_* 子调用 = 已主动记忆，同样中断连续段。
 */
export function consecutiveToolSteps(events: readonly unknown[]): number {
  let startIdx = 0
  for (let i = events.length - 1; i >= 0; i--) {
    if ((events[i] as { type?: string }).type === 'turn/start') {
      startIdx = i
      break
    }
  }
  let best = 0
  let cur = 0
  for (let i = startIdx; i < events.length; i++) {
    const e = events[i] as {
      type?: string
      data?: { name?: unknown; message?: { content?: Array<{ type?: string; name?: string }> } }
    }
    if (e?.type === 'tool/ptc-dispatch') {
      if (typeof e.data?.name === 'string' && e.data.name.startsWith('memory_')) cur = 0
      continue
    }
    if (e?.type !== 'assistant/message') continue
    for (const b of e.data?.message?.content ?? []) {
      if (b.type !== 'tool-call' || typeof b.name !== 'string') continue
      if (b.name.startsWith('memory_')) cur = 0
      else {
        cur++
        if (cur > best) best = cur
      }
    }
  }
  return best
}

// ── 技能候选采集（0.34.0） ─────────────────────────────────────────────────
// 反思轮只负责「捡进候选池」，不做价值判断：判断在 dream 的进化轮（那边真的写文件，
// 写不写由模型定，写完按文件是否存在反判状态）。这里硬做判断只会把好经验漏掉，
// 多捡一条不值得的代价很小——进化轮会把它标 rejected。

/** 可复用经验的信号词：反思期的 lesson 大多是「这次踩了什么」，带这类泛化措辞的
 *  才是「换个场景还成立」的候选。纯原子事实（谁在几点做了啥）不该进池。 */
const SKILL_SIGNAL = /下次|以后|教训|不要再|别再|凡是|统一|约定|规范|踩坑|必须|务必|记住|never|always|next time|lesson/i
/** 只看最近 24h 内的 lesson：更早的早该被上一次反思捡过，重复扫会把旧经验翻新成候选。 */
const CANDIDATE_WINDOW_MS = 24 * 3600_000
/** 候选名上限：name 是去重键，太长会把同一条经验的不同写法拆成多条候选。 */
const CANDIDATE_NAME_CHARS = 24

/** db 侧技能候选方法的结构化视图（db.ts 由另一位工程师实现；缺失时 try/catch 降级）。 */
interface SkillCandidateStore {
  listSkillCandidates(status?: string, limit?: number): Array<{ id: string; name: string; source_memory: string | null }>
  addSkillCandidate(input: { name: string; summary: string; sourceMemory?: string; sessionId?: string }): string
}

/** 候选名：取正文第一句截断。名字必须稳定可复现——同一条 lesson 反复反思会算出同一个
 *  名字，去重才有效；用时间戳/随机片段会让每次反思都新增一条重复候选。 */
function candidateName(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim().replace(/^[-*•\d.、)）\s]+/, '')
  const first = flat.split(/[。；;！!？?]/)[0] ?? flat
  return (first.trim().slice(0, CANDIDATE_NAME_CHARS) || flat.slice(0, CANDIDATE_NAME_CHARS)).trim()
}

/** 本窗口最近的可复用 lesson → 1 条技能候选。每轮最多 1 条（用户要求），
 *  按 name 与来源记忆双重去重。任何失败都静默——候选池是增量功能，
 *  绝不能让 db 方法缺失或一条脏数据把反思本身搞挂。 */
function captureSkillCandidate(db: ReturnType<typeof getDb>, sessionId: string | undefined): void {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return
  try {
    const store = db as unknown as SkillCandidateStore
    const existing = store.listSkillCandidates()
    const names = new Set(existing.map((c) => c.name))
    const sources = new Set(existing.map((c) => c.source_memory).filter((x): x is string => typeof x === 'string' && x.length > 0))
    const now = Date.now()
    let best: MemoryRow | undefined
    for (const r of db.list('lesson', { status: 'active' })) {
      if (sessionId !== undefined && r.source_session !== sessionId) continue // 有会话 id 就只捡本窗口自己攒的教训
      if (now - r.created_at > CANDIDATE_WINDOW_MS) continue
      if (sources.has(r.id)) continue // 这条记忆已经是候选的出处了
      const text = r.content.replace(/\s+/g, ' ').trim()
      if (text.length < 40) continue // 太短的多半是原子事实，没有可复用性
      if (!SKILL_SIGNAL.test(text)) continue
      if (best === undefined || r.updated_at > best.updated_at) best = r
    }
    if (best === undefined) return
    const name = candidateName(best.content)
    if (name.length === 0 || names.has(name)) return
    store.addSkillCandidate({
      name,
      summary: best.content.replace(/\s+/g, ' ').trim().slice(0, 400),
      sourceMemory: best.id,
      sessionId,
    })
  } catch {
    /* db 方法未就绪/写失败：本轮不产候选（进化轮自然没得做，不影响反思） */
  }
}

export function buildReflectMessage(workspace: string, turnText: string, dir = '.meow-memory-next', sessionId?: string): ReturnType<typeof createUserMessage> {
  const db = getDb(workspace, dir)
  // 文案外置（v0.19.0）：prompts/zh/reflect.md，{projectList} 占位符填充；改文件下一次反思即生效。
  const prompt = resolveSlotText('reflect', { projectList: projectNamesText(db.listProjectNames()) })
  // 候选采集挂在这里而不是另设钩子：reflection 的唯一入口就是这个函数（index.ts 的
  // turn-stopping 调它），在本窗口的 lesson 刚写完之后跑，正是取素材的时机。
  // sessionId 可选：宿主还只传三个参数时退化为「本工作区库」范围——记忆库本来就按
  // 工作区分库，跨窗口的 lesson 同属一个项目，进候选池不算错，只是范围宽一点。
  captureSkillCandidate(db, sessionId)
  const text = `${REFLECT_MARKER} ${prompt}`
  return createUserMessage({ content: [{ type: 'text', text }], source: PLUGIN_SOURCE })
}

/** project 清单展示（原 buildBasePrompt 逻辑：空清单显示占位说明）。 */
function projectNamesText(projectNames: string[]): string {
  return projectNames.length > 0 ? projectNames.join(' / ') : keyedValue('labels', 'reflect.noProjects')
}

export { PLUGIN_SOURCE }
