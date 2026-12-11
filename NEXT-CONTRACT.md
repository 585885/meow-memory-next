# meow-memory next（0.34.0）接口契约

基线：本仓库 = 上游 0.33.3 浅克隆，`node build.mjs` 产物与线上 SHA256 逐字节一致。
目标：修掉元首提的四条 —— ① 检索翻出不相干的 ② 没记录泠晞的理解与情绪 ③ 反思要能自我进化成 skill ④ 性能。

## 全局约束（所有改动者必读）
- 只改自己名下的文件；跨文件接口以本契约为准，**不要顺手改别人的文件**。
- **不要运行 `node build.mjs` / `npm test`**（多个 agent 并发会互相覆盖 lib/）；由 lead 统一编译与测试。
- 类型注解只是 advisory：构建走 esbuild（不做类型检查），但**新增字段必须同时在接口与 SQL 两处对齐**。
- 中文注释风格与现有代码一致：写「为什么」不写「做了什么」。
- 兼容老库：任何 schema 变更都必须走 `upgrade()` 幂等补列，禁止假设新库。

## 一、db.ts 契约（由 db-engineer 独占）

### 1. 公共列扩展（COMMON_COLS 与 SCHEMAS 一并）
在 `COMMON_COLS` 末尾追加四列（顺序固定）：

```
  stance TEXT,
  affect TEXT,
  triggers TEXT NOT NULL DEFAULT '[]',
  domain TEXT
```

语义：
- `stance`：泠晞对这条记忆的理解/判断/立场（一句话，可为空）。
- `affect`：情绪标签，格式 `label:intensity`（如 `worry:3`、`joy:2`），可为空。
- `triggers`：JSON 数组字符串，3-5 条「什么样的提问该命中我」的反向问句。
- `domain`：受控命名空间标签，如 `dsh:插件`、`游戏:拉格朗日`、`文档:签名`，可为空。

### 2. 类型
`MemoryRow` 增加：`stance: string | null; affect: string | null; triggers: string; domain: string | null`
`MemoryPatch` 增加：`stance?: string | null; affect?: string | null; triggers?: string[]; domain?: string | null`

### 3. upgrade() 幂等补列
对每个 level，用 `PRAGMA table_info` 判缺，缺则：
`ALTER TABLE ${level} ADD COLUMN stance TEXT` / `affect TEXT` / `triggers TEXT NOT NULL DEFAULT '[]'` / `domain TEXT`
（SQLite 允许 ADD COLUMN 带 NOT NULL 仅当有 DEFAULT —— 这条已满足。）

### 4. 索引（新增，幂等）
```
每 level：CREATE INDEX IF NOT EXISTS idx_${level}_status ON ${level}(status)
每 level：CREATE INDEX IF NOT EXISTS idx_${level}_src ON ${level}(source_session)
每 level：CREATE INDEX IF NOT EXISTS idx_${level}_upd ON ${level}(updated_at)
有 project 列的层（project/fact/lesson/topic/rules）：idx_${level}_proj ON ${level}(project)
fact/lesson/topic/rules：idx_${level}_dom ON ${level}(domain)
```
全部在构造函数里建表之后执行一次 `ensureIndexes()` 私有方法。

### 5. insert / update 承载新字段
- `insert()`：四个新字段写入；`triggers` 传数组时 `JSON.stringify`，null/空写 `'[]'`。
- `update()`：`MemoryPatch.triggers` 为数组时序列化后再写。
- 读取（list/listSearchable/get）保持 `SELECT *`，让新列自然带出；**不要**手工挑列。

### 6. 新增方法（签名精确）
```ts
/** WAL 只增不减会把 -wal 撑到 GB 级；dream/退出时截断一次。失败不抛。 */
checkpoint(): void

/** dream_meta 里躺过大 JSON（单条 36 万字符实测）；超限的键删掉，返回删除条数。 */
pruneMeta(maxChars = 20000): number

/** dream_log 只留最近 keep 条，返回删除条数。 */
pruneDreamLog(keep = 200): number

/** 技能候选：reflection 里判为「可复用」的经验，等 dream 的进化轮消费。 */
addSkillCandidate(input: { name: string; summary: string; sourceMemory?: string | null; sessionId?: string | null }): string
listSkillCandidates(status?: string, limit?: number): Array<{ id: string; name: string; summary: string; source_memory: string | null; session_id: string | null; status: string; created_at: number; decided_at: number | null }>
setSkillCandidateStatus(id: string, status: 'pending' | 'written' | 'rejected'): boolean
```

`skill_candidates` 建表（构造函数内，幂等）：
```sql
CREATE TABLE IF NOT EXISTS skill_candidates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  source_memory TEXT,
  session_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  decided_at INTEGER
)
CREATE INDEX IF NOT EXISTS idx_skillcand_status ON skill_candidates(status, created_at)
```
id 用现成 `newId()`。

### 7. 验收（db-engineer 自检，不跑构建）
- 在临时目录用 `node` 直接 import `src/db.ts`？不行（TS）。改为：写一个一次性脚本 `C:\Agent\meow-memory-next\scripts\tmp-db-check.mjs`，用 `node --experimental-strip-types` 或直接用 esbuild 单文件打包后运行；**跑完删掉该脚本**。
- 关键断言：新库建表成功；老库（缺四列）经 upgrade() 后四列存在且 triggers 默认 `'[]'`；insert 后 list 能读回 stance/affect/triggers/domain；skill_candidates 增删查通。

## 二、bm25.ts 契约（由 lead 独占，db-engineer 不要动）

- `RankDoc` 增可选字段：`triggers?: string[]; stance?: string | null; domain?: string | null; cacheKey?: string`
- `search(query, docs, opts)` 新增 `opts.gate = { minScore?: number; minRatio?: number; minKeep?: number }`：
  `floor = max(minScore ?? 6, topScore * (minRatio ?? 0.45))`，保留 `score >= floor` 的，但**至少保 `minKeep ?? 3` 条**。（0.45 是实测定的：0.35 时 10 条基准查询保留 311 条、0.45 时 153 条，top1 一条没变。）
- 字段加权：keywords ×3、triggers ×2、domain ×2、content ×1、stance ×1（加权 token 多重集参与 BM25）。
- 缓存：`class TokenCache` 存 **`DocEntry { toks, tf, len, titleToks? }`**（不只是 token 数组——`tf` 才是耗时大头），`get(cacheKey, build: () => DocEntry): DocEntry`，Map 上限 4000，超限清一半（FIFO）。
- `df` 只统计查询词（`for (const term of qTerms) count docs with tf.has(term)`），不得再建全语料词表。

## 二·五、性能实测（真实库，751 条 active）

| 指标 | 0.33.3 | 0.34.0 |
| :--- | ---: | ---: |
| 单次 `memory_search` 打分 | 142 ms | **28 ms** |
| 4 条查询连跑（首轮/二轮） | 496 / 505 ms | 22 / 25 ms |
| 每消息命中链路（4 条消息） | 未测（同源重建 tf/df） | 62 ms 首轮 / 24 ms 后约 6ms/条 |
| 索引 | 0 | 31 |
| WAL | 4,639,152 B 不回收 | checkpoint 后 0 |

主要来源：`tf` 随分词缓存（原先每次查询重建 751 × ~600 token 的 Map）、`df` 只数查询词、老库 upgrade 后统一建索引、dream 收尾 checkpoint + 修剪元数据。

## 三、dream.ts / reflect.ts 契约（由 dream-engineer 独占）

- dream 轮次由 3 组（atomic / topic / project-summary）扩展为 **4 组**，新增 `kind: 'evolve'`，**排在 project-summary 之后**。
- 进化轮的输入：`db.listSkillCandidates('pending')` 里最近 20 条 + 本轮涉及的 lesson（可复用经验）。
- 进化轮的任务：判断哪条值得沉淀成 skill，**真的写文件**到 `<homeDir>/skills/<slug>/SKILL.md`（homeDir 从 config 拿，默认 `~/.dsh`），写完调 `db.setSkillCandidateStatus(id,'written')`；判定不值得的标 `rejected` 并写一行理由进 summary。
- 进化轮**必须可关**：config 新增 `evolve: { enabled: boolean, maxPerRound: number }`，默认 `{ enabled: true, maxPerRound: 2 }`。
- reflect 侧：把「这条经验可能可复用」判出来时，调 `db.addSkillCandidate({...})`（每轮最多 1 条，去重按 name）。
- prompt 槽位：新增 `dream-evolve.md`（zh/en/pt-br 三语），走现有 `resolveSlotText` 机制，占位符与现有槽位风格一致。
- i18n：`src/i18n/{zh,en,pt-br}.ts` + `keys.ts` 补齐新键；`scripts/check-lang.mjs` 必须过（三语键集一致）。

## 五、交付状态（2026-11-27，lead 汇总）

已落地并验证：
- `src/bm25.ts`：加权分词、`DocEntry` 缓存、gate（`DEFAULT_GATE`）、按分排序。
- `src/tools.ts`：remember 四新参（stance/affect/triggers/domain）、search 门槛+排序+`dropped`、update 不再假成功（`reason` 逐条说明）。
- `src/inject.ts`：首轮快照与命中注入都带 `我的理解：…（情绪 …）`；toDocs 提供 `cacheKey`。
- `src/db.ts`：四列 + `upgrade()` 幂等补列 + `ensureIndexes()`（31 个）+ `checkpoint/pruneMeta/pruneDreamLog` + `skill_candidates` 三方法。
- `src/dream.ts` / `src/reflect.ts`：4 组 dream（evolve 仅在有候选时跑）、候选登记与去重、按文件落盘反推 `written/rejected/kept`、SKILL.md 写入。
- `src/index.ts`：`evolve` 进 Config 与 LIVE_CONFIG_KEYS、五处配置线、dream 收尾维护块。
- `src/settings-page.ts`：新增「自我进化（写 skill）」分组（enabled / maxPerRound）。
- i18n 三语键集对齐（`check-lang` 通过）；README 三语与 CHANGELOG 已更新到 0.34.0。

验证：`node build.mjs` OK（lib/index.js 281.4kb / map 832.7kb）、`node test.mjs` **722 passed, 0 failed**、`npx tsc --noEmit` 改动行零错（仓库既有 364 条错误与本版无关，tsconfig 无 DOM lib）。

未做 / 已知限制：
- ~~存量 1223 条记忆的 triggers/domain 全空~~ → **已回填**：759 条 active 全部补齐（四批分工 + 独立校验 + SQL 直写、不动 updated_at），剩余 464 条为 archived/stale，不参与检索。
- ~~装进 profile 需备份且重启才生效~~ → **已装**（2026-11-27 22:56）：整包备份 `C:/Agent/tmp/meow-memory-0.34.0-backup-20261127145600`，profile 内 `lib/index.js` sha `51f5c1adbabf8456` 与仓库一致，`client.js` `4652ea422e058347` 一致，四份 zh 提示词齐备，bundle 内含 `minRatio: 0.45`；三语提示词占位符比对 lost/added 均为空。**重启 DSH 后生效**（同时让 TokenCache 失效，否则回填的 triggers/domain 不参与打分）。
- ~~发布前删除临时文件~~ → **已清**：探针与批次全部移出仓库到 `C:/Agent/tmp/mm-0.34.0-assets/`；仓库未跟踪文件只剩 `NEXT-CONTRACT.md`、`scripts/link-runtime.mjs`、三语 `src/prompts/*/dream-evolve.md`。
- 未做：仓库未 `git commit`（是否提交/发上游待定）；归档态 464 条不参与检索，暂不回填。
