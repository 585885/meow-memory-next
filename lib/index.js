// src/index.ts
import { boundContextSummary, createUserMessage as createUserMessage3 } from "@deepseek-ai/dsh-llm";
import z from "@deepseek-ai/schemastery";
import { appendFileSync as appendFileSync3, existsSync as existsSync9, mkdirSync as mkdirSync6, readFileSync as readFileSync8, renameSync as renameSync6, statSync as statSync3, unlinkSync, writeFileSync as writeFileSync5 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { dirname as dirname6, join as join10 } from "node:path";

// src/db.ts
import { randomUUID } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync3, renameSync as renameSync3, statSync } from "node:fs";
import { dirname as dirname3, join as join4 } from "node:path";
import { DatabaseSync } from "node:sqlite";

// src/prompt-loader.ts
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { join as join2, dirname as dirname2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/home-dir.ts
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
var DEFAULT_HOME_DIR = join(homedir(), ".meow-memory-next");
function envHomeDir() {
  const v = process.env.MEOW_MEMORY_NEXT_HOME?.trim();
  if (v === void 0 || v === "") return void 0;
  const r = resolve(v);
  if (r === dirname(r) || r === resolve(homedir())) return void 0;
  return r;
}
function homePointerFile() {
  return join(dshHomeDir(), "storages", "meow-memory-next-home.json");
}
function readHomePointer() {
  try {
    const parsed = JSON.parse(readFileSync(homePointerFile(), "utf8"));
    if (typeof parsed.homeDir !== "string") return void 0;
    const r = resolve(parsed.homeDir.trim());
    if (!isAbsolute(r) || r === dirname(r) || r === resolve(homedir()) || !existsSync(r)) return void 0;
    return r;
  } catch {
    return void 0;
  }
}
function fallbackHomeDir() {
  return envHomeDir() ?? readHomePointer() ?? DEFAULT_HOME_DIR;
}
var active = fallbackHomeDir();
function activeHomeDir() {
  return active;
}
function setActiveHomeDir(dir) {
  active = dir;
}
function dshHomeDir() {
  return process.env.DSH_HOME || join(homedir(), ".dsh");
}
function pluginRootDir() {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}
function homeDirPresets() {
  return {
    default: DEFAULT_HOME_DIR,
    "dsh-storage": join(dshHomeDir(), "storages", "meow-memory-next"),
    "plugin-root": join(pluginRootDir(), "storage")
  };
}
function resolveHomeDir(value) {
  if (typeof value !== "string") return fallbackHomeDir();
  const v = value.trim();
  if (v === "" || v === "default") return fallbackHomeDir();
  if (v === "dsh-storage" || v === "plugin-root") return homeDirPresets()[v];
  if (!isAbsolute(v)) return fallbackHomeDir();
  const r = resolve(v);
  if (r === dirname(r)) return fallbackHomeDir();
  if (r === resolve(homedir())) return fallbackHomeDir();
  return r;
}
function countFiles(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(join(dir, e.name));
    else n++;
  }
  return n;
}
function switchHomeDir(target, now = (/* @__PURE__ */ new Date()).toISOString()) {
  const from = active;
  const to = resolve(target);
  if (to === from) return { changed: false, migrated: false, mode: "same", files: 0, from, to };
  try {
    if (existsSync(to) && readdirSync(to).length > 0) {
      active = to;
      return { changed: true, migrated: false, mode: "reused-nonempty", files: 0, from, to };
    }
    let files = 0;
    try {
      files = countFiles(from);
    } catch {
    }
    if (existsSync(to)) {
      try {
        rmdirSync(to);
      } catch {
      }
    }
    let mode = "copy";
    if (!existsSync(to)) {
      mkdirSync(dirname(to), { recursive: true });
      try {
        renameSync(from, to);
        mode = "rename";
      } catch {
      }
    }
    if (mode === "copy") {
      mkdirSync(to, { recursive: true });
      cpSync(from, to, { recursive: true, force: false, errorOnExist: false });
    }
    active = to;
    try {
      const ptr = homePointerFile();
      if (isAbsolute(ptr)) {
        mkdirSync(dirname(ptr), { recursive: true });
        writeFileSync(
          ptr,
          JSON.stringify({ homeDir: to, migratedFrom: from, migratedAt: now, mode, files }, null, 1),
          "utf8"
        );
      }
    } catch {
    }
    try {
      writeFileSync(
        join(to, "home-dir.json"),
        JSON.stringify({ migratedFrom: from, migratedAt: now, mode, files }, null, 1),
        "utf8"
      );
    } catch {
    }
    return { changed: true, migrated: true, mode, files, from, to };
  } catch (e) {
    return {
      changed: false,
      migrated: false,
      mode: "failed",
      files: 0,
      from,
      to,
      error: e instanceof Error ? e.message : String(e)
    };
  }
}

// src/prompt-loader.ts
var PROMPTS_DIR = join2(dirname2(fileURLToPath2(import.meta.url)), "prompts");
function overrideDir() {
  return join2(activeHomeDir(), "prompts");
}
var DEFAULT_LANG = "zh";
var currentLang = DEFAULT_LANG;
function setPromptLang(lang) {
  currentLang = lang;
}
function getPromptLang() {
  return currentLang;
}
var SLOTS = [
  "system-guide",
  "reflect",
  "dream-header",
  "dream-atomic",
  "dream-topic",
  "dream-project-summary",
  "dream-evolve",
  "welcome-guide",
  "first-create-notice",
  "external-memory-notice",
  "labels",
  "tools"
];
var SLOT_PARAMS = {
  reflect: ["projectList"],
  "dream-header": ["timestamp", "idx", "total", "roundKind"],
  "dream-topic": ["list"],
  "dream-project-summary": ["projects"],
  "welcome-guide": ["homePath"]
};
function readSlotFile(slot, lang) {
  const read = (p) => readFileSync2(p, "utf8").replace(/\s+$/, "").replace(/\\_/g, "_");
  const override = join2(overrideDir(), lang, `${slot}.md`);
  if (existsSync2(override)) return read(override);
  if (lang !== DEFAULT_LANG) {
    const primary = join2(PROMPTS_DIR, lang, `${slot}.md`);
    if (existsSync2(primary)) return read(primary);
  }
  return read(join2(PROMPTS_DIR, DEFAULT_LANG, `${slot}.md`));
}
function fillTemplate(text, params = {}) {
  let out = text;
  for (const [k, v] of Object.entries(params)) out = out.replaceAll(`{${k}}`, () => v);
  return out;
}
function parseKeyValueText(text) {
  const map = /* @__PURE__ */ new Map();
  let cur = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (line.startsWith("- ")) {
      const sep = line.indexOf(": ");
      if (sep > 2) {
        cur = line.slice(2, sep);
        map.set(cur, line.slice(sep + 2));
        continue;
      }
    }
    if (cur !== null && line.startsWith("  ") && line.trim().length > 0) {
      map.set(cur, `${map.get(cur)}
${line.trimStart()}`);
    }
  }
  return map;
}
function resolveSlotText(slot, params = {}, lang = getPromptLang()) {
  const required = SLOT_PARAMS[slot] ?? [];
  for (const p of required) {
    if (!(p in params)) throw new Error(`[meow-memory-next] \u69FD\u4F4D ${slot} \u7F3A\u5C11\u5FC5\u9700\u5360\u4F4D\u7B26 {${p}}`);
  }
  return fillTemplate(readSlotFile(slot, lang), params);
}
function keyedValue(slot, key, lang = getPromptLang()) {
  const v = resolveKeyedText(slot, lang).get(key);
  if (v === void 0) throw new Error(`[meow-memory-next] prompt \u6587\u6848\u7F3A\u5931\uFF1A${slot}.md \u7684 "${key}"`);
  return v;
}
function resolveKeyedText(slot, lang = getPromptLang()) {
  return parseKeyValueText(readSlotFile(slot, lang));
}

// src/trust.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync3, mkdirSync as mkdirSync2, readFileSync as readFileSync3, readdirSync as readdirSync2, renameSync as renameSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join3 } from "node:path";
function normalizeWorkspacePath(p) {
  return p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}
var markersDir = null;
function enableWorkspaceTrust(homeDir = activeHomeDir()) {
  const dir = join3(homeDir, "trusted-workspaces");
  try {
    mkdirSync2(dir, { recursive: true });
    markersDir = dir;
  } catch {
    markersDir = null;
  }
}
function disableWorkspaceTrust() {
  markersDir = null;
}
function markerPath(ws) {
  const hash = createHash("sha256").update(normalizeWorkspacePath(ws)).digest("hex");
  return join3(markersDir, `${hash}.json`);
}
function readMarker(ws) {
  try {
    const parsed = JSON.parse(readFileSync3(markerPath(ws), "utf8"));
    if (parsed === null || typeof parsed !== "object" || typeof parsed.path !== "string") return void 0;
    return parsed;
  } catch {
    return void 0;
  }
}
function writeMarker(ws, marker) {
  const target = markerPath(ws);
  const tmp = `${target}.tmp`;
  writeFileSync2(tmp, JSON.stringify(marker, null, 1), "utf8");
  renameSync2(tmp, target);
}
function isTrustedWorkspace(ws) {
  if (markersDir === null) return true;
  const marker = readMarker(ws);
  return marker !== void 0 && typeof marker.trustedAt === "number";
}
function isUntrustedMemoryWorkspace(ws) {
  return !isTrustedWorkspace(ws);
}
function trustWorkspace(ws, source = "meow-trust") {
  if (markersDir === null) return false;
  try {
    const existing = readMarker(ws);
    if (existing !== void 0 && typeof existing.trustedAt === "number") return true;
    writeMarker(ws, { ...existing, path: ws, trustedAt: Date.now(), trustedSource: source });
    return true;
  } catch {
    return false;
  }
}
var CREATION_DIR_IGNORE = /* @__PURE__ */ new Set(["memory.db", "memory.db-wal", "memory.db-shm", "memory.db.tmp", "dream-debug.log"]);
function registerCreatedWorkspace(workspace, dir) {
  if (markersDir === null) return;
  if (isTrustedWorkspace(workspace)) return;
  try {
    const dirPath = join3(workspace, dir);
    if (existsSync3(dirPath)) {
      for (const entry of readdirSync2(dirPath)) {
        if (!CREATION_DIR_IGNORE.has(entry)) return;
      }
    }
    trustWorkspace(workspace, "created-empty");
  } catch {
  }
}
function hasExternalNoticeShown(ws) {
  if (markersDir === null) return true;
  return typeof readMarker(ws)?.noticedAt === "number";
}
function markExternalNoticeShown(ws) {
  if (markersDir === null) return;
  try {
    const existing = readMarker(ws);
    if (existing === void 0) {
      writeMarker(ws, { path: ws, noticedAt: Date.now() });
    } else if (typeof existing.noticedAt !== "number") {
      writeMarker(ws, { ...existing, noticedAt: Date.now() });
    }
  } catch {
  }
}
function seedTrustedWorkspaces(indexFile = join3(activeHomeDir(), "window-index.json")) {
  if (markersDir === null) return { trusted: 0, listed: 0 };
  let parsed;
  try {
    parsed = JSON.parse(readFileSync3(indexFile, "utf8"));
  } catch {
    return { trusted: 0, listed: 0 };
  }
  if (parsed === null || typeof parsed !== "object") return { trusted: 0, listed: 0 };
  const workspaces = /* @__PURE__ */ new Set();
  for (const ws of Object.values(parsed)) {
    if (typeof ws === "string" && ws.length > 0) workspaces.add(ws);
  }
  let trusted = 0;
  for (const ws of workspaces) {
    if (trustWorkspace(ws, "window-index-seed")) trusted += 1;
  }
  return { trusted, listed: workspaces.size };
}
function trustGateEnabled() {
  return markersDir !== null;
}

// src/db.ts
var LEVELS = ["soul", "user", "project", "fact", "lesson", "topic", "rules"];
var PROJECT_FIELD_LEVELS = ["project", "fact", "lesson", "topic", "rules"];
var DOMAIN_LEVELS = ["fact", "lesson", "topic", "rules"];
var PROJECT_SUBCATEGORIES = ["overview", "structure", "decisions", "quotes", "ops", "todo"];
var lbl = (key, params) => fillTemplate(keyedValue("labels", key), params);
function relativeTime(ms) {
  if (!ms) return lbl("time.none");
  const diff = Date.now() - ms;
  if (diff < 6e4) return lbl("time.justNow");
  if (diff < 36e5) return lbl("time.minutes", { n: String(Math.floor(diff / 6e4)) });
  if (diff < 864e5) return lbl("time.hours", { n: String(Math.floor(diff / 36e5)) });
  if (diff < 30 * 864e5) return lbl("time.days", { n: String(Math.floor(diff / 864e5)) });
  return new Date(ms).toISOString().slice(0, 10);
}
var GLOBAL_PROJECT_CANON = "\u5168\u5C40";
var markerCache = null;
function globalProjectMarker() {
  const lang = getPromptLang();
  if (markerCache !== null && markerCache.lang === lang) return markerCache.marker;
  let marker;
  try {
    marker = lbl("project.global");
  } catch {
    marker = GLOBAL_PROJECT_CANON;
  }
  markerCache = { lang, marker };
  return marker;
}
var GLOBAL_PROJECT_CANON_EN = "global";
function isGlobalProject(field) {
  if (field === null) return false;
  const trimmed = field.trim();
  if (trimmed === GLOBAL_PROJECT_CANON) return true;
  if (trimmed.toLowerCase() === GLOBAL_PROJECT_CANON_EN) return true;
  return trimmed.toLowerCase() === globalProjectMarker().toLowerCase();
}
function isGlobalScope(field) {
  if (field === null) return true;
  const trimmed = field.trim();
  return trimmed === "" || isGlobalProject(trimmed);
}
function projectList(field) {
  if (!field || isGlobalProject(field)) return [];
  return field.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
}
function projectCovers(field, name2) {
  if (field === null || isGlobalProject(field)) return true;
  return projectList(field).includes(name2);
}
function projectLabel(field) {
  if (isGlobalProject(field)) return globalProjectMarker();
  if (field === null || field === "") return lbl("project.unlabeled");
  return projectList(field).join("/");
}
function newId(now = Date.now()) {
  const t = now.toString(36).padStart(9, "0");
  return t + "-" + randomUUID().replace(/-/g, "").slice(0, 26);
}
function triggersToJson(v) {
  if (Array.isArray(v)) return v.length > 0 ? JSON.stringify(v) : "[]";
  if (typeof v === "string" && v.trim() !== "") {
    try {
      return Array.isArray(JSON.parse(v)) ? v : "[]";
    } catch {
      return "[]";
    }
  }
  return "[]";
}
var COMMON_COLS = `
  id TEXT PRIMARY KEY,
  title TEXT,
  content TEXT NOT NULL,
  importance INTEGER NOT NULL DEFAULT 1,
  keywords TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  source_session TEXT,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_verified_at INTEGER,
  last_accessed_at INTEGER,
  refuted_by TEXT,
  editHistory_infoFrom TEXT,
  stance TEXT,
  affect TEXT,
  triggers TEXT NOT NULL DEFAULT '[]',
  domain TEXT
`;
var SCHEMAS = {
  soul: `CREATE TABLE IF NOT EXISTS soul (${COMMON_COLS})`,
  user: `CREATE TABLE IF NOT EXISTS user (${COMMON_COLS})`,
  project: `CREATE TABLE IF NOT EXISTS project (${COMMON_COLS},
    project TEXT NOT NULL,
    subcategory TEXT)`,
  fact: `CREATE TABLE IF NOT EXISTS fact (${COMMON_COLS},
    project TEXT)`,
  lesson: `CREATE TABLE IF NOT EXISTS lesson (${COMMON_COLS},
    corrected INTEGER NOT NULL DEFAULT 0,
    project TEXT)`,
  topic: `CREATE TABLE IF NOT EXISTS topic (${COMMON_COLS},
    goal TEXT,
    project TEXT)`,
  rules: `CREATE TABLE IF NOT EXISTS rules (${COMMON_COLS},
    project TEXT)`
  // project 可空：null=全局准则（高 importance 全量注入），非空=项目特定（memory_project 注入）
};
function memoryDbPath(workspace, dir = ".meow-memory-next") {
  return join4(workspace, dir, "memory.db");
}
var MemoryDb = class {
  db;
  path;
  /** #104：node:sqlite 的连接在长会话/WAL 反复增长/外部 checkpoint 后可能进入不可用
   *  状态（此后每条语句抛 "disk I/O error"），而库文件本身完好（integrity_check ok、
   *  外部进程可写）——重启即恢复证明只需重建连接。所有运行时语句经此包装：命中
   *  瞬时失效（disk I/O / locked / not open）时重连一次并重放本条语句。
   *  prepare 放在 try 内：连接已死时 prepare 本身就会抛，同样走重连。 */
  p(sql) {
    const exec = (m, args) => {
      try {
        return this.db.prepare(sql)[m](...args);
      } catch (e) {
        const msg = String(e?.message ?? e);
        if (!/disk I\/O|database is locked|not open/i.test(msg)) throw e;
        try {
          this.db.close();
        } catch {
        }
        this.db = new DatabaseSync(this.path);
        this.db.exec("PRAGMA journal_mode = WAL");
        this.db.exec("PRAGMA busy_timeout = 5000");
        return this.db.prepare(sql)[m](...args);
      }
    };
    return {
      run: (...args) => exec("run", args),
      get: (...args) => exec("get", args),
      all: (...args) => exec("all", args)
    };
  }
  constructor(path) {
    this.path = path;
    mkdirSync3(dirname3(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA busy_timeout = 5000");
    for (const level of LEVELS) this.db.exec(SCHEMAS[level]);
    this.db.exec(`CREATE TABLE IF NOT EXISTS dream_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_at INTEGER NOT NULL,
      summary TEXT,
      changes TEXT,
      note TEXT
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS windows (
      session_id TEXT PRIMARY KEY,
      workspace TEXT,
      last_event_time INTEGER,
      last_dream_time INTEGER,
      dream_owner TEXT,
      dream_started_at INTEGER,
      dream_progress_at INTEGER,
      dream_group_idx INTEGER,
      dream_T INTEGER
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS dream_meta (
      key TEXT PRIMARY KEY,
      value INTEGER
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS dream_skip (
      session_id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      skip_dream INTEGER NOT NULL DEFAULT 1,
      skip_inject INTEGER NOT NULL DEFAULT 0,
      skip_write INTEGER NOT NULL DEFAULT 0
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS skill_candidates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      summary TEXT NOT NULL,
      source_memory TEXT,
      session_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      decided_at INTEGER
    )`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_skillcand_status ON skill_candidates(status, created_at)`);
    this.upgrade();
    this.ensureIndexes();
  }
  /** 幂等升级：缺列补列；旧 UUID id 按 created_at 重排为时间前缀 id；
   *  v0.7.0：dream_at 列并入 updated_at（记忆时间戳=最后更新时间）后删除。 */
  upgrade() {
    for (const level of LEVELS) {
      const cols = new Set(
        this.p(`PRAGMA table_info(${level})`).all().map((c) => c.name)
      );
      if (cols.has("dream_at")) {
        this.db.exec(`UPDATE ${level} SET updated_at = MAX(COALESCE(updated_at, 0), COALESCE(dream_at, 0)) WHERE dream_at IS NOT NULL`);
        this.db.exec(`ALTER TABLE ${level} DROP COLUMN dream_at`);
      }
      this.db.exec(
        `UPDATE ${level} SET updated_at = CAST(strftime('%s', updated_at) AS INTEGER) * 1000
         WHERE typeof(updated_at) = 'text' AND strftime('%s', updated_at) IS NOT NULL`
      );
      this.db.exec(
        `UPDATE ${level} SET updated_at = CASE WHEN typeof(created_at) = 'integer' THEN created_at ELSE 0 END
         WHERE typeof(updated_at) = 'text'`
      );
      if (level === "project" && !cols.has("subcategory")) this.addColumn(level, "subcategory", "TEXT");
      if (level === "topic" && !cols.has("project")) this.addColumn(level, "project", "TEXT");
      if (!cols.has("editHistory_infoFrom")) this.addColumn(level, "editHistory_infoFrom", "TEXT");
      if (!cols.has("last_verified_at")) this.migrateLastVerified(level);
      if (!cols.has("refuted_by")) this.addColumn(level, "refuted_by", "TEXT");
      if (!cols.has("stance")) this.addColumn(level, "stance", "TEXT");
      if (!cols.has("affect")) this.addColumn(level, "affect", "TEXT");
      if (!cols.has("triggers")) this.addColumn(level, "triggers", "TEXT NOT NULL DEFAULT '[]'");
      if (!cols.has("domain")) this.addColumn(level, "domain", "TEXT");
      const legacy = this.p(`SELECT id FROM ${level}`).all();
      for (const { id } of legacy) {
        if (/^[0-9a-z]{9}-/.test(id)) continue;
        const created = this.p(`SELECT created_at FROM ${level} WHERE id = ?`).get(id).created_at;
        this.p(`UPDATE ${level} SET id = ? WHERE id = ?`).run(newId(created), id);
      }
    }
    const wCols = new Set(
      this.p("PRAGMA table_info(windows)").all().map((c) => c.name)
    );
    for (const [col, ddl] of [
      ["dream_owner", "TEXT"],
      ["dream_started_at", "INTEGER"],
      ["dream_progress_at", "INTEGER"],
      ["dream_group_idx", "INTEGER"],
      ["dream_T", "INTEGER"]
    ]) {
      if (!wCols.has(col)) this.addColumn("windows", col, ddl);
    }
    for (const col of ["last_event_time", "last_dream_time"]) {
      this.db.exec(
        `UPDATE windows SET ${col} = CAST(strftime('%s', ${col}) AS INTEGER) * 1000
         WHERE typeof(${col}) = 'text' AND strftime('%s', ${col}) IS NOT NULL`
      );
      this.db.exec(`UPDATE windows SET ${col} = NULL WHERE typeof(${col}) = 'text'`);
    }
    if (wCols.has("dream_pending")) {
      this.db.exec(`UPDATE windows SET dream_owner = 'legacy-pending', dream_started_at = 0, dream_progress_at = 0, dream_group_idx = 0, dream_T = last_event_time WHERE dream_pending = 1 AND dream_owner IS NULL`);
    }
    const sCols = new Set(
      this.p("PRAGMA table_info(dream_skip)").all().map((c) => c.name)
    );
    for (const [col, ddl] of [
      ["skip_dream", "INTEGER NOT NULL DEFAULT 1"],
      ["skip_inject", "INTEGER NOT NULL DEFAULT 0"],
      ["skip_write", "INTEGER NOT NULL DEFAULT 0"]
    ]) {
      if (!sCols.has(col)) this.addColumn("dream_skip", col, ddl);
    }
  }
  /** 幂等补列：列已存在 / 另一个实例抢先补上（"duplicate column name"）都视为成功。
   *  多实例共享同一个 memory.db 是设计内场景，两实例同时打开老库时都会尝试补列——
   *  这里绝不能因为对方先补上就把自己的库打开搞崩。其它错误（锁超时、磁盘满）照抛。 */
  addColumn(table, col, ddl) {
    try {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
      return true;
    } catch (e) {
      const msg = String(e?.message ?? e);
      if (/duplicate column name/i.test(msg)) return false;
      throw e;
    }
  }
  /** v0.34.0 迁移：补 last_verified_at 列 + 按 updated_at 回填（「上次确认」=旧口径的
   *  最后更新时间）。三条安全约束：
   *  ① 写事务里做（BEGIN IMMEDIATE 先拿写锁，锁内复查列是否存在）——并发的另一个实例
   *     要么在我们之前整段提交（我们复查到列，跳过），要么在我们之后（它复查到列，跳过），
   *     不会两边同时 ALTER；
   *  ② 只填 NULL、不覆盖任何已有值，也不碰其它任何列（失败最坏结果是这列没有值=
   *     "从未复查"，展示上少一行，不是数据损坏）；
   *  ③ 提交前自检回填结果类型（必须是整型，脏 updated_at 已在前面被规范化），不对就
   *     整体回滚并抛错——宁可这次开库失败，也不把坏值写进用户库。 */
  migrateLastVerified(level) {
    this.p("BEGIN IMMEDIATE").run();
    try {
      const nowCols = new Set(
        this.p(`PRAGMA table_info(${level})`).all().map((c) => c.name)
      );
      if (!nowCols.has("last_verified_at")) {
        this.db.exec(`ALTER TABLE ${level} ADD COLUMN last_verified_at INTEGER`);
        this.db.exec(`UPDATE ${level} SET last_verified_at = CAST(updated_at AS INTEGER) WHERE last_verified_at IS NULL`);
        const bad = this.p(
          `SELECT COUNT(*) AS n FROM ${level} WHERE last_verified_at IS NOT NULL AND typeof(last_verified_at) != 'integer'`
        ).get();
        if (bad.n > 0) throw new Error(`last_verified_at \u56DE\u586B\u51FA\u73B0\u975E\u6574\u578B\u503C\uFF08${bad.n} \u884C\uFF09\uFF0C\u5DF2\u56DE\u6EDA`);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
      }
      throw e;
    }
  }
  /** 索引：每条用户消息都要按 status 扫整层、dream 收尾按 source_session 扫全表、
   *  project/domain 过滤同理——条目上量后这些全表扫描是注入链路的抖动来源。
   *  IF NOT EXISTS 幂等：老库首次打开即补建，不额外维护 schema 版本号。 */
  ensureIndexes() {
    for (const level of LEVELS) {
      this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${level}_status ON ${level}(status)`);
      this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${level}_src ON ${level}(source_session)`);
      this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${level}_upd ON ${level}(updated_at)`);
      if (PROJECT_FIELD_LEVELS.includes(level)) {
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${level}_proj ON ${level}(project)`);
      }
      if (DOMAIN_LEVELS.includes(level)) {
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${level}_dom ON ${level}(domain)`);
      }
    }
  }
  /** 新库（memories 全空）判定：迁移只在库刚创建时执行一次。 */
  isFresh() {
    const row = this.p("SELECT COUNT(*) AS n FROM soul").get();
    return row.n === 0;
  }
  /** VACUUM INTO 一致性快照到目标路径（#37 可选备份；目标已存在会抛，调用方先轮转）。
   *  WAL 下安全：快照含 WAL 内容，读连接一致性由 SQLite 保证。 */
  vacuumInto(target) {
    this.db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  }
  // triggers 入参放宽：patch 语义下是数组，行快照回写时是已序列化串，两处都在 triggersToJson 收口。
  insert(row) {
    const now = Date.now();
    const full = {
      id: row.id ?? newId(now),
      level: row.level,
      title: row.title ?? null,
      content: row.content,
      importance: row.importance ?? 1,
      keywords: row.keywords ?? [],
      status: row.status ?? "active",
      corrected: row.corrected ?? 0,
      project: row.project ?? null,
      subcategory: row.subcategory ?? null,
      goal: row.goal ?? null,
      source_session: row.source_session ?? null,
      hit_count: row.hit_count ?? 0,
      created_at: row.created_at ?? now,
      updated_at: row.updated_at ?? now,
      last_verified_at: row.last_verified_at ?? null,
      last_accessed_at: row.last_accessed_at ?? null,
      refuted_by: row.refuted_by ?? null,
      editHistory_infoFrom: row.editHistory_infoFrom ?? null,
      stance: row.stance ?? null,
      affect: row.affect ?? null,
      // insert 的入参可能是数组也可能是已序列化串（行快照回写），统一在这里归一。
      triggers: triggersToJson(row.triggers),
      domain: row.domain ?? null
    };
    this.db.prepare(
      `INSERT INTO ${full.level} (id, title, content, importance, keywords, status, source_session, hit_count, created_at, updated_at, last_verified_at, last_accessed_at, refuted_by, editHistory_infoFrom, stance, affect, triggers, domain
          ${full.level === "project" ? ", project, subcategory" : ""}
          ${full.level === "fact" || full.level === "lesson" || full.level === "rules" ? ", project" : ""}
          ${full.level === "lesson" ? ", corrected" : ""}
          ${full.level === "topic" ? ", goal, project" : ""}
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          ${full.level === "project" ? ", ?, ?" : ""}
          ${full.level === "fact" || full.level === "lesson" || full.level === "rules" ? ", ?" : ""}
          ${full.level === "lesson" ? ", ?" : ""}
          ${full.level === "topic" ? ", ?, ?" : ""}
        )`
    ).run(
      full.id,
      full.title,
      full.content,
      full.importance,
      JSON.stringify(full.keywords),
      full.status,
      full.source_session,
      full.hit_count,
      full.created_at,
      full.updated_at,
      full.last_verified_at,
      full.last_accessed_at,
      full.refuted_by,
      full.editHistory_infoFrom,
      full.stance,
      full.affect,
      full.triggers,
      full.domain,
      ...full.level === "project" ? [full.project ?? "", full.subcategory] : [],
      ...full.level === "fact" || full.level === "lesson" || full.level === "rules" ? [full.project] : [],
      ...full.level === "lesson" ? [full.corrected] : [],
      ...full.level === "topic" ? [full.goal, full.project] : []
    );
    return full;
  }
  /** 跨表定位（UUID 全局唯一，扫描全部表）。id 支持前缀匹配——短 id 是**模型截断
   *  输出**的容错通道（#123 澄清：检索/注入/回执给的都是完整 id，不存在「设计上的
   *  截断 id」）；**前缀命中多条时静默取第一条**，只配首条即正确的展示场景，
   *  写路径与读取必须走 findByIdAll 做歧义守卫（#62/#123）。 */
  findById(id) {
    const prefix = id.length < 36;
    for (const level of LEVELS) {
      const sql = prefix ? `SELECT * FROM ${level} WHERE id LIKE ?` : `SELECT * FROM ${level} WHERE id = ?`;
      const r = this.p(sql).get(prefix ? `${id}%` : id);
      if (r) return { row: this.fromRow(level, r), level };
    }
    return void 0;
  }
  /** 短 id 全量解析（#62）：返回全部前缀命中（跨表）。findById 首条语义只配只读展示；
   *  写路径必须走这里做歧义拒绝——findById 首条 + 拿解析出的全 id 去 update，会绕过
   *  update 内部的 LIKE 歧义守卫，静默改错条目。 */
  findByIdAll(id) {
    const prefix = id.length < 36;
    const out = [];
    for (const level of LEVELS) {
      const sql = prefix ? `SELECT * FROM ${level} WHERE id LIKE ?` : `SELECT * FROM ${level} WHERE id = ?`;
      const rows = this.p(sql).all(prefix ? `${id}%` : id);
      for (const r of rows) out.push({ row: this.fromRow(level, r), level });
    }
    return out;
  }
  update(level, id, patch) {
    const sets = [];
    const args = [];
    let contentChanged = false;
    const push = (col, val, content = false) => {
      sets.push(`${col} = ?`);
      args.push(val);
      if (content) contentChanged = true;
    };
    if (patch.content !== void 0) push("content", patch.content, true);
    if (patch.title !== void 0) push("title", patch.title, true);
    if (patch.importance !== void 0) push("importance", patch.importance);
    if (patch.keywords !== void 0) push("keywords", JSON.stringify(patch.keywords));
    if (patch.status !== void 0) push("status", patch.status, true);
    if (patch.corrected !== void 0 && level === "lesson") push("corrected", patch.corrected);
    if (patch.project !== void 0 && (level === "project" || level === "fact" || level === "lesson" || level === "rules")) {
      push("project", patch.project);
    }
    if (patch.subcategory !== void 0 && level === "project") push("subcategory", patch.subcategory);
    if (patch.goal !== void 0 && level === "topic") push("goal", patch.goal, true);
    if (patch.editHistory !== void 0) push("editHistory_infoFrom", patch.editHistory);
    if (patch.stance !== void 0) push("stance", patch.stance);
    if (patch.affect !== void 0) push("affect", patch.affect);
    if (patch.triggers !== void 0) push("triggers", triggersToJson(patch.triggers));
    if (patch.domain !== void 0) push("domain", patch.domain);
    if (patch.refuted_by !== void 0) push("refuted_by", patch.refuted_by);
    if (patch.project !== void 0 && level === "topic") push("project", patch.project);
    if (sets.length === 0) return false;
    if (contentChanged) push("updated_at", Date.now());
    let targetId = id;
    if (id.length < 36) {
      const matches = this.p(`SELECT id FROM ${level} WHERE id LIKE ?`).all(`${id}%`);
      if (matches.length > 1) {
        console.warn(`[meow-memory-next] update \u62D2\u7EDD\u6B67\u4E49\u77ED id\uFF1A${level} \u524D\u7F00 "${id}" \u547D\u4E2D ${matches.length} \u884C\uFF0C\u8BF7\u7528\u5B8C\u6574 id`);
        return false;
      }
      if (matches.length === 0) return false;
      targetId = matches[0].id;
    }
    const res = this.p(`UPDATE ${level} SET ${sets.join(", ")} WHERE id = ?`).run(...args, targetId);
    return res.changes > 0;
  }
  list(level, opts = {}) {
    const where = [];
    const args = [];
    if (opts.status) {
      where.push("status = ?");
      args.push(opts.status);
    }
    if (opts.project !== void 0 && (level === "project" || level === "fact" || level === "lesson" || level === "rules")) {
      where.push("project = ?");
      args.push(opts.project);
    }
    const sql = `SELECT * FROM ${level}${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC`;
    const rows = this.p(sql).all(...args);
    return rows.map((r) => this.fromRow(level, r));
  }
  /** 全部 active 条目（dream / 注入用），按 level 分组。 */
  allActive() {
    const out = {};
    for (const level of LEVELS) out[level] = this.list(level, { status: "active" });
    return out;
  }
  /** 可检索条目：active 全部；project.subcategory='todo' 的 stale 视为 done 参与检索。
   *  （用户拍板：todo 过时=finish 可检索，其他类别过时不检索。） */
  listSearchable(level) {
    const active2 = this.list(level, { status: "active" });
    if (level !== "project") return active2;
    const todoDone = this.p(`SELECT * FROM project WHERE status = 'stale' AND subcategory = 'todo'`).all().map((r) => this.fromRow("project", r));
    return [...active2, ...todoDone];
  }
  bumpHit(level, id) {
    this.p(`UPDATE ${level} SET hit_count = hit_count + 1, last_accessed_at = ? WHERE id = ?`).run(
      Date.now(),
      id
    );
  }
  count(level) {
    const row = this.p(`SELECT COUNT(*) AS n FROM ${level}`).get();
    return row.n;
  }
  /** 全部出现过（含已过时）的项目名：project/fact/lesson/topic/rules 五表的 project 列并集
   *  （多值逗号分隔展开；全局标记不是项目，projectList 已排除）。供记忆导引列出"用户的所有 project"。 */
  listProjectNames() {
    const names = /* @__PURE__ */ new Set();
    for (const level of ["project", "fact", "lesson", "topic", "rules"]) {
      const rows = this.p(`SELECT project FROM ${level} WHERE project IS NOT NULL AND project != ''`).all();
      for (const r of rows) for (const n of projectList(r.project)) names.add(n);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }
  logDream(summary, changes, note = "") {
    this.db.prepare("INSERT INTO dream_log (run_at, summary, changes, note) VALUES (?, ?, ?, ?)").run(Date.now(), summary, JSON.stringify(changes), note);
  }
  recentDream(hours) {
    const row = this.db.prepare("SELECT run_at FROM dream_log ORDER BY run_at DESC LIMIT 1").get();
    if (!row) return false;
    return Date.now() - row.run_at < hours * 36e5;
  }
  // ── 运维：WAL 截断与元数据瘦身（v0.34.0 性能）──────────────────────────
  /** WAL 只增不减会把 -wal 撑到 GB 级（长会话实测）；dream/退出时截断一次。
   *  失败不抛：截断是止损动作，写锁被别的实例占着就下次再说，不该打断调用方。 */
  checkpoint() {
    try {
      this.p("PRAGMA wal_checkpoint(TRUNCATE)").all();
    } catch {
    }
  }
  /** dream_meta 里躺过大 JSON（单条 36 万字符实测）。value 列声明 INTEGER，但 SQLite
   *  动态类型照存字符串，所以长度必须按 `length(CAST(value AS TEXT))` 算——直接
   *  length(value) 对数字返回位数、对字符串才返回字符数，判据会漂。
   *  只删超限键，返回删除条数；失败不抛（瘦身不该挡住主流程）。 */
  pruneMeta(maxChars = 2e4) {
    try {
      const rows = this.p("SELECT key, length(CAST(value AS TEXT)) AS n FROM dream_meta").all();
      let removed = 0;
      for (const r of rows) {
        if (Number(r.n ?? 0) <= maxChars) continue;
        const res = this.p("DELETE FROM dream_meta WHERE key = ?").run(r.key);
        removed += Number(res.changes ?? 0);
      }
      return removed;
    } catch {
      return 0;
    }
  }
  /** dream_log 只留最近 keep 条：它只服务于「最近整理过没有」与展示，长到几十万行后
   *  每次 ORDER BY run_at 都会变慢。id 自增即时间序，按它截断比 run_at 稳（同毫秒不歧义）。 */
  pruneDreamLog(keep = 200) {
    try {
      const res = this.p("DELETE FROM dream_log WHERE id NOT IN (SELECT id FROM dream_log ORDER BY id DESC LIMIT ?)").run(keep);
      return Number(res.changes ?? 0);
    } catch {
      return 0;
    }
  }
  // ── 技能候选（反省产出 → dream 进化轮消费，v0.34.0）────────────────────
  /** 记一条「可能值得沉淀成 skill」的经验，返回新 id。去重由调用方按 name 做：
   *  「是不是同一条经验」是语义判断，SQL 的 UNIQUE 判不出来。 */
  addSkillCandidate(input) {
    const id = newId();
    this.p(`INSERT INTO skill_candidates (id, name, summary, source_memory, session_id, status, created_at, decided_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL)`).run(id, input.name, input.summary, input.sourceMemory ?? null, input.sessionId ?? null, Date.now());
    return id;
  }
  /** 按状态读候选（不传=全部），新的在前——进化轮取最近 N 条即传 limit。 */
  listSkillCandidates(status, limit = 50) {
    const rows = status ? this.p("SELECT * FROM skill_candidates WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?").all(status, limit) : this.p("SELECT * FROM skill_candidates ORDER BY created_at DESC, id DESC LIMIT ?").all(limit);
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      summary: String(r.summary),
      source_memory: r.source_memory == null ? null : String(r.source_memory),
      session_id: r.session_id == null ? null : String(r.session_id),
      status: String(r.status),
      created_at: Number(r.created_at),
      decided_at: r.decided_at == null ? null : Number(r.decided_at)
    }));
  }
  /** 落定候选状态：written=已写盘 / rejected=判为不值得。回退 pending 时清 decided_at。
   *  返回是否真改到行——false 说明候选已被清理，调用方据此别重复尝试。 */
  setSkillCandidateStatus(id, status) {
    const res = this.p("UPDATE skill_candidates SET status = ?, decided_at = ? WHERE id = ?").run(
      status,
      status === "pending" ? null : Date.now(),
      id
    );
    return Number(res.changes ?? 0) > 0;
  }
  close() {
    try {
      this.db.close();
    } catch {
    }
  }
  /** 子 agent / dream 用的只读快照：把一组行转成纯数据（无 db 依赖）。 */
  snapshot(level, opts = {}) {
    return this.list(level, opts);
  }
  // ── windows 窗口表（dream 判定：跨重启持久化） ───────────────────────────
  touchWindow(sessionId, workspace, eventTime) {
    this.db.prepare(`INSERT INTO windows (session_id, workspace, last_event_time, last_dream_time) VALUES (?, ?, ?, NULL)
        ON CONFLICT(session_id) DO UPDATE SET workspace = excluded.workspace, last_event_time = MAX(last_event_time, excluded.last_event_time)`).run(sessionId, workspace, eventTime);
  }
  setWindowDream(sessionId, time) {
    this.p(`UPDATE windows SET last_dream_time = ? WHERE session_id = ?`).run(time, sessionId);
  }
  /** 原子抢占 dream 租约（跨进程/实例防重复 start）：返回 true 表示抢占成功（可 start）。
   *  条件：无租约（owner IS NULL）或租约已过期（progress_at 超 leaseMs）。owner 只用于抢占判断 + 诊断；
   *  推进/收尾按「sessionId + 租约未过期」判定，不校验 owner。 */
  claimDream(sessionId, owner, T2, leaseMs) {
    this.db.prepare(`INSERT OR IGNORE INTO windows (session_id, workspace, last_event_time, last_dream_time) VALUES (?, NULL, 0, NULL)`).run(sessionId);
    const now = Date.now();
    return this.db.prepare(
      `UPDATE windows SET dream_owner = ?, dream_started_at = ?, dream_progress_at = ?, dream_group_idx = 0, dream_T = ?
           WHERE session_id = ? AND (dream_owner IS NULL OR dream_progress_at IS NULL OR dream_progress_at <= ?)`
    ).run(owner, now, now, T2, sessionId, now - leaseMs).changes === 1;
  }
  /** dream 收尾：清租约 + 记 last_dream_time（dream 完成时刻）。 */
  finishDream(sessionId, time) {
    this.db.prepare(`UPDATE windows SET dream_owner = NULL, dream_started_at = NULL, dream_progress_at = NULL, dream_group_idx = NULL, dream_T = NULL, last_dream_time = ? WHERE session_id = ?`).run(time, sessionId);
    this.clearDreamFailure(sessionId);
    this.delDreamMeta(`dreamplan:${sessionId}`);
  }
  /** dream 失败释放：只清租约，**不动 last_dream_time**——窗口保持「待整理」状态，
   *  下个检查周期 windowNeedsDream 仍成立即自动重试。
   *  与 finishDream 的语义区分：finish=完成/用户中止（封存，last_dream_time=收尾时刻）；
   *  release=执行失败（网络/服务瞬态故障，非用户意愿，2026-09-05 教训：把失败窗口
   *  按 aborted 封存会让一次断网整夜吞掉所有窗口的 dream 且永不重试）。 */
  releaseDream(sessionId) {
    this.db.prepare(`UPDATE windows SET dream_owner = NULL, dream_started_at = NULL, dream_progress_at = NULL, dream_group_idx = NULL, dream_T = NULL WHERE session_id = ?`).run(sessionId);
    this.delDreamMeta(`dreamplan:${sessionId}`);
  }
  // ── dream 失败计数（issue #36）──────────────────────────────────────────────
  // 存 dream_meta（KV，跨实例/重启共享）：`dreamfail_c:<sid>` = 连续失败次数、
  // `dreamfail_t:<sid>` = 计数对应的整理范围 T。T 变了（窗口有新活动 → 新一轮整理
  // 范围不同）自动从 1 重计；dream 收尾（finishDream）清零。与 releaseDream 的
  // 「失败不封存、可重试」语义配套：失败只释放，连续达上限（DREAM_MAX_ATTEMPTS，
  // dream.ts）才封存止损——既不让一次故障静默吞掉整窗记忆，也不让持续性故障
  // 变成无限重试烧 token。
  /** 记一次 dream 失败，返回当前连续失败次数（同 T 累加，T 变化重计）。 */
  recordDreamFailure(sessionId, T2) {
    const prevT = this.p(`SELECT value FROM dream_meta WHERE key = ?`).get(`dreamfail_t:${sessionId}`);
    const prevC = this.p(`SELECT value FROM dream_meta WHERE key = ?`).get(`dreamfail_c:${sessionId}`);
    const count = prevT !== void 0 && prevT.value === T2 && prevC !== void 0 && typeof prevC.value === "number" && prevC.value >= 1 ? prevC.value + 1 : 1;
    this.db.prepare(`INSERT INTO dream_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(`dreamfail_t:${sessionId}`, T2);
    this.db.prepare(`INSERT INTO dream_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(`dreamfail_c:${sessionId}`, count);
    return count;
  }
  /** 清 dream 失败计数（finishDream 收尾时自动调用；一般无需手动调）。 */
  clearDreamFailure(sessionId) {
    this.p(`DELETE FROM dream_meta WHERE key = ?`).run(`dreamfail_t:${sessionId}`);
    this.p(`DELETE FROM dream_meta WHERE key = ?`).run(`dreamfail_c:${sessionId}`);
  }
  /** dream_meta 通用读写（KV，跨实例/重启共享）。当前用于轮次计划快照
   *  `dreamplan:<sid>`（#69）。 */
  setDreamMeta(key, value) {
    this.p(`INSERT INTO dream_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value);
  }
  getDreamMeta(key) {
    const r = this.p(`SELECT value FROM dream_meta WHERE key = ?`).get(key);
    return typeof r?.value === "string" ? r.value : void 0;
  }
  delDreamMeta(key) {
    this.p(`DELETE FROM dream_meta WHERE key = ?`).run(key);
  }
  /** 是否有进行中/未收尾的 dream（租约存在，无论是否过期）。 */
  isDreamPending(sessionId) {
    const row = this.p(`SELECT dream_owner FROM windows WHERE session_id = ?`).get(sessionId);
    return row?.dream_owner != null;
  }
  /** 读窗口当前 dream 租约；无租约返回 null。 */
  getDreamLease(sessionId) {
    const row = this.db.prepare(`SELECT dream_owner, dream_started_at, dream_progress_at, dream_group_idx, dream_T FROM windows WHERE session_id = ?`).get(sessionId);
    if (!row || row.dream_owner == null) return null;
    return {
      owner: row.dream_owner,
      started_at: row.dream_started_at ?? 0,
      progress_at: row.dream_progress_at ?? 0,
      group_idx: row.dream_group_idx ?? 0,
      T: row.dream_T ?? 0
    };
  }
  /** 本库是否有活跃 dream 租约（任意窗口）。#139 关库前的保护判据：正在 dream 的
   *  工作区不能因为「10 分钟没被碰」就被关掉（心跳/推进要靠它）。 */
  hasActiveDreamLease(leaseMs, now = Date.now()) {
    const row = this.p(
      "SELECT COUNT(*) AS n FROM windows WHERE dream_owner IS NOT NULL AND COALESCE(dream_progress_at, 0) > ?"
    ).get(now - leaseMs);
    return row.n > 0;
  }
  /** CAS 推进租约：group_idx +1 并刷新心跳。多实例同收 turn-stopping 时只有一个成功。 */
  advanceDreamLease(sessionId, fromIdx, leaseMs) {
    const now = Date.now();
    return this.db.prepare(
      `UPDATE windows SET dream_group_idx = dream_group_idx + 1, dream_progress_at = ?
           WHERE session_id = ? AND dream_group_idx = ? AND dream_owner IS NOT NULL AND dream_progress_at > ?`
    ).run(now, sessionId, fromIdx, now - leaseMs).changes === 1;
  }
  /** 轮内租约心跳：只刷新 progress_at，不动 group_idx（推进仍归 advanceDreamLease 的 CAS）。
   *  安全性：只 touch 梦的活跃租约——finalize/release/abort 清租约后 changes=0，
   *  调用方据此自动停表，僵尸 dream 永远不会被心跳续命。 */
  touchDreamLease(sessionId) {
    return this.db.prepare(`UPDATE windows SET dream_progress_at = ? WHERE session_id = ? AND dream_owner IS NOT NULL`).run(Date.now(), sessionId).changes === 1;
  }
  // ── dream_skip 门控表（v0.16.0 跳过 dream → v0.30.0 升级为「记忆参与」三档门控，#38）──
  // 一行 = 一个窗口的门控状态：skip_dream（跳过整理：自动 dream + 自动反思）、
  // skip_inject（停止读入：首轮快照/命中/重注入/search/read 等读入口）、skip_write
  // （停止写入：普通轮的 remember/update；整理轮写入跟随整理档）。三档全 false 删行。
  /** 读某窗口的门控状态（无行 = 三档全开）。 */
  getMemoryScope(sessionId) {
    const row = this.db.prepare(`SELECT skip_dream, skip_inject, skip_write FROM dream_skip WHERE session_id = ?`).get(sessionId);
    if (row === void 0) return { dream: false, inject: false, write: false };
    return { dream: row.skip_dream === 1, inject: row.skip_inject === 1, write: row.skip_write === 1 };
  }
  /** 设置某窗口某档的开关；三档全 false 时删行（表只存有门槛的窗口）。
   *  新行显式插 0（DDL 的 DEFAULT 1 只服务于老行迁移——老行语义就是 dream 跳过）。 */
  setMemoryScopeField(sessionId, field, value) {
    const col = field === "dream" ? "skip_dream" : field === "inject" ? "skip_inject" : "skip_write";
    this.db.prepare(`INSERT INTO dream_skip (session_id, created_at, skip_dream, skip_inject, skip_write) VALUES (?, ?, 0, 0, 0) ON CONFLICT(session_id) DO NOTHING`).run(sessionId, Date.now());
    this.p(`UPDATE dream_skip SET ${col} = ? WHERE session_id = ?`).run(value ? 1 : 0, sessionId);
    const scope = this.getMemoryScope(sessionId);
    if (!scope.dream && !scope.inject && !scope.write) {
      this.p(`DELETE FROM dream_skip WHERE session_id = ?`).run(sessionId);
    }
  }
  /** 全部门控状态（client 全量对账用）。 */
  listMemoryScopes() {
    const rows = this.db.prepare(`SELECT session_id, skip_dream, skip_inject, skip_write FROM dream_skip
        WHERE skip_dream = 1 OR skip_inject = 1 OR skip_write = 1`).all();
    return rows.map((r) => ({ session_id: r.session_id, dream: r.skip_dream === 1, inject: r.skip_inject === 1, write: r.skip_write === 1 }));
  }
  /** 设置/清除某会话的跳过标记（v0.30.0 起委派门控表 dream 档；旧调用点/测试兼容）。 */
  setDreamSkip(sessionId, skip) {
    this.setMemoryScopeField(sessionId, "dream", skip);
  }
  /** 该会话是否被跳过自动 dream（只挡定时器自动触发；手动触发不受限）。 */
  isDreamSkipped(sessionId) {
    return this.getMemoryScope(sessionId).dream;
  }
  /** 全部被跳过的会话 id（client 全量对账用，v0.30.0 起为 dream 档子集）。 */
  listDreamSkips() {
    return this.listMemoryScopes().filter((s) => s.dream).map((s) => s.session_id);
  }
  // ── 全局检查门（dream 定时器防叠加） ─────────────────────────────────────
  // 根因：插件热重载/多实例并存时，dispose 未必清理旧 setInterval → 多个定时器
  // 叠加 → 检查频率远高于 checkMinutes，同一窗口被反复 start。检查动作本身
  // 必须幂等：DB 原子抢占"检查窗口"（minIntervalMs 内只有一个实例通过），
  // 与 startWindowDream 的 claimDream（start 幂等）+ recoverInterruptedDream
  // （中断自愈）组成三层防重复闭环。
  /** 原子抢占一次检查窗口：minIntervalMs 内只有一个调用方返回 true。 */
  claimCheckGate(minIntervalMs) {
    this.p(`INSERT OR IGNORE INTO dream_meta (key, value) VALUES ('last_check', 0)`).run();
    const now = Date.now();
    return this.db.prepare(`UPDATE dream_meta SET value = ? WHERE key = 'last_check' AND value <= ?`).run(now, now - minIntervalMs).changes === 1;
  }
  getWindow(sessionId) {
    return this.p(`SELECT * FROM windows WHERE session_id = ?`).get(sessionId);
  }
  listWindows() {
    return this.p(`SELECT * FROM windows ORDER BY last_event_time DESC`).all();
  }
  /** 本窗口建立的全部条目 id（压缩重注入回放用；dream 复查范围见 dream.ts 的
   *  reviewedTargets——那才是"这一轮实际看过哪些条目"）。 */
  idsBySession(sessionId) {
    const out = [];
    for (const level of LEVELS) {
      const rows = this.p(`SELECT id FROM ${level} WHERE source_session = ?`).all(sessionId);
      for (const r of rows) out.push({ level, id: r.id });
    }
    return out;
  }
  /** 给一轮整理复查过的条目打「最后确认」时间（last_verified_at = 本轮窗口的最后对话
   *  时间 T；MAX 防止覆盖 T 之后更晚的确认）。只动 last_verified_at，不碰 updated_at
   *  ——"复查过"不等于"内容改过"。返回条目数。 */
  stampVerified(targets, time) {
    let n = 0;
    for (const { level, id } of targets) {
      n += this.p(`UPDATE ${level} SET last_verified_at = MAX(COALESCE(last_verified_at, 0), ?) WHERE id = ?`).run(time, id).changes;
    }
    return n;
  }
  fromRow(level, r) {
    let keywords = [];
    try {
      keywords = JSON.parse(String(r.keywords ?? "[]"));
    } catch {
      keywords = [];
    }
    return {
      id: String(r.id),
      level,
      title: r.title == null ? null : String(r.title),
      content: String(r.content),
      importance: Number(r.importance ?? 1),
      keywords,
      status: String(r.status),
      corrected: Number(r.corrected ?? 0),
      project: r.project == null ? null : String(r.project),
      subcategory: r.subcategory == null ? null : String(r.subcategory),
      goal: r.goal == null ? null : String(r.goal),
      source_session: r.source_session == null ? null : String(r.source_session),
      hit_count: Number(r.hit_count ?? 0),
      created_at: Number(r.created_at),
      updated_at: Number(r.updated_at),
      last_verified_at: r.last_verified_at == null ? null : Number(r.last_verified_at),
      last_accessed_at: r.last_accessed_at == null ? null : Number(r.last_accessed_at),
      refuted_by: r.refuted_by == null ? null : String(r.refuted_by),
      editHistory_infoFrom: r.editHistory_infoFrom == null ? null : String(r.editHistory_infoFrom),
      stance: r.stance == null ? null : String(r.stance),
      affect: r.affect == null ? null : String(r.affect),
      // 落库即 JSON 字符串；老行/未写过时是 '[]'，保持字符串形态交给调用方 parse。
      triggers: typeof r.triggers === "string" && r.triggers !== "" ? r.triggers : "[]",
      domain: r.domain == null ? null : String(r.domain)
    };
  }
};
var dbCache = /* @__PURE__ */ new Map();
var DB_IDLE_TTL_MS = 10 * 6e4;
function getDb(workspace, dir = ".meow-memory-next") {
  const key = `${workspace}\0${dir}`;
  const hit = dbCache.get(key);
  if (hit !== void 0) {
    hit.lastUsed = Date.now();
    return hit.db;
  }
  const path = memoryDbPath(workspace, dir);
  const creating = !existsSync4(path);
  const db = new MemoryDb(path);
  if (creating) registerCreatedWorkspace(workspace, dir);
  dbCache.set(key, { db, lastUsed: Date.now() });
  return db;
}
function withTempDb(workspace, dir, fn) {
  const db = new MemoryDb(memoryDbPath(workspace, dir));
  try {
    return fn(db);
  } finally {
    try {
      db.close();
    } catch {
    }
  }
}
function openDbCount() {
  return dbCache.size;
}
function sweepIdleDbs(ttlMs = DB_IDLE_TTL_MS, leaseMs = 0, now = Date.now()) {
  let closed = 0;
  for (const [key, entry] of [...dbCache]) {
    if (now - entry.lastUsed <= ttlMs) continue;
    try {
      if (leaseMs > 0 && entry.db.hasActiveDreamLease(leaseMs, now)) continue;
      entry.db.close();
      dbCache.delete(key);
      closed++;
    } catch {
    }
  }
  return closed;
}
function closeAllDbs() {
  for (const { db } of dbCache.values()) db.close();
  dbCache.clear();
}
function backupMemoryDb(workspace, dir = ".meow-memory-next") {
  try {
    const dbPath = memoryDbPath(workspace, dir);
    if (!existsSync4(dbPath)) return false;
    const bakPath = `${dbPath}.bak`;
    let dataMtime = statSync(dbPath).mtimeMs;
    const walPath = `${dbPath}-wal`;
    if (existsSync4(walPath)) dataMtime = Math.max(dataMtime, statSync(walPath).mtimeMs);
    if (existsSync4(bakPath) && statSync(bakPath).mtimeMs >= dataMtime) return false;
    const tmp = `${bakPath}.tmp`;
    getDb(workspace, dir).vacuumInto(tmp);
    renameSync3(tmp, bakPath);
    return true;
  } catch {
    return false;
  }
}
var dreamWorkspace = null;
function getDreamWorkspace() {
  return dreamWorkspace;
}

// src/delegate.ts
function parseModelSpec(spec) {
  const trimmed = spec?.trim();
  if (!trimmed) return void 0;
  const idx = trimmed.indexOf("/");
  if (idx > 0 && idx < trimmed.length - 1) {
    return { provider: trimmed.slice(0, idx), model: trimmed.slice(idx + 1) };
  }
  return { model: trimmed };
}
var REFLECT_DELEGATE_MARKER = "\u3010\u8BB0\u5FC6\u53CD\u601D\u6807\u8BB0\u3011";
var DREAM_DELEGATE_MARKER = "\u3010\u8BB0\u5FC6\u6574\u7406\u6807\u8BB0\u3011";
var REFLECT_DONE_DELEGATE_MARKER = "\u3010\u8BB0\u5FC6\u53CD\u601D\u5B8C\u6210\u6807\u8BB0\u3011";

// src/defaults.ts
var DEFAULT_RULES_REVIEW_DAYS = 2;
var CONFIG_DEFAULTS = {
  enabled: true,
  projectDir: ".meow-memory-next",
  hitTopK: 2,
  /** #122：命中链路停用词扩展（领域流程词）。设置页暂无列表编辑器，经 cordis.patch.yml 配置。 */
  hitStopwords: [],
  titleMax: 40,
  /** 首轮画像条数上限（soul+user 合并池按 importance→新近度截 top N；0=全量）。 */
  profileMax: 0,
  reflect: true,
  reflectTurns: 7,
  autoMigrate: true,
  /** 全局目录选择：''=默认（平台用户主目录）；预设标记或绝对路径见 home-dir.ts。
   *  恢复默认写入 ''（而非删字段）=回落平台默认目录。 */
  homeDir: "",
  dream: {
    enabled: true,
    idleMinutes: 180,
    suppressWindows: [{ start: "09:00", end: "12:00" }, { start: "14:00", end: "18:00" }],
    suppressLeadMinutes: 15,
    checkMinutes: 15,
    timeZone: "Asia/Shanghai",
    rulesReviewDays: DEFAULT_RULES_REVIEW_DAYS
  },
  delegate: { model: "", effort: "" },
  /** 记忆库自动备份（#37 增量②，默认关）：开启后每次 dream 收尾把 memory.db
   *  快照轮转到 memory.db.bak（VACUUM INTO 一致性备份）。 */
  backup: { enabled: false },
  /** 工作区停用名单（#28）：列出的工作区（cwd 归一匹配）完全停用记忆——读/整理/写
   *  全部拒绝（含手动 /dream）。用于一次性任务的工作区，避免污染记忆库。 */
  disabledWorkspaces: [],
  /** 隐私倾向（默认关=记忆如实记录）：开启后 memory_remember / memory_update 的
   *  工具描述追加「不记录敏感信息」红线句（prompt 级约束，非写入闸门）。 */
  privacy: { enabled: false }
};
function factoryDefaultOf(spec) {
  const scope = spec.sub === void 0 ? CONFIG_DEFAULTS : CONFIG_DEFAULTS[spec.sub];
  if (scope === void 0 || scope === null || typeof scope !== "object") return void 0;
  return scope[spec.key];
}

// src/migrate-v0.ts
import { zstdCompressSync, zstdDecompressSync, constants } from "node:zlib";
import { readdirSync as readdirSync3, readFileSync as readFileSync4, writeFileSync as writeFileSync3, existsSync as existsSync5, mkdirSync as mkdirSync4, copyFileSync, renameSync as renameSync4, statSync as statSync2 } from "node:fs";
import { join as join5, relative, dirname as dirname4 } from "node:path";
import { homedir as homedir2 } from "node:os";
var PLUGIN = "meow-memory-next";
var META_SECTION_NAME = "__meta__";
var PLUGIN_MARKER = `"plugin":"${PLUGIN}"`;
var MEMORY_KEY = '"memory":';
var SECTIONS_KEY = '"sections":[';
var STATE_FILE = "migrate-v0-state.json";
var ZSTD_MAGIC = 4247762216;
var CHECKSUM_OPTIONS = { params: { [constants.ZSTD_c_checksumFlag]: 1 } };
function statePath() {
  return join5(activeHomeDir(), STATE_FILE);
}
function readMigrateState() {
  try {
    return JSON.parse(readFileSync4(statePath(), "utf8"));
  } catch {
    return {};
  }
}
function writeMigrateState(state) {
  const p = statePath();
  mkdirSync4(dirname4(p), { recursive: true });
  writeFileSync3(p, JSON.stringify(state, null, 1), "utf8");
}
function scanFrames(buf) {
  const frames = [];
  let offset = 0;
  while (offset < buf.length) {
    const start = offset;
    if (buf.length - offset < 4) throw new Error("torn frame header");
    if (buf.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at byte ${offset}`);
    offset += 4;
    if (offset === buf.length) throw new Error("torn frame after magic");
    const descriptor = buf.readUInt8(offset);
    offset += 1;
    if ((descriptor & 24) !== 0) throw new Error("reserved frame-header bit");
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 32) !== 0;
    const checksum = (descriptor & 4) !== 0;
    const dictionaryFlag = descriptor & 3;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? singleSegment ? 1 : 0 : 1 << contentSizeFlag;
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    if (buf.length - offset < remainingHeaderBytes) throw new Error("torn frame header fields");
    offset += remainingHeaderBytes;
    for (; ; ) {
      if (buf.length - offset < 3) throw new Error("torn block header");
      const blockHeader = buf.readUIntLE(offset, 3);
      offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = blockHeader >>> 1 & 3;
      const blockSize = blockHeader >>> 3;
      if (blockType === 3) throw new Error("reserved block type");
      const payloadBytes = blockType === 1 ? 1 : blockSize;
      if (buf.length - offset < payloadBytes) throw new Error("torn block payload");
      offset += payloadBytes;
      if (lastBlock) break;
    }
    if (checksum) {
      if (buf.length - offset < 4) throw new Error("torn checksum");
      offset += 4;
    }
    frames.push({ start, end: offset });
  }
  return frames;
}
function decompressAllFrames(buf) {
  const frames = scanFrames(buf);
  const parts = [];
  for (const f of frames) parts.push(zstdDecompressSync(buf.subarray(f.start, f.end)));
  return Buffer.concat(parts);
}
var compressFrame = (input) => zstdCompressSync(input, CHECKSUM_OPTIONS);
function collectPluginMemories(node, hits) {
  if (Array.isArray(node)) {
    for (const v of node) collectPluginMemories(v, hits);
    return;
  }
  if (node && typeof node === "object") {
    const o = node;
    if (o.kind === "plugin" && o.plugin === PLUGIN && Object.prototype.hasOwnProperty.call(o, "memory")) {
      hits.push({ form: o.form, memory: o.memory });
    }
    for (const k of Object.keys(o)) collectPluginMemories(o[k], hits);
  }
}
function balancedObjectAt(line, fromIdx) {
  const objStart = line.lastIndexOf("{", fromIdx);
  if (objStart < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = objStart; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return { objStart, objText: line.slice(objStart, i + 1) };
    }
  }
  return null;
}
function balancedValueEnd(text, valueStart) {
  let depth = 0, inStr = false, esc = false;
  for (let i = valueStart; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      if (depth === 0) return i;
      depth--;
      if (depth === 0) return i + 1;
    } else if (ch === "," && depth === 0) return i;
  }
  return -1;
}
function locateNextMemory(out) {
  let searchFrom = 0;
  for (let guard = 0; guard < 50; guard++) {
    const pluginIdx = out.indexOf(PLUGIN_MARKER, searchFrom);
    if (pluginIdx < 0) return null;
    searchFrom = pluginIdx + 1;
    const obj = balancedObjectAt(out, pluginIdx);
    if (!obj) continue;
    let parsedObj;
    try {
      parsedObj = JSON.parse(obj.objText);
    } catch {
      continue;
    }
    if (!parsedObj || parsedObj.plugin !== PLUGIN || !Object.prototype.hasOwnProperty.call(parsedObj, "memory")) continue;
    const memKeyRel = obj.objText.indexOf(MEMORY_KEY);
    if (memKeyRel < 0) continue;
    const valStartRel = memKeyRel + MEMORY_KEY.length;
    const valEndRel = balancedValueEnd(obj.objText, valStartRel);
    if (valEndRel < 0) continue;
    const valueText = obj.objText.slice(valStartRel, valEndRel);
    const hasSections = Array.isArray(parsedObj.sections);
    let sectionsInsertAt = -1;
    let sectionsEmpty = false;
    if (hasSections) {
      const sKeyRel = obj.objText.indexOf(SECTIONS_KEY, valEndRel);
      if (sKeyRel < 0) return { memoryStart: -1, memoryEnd: -1, valueText: "", hasSections, sectionsInsertAt: -1, sectionsEmpty, refusal: "sections-array-but-no-key-after-memory" };
      sectionsInsertAt = obj.objStart + sKeyRel + SECTIONS_KEY.length;
      sectionsEmpty = out[sectionsInsertAt] === "]";
      if (sectionsInsertAt < obj.objStart + valEndRel) return { memoryStart: -1, memoryEnd: -1, valueText: "", hasSections, sectionsInsertAt: -1, sectionsEmpty, refusal: "sections-before-memory" };
    }
    return { memoryStart: obj.objStart + memKeyRel, memoryEnd: obj.objStart + valEndRel, valueText, hasSections, sectionsInsertAt, sectionsEmpty, form: parsedObj.form };
  }
  return null;
}
function removeMemberAt(line, memStart, memEnd) {
  if (line[memEnd] === ",") return line.slice(0, memStart) + line.slice(memEnd + 1);
  if (line[memStart - 1] === ",") return line.slice(0, memStart - 1) + line.slice(memEnd);
  return line.slice(0, memStart) + line.slice(memEnd);
}
function migrateLine(line) {
  if (!line.includes(PLUGIN_MARKER) || !line.includes(MEMORY_KEY)) return { line, changed: 0 };
  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch {
    return { line, changed: 0, note: "unparsable-line" };
  }
  const pre = [];
  collectPluginMemories(parsed, pre);
  if (pre.length === 0) return { line, changed: 0 };
  const preCanons = new Set(pre.map((p) => JSON.stringify(p.memory)));
  let out = line;
  let changed = 0;
  for (let guard = 0; guard < 10; guard++) {
    const loc = locateNextMemory(out);
    if (!loc) break;
    if (loc.refusal) return { line, changed, note: "refused:" + loc.refusal };
    let memVal;
    try {
      memVal = JSON.parse(loc.valueText);
    } catch {
      return { line, changed, note: "memory-value-unparsable" };
    }
    if (!preCanons.has(JSON.stringify(memVal))) return { line, changed, note: "byte-structure-mismatch" };
    if (loc.hasSections) {
      if (loc.form !== "snapshot") return { line, changed, note: "sections-with-form-" + loc.form };
      const metaSection = `{"name":"${META_SECTION_NAME}","text":${JSON.stringify(loc.valueText)}}`;
      out = out.slice(0, loc.sectionsInsertAt) + metaSection + (loc.sectionsEmpty ? "" : ",") + out.slice(loc.sectionsInsertAt);
      out = removeMemberAt(out, loc.memoryStart, loc.memoryEnd);
    } else if (loc.form === "notice") {
      out = removeMemberAt(out, loc.memoryStart, loc.memoryEnd);
    } else {
      return { line, changed, note: "unsupported-form-" + loc.form };
    }
    changed++;
  }
  if (changed === 0) return { line, changed: 0, note: "located-but-not-migrated" };
  let reparsed;
  try {
    reparsed = JSON.parse(out);
  } catch {
    return { line, changed: 0, note: "post-parse-failed" };
  }
  const leftover = [];
  collectPluginMemories(reparsed, leftover);
  if (leftover.length > 0) return { line, changed: 0, note: "post-memory-remains" };
  return { line: out, changed };
}
function listSessionFiles(home) {
  const files = [];
  for (const rootName of ["sessions", "archived-sessions"]) {
    const root = join5(home, rootName);
    if (!existsSync5(root)) continue;
    for (const proj of readdirSync3(root)) {
      const projDir = join5(root, proj);
      let st;
      try {
        st = statSync2(projDir);
      } catch {
        continue;
      }
      if (!st.isDirectory()) continue;
      for (const sid of readdirSync3(projDir)) {
        const f = join5(projDir, sid, "session.jsonl.zstd");
        if (existsSync5(f)) files.push(f);
      }
    }
  }
  return files;
}
function backupPathFor(home, file) {
  const rel = relative(home, file);
  if (rel.startsWith("..")) return file + ".pre-migrate.bak";
  return join5(home, "pre-migrate-backup", rel);
}
function processFile(home, file, log) {
  const rawBuf = readFileSync4(file);
  const raw = decompressAllFrames(rawBuf).toString("utf8");
  if (!raw.includes(PLUGIN_MARKER) || !raw.includes(MEMORY_KEY)) return { migrated: 0 };
  const lines = raw.split("\n");
  let changed = 0;
  const notes = [];
  const outLines = lines.map((l) => {
    if (!l.includes(PLUGIN_MARKER) || !l.includes(MEMORY_KEY)) return l;
    try {
      const r = migrateLine(l);
      if (r.note) notes.push(r.note);
      if (r.changed > 0) {
        changed += r.changed;
        return r.line;
      }
      return l;
    } catch (e) {
      notes.push("line-error: " + (e instanceof Error ? e.message : String(e)));
      return l;
    }
  });
  if (changed === 0) return { migrated: 0, note: notes.join(";") };
  const backup = backupPathFor(home, file);
  mkdirSync4(dirname4(backup), { recursive: true });
  if (!existsSync5(backup)) copyFileSync(file, backup);
  const headerLine = outLines[0] ?? "";
  const bodyText = outLines.length > 1 ? outLines.slice(1).join("\n") : "";
  const headerFrame = compressFrame(Buffer.from(headerLine + "\n", "utf8"));
  const frames = [headerFrame];
  if (bodyText.length > 0) frames.push(compressFrame(Buffer.from(bodyText, "utf8")));
  const outBuf = Buffer.concat(frames);
  const tmpOut = file + ".migrated.tmp.zst";
  writeFileSync3(tmpOut, outBuf);
  renameSync4(tmpOut, file);
  log(`migrated ${changed} line(s) in ${file}`);
  return { migrated: changed };
}
async function ensureV0SessionsMigrated(projectDir, log) {
  const state = readMigrateState();
  if (state.migrated === true) return { ran: false, reason: "already-migrated" };
  const home = process.env.DSH_HOME || join5(homedir2(), ".dsh");
  if (!existsSync5(home)) {
    log("meow-memory-next migrate-v0: DSH_HOME not found, skip");
    return { ran: false, reason: "no-home" };
  }
  const report = { ran: true, scanned: 0, filesMigrated: 0, linesMigrated: 0, errors: [] };
  let files;
  try {
    files = listSessionFiles(home);
  } catch (e) {
    return { ran: false, reason: "list-failed: " + (e instanceof Error ? e.message : String(e)) };
  }
  report.scanned = files.length;
  for (const f of files) {
    try {
      const r = processFile(home, f, log);
      if (r.migrated > 0) {
        report.filesMigrated = (report.filesMigrated ?? 0) + 1;
        report.linesMigrated = (report.linesMigrated ?? 0) + r.migrated;
      }
    } catch (e) {
      report.errors.push({ file: f, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if ((report.errors?.length ?? 0) === 0) {
    writeMigrateState({
      migrated: true,
      migratedAt: (/* @__PURE__ */ new Date()).toISOString(),
      files: report.filesMigrated,
      lines: report.linesMigrated
    });
  } else {
    log(`meow-memory-next migrate-v0: ${report.errors.length} file(s) failed; NOT setting migrated flag (will retry next boot)`);
  }
  log(`meow-memory-next migrate-v0: done. scanned=${report.scanned} filesMigrated=${report.filesMigrated} linesMigrated=${report.linesMigrated} errors=${report.errors.length}`);
  return report;
}

// src/dream.ts
import { createUserMessage as createUserMessage2 } from "@deepseek-ai/dsh-llm";
import { appendFileSync as appendFileSync2, existsSync as existsSync6, readdirSync as readdirSync4, readFileSync as readFileSync6 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { join as join8 } from "node:path";

// src/inject.ts
import { mkdirSync as mkdirSync5, readFileSync as readFileSync5, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname as dirname5, join as join6 } from "node:path";

// src/bm25.ts
var CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3005\u30fc]/u;
var WORD = /[\p{L}\p{N}]/u;
function classify(cp) {
  if (CJK.test(cp)) return "cjk";
  if (WORD.test(cp)) return "word";
  return "skip";
}
function tokenize(text) {
  const lang = getPromptLang().toLowerCase().split(/[-_]/)[0];
  const cps = Array.from(text.normalize("NFKC"));
  const out = [];
  let i = 0;
  while (i < cps.length) {
    const cls = classify(cps[i]);
    if (cls === "skip") {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < cps.length && classify(cps[j]) === cls) j++;
    const run = cps.slice(i, j);
    if (cls === "cjk") {
      if (run.length >= 2) {
        for (let k = 0; k + 1 < run.length; k++) out.push(run[k] + run[k + 1]);
      }
    } else {
      out.push(run.join("").toLowerCase());
    }
    i = j;
  }
  return lang === "en" ? normalizeEn(out) : out;
}
var EN_STOPWORDS = /* @__PURE__ */ new Set([
  "a",
  "about",
  "above",
  "after",
  "again",
  "against",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "below",
  "between",
  "both",
  "but",
  "by",
  "can",
  "cannot",
  "could",
  "d",
  "did",
  "do",
  "does",
  "doing",
  "don",
  "down",
  "during",
  "each",
  "few",
  "for",
  "from",
  "further",
  "had",
  "has",
  "have",
  "having",
  "he",
  "her",
  "here",
  "hers",
  "herself",
  "him",
  "himself",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "itself",
  "just",
  "ll",
  "m",
  "me",
  "more",
  "most",
  "my",
  "myself",
  "no",
  "nor",
  "not",
  "now",
  "of",
  "off",
  "on",
  "once",
  "only",
  "or",
  "other",
  "ought",
  "our",
  "ours",
  "ourselves",
  "out",
  "over",
  "own",
  "re",
  "s",
  "same",
  "she",
  "should",
  "so",
  "some",
  "such",
  "t",
  "than",
  "that",
  "the",
  "their",
  "theirs",
  "them",
  "themselves",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "too",
  "under",
  "until",
  "up",
  "ve",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "yours",
  "yourself",
  "yourselves"
]);
function normalizeEn(tokens) {
  const out = [];
  for (const t of tokens) {
    if (EN_STOPWORDS.has(t)) continue;
    out.push(/^[a-z]+$/.test(t) ? stemEn(t) : t);
  }
  return out;
}
var ZH_HIT_STOPWORDS = /* @__PURE__ */ new Set([
  "\u81EA\u5DF1",
  "\u4EC0\u4E48",
  "\u6709\u70B9",
  "\u4E0D\u662F",
  "\u8FD8\u662F",
  "\u8FD8\u6709",
  "\u5DF2\u7ECF",
  "\u8FD9\u4E2A",
  "\u90A3\u4E2A",
  "\u73B0\u5728",
  "\u7136\u540E",
  "\u6240\u4EE5",
  "\u4F46\u662F",
  "\u5982\u679C",
  "\u53EF\u4EE5",
  "\u9700\u8981",
  "\u600E\u4E48",
  "\u7EE7\u7EED",
  "\u65F6\u5019",
  "\u5730\u65B9",
  "\u6CA1\u6709",
  "\u5C31\u662F",
  "\u53EA\u662F",
  "\u53EA\u6709",
  "\u5173\u4E8E",
  "\u56E0\u4E3A",
  "\u5E94\u8BE5",
  "\u53EF\u80FD",
  "\u4E00\u4E0B",
  "\u4E00\u70B9",
  "\u76F4\u63A5",
  "\u5F00\u59CB",
  "\u6700\u540E",
  "\u63A5\u7740",
  "\u5176\u4ED6",
  "\u5176\u5B83",
  "\u5F53\u524D",
  "\u4EE5\u53CA",
  "\u5E76\u4E14",
  "\u6216\u8005",
  "\u4E24\u4E2A",
  "\u6211\u4EEC",
  "\u4F60\u4EEC",
  "\u4ED6\u4EEC",
  "\u5979\u4EEC",
  "\u5B83\u4EEC"
]);
function makeHitKeep(stopwords) {
  return (ts) => ts.filter((t) => t.length >= 2 && !/^\d{1,2}$/.test(t) && !ZH_HIT_STOPWORDS.has(t) && !stopwords.has(t));
}
function identifierInQuery(keyword, query) {
  const k = keyword.trim().toLowerCase();
  if (k.length < 2) return false;
  if (!/[a-z0-9]/.test(k)) return false;
  if (/^\d{1,2}$/.test(k)) return false;
  const hay = query.toLowerCase();
  let from = 0;
  while (from <= hay.length - k.length) {
    const i = hay.indexOf(k, from);
    if (i < 0) return false;
    const before = i === 0 ? "" : hay[i - 1];
    const after = i + k.length >= hay.length ? "" : hay[i + k.length];
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true;
    from = i + 1;
  }
  return false;
}
var PORTER_STEP2 = {
  ational: "ate",
  tional: "tion",
  enci: "ence",
  anci: "ance",
  izer: "ize",
  bli: "ble",
  alli: "al",
  entli: "ent",
  eli: "e",
  ousli: "ous",
  ization: "ize",
  ation: "ate",
  ator: "ate",
  alism: "al",
  iveness: "ive",
  fulness: "ful",
  ousness: "ous",
  aliti: "al",
  iviti: "ive",
  biliti: "ble",
  logi: "log"
};
var PORTER_STEP3 = {
  icate: "ic",
  ative: "",
  alize: "al",
  iciti: "ic",
  ical: "ic",
  ful: "",
  ness: ""
};
var CONS = "[^aeiou]";
var VOW = "[aeiouy]";
var CONS_SEQ = `${CONS}[^aeiouy]*`;
var VOW_SEQ = `${VOW}[aeiou]*`;
var MGR0 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}`);
var MEQ1 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}(${VOW_SEQ})?$`);
var MGR1 = new RegExp(`^(${CONS_SEQ})?${VOW_SEQ}${CONS_SEQ}${VOW_SEQ}${CONS_SEQ}`);
var HAS_VOWEL = new RegExp(`^(${CONS_SEQ})?${VOW}`);
function stemEn(word) {
  let w = word;
  if (w.length <= 2) return w;
  if (/(ss|i)es$/.test(w)) w = w.replace(/(ss|i)es$/, "$1");
  else if (/([^s])s$/.test(w)) w = w.replace(/([^s])s$/, "$1");
  if (/eed$/.test(w)) {
    const stem = w.slice(0, -3);
    if (MGR0.test(stem)) w = w.slice(0, -1);
  } else if (/(ed|ing)$/.test(w)) {
    const stem = w.replace(/(ed|ing)$/, "");
    if (HAS_VOWEL.test(stem)) {
      w = stem;
      if (/(at|bl|iz)$/.test(w)) w += "e";
      else if (/([^aeiouylsz])\1$/.test(w)) w = w.slice(0, -1);
      else if (new RegExp(`^${CONS_SEQ}${VOW}[^aeiouwxy]$`).test(w)) w += "e";
    }
  }
  if (/y$/.test(w)) {
    const stem = w.slice(0, -1);
    if (HAS_VOWEL.test(stem)) w = `${stem}i`;
  }
  for (const [suffix, repl] of Object.entries(PORTER_STEP2)) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length);
      if (MGR0.test(stem)) w = stem + repl;
      break;
    }
  }
  for (const [suffix, repl] of Object.entries(PORTER_STEP3)) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length);
      if (MGR0.test(stem)) w = stem + repl;
      break;
    }
  }
  const step4 = /(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/;
  if (step4.test(w)) {
    const stem = w.replace(step4, "");
    if (MGR1.test(stem)) w = stem;
  } else if (/(s|t)(ion)$/.test(w)) {
    const stem = w.replace(/(s|t)(ion)$/, "$1");
    if (MGR1.test(stem)) w = stem;
  }
  if (/e$/.test(w)) {
    const stem = w.slice(0, -1);
    if (MGR1.test(stem) || MEQ1.test(stem) && !new RegExp(`^${CONS_SEQ}${VOW}[^aeiouwxy]$`).test(stem)) w = stem;
  }
  if (/ll$/.test(w) && MGR1.test(w)) w = w.slice(0, -1);
  return w;
}
function docText(d) {
  return [d.title ?? "", d.content, ...d.keywords].join(" ");
}
function weightedTokens(d) {
  const out = [];
  const push = (times, text) => {
    if (!text) return;
    const toks = tokenize(text);
    for (let i = 0; i < times; i++) out.push(...toks);
  };
  push(3, (d.keywords ?? []).join(" "));
  push(2, (d.triggers ?? []).join(" "));
  push(2, d.domain ?? "");
  push(1, [d.title ?? "", d.stance ?? ""].join(" "));
  push(1, d.content);
  return out;
}
function makeEntry(toks, titleToks) {
  const tf = /* @__PURE__ */ new Map();
  for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
  return { toks, tf, len: toks.length, ...titleToks === void 0 ? {} : { titleToks } };
}
var TokenCache = class {
  constructor(cap = 4e3) {
    this.cap = cap;
  }
  map = /* @__PURE__ */ new Map();
  get(key, build) {
    const hit = this.map.get(key);
    if (hit !== void 0) return hit;
    const entry = build();
    if (this.map.size >= this.cap) {
      const drop = Math.floor(this.cap / 2);
      let i = 0;
      for (const k of this.map.keys()) {
        if (i++ >= drop) break;
        this.map.delete(k);
      }
    }
    this.map.set(key, entry);
    return entry;
  }
  get size() {
    return this.map.size;
  }
};
var DOC_ENTRIES = new TokenCache(4e3);
var HIT_ENTRIES = new TokenCache(4e3);
function recencyWeight(ageMs) {
  const days = ageMs / 864e5;
  if (days < 1) return 1;
  if (days < 2) return 0.9;
  if (days < 4) return 0.8;
  if (days < 7) return 0.65;
  if (days < 15) return 0.5;
  if (days < 30) return 0.35;
  if (days < 60) return 0.25;
  if (days < 180) return 0.15;
  return 0.08;
}
var ACCESS_WEIGHT = 0.25;
function decayWeight(now, updatedAt, accessedAt) {
  const wContent = recencyWeight(now - updatedAt);
  const wAccess = recencyWeight(now - (accessedAt ?? updatedAt));
  return (1 - ACCESS_WEIGHT) * wContent + ACCESS_WEIGHT * wAccess;
}
var DEFAULT_GATE = { minScore: 6, minRatio: 0.45, minKeep: 3 };
function applyGate(hits, gate = {}) {
  const g = { ...DEFAULT_GATE, ...gate };
  if (hits.length === 0) return { kept: [], dropped: 0 };
  const top = hits[0].score;
  const floor = Math.max(g.minScore, top * g.minRatio);
  const kept = hits.filter((h, i) => i < g.minKeep || h.score >= floor);
  return { kept, dropped: hits.length - kept.length };
}
function search(query, docs, opts = {}) {
  const k = opts.k ?? 5;
  const now = opts.now === void 0 ? Date.now() : opts.now;
  const q = tokenize(query);
  if (q.length === 0 || docs.length === 0) return [];
  const n = docs.length;
  const entries = docs.map(
    (d) => d.cacheKey !== void 0 ? DOC_ENTRIES.get(d.cacheKey, () => makeEntry(weightedTokens(d))) : makeEntry(weightedTokens(d))
  );
  const avgdl = entries.reduce((s, e) => s + e.len, 0) / n || 1;
  const qTerms = [...new Set(q)];
  const df = /* @__PURE__ */ new Map();
  for (const term of qTerms) {
    let c = 0;
    for (const e of entries) if (e.tf.has(term)) c++;
    df.set(term, c);
  }
  const k1 = 1.5;
  const b = 0.75;
  const raw = docs.map((_, di) => {
    let s = 0;
    const len = entries[di].len;
    for (const term of qTerms) {
      const f = entries[di].tf.get(term);
      if (!f) continue;
      const idf = Math.log(1 + (n - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
      s += idf * (f * (k1 + 1) / (f + k1 * (1 - b + b * len / avgdl)));
    }
    return s;
  });
  const maxRaw = Math.max(...raw);
  const hits = [];
  for (let di = 0; di < docs.length; di++) {
    if (raw[di] <= 0) continue;
    let w = 1;
    if (now !== null && docs[di].importance < 3 && !(raw[di] >= 0.85 * maxRaw)) {
      w = decayWeight(now, docs[di].updated_at, docs[di].last_accessed_at);
    }
    hits.push({
      id: docs[di].id,
      level: docs[di].level,
      title: docs[di].title,
      content: docs[di].content,
      importance: docs[di].importance,
      updated_at: docs[di].updated_at,
      score: raw[di] * w,
      ...opts.explain === true ? { explain: { bm25: Math.round(raw[di] * 1e3) / 1e3, importance: docs[di].importance, recencyWeight: Math.round(w * 1e3) / 1e3, score: Math.round(raw[di] * w * 1e3) / 1e3 } } : {}
    });
  }
  hits.sort((a, b2) => b2.score - a.score);
  const gated = opts.gate === void 0 ? hits : applyGate(hits, opts.gate).kept;
  return gated.slice(0, k);
}
function keywordHitScore(query, docs, opts = {}) {
  const k = opts.k ?? 2;
  const now = opts.now === void 0 ? Date.now() : opts.now;
  const hitKeep = makeHitKeep(new Set(opts.stopwords ?? []));
  const kwTokCache = /* @__PURE__ */ new Map();
  const kwTokensOf = (k2) => {
    let ts = kwTokCache.get(k2);
    if (ts === void 0) {
      ts = hitKeep(tokenize(k2));
      kwTokCache.set(k2, ts);
    }
    return ts;
  };
  const q = hitKeep(tokenize(query));
  if (q.length === 0 || docs.length === 0) return [];
  const qTf = /* @__PURE__ */ new Map();
  for (const t of q) qTf.set(t, (qTf.get(t) ?? 0) + 1);
  const n = docs.length;
  const buildHit = (d) => makeEntry(
    hitKeep(tokenize([d.content, d.title ?? ""].join(" "))),
    hitKeep(tokenize(d.title ?? ""))
  );
  const entries = docs.map(
    (d) => d.cacheKey !== void 0 ? HIT_ENTRIES.get(d.cacheKey, () => buildHit(d)) : buildHit(d)
  );
  const df = /* @__PURE__ */ new Map();
  for (const t of qTf.keys()) {
    let c = 0;
    for (const e of entries) if (e.tf.has(t)) c++;
    df.set(t, c);
  }
  const idf = (t) => Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
  const raw = docs.map((_, di) => {
    let s = 0;
    for (const [t, f] of qTf) {
      if (entries[di].tf.has(t)) s += idf(t) * f;
    }
    return s;
  });
  const maxRaw = Math.max(...raw);
  const out = [];
  const qLen = q.length;
  for (let di = 0; di < docs.length; di++) {
    if (raw[di] <= 0) continue;
    let overlap = 0;
    let anyLong = false;
    for (const t of qTf.keys()) if (entries[di].tf.has(t)) {
      overlap++;
      if (t.length >= 3) anyLong = true;
    }
    const kws = docs[di].keywords ?? [];
    let pass;
    if (kws.length > 0) {
      let kwHit = 0;
      let idKw = false;
      for (const k2 of kws) {
        const ts = kwTokensOf(k2);
        if (ts.length > 0 && ts.some((t) => qTf.has(t))) kwHit++;
        if (!idKw && identifierInQuery(k2, query)) idKw = true;
      }
      pass = kwHit >= 2 || anyLong || idKw;
    } else {
      pass = overlap >= 2 || anyLong;
    }
    if (!pass) continue;
    const len = entries[di].len;
    const coverage = len > 0 ? overlap / Math.min(len, qLen) : 0;
    let w = 1;
    if (now !== null && docs[di].importance < 3 && !(raw[di] >= 0.85 * maxRaw)) {
      w = decayWeight(now, docs[di].updated_at, docs[di].last_accessed_at);
    }
    const impW = 1 + (docs[di].importance - 1) * 0.25;
    const titleHit = (entries[di].titleToks ?? []).some((t) => qTf.has(t));
    out.push({
      id: docs[di].id,
      level: docs[di].level,
      title: docs[di].title,
      content: docs[di].content,
      importance: docs[di].importance,
      updated_at: docs[di].updated_at,
      score: raw[di] * coverage * w * impW * (titleHit ? 1.2 : 1)
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, k);
}
function tfVector(toks) {
  const m = /* @__PURE__ */ new Map();
  for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}
function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const v of a.values()) na += v * v;
  for (const v of b.values()) nb += v * v;
  if (na === 0 || nb === 0) return 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const [k, v] of small) {
    const w = big.get(k);
    if (w) dot += v * w;
  }
  return dot / Math.sqrt(na * nb);
}
function findSimilar(target, docs, k = 5) {
  const targetVec = tfVector(tokenize(target));
  if (targetVec.size === 0) return [];
  const scored = [];
  for (const d of docs) {
    const v = tfVector(tokenize(docText(d)));
    const s = cosine(targetVec, v);
    if (s <= 0) continue;
    scored.push({
      id: d.id,
      level: d.level,
      title: d.title,
      content: d.content,
      similarity: Math.round(s * 1e3) / 1e3
    });
  }
  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, k);
}
var DRIFT_THRESHOLD = 0.3;
function topicDrift(turnText, topics) {
  if (topics.length === 0) return { topTopic: null, topScore: 0, suggestsNew: false, coldStart: true };
  const coldStart = topics.length < 3;
  const q = tfVector(tokenize(turnText));
  if (q.size === 0) return { topTopic: null, topScore: 0, suggestsNew: false, coldStart };
  let best = null;
  let bestScore = 0;
  for (const t of topics) {
    const v = tfVector(tokenize(docText(t)));
    const s = cosine(q, v);
    if (s > bestScore) {
      bestScore = s;
      best = t;
    }
  }
  return {
    topTopic: best,
    topScore: bestScore,
    suggestsNew: !coldStart && bestScore < DRIFT_THRESHOLD,
    coldStart
  };
}

// src/inject.ts
var DEFAULT_OPTS = { hitTopK: 2, titleMax: 40, profileMax: 0 };
function sessionsFile(workspace, sessionId, dir = ".meow-memory-next") {
  const safe = sessionId.replace(/[^A-Za-z0-9._-]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  return join6(workspace, dir, "sessions", `${safe}.json`);
}
var MAX_REINJECT_PROJECTS = 8;
var MAX_REINJECT_WRITTEN = 20;
function readSeenFile(workspace, sessionId, dir) {
  try {
    const text = readFileSync5(sessionsFile(workspace, sessionId, dir), "utf8");
    const parsed = JSON.parse(text);
    return {
      injected: Array.isArray(parsed.injected) ? parsed.injected.filter((x) => typeof x === "string") : [],
      searched: Array.isArray(parsed.searched) ? parsed.searched.filter((x) => typeof x === "string") : [],
      accessed: Array.isArray(parsed.accessed) ? parsed.accessed.filter((x) => typeof x === "string") : [],
      written: Array.isArray(parsed.written) ? parsed.written.filter((x) => typeof x === "string") : [],
      projectsQueried: Array.isArray(parsed.projectsQueried) ? parsed.projectsQueried.filter((x) => typeof x === "string") : [],
      reinjectPending: parsed.reinjectPending === true,
      currentProject: typeof parsed.currentProject === "string" && parsed.currentProject.length > 0 ? parsed.currentProject : null
    };
  } catch {
    return { injected: [], searched: [], accessed: [], written: [], projectsQueried: [], reinjectPending: false, currentProject: null };
  }
}
function writeSeenFile(workspace, sessionId, seen, dir) {
  const file = sessionsFile(workspace, sessionId, dir);
  mkdirSync5(dirname5(file), { recursive: true });
  writeFileSync4(file, JSON.stringify({
    injected: seen.injected,
    searched: seen.searched,
    accessed: seen.accessed,
    written: seen.written,
    projectsQueried: seen.projectsQueried,
    reinjectPending: seen.reinjectPending,
    currentProject: seen.currentProject
  }), "utf8");
}
function readInjected(workspace, sessionId, dir = ".meow-memory-next") {
  return readSeenFile(workspace, sessionId, dir).injected;
}
function markInjected(workspace, sessionId, ids, dir = ".meow-memory-next") {
  if (ids.length === 0) return;
  const seen = readSeenFile(workspace, sessionId, dir);
  const set = new Set(seen.injected);
  for (const id of ids) set.add(id);
  seen.injected = [...set];
  writeSeenFile(workspace, sessionId, seen, dir);
}
function readSeen(workspace, sessionId, dir = ".meow-memory-next") {
  const s = readSeenFile(workspace, sessionId, dir);
  return /* @__PURE__ */ new Set([...s.injected, ...s.searched, ...s.accessed]);
}
function markSearched(workspace, sessionId, ids, dir = ".meow-memory-next") {
  if (ids.length === 0) return;
  const seen = readSeenFile(workspace, sessionId, dir);
  const set = new Set(seen.searched);
  for (const id of ids) set.add(id);
  seen.searched = [...set];
  writeSeenFile(workspace, sessionId, seen, dir);
}
function markAccessed(workspace, sessionId, ids, dir = ".meow-memory-next") {
  if (ids.length === 0) return;
  const seen = readSeenFile(workspace, sessionId, dir);
  const set = new Set(seen.accessed);
  for (const id of ids) set.add(id);
  seen.accessed = [...set];
  writeSeenFile(workspace, sessionId, seen, dir);
}
function markWritten(workspace, sessionId, ids, dir = ".meow-memory-next") {
  if (ids.length === 0) return;
  const seen = readSeenFile(workspace, sessionId, dir);
  const ordered = seen.written.filter((id) => !ids.includes(id));
  ordered.push(...ids);
  seen.written = ordered.slice(-MAX_REINJECT_WRITTEN);
  writeSeenFile(workspace, sessionId, seen, dir);
}
function readWritten(workspace, sessionId, dir = ".meow-memory-next") {
  return readSeenFile(workspace, sessionId, dir).written;
}
function markProjectQueried(workspace, sessionId, project, dir = ".meow-memory-next") {
  const names = project.split(",").map((p) => p.trim()).filter((p) => p.length > 0 && !isGlobalProject(p));
  if (names.length === 0) return;
  const seen = readSeenFile(workspace, sessionId, dir);
  const ordered = seen.projectsQueried.filter((p) => !names.includes(p));
  ordered.push(...names);
  seen.projectsQueried = ordered.slice(-MAX_REINJECT_PROJECTS);
  writeSeenFile(workspace, sessionId, seen, dir);
}
function readProjectQueried(workspace, sessionId, dir = ".meow-memory-next") {
  return readSeenFile(workspace, sessionId, dir).projectsQueried;
}
function markReinjectPending(workspace, sessionId, dir = ".meow-memory-next") {
  const seen = readSeenFile(workspace, sessionId, dir);
  if (seen.reinjectPending) return;
  seen.reinjectPending = true;
  writeSeenFile(workspace, sessionId, seen, dir);
}
function clearReinjectPending(workspace, sessionId, dir = ".meow-memory-next") {
  const seen = readSeenFile(workspace, sessionId, dir);
  if (!seen.reinjectPending) return;
  seen.reinjectPending = false;
  writeSeenFile(workspace, sessionId, seen, dir);
}
function isReinjectPending(workspace, sessionId, dir = ".meow-memory-next") {
  return readSeenFile(workspace, sessionId, dir).reinjectPending;
}
function releaseSeen(workspace, sessionId, dir = ".meow-memory-next") {
  const seen = readSeenFile(workspace, sessionId, dir);
  seen.injected = [];
  seen.searched = [];
  writeSeenFile(workspace, sessionId, seen, dir);
}
function getCurrentProject(workspace, sessionId, dir = ".meow-memory-next") {
  return readSeenFile(workspace, sessionId, dir).currentProject;
}
function setCurrentProject(workspace, sessionId, project, dir = ".meow-memory-next") {
  const seen = readSeenFile(workspace, sessionId, dir);
  seen.currentProject = project;
  writeSeenFile(workspace, sessionId, seen, dir);
}
function optStr(row, key) {
  const v = row[key];
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}
function toDocs(rows) {
  return rows.map((r) => ({
    id: r.id,
    level: r.level,
    title: r.title,
    content: r.content,
    keywords: r.keywords,
    importance: r.importance,
    created_at: r.created_at,
    updated_at: r.updated_at,
    last_accessed_at: r.last_accessed_at,
    // #91：衰减按最后使用时间
    stance: optStr(r, "stance"),
    domain: optStr(r, "domain"),
    // v0.34.0：命中链路的分词缓存键（id+updated_at，改记忆即失效）
    cacheKey: `${r.id}|${r.updated_at}`
  }));
}
function buildInjectionBody(db, o) {
  const lbl3 = (key, params) => fillTemplate(keyedValue("labels", key), params);
  const soulAll = db.list("soul", { status: "active" });
  const userAll = db.list("user", { status: "active" });
  let soul = soulAll;
  let user = userAll;
  if (o.profileMax > 0 && soulAll.length + userAll.length > o.profileMax) {
    const kept = [...soulAll, ...userAll].sort((a, b) => b.importance - a.importance || b.updated_at - a.updated_at || b.created_at - a.created_at).slice(0, o.profileMax);
    soul = kept.filter((r) => r.level === "soul");
    user = kept.filter((r) => r.level === "user");
  }
  const lines = [lbl3("inject.title"), ""];
  const injected = [];
  const pushEntries = (label, rows) => {
    if (rows.length === 0) return;
    lines.push(lbl3("inject.sectionFormat", { label }));
    for (const r of rows) {
      lines.push(`- ${r.content}`);
      const stance = optStr(r, "stance");
      const affect = optStr(r, "affect");
      if (stance !== null || affect !== null) {
        const tail = affect !== null ? `\uFF08\u60C5\u7EEA ${affect}\uFF09` : "";
        lines.push(`  - \u6211\u7684\u7406\u89E3\uFF1A${stance ?? ""}${tail}`);
      }
      injected.push(r.id);
    }
    lines.push("");
  };
  pushEntries(lbl3("inject.aboutYou"), soul);
  pushEntries(lbl3("inject.aboutUser"), user);
  const globalRules = db.list("rules", { status: "active" }).filter((r) => isGlobalScope(r.project) && r.importance >= 2);
  pushEntries(lbl3("inject.rules"), globalRules);
  const projectNames = db.listProjectNames();
  if (projectNames.length > 0) {
    const max = o.titleMax;
    const shown = projectNames.map((n) => n.length > max ? n.slice(0, max) + "\u2026" : n);
    lines.push(lbl3("inject.sectionFormat", { label: lbl3("inject.guide") }));
    lines.push(lbl3("inject.guideSearchLine"));
    lines.push(lbl3("inject.guideProjectLine"));
    lines.push(lbl3("inject.guideProjects", { list: shown.join(" / ") }));
    lines.push("");
  }
  if (lines.length <= 2) return null;
  lines.push(lbl3("inject.end"));
  lines.push(lbl3("inject.boundary"));
  return { body: lines.join("\n").trimEnd(), injectedIds: injected };
}
function buildInjection(db, workspace, sessionId, _firstUserText = "", opts = {}, dir = ".meow-memory-next") {
  const o = { ...DEFAULT_OPTS, ...opts };
  const built = buildInjectionBody(db, o);
  if (built === null) return null;
  const text = built.body;
  if (built.injectedIds.length > 0) markInjected(workspace, sessionId, built.injectedIds, dir);
  return { text, injectedIds: built.injectedIds };
}
var lbl2 = (key, params) => fillTemplate(keyedValue("labels", key), params);
var sectionTitle = (sub) => lbl2(`project.section.${sub}`);
function sortByUpdatedAt(list) {
  return [...list].sort((a, b) => (a.updated_at ?? 0) - (b.updated_at ?? 0) || a.created_at - b.created_at);
}
function fmtProjectRow(r) {
  const abs = new Date(r.updated_at).toISOString().slice(0, 16).replace("T", " ");
  return `[${projectLabel(r.project)} : ${r.level}] [${r.id}] ${abs} [${relativeTime(r.updated_at)}]
${r.content}`;
}
function buildProjectSection(db, workspace, project, dir) {
  const rows = db.list("project").filter((r) => projectList(r.project).includes(project));
  const ids = [];
  const render = (list) => {
    for (const r of list) ids.push(r.id);
    return list.map(fmtProjectRow).join("\n");
  };
  const active2 = rows.filter((r) => r.status === "active");
  const done = sortByUpdatedAt(
    rows.filter((r) => r.subcategory === "todo" && r.status === "stale" && r.updated_at !== null).sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0)).slice(0, 5)
  );
  const bySub = /* @__PURE__ */ new Map();
  for (const r of active2) {
    const sub = r.subcategory ?? "overview";
    const list = bySub.get(sub) ?? [];
    list.push(r);
    bySub.set(sub, list);
  }
  const sections = [];
  const projectRules = sortByUpdatedAt(
    db.list("rules").filter((r) => projectList(r.project).includes(project) && r.status === "active")
  );
  if (projectRules.length > 0) {
    sections.push(`${lbl2("inject.rules")}
${render(projectRules)}`);
  }
  for (const sub of PROJECT_SUBCATEGORIES) {
    if (sub === "todo") {
      const todos = sortByUpdatedAt(bySub.get("todo") ?? []);
      if (todos.length === 0 && done.length === 0) continue;
      const lines = [sectionTitle("todo")];
      if (done.length > 0) {
        lines.push(lbl2("project.todoDone"));
        for (const r of done) {
          ids.push(r.id);
          lines.push(fmtProjectRow(r));
        }
      }
      if (todos.length > 0) {
        lines.push(lbl2("project.todoOpen"));
        for (const r of todos) {
          ids.push(r.id);
          lines.push(fmtProjectRow(r));
        }
      }
      sections.push(lines.join("\n"));
    } else {
      const list = sortByUpdatedAt(bySub.get(sub) ?? []);
      if (list.length === 0) continue;
      sections.push(`${sectionTitle(sub)}
${render(list)}`);
    }
  }
  if (sections.length === 0) return null;
  const dbPath = memoryDbPath(workspace, dir);
  const text = [
    lbl2("project.header", { name: project }),
    "",
    sections.join("\n\n"),
    "",
    "\u2014\u2014",
    "\u8BF4\u660E\uFF1A\u6B64\u5904\u53EA\u63D0\u4F9B active \u7684\u8BB0\u5FC6\u3002",
    `\u5982\u679C\u4F60\u60F3\u770B\u975E active \u6761\u76EE\uFF08archived=\u5220\u9664 / stale=\u5B8C\u7ED3\uFF09\uFF0C\u6216\u67D0\u6761\u8BB0\u5FC6\u7684\u5177\u4F53\u65F6\u95F4\u6233\uFF08\u8BB0\u5FC6\u65F6\u95F4\u6233=\u6700\u540E\u66F4\u65B0\u65F6\u95F4\uFF09\u3001\u8BB0\u5FC6\u6765\u6E90\uFF08source_session\uFF09\u3001\u91CD\u8981\u6027\u3001\u5173\u952E\u8BCD\u7B49\u5143\u6570\u636E\uFF0C\u53EF\u4EE5\u76F4\u63A5\u53BB\u641C\u8BB0\u5FC6\u5E93 SQLite\uFF1A${dbPath}`,
    "\uFF08\u5E93\u5185\u7ED3\u6784\uFF1A\u4E03\u5C42\u8868 soul/user/project/fact/lesson/topic/rules\uFF0C\u5B57\u6BB5\u542B id/title/content/importance/keywords/status/corrected/project/subcategory/goal/source_session/created_at/updated_at\uFF08\u8BB0\u5FC6\u65F6\u95F4\u6233=\u6700\u540E\u66F4\u65B0\u65F6\u95F4\uFF1A\u5185\u5BB9\u6700\u540E\u4E00\u6B21\u88AB\u6539\u5199\uFF09/last_verified_at\uFF08\u4E0A\u6B21\u786E\u8BA4\uFF1A\u6574\u7406\u590D\u67E5\u8BA4\u4E3A\u4ECD\u7136\u6B63\u786E\u7684\u65F6\u523B\uFF0Cnull=\u4ECE\u672A\u590D\u67E5\uFF09/last_accessed_at/editHistory_infoFrom\uFF1B\u53E6\u6709 dream_log \u6574\u7406\u7559\u75D5\u8868\u3001windows \u7A97\u53E3\u65F6\u95F4\u8868\uFF1B\u4E5F\u53EF\u6309 id \u7528 memory_read \u770B\u5355\u6761\u5B8C\u6574\u5143\u6570\u636E\uFF09",
    'editHistory_infoFrom = \u7F16\u8F91\u53F2\uFF1A\u6BCF\u6B21\u7F16\u8F91\u8FFD\u52A0\u4E00\u6761\u4E8B\u4EF6\uFF08\u5206\u53F7\u5206\u9694\uFF09\uFF0C\u683C\u5F0F\u300C\u573A\u666F-\u52A8\u4F5C-\u4F1A\u8BDD\u77EDid-turn(n)\u300D\u6216\u300C\u573A\u666F-\u52A8\u4F5C-\u4F1A\u8BDD\u77EDid-turnRange(a,b)\u300D\u3002\u573A\u666F jot=\u968F\u624B\u8BB0/reflect=\u53CD\u601D/dream=\u6574\u7406\uFF1B\u52A8\u4F5C remember=memory_remember \u5199\u5165\uFF08\u65B0\u5EFA\u6216\u5408\u5E76\uFF09/update=memory_update \u6539\u5B57\u6BB5/archive=\u5F52\u6863/stale=\u5B8C\u7ED3\u3002turn(n)=\u7B2C n \u8F6E\u968F\u624B\u5199\u4E0B\u3001\u51FA\u5904\u5373\u8BE5\u8F6E\uFF1BturnRange(a,b)=\u7B2C b \u8F6E\uFF08\u53CD\u601D/dream \u5904\u7406\u8F6E\uFF09\u6574\u7406\u4E86\u7D20\u6750\u7B2C a \u5230 b-1 \u8F6E\uFF08\u542B\u5934\u4E0D\u542B\u5C3E\uFF0Cb \u672C\u8EAB\u4E0D\u662F\u7D20\u6750\uFF09\u3002\u4F1A\u8BDD\u77ED id=\u4F1A\u8BDD id \u5265 "session-" \u524D\u7F00\u53D6\u524D 8 \u4F4D\u3002',
    `\u5982\u679C\u4F60\u60F3\u4E86\u89E3\u672A\u88AB\u8BB0\u5F55\u7684\u66F4\u591A\u7EC6\u8282\uFF0C\u53EF\u4EE5\u76F4\u63A5\u53BB\u641C\u4F1A\u8BDD\u5386\u53F2\u76EE\u5F55\uFF08dsh \u7684 session \u65E5\u5FD7\uFF0C\u4F4D\u7F6E\u7531 DSH_HOME \u51B3\u5B9A\uFF0C\u9ED8\u8BA4 ~/.dsh/sessions\uFF0C\u55B5\u7248\u4E3A dsh-home/sessions\uFF09\uFF0C\u6309\u4F1A\u8BDD id \u67E5\u539F\u59CB\u8BB0\u5F55\u3002`
  ].join("\n");
  return { text, ids };
}
function buildProjectSectionText(db, workspace, project, dir = ".meow-memory-next") {
  return buildProjectSection(db, workspace, project, dir)?.text ?? null;
}
function buildWrittenSection(db, workspace, sessionId, dir, exclude) {
  const ordered = [...readWritten(workspace, sessionId, dir)];
  for (const { id } of db.idsBySession(sessionId)) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  const rows = [];
  for (const id of ordered) {
    if (exclude.has(id)) continue;
    const found = db.findById(id);
    if (!found || found.row.status !== "active") continue;
    rows.push(found.row);
  }
  const kept = rows.slice(-MAX_REINJECT_WRITTEN);
  if (kept.length === 0) return null;
  return {
    text: [
      lbl2("inject.sectionFormat", { label: lbl2("inject.writtenSection") }),
      lbl2("inject.writtenIntro"),
      ...kept.map(fmtProjectRow)
    ].join("\n"),
    ids: kept.map((r) => r.id)
  };
}
function buildReinjection(db, workspace, sessionId, projects, opts = {}, dir = ".meow-memory-next") {
  const o = { ...DEFAULT_OPTS, ...opts };
  const snapshot = buildInjectionBody(db, o);
  const projectTexts = [];
  const projectIds = /* @__PURE__ */ new Set();
  for (const project of projects) {
    const built = buildProjectSection(db, workspace, project, dir);
    if (built !== null) {
      projectTexts.push(built.text);
      for (const id of built.ids) projectIds.add(id);
    }
  }
  const written = buildWrittenSection(db, workspace, sessionId, dir, /* @__PURE__ */ new Set([...snapshot?.injectedIds ?? [], ...projectIds]));
  if (snapshot === null && projectTexts.length === 0 && written === null) return null;
  const lines = [];
  if (snapshot !== null) {
    lines.push(snapshot.body);
    lines.push("");
  }
  if (projectTexts.length > 0 || written !== null) {
    lines.push(lbl2("inject.sectionFormat", { label: lbl2("inject.reinjectSection") }));
    lines.push(lbl2("inject.reinjectIntro"));
    lines.push("");
    if (projectTexts.length > 0) {
      lines.push(projectTexts.join("\n\n"));
      lines.push("");
    }
  }
  if (written !== null) {
    lines.push(written.text);
    lines.push("");
  }
  lines.push(lbl2("inject.boundary"));
  const text = lines.join("\n").trimEnd();
  const replayedIds = [...snapshot?.injectedIds ?? [], ...written?.ids ?? []];
  if (replayedIds.length > 0) markInjected(workspace, sessionId, replayedIds, dir);
  return { text, injectedIds: replayedIds };
}
function hitQuery(db, workspace, sessionId, userText, o, dir) {
  const seenState = readSeenFile(workspace, sessionId, dir);
  const currentProject = seenState.currentProject;
  const hitRows = [
    ...db.list("fact", { status: "active" }),
    ...db.list("lesson", { status: "active" }),
    ...db.list("rules", { status: "active" }),
    ...db.list("topic", { status: "active" })
  ].filter(
    (r) => (isGlobalScope(r.project) || currentProject !== null && projectCovers(r.project, currentProject)) && r.source_session !== sessionId && !seenState.injected.includes(r.id)
    // 已注入先排除再截断（#67）：先 hitTopK 后过滤，
  );
  if (hitRows.length === 0) return [];
  const query = userText.slice(0, 500);
  const docs = toDocs(hitRows).map((d) => ({
    ...d,
    // 匹配面 = 条目关键词（LLM 提取或自动 bigram；无关键词的旧条目回退内容前 100 字）。
    content: d.keywords.length > 0 ? d.keywords.join(" ") : d.content.slice(0, 100)
  }));
  const hits = keywordHitScore(query, docs, { k: o.hitTopK, stopwords: o.hitStopwords });
  const byId = new Map(hitRows.map((r) => [r.id, r]));
  return hits.map((h) => {
    const row = byId.get(h.id);
    return {
      id: h.id,
      level: h.level,
      content: row?.content ?? h.content,
      project: row?.project ?? null,
      updated_at: row?.updated_at ?? null,
      stance: row ? optStr(row, "stance") : null,
      affect: row ? optStr(row, "affect") : null
    };
  });
}
function buildHitInjection(db, workspace, sessionId, userText, opts = {}, dir = ".meow-memory-next") {
  const o = { ...DEFAULT_OPTS, ...opts };
  const fresh = hitQuery(db, workspace, sessionId, userText, o, dir);
  if (fresh.length === 0) return null;
  const lines = [keyedValue("labels", "inject.hitHeader")];
  for (const h of fresh) {
    const proj = projectLabel(h.project);
    const time = h.updated_at ? ` ${new Date(h.updated_at).toISOString().slice(0, 16).replace("T", " ")} [${relativeTime(h.updated_at)}]` : "";
    lines.push(`[${proj} : ${h.level}] [${h.id}]${time}`);
    lines.push(h.content);
    if (h.stance !== null || h.affect !== null) {
      const tail = h.affect !== null ? `\uFF08\u60C5\u7EEA ${h.affect}\uFF09` : "";
      lines.push(`\u6211\u7684\u7406\u89E3\uFF1A${h.stance ?? ""}${tail}`);
    }
    lines.push("");
  }
  lines.push(lbl2("inject.boundary"));
  const text = lines.join("\n").trimEnd();
  const ids = fresh.map((h) => h.id);
  markInjected(workspace, sessionId, ids, dir);
  for (const h of fresh) db.bumpHit(h.level, h.id);
  return { text, injectedIds: ids };
}

// src/tools.ts
import { appendFileSync } from "node:fs";
import { join as join7 } from "node:path";

// src/reflect.ts
import { createUserMessage } from "@deepseek-ai/dsh-llm";

// src/source.ts
var PLUGIN_NAME = "meow-memory-next";
var PLUGIN_KIND = `plugin:${PLUGIN_NAME}`;
var PLUGIN_SOURCE = { kind: PLUGIN_KIND };
function isMeowSource(source) {
  if (source === null || typeof source !== "object") return false;
  const record = source;
  if (record.kind === PLUGIN_KIND) return true;
  return record.kind === "plugin" && record.plugin === PLUGIN_NAME;
}
function isMeowTaskMessage(source, text, markers) {
  if (source !== void 0 && source !== null) {
    if (typeof source !== "object") return false;
    const record = source;
    if (record.kind === "user") return false;
    if (record.form !== void 0) return false;
    if (!isMeowSource(source)) return false;
  }
  const head = text.trimStart();
  return markers.some((m) => head.startsWith(m));
}

// src/reflect.ts
var REFLECT_MARKER = "[meow-memory-next-reflect]";
function scanTurn(events) {
  let startIdx = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "turn/start") {
      startIdx = i;
      break;
    }
  }
  let sawToolCall = false;
  let lastToolName;
  let sawReflect = false;
  const texts = [];
  for (let i = startIdx; i < events.length; i++) {
    const e = events[i];
    if (e?.type === "user/message") {
      const src = e.data?.source;
      const msgText = (e.data?.content ?? []).filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text ?? "").join(" ");
      if (isMeowSource(src) && isMeowTaskMessage(src, msgText, [REFLECT_MARKER])) {
        sawReflect = true;
      } else {
        for (const b of e.data?.content ?? []) if (b.type === "text" && b.text) texts.push(b.text);
      }
    } else if (e?.type === "assistant/message") {
      for (const block of e.data?.message?.content ?? []) {
        if (block.type === "tool-call") {
          sawToolCall = true;
          lastToolName = block.name;
        } else if (block.type === "text" && block.text) {
          texts.push(block.text);
        }
      }
    } else if (e?.type === "tool/ptc-dispatch") {
      const name2 = e.data?.name;
      if (typeof name2 === "string") {
        sawToolCall = true;
        lastToolName = name2;
      }
    }
  }
  return { sawToolCall, lastToolName, sawReflect, turnText: texts.join("\n").slice(-2e3) };
}
function consecutiveToolSteps(events) {
  let startIdx = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "turn/start") {
      startIdx = i;
      break;
    }
  }
  let best = 0;
  let cur = 0;
  for (let i = startIdx; i < events.length; i++) {
    const e = events[i];
    if (e?.type === "tool/ptc-dispatch") {
      if (typeof e.data?.name === "string" && e.data.name.startsWith("memory_")) cur = 0;
      continue;
    }
    if (e?.type !== "assistant/message") continue;
    for (const b of e.data?.message?.content ?? []) {
      if (b.type !== "tool-call" || typeof b.name !== "string") continue;
      if (b.name.startsWith("memory_")) cur = 0;
      else {
        cur++;
        if (cur > best) best = cur;
      }
    }
  }
  return best;
}
var SKILL_SIGNAL = /下次|以后|教训|不要再|别再|凡是|统一|约定|规范|踩坑|必须|务必|记住|never|always|next time|lesson/i;
var CANDIDATE_WINDOW_MS = 24 * 36e5;
var CANDIDATE_NAME_CHARS = 24;
function candidateName(content) {
  const flat = content.replace(/\s+/g, " ").trim().replace(/^[-*•\d.、)）\s]+/, "");
  const first = flat.split(/[。；;！!？?]/)[0] ?? flat;
  return (first.trim().slice(0, CANDIDATE_NAME_CHARS) || flat.slice(0, CANDIDATE_NAME_CHARS)).trim();
}
function captureSkillCandidate(db, sessionId) {
  if (typeof sessionId !== "string" || sessionId.length === 0) return;
  try {
    const store = db;
    const existing = store.listSkillCandidates();
    const names = new Set(existing.map((c) => c.name));
    const sources = new Set(existing.map((c) => c.source_memory).filter((x) => typeof x === "string" && x.length > 0));
    const now = Date.now();
    let best;
    for (const r of db.list("lesson", { status: "active" })) {
      if (sessionId !== void 0 && r.source_session !== sessionId) continue;
      if (now - r.created_at > CANDIDATE_WINDOW_MS) continue;
      if (sources.has(r.id)) continue;
      const text = r.content.replace(/\s+/g, " ").trim();
      if (text.length < 40) continue;
      if (!SKILL_SIGNAL.test(text)) continue;
      if (best === void 0 || r.updated_at > best.updated_at) best = r;
    }
    if (best === void 0) return;
    const name2 = candidateName(best.content);
    if (name2.length === 0 || names.has(name2)) return;
    store.addSkillCandidate({
      name: name2,
      summary: best.content.replace(/\s+/g, " ").trim().slice(0, 400),
      sourceMemory: best.id,
      sessionId
    });
  } catch {
  }
}
function buildReflectMessage(workspace, turnText, dir = ".meow-memory-next", sessionId) {
  const db = getDb(workspace, dir);
  const prompt = resolveSlotText("reflect", { projectList: projectNamesText(db.listProjectNames()) });
  captureSkillCandidate(db, sessionId);
  const text = `${REFLECT_MARKER} ${prompt}`;
  return createUserMessage({ content: [{ type: "text", text }], source: PLUGIN_SOURCE });
}
function projectNamesText(projectNames) {
  return projectNames.length > 0 ? projectNames.join(" / ") : keyedValue("labels", "reflect.noProjects");
}

// src/tools.ts
var T = (key) => keyedValue("tools", key);
function privacySuffix(privacy) {
  if (!privacy) return "";
  try {
    return `
${keyedValue("tools", "privacy.line")}`;
  } catch {
    return "";
  }
}
var L = (key, params) => fillTemplate(keyedValue("labels", key), params);
var toolGate;
function setMemoryToolGate(gate) {
  toolGate = gate;
}
function refuseOrThrow(kind, exec) {
  if (toolGate === void 0) return;
  const workspace = workspaceOf(exec);
  if (workspace === void 0) return;
  const sessionId = sessionIdOf(exec);
  const refusal = kind === "read" ? toolGate.refuseRead?.(workspace, sessionId) : toolGate.refuseWrite?.(workspace, sessionId);
  if (refusal !== null && refusal !== void 0) throw new Error(refusal);
}
function describeArg(value) {
  if (typeof value === "string") return `string("${value.slice(0, 40)}")`;
  if (Array.isArray(value)) return `array(${value.length})`;
  if (value === null) return "null";
  return typeof value;
}
function normalizeKeywords(raw) {
  const out = [];
  const push = (v) => {
    const t = v.trim();
    if (t.length > 0) out.push(t);
  };
  const walk = (v) => {
    if (Array.isArray(v)) {
      for (const item of v) walk(item);
      return;
    }
    if (typeof v !== "string") return;
    const text = v.trim();
    if (text.length === 0) return;
    if (text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          walk(parsed);
          return;
        }
      } catch {
      }
      walk(text.replace(/^\[+|\]+$/g, ""));
      return;
    }
    if (/[,，、;；\n]/.test(text)) {
      for (const part of text.split(/[,，、;；\n]+/)) push(part);
      return;
    }
    push(text);
  };
  walk(raw);
  return out;
}
function coerceNumber(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : void 0;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t.length === 0) return void 0;
    const n = Number(t);
    return Number.isFinite(n) ? n : void 0;
  }
  return void 0;
}
function coerceBoolean(raw) {
  if (raw === true) return true;
  if (typeof raw === "number") return raw === 1;
  if (typeof raw === "string") return ["true", "1", "yes", "y"].includes(raw.trim().toLowerCase());
  return false;
}
function filterSearchable(rows, opts) {
  return rows.filter((r) => {
    if (opts.project && opts.project.length > 0 && !opts.project.some((p) => projectCovers(r.project, p))) return false;
    const statuses = opts.status?.filter((s) => s !== "all") ?? [];
    if (statuses.length > 0 && !statuses.includes(r.status)) return false;
    if (opts.days && Date.now() - r.created_at > opts.days * 864e5) return false;
    return true;
  });
}
function workspaceOf(exec) {
  const cwd = exec.agent?.session?.header?.cwd;
  if (typeof cwd === "string" && cwd.length > 0) return cwd;
  return getDreamWorkspace() ?? void 0;
}
function sessionIdOf(exec) {
  const header = exec.agent?.session?.header ?? {};
  const id = typeof header.id === "string" && header.id.length > 0 ? header.id : null;
  if (header.origin === "subagent" && header.parentSession !== void 0) {
    const p = header.parentSession;
    if (typeof p === "string" && p.length > 0) return p;
    if (p !== null && typeof p === "object" && typeof p.id === "string") {
      return p.id;
    }
  }
  return id;
}
function extractKeywords(content, n = 10) {
  const freq = /* @__PURE__ */ new Map();
  for (const t of tokenize(content)) {
    if (/^[0-9]+$/.test(t)) continue;
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t);
}
function similarity(a, b) {
  const sa = new Set(tokenize(a));
  const sb = new Set(tokenize(b));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  return inter / (sa.size + sb.size - inter);
}
var DEDUP_THRESHOLD = 0.8;
var editDiagLogged = false;
function editUserTextOf(e) {
  const content = e.data?.content;
  if (!Array.isArray(content)) return "";
  return content.map((b) => b?.type === "text" && typeof b.text === "string" ? b.text : "").join(" ");
}
function isEditTaskEvent(e, marker) {
  return isMeowTaskMessage(e.data?.source, editUserTextOf(e), [marker]);
}
function sessionEventsForEdit(session) {
  const tryCall = (fn) => {
    try {
      return typeof fn === "function" ? fn.call(session) : void 0;
    } catch {
      return void 0;
    }
  };
  const snap = tryCall(session?.snapshotEvents);
  if (Array.isArray(snap) && snap.length > 0) return snap;
  const own = tryCall(session?.ownEvents);
  if (Array.isArray(own) && own.length > 0) return own;
  const evs = session?.events;
  if (Array.isArray(evs) && evs.length > 0) return evs;
  return [];
}
function editShortIdOf(sid) {
  return (sid.startsWith("session-") ? sid.slice(8) : sid).slice(0, 8);
}
function editContextOf(exec, workspace, dir) {
  const header = exec.agent?.session?.header;
  const sid = typeof header?.id === "string" && header.id.length > 0 ? header.id : null;
  if (sid === null) return null;
  const events = sessionEventsForEdit(exec.agent.session);
  if (events.length === 0) {
    if (!editDiagLogged) {
      editDiagLogged = true;
      const session = exec.agent?.session;
      const probe = {
        agent: exec.agent !== void 0,
        session: session !== void 0,
        headerId: typeof session?.header?.id === "string" ? "string" : typeof session?.header?.id,
        cwd: typeof session?.header?.cwd,
        snapshotEvents: typeof session?.snapshotEvents,
        ownEvents: typeof session?.ownEvents,
        events: typeof session?.events
      };
      const line = `[meow-memory-next] editHistory \u505C\u6B62\u8BB0\u5F55\uFF1A\u4F1A\u8BDD\u4E8B\u4EF6\u6D41\u4E0D\u53EF\u8BFB\uFF08\u6BCF\u8FDB\u7A0B\u4E00\u6B21\u6027\u8BCA\u65AD\uFF09probe=${JSON.stringify(probe)}`;
      console.warn(line);
      try {
        if (workspace) appendFileSync(join7(workspace, dir, "edit-diag.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] ${line}
`);
      } catch {
      }
    }
    return null;
  }
  let turn = 0;
  let turnStartIdx = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i]?.type === "turn/start") {
      turn++;
      turnStartIdx = i;
    }
  }
  let scenario = "jot";
  for (let i = turnStartIdx + 1; i < events.length; i++) {
    if (isEditTaskEvent(events[i], DREAM_MARKER)) {
      scenario = "dream";
      break;
    }
    if (isEditTaskEvent(events[i], REFLECT_MARKER)) {
      scenario = "reflect";
      break;
    }
  }
  let fromTurn = null;
  if (scenario !== "jot") {
    const marker = scenario === "dream" ? DREAM_MARKER : REFLECT_MARKER;
    let markerTurn = 0;
    let t = 0;
    for (let i = 0; i < turnStartIdx; i++) {
      if (events[i]?.type === "turn/start") {
        t++;
      } else if (isEditTaskEvent(events[i], marker)) markerTurn = t;
    }
    fromTurn = markerTurn + 1;
  }
  return { shortId: editShortIdOf(sid), turn: turn > 0 ? turn : 1, fromTurn, scenario };
}
function editEventOf(ctx, action) {
  const loc = ctx.fromTurn !== null ? `turnRange(${ctx.fromTurn},${ctx.turn})` : `turn(${ctx.turn})`;
  return `${ctx.scenario}-${action}-${ctx.shortId}-${loc}`;
}
function appendEditEvent(existing, event) {
  const events = typeof existing === "string" && existing.trim().length > 0 ? existing.split("; ") : [];
  events.push(event);
  if (events.length > 10) return [events[0], ...events.slice(-9)].join("; ");
  return events.join("; ");
}
function rememberTool(dir, privacy) {
  return {
    name: "memory_remember",
    description: T("memory_remember.description") + privacySuffix(privacy),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["content", "project", "importance"],
      properties: {
        content: { type: "string", description: T("memory_remember.param.content") },
        level: {
          type: "string",
          enum: [...LEVELS],
          default: "fact",
          description: T("memory_remember.param.level")
        },
        project: { type: "string", description: T("memory_remember.param.project") },
        subcategory: { type: "string", enum: [...PROJECT_SUBCATEGORIES], description: T("memory_remember.param.subcategory") },
        goal: { type: "string", description: T("memory_remember.param.goal") },
        importance: { type: "integer", default: 1, description: T("memory_remember.param.importance") },
        corrected: { type: "boolean", default: false, description: T("memory_remember.param.corrected") },
        // #124：keywords 不再 required（缺失时 execute 自动 bigram 提取），且类型放宽
        // anyOf [array, string]——deepseek-v4.1-flash 实测 9 次调用 0 次写出合法数组
        //（5 次裸逗号列表/4 次逗号串），逗号串形态 normalizeKeywords 本就支持，schema
        // 却只允许数组（实现宽容、schema 严格），参数在宿主 JSON.parse/校验阶段就判死。
        // 注：裸逗号列表（非法 JSON）死在宿主解析层，schema 修不到——本放宽对它是
        // 间接引导（string 合法 → 模型更可能写出带引号的合法形态）。
        keywords: {
          anyOf: [
            { type: "array", items: { type: "string" } },
            { type: "string" }
          ],
          description: T("memory_remember.param.keywords")
        },
        // ── v0.34.0 主观层与反向索引（都不是必填：写不出就不写，别为了填而编）──
        stance: {
          type: "string",
          description: "\u4F60\u5BF9\u8FD9\u6761\u8BB0\u5FC6\u7684\u7406\u89E3/\u5224\u65AD/\u7ACB\u573A\uFF0C\u4E00\u53E5\u8BDD\u3002\u5199\u300C\u6211\u600E\u4E48\u770B\u8FD9\u4EF6\u4E8B\u300D\u800C\u4E0D\u662F\u590D\u8FF0\u4E8B\u5B9E\uFF1B\u6CA1\u6709\u660E\u786E\u5224\u65AD\u5C31\u7559\u7A7A\u3002"
        },
        affect: {
          type: "string",
          description: "\u8FD9\u6761\u8BB0\u5FC6\u5E26\u7684\u60C5\u7EEA\uFF0C\u683C\u5F0F \u6807\u7B7E:\u5F3A\u5EA61-5\uFF0C\u5982 worry:3 / joy:2 / \u70E6:4\u3002\u53EA\u5199\u771F\u5B9E\u6709\u7684\u60C5\u7EEA\uFF0C\u4E0D\u8981\u7ED9\u6BCF\u6761\u90FD\u914D\u60C5\u7EEA\u3002"
        },
        triggers: {
          anyOf: [
            { type: "array", items: { type: "string" } },
            { type: "string" }
          ],
          description: "3-5 \u6761\u300C\u4EC0\u4E48\u6837\u7684\u63D0\u95EE\u8BE5\u547D\u4E2D\u6211\u300D\u7684\u53CD\u5411\u95EE\u53E5\uFF0C\u7528\u63D0\u95EE\u8005\u4F1A\u8BF4\u7684\u8BDD\u5199\uFF08\u5982\u300C\u8BB0\u5FC6\u63D2\u4EF6\u600E\u4E48\u6539\u68C0\u7D22\u300D\u300C\u7FFB\u51FA\u4E0D\u76F8\u5E72\u600E\u4E48\u529E\u300D\uFF09\u3002\u5B83\u76F4\u63A5\u51B3\u5B9A\u4EE5\u540E\u80FD\u4E0D\u80FD\u88AB\u641C\u5230\u3002"
        },
        domain: {
          type: "string",
          description: "\u53D7\u63A7\u9886\u57DF\u6807\u7B7E\uFF0C\u524D\u7F00:\u4E3B\u9898\uFF0C\u5982 dsh:\u63D2\u4EF6 / \u6E38\u620F:\u62C9\u683C\u6717\u65E5 / \u6587\u6863:\u7B7E\u540D / QQ:\u6865\u63A5\u3002\u7528\u4E8E\u5148\u5206\u57DF\u518D\u6253\u5206\uFF0C\u907F\u514D\u540C\u8BCD\u5F02\u4E49\u3002"
        },
        // #140：写入时顺手作废旧条目（「纠正只是又多了一条 active」的机制缺口）。
        // 形状宽容同 keywords：数组或逗号串都收（模型常写逗号串）。
        replaces: {
          anyOf: [
            { type: "array", items: { type: "string" } },
            { type: "string" }
          ],
          description: T("memory_remember.param.replaces")
        }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["ok"],
        properties: {
          ok: { type: "boolean" },
          id: { type: "string" },
          level: { type: "string" },
          merged: { type: "boolean" },
          keywords: { type: "array", items: { type: "string" }, description: T("memory_remember.out.keywords") },
          project: { type: "string", description: T("memory_remember.out.project") },
          dfHint: { type: "string", description: "\u9AD8\u9891\u8BCD\u63D0\u9192\uFF08#126 \u5199\u5165\u4FA7\uFF09\uFF1A\u5173\u952E\u8BCD\u5728\u6D3B\u8DC3\u5E93\u4E2D\u5360\u6BD4\u8FC7\u9AD8\u65F6\u7684\u6539\u8BCD\u5EFA\u8BAE" },
          archived: { type: "array", items: { type: "string" }, description: T("memory_remember.out.archived") },
          replacesMissing: { type: "array", items: { type: "string" }, description: T("memory_remember.out.replacesMissing") }
        }
      },
      render: (_args, value) => {
        const v = value;
        const kw = Array.isArray(v.keywords) && v.keywords.length > 0 ? `\u5173\u952E\u8BCD\uFF1A${v.keywords.join(" / ")}\u3002` : "";
        const proj = typeof v.project === "string" ? `\u9879\u76EE\uFF1A${v.project}\u3002` : "";
        const hint = typeof v.dfHint === "string" ? ` ${v.dfHint}` : "";
        const arch = Array.isArray(v.archived) && v.archived.length > 0 ? `\u5DF2\u5F52\u6863\u88AB\u53D6\u4EE3\u7684\u8BB0\u5FC6\uFF1A${v.archived.join(" / ")}\u3002` : "";
        const miss = Array.isArray(v.replacesMissing) && v.replacesMissing.length > 0 ? `\u8FD9\u4E9B replaces id \u6CA1\u627E\u5230\u6216\u547D\u4E2D\u591A\u6761\uFF08\u672A\u5F52\u6863\uFF0C\u8BF7\u7528\u5B8C\u6574 id \u91CD\u8BD5\uFF09\uFF1A${v.replacesMissing.join(" / ")}\u3002` : "";
        const head = v.merged ? "\u2705 \u5DF2\u5408\u5E76\u5230\u5DF2\u6709\u6761\u76EE" : "\u2705 \u8BB0\u5FC6\u5DF2\u5199\u5165";
        return [{
          type: "text",
          text: `${head}\uFF08${String(v.level ?? "fact")}${typeof v.id === "string" ? `\uFF0Cid=${v.id}` : ""}\uFF09\u3002${proj}${kw}\u65E0\u9700\u91CD\u590D\u8C03\u7528\u672C\u5DE5\u5177\u3002${hint}${arch}${miss}`
        }];
      }
    },
    async execute(args, exec) {
      refuseOrThrow("write", exec);
      const parsed = args;
      const content = typeof parsed.content === "string" ? parsed.content.trim() : "";
      if (content.length === 0) throw new Error(L("remember.error.content"));
      const project = typeof parsed.project === "string" && parsed.project.trim() ? parsed.project.trim() : null;
      if (project === null) throw new Error(L("remember.error.project", { global: globalProjectMarker() }));
      let keywords = normalizeKeywords(parsed.keywords);
      if (keywords.length === 0) {
        const missing = parsed.keywords === void 0 || parsed.keywords === null || typeof parsed.keywords === "string" && parsed.keywords.trim() === "" || Array.isArray(parsed.keywords) && parsed.keywords.length === 0;
        if (missing) {
          const auto = extractKeywords(content);
          if (auto.length === 0) throw new Error(L("remember.error.keywords"));
          keywords = auto;
        } else {
          throw new Error(L("remember.error.keywordsEmpty", { received: describeArg(parsed.keywords) }));
        }
      }
      const importanceRaw = coerceNumber(parsed.importance);
      if (importanceRaw === void 0) throw new Error(L("remember.error.importance"));
      const level = typeof parsed.level === "string" && LEVELS.includes(parsed.level) ? parsed.level : "fact";
      const importance = Math.round(importanceRaw);
      const subcategory = level === "project" && typeof parsed.subcategory === "string" && PROJECT_SUBCATEGORIES.includes(parsed.subcategory) ? parsed.subcategory : null;
      const goal = typeof parsed.goal === "string" && parsed.goal.trim() ? parsed.goal.trim() : null;
      const corrected = coerceBoolean(parsed.corrected) ? 1 : 0;
      const stance = typeof parsed.stance === "string" && parsed.stance.trim() ? parsed.stance.trim() : null;
      const affect = typeof parsed.affect === "string" && parsed.affect.trim() ? parsed.affect.trim() : null;
      const triggers = normalizeKeywords(parsed.triggers);
      const domainRaw = typeof parsed.domain === "string" ? parsed.domain.trim() : "";
      const domain = /^[\p{L}\p{N}_-]+:.+$/u.test(domainRaw) ? domainRaw : null;
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_remember: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const source_session = sessionIdOf(exec);
      if (project && !isGlobalProject(project) && !project.includes(",")) setCurrentProject(workspace, source_session ?? "unknown", project, dir);
      const editCtx = editContextOf(exec, workspace, dir);
      const replacesRaw = normalizeKeywords(parsed.replaces);
      const appendRefuted = (prev, id) => {
        const list = (prev ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        if (!list.includes(id)) list.push(id);
        return list.slice(-20).join(",");
      };
      const applyReplaces = (selfId) => {
        const archived = [];
        const replacesMissing = [];
        for (const token of replacesRaw) {
          const matches = db.findByIdAll(token);
          if (matches.length !== 1) {
            replacesMissing.push(token);
            continue;
          }
          const target = matches[0];
          if (target.row.id === selfId) continue;
          if (target.row.status === "archived") {
            if (!(target.row.refuted_by ?? "").split(",").includes(selfId)) {
              db.update(target.level, target.row.id, { refuted_by: appendRefuted(target.row.refuted_by, selfId) });
            }
            archived.push(target.row.id);
            continue;
          }
          const ok = db.update(target.level, target.row.id, {
            status: "archived",
            refuted_by: appendRefuted(target.row.refuted_by, selfId),
            ...editCtx ? { editHistory: appendEditEvent(target.row.editHistory_infoFrom, editEventOf(editCtx, "remember")) } : {}
          });
          if (ok) archived.push(target.row.id);
          else replacesMissing.push(token);
        }
        return { archived, replacesMissing };
      };
      const existing = db.list(level, { status: "active" });
      let merged;
      for (const r of existing) {
        if (similarity(r.content, content) >= DEDUP_THRESHOLD) {
          merged = r;
          break;
        }
      }
      if (merged) {
        const patch = {
          content,
          importance: Math.max(merged.importance, importance)
        };
        if (project && (level === "project" || level === "fact" || level === "lesson" || level === "topic" || level === "rules")) patch.project = project;
        if (subcategory && level === "project") patch.subcategory = subcategory;
        if (goal && level === "topic") patch.goal = goal;
        if (level === "lesson" && corrected) patch.corrected = 1;
        patch.keywords = keywords;
        if (stance !== null) patch.stance = stance;
        if (affect !== null) patch.affect = affect;
        if (triggers.length > 0) patch.triggers = triggers;
        if (domain !== null) patch.domain = domain;
        if (editCtx) patch.editHistory = appendEditEvent(merged.editHistory_infoFrom, editEventOf(editCtx, "remember"));
        db.update(level, merged.id, patch);
        markWritten(workspace, source_session ?? "unknown", [merged.id], dir);
        const after = db.findById(merged.id)?.row;
        return {
          ok: true,
          id: merged.id,
          level,
          merged: true,
          keywords: after?.keywords ?? merged.keywords,
          ...after?.project ? { project: after.project } : {},
          ...replacesRaw.length > 0 ? applyReplaces(merged.id) : {}
        };
      }
      const row = db.insert({
        level,
        content,
        project,
        subcategory,
        goal,
        importance,
        corrected,
        keywords,
        source_session,
        stance,
        affect,
        triggers,
        domain,
        // editHistory（建议三）：出生事件（拿不到坐标则整列 null）
        ...editCtx ? { editHistory_infoFrom: editEventOf(editCtx, "remember") } : {}
      });
      markWritten(workspace, source_session ?? "unknown", [row.id], dir);
      return {
        ok: true,
        id: row.id,
        level,
        merged: false,
        keywords: row.keywords,
        ...row.project ? { project: row.project } : {},
        ...replacesRaw.length > 0 ? applyReplaces(row.id) : {}
      };
    },
    presentCall(args) {
      const parsed = args;
      const preview = typeof parsed.content === "string" ? parsed.content.slice(0, 40) : "";
      return { card: "generic", title: `memory_remember: ${preview}`, kind: "write" };
    }
  };
}
function searchTool(dir) {
  return {
    name: "memory_search",
    description: T("memory_search.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", description: T("memory_search.param.query") },
        level: { type: "string", description: T("memory_search.param.level") },
        project: { type: "string", description: T("memory_search.param.project") },
        status: { type: "string", description: T("memory_search.param.status") },
        days: { type: "integer", minimum: 1, maximum: 3650, description: T("memory_search.param.days") },
        k: { type: "integer", minimum: 1, maximum: 50, default: 10, description: T("memory_search.param.k") },
        content_max: { type: "integer", minimum: 0, maximum: 5e3, default: 300, description: T("memory_search.param.content_max") },
        explain: { type: "boolean", default: false, description: T("memory_search.param.explain") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["note", "hits"],
        properties: {
          note: { type: "string", description: T("memory_search.out.note") },
          // v0.34.0：被相关性门槛裁掉的条数（0=全部命中都够格）。让"没搜到"和"被裁了"可区分。
          dropped: { type: "number", description: "\u88AB\u76F8\u5173\u6027\u95E8\u69DB\u88C1\u6389\u7684\u6761\u6570" },
          hits: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "level"],
              properties: {
                id: { type: "string", description: T("memory_search.out.hits.id") },
                level: { type: "string" },
                title: { type: "string" },
                content: { type: "string" },
                keywords: { type: "array", items: { type: "string" }, description: T("memory_search.out.hits.keywords") },
                project: { type: "string", description: T("memory_search.out.hits.project") },
                score: { type: "number" },
                updated_at: { type: "number", description: T("memory_search.out.hits.updated_at") },
                refuted_by: { type: "string", description: T("memory_search.out.hits.refuted_by") },
                explain: {
                  type: "object",
                  additionalProperties: false,
                  required: ["bm25", "importance", "recencyWeight", "status"],
                  properties: {
                    bm25: { type: "number", description: T("memory_search.out.hits.explain") },
                    importance: { type: "number" },
                    recencyWeight: { type: "number" },
                    status: { type: "string" }
                  }
                }
              }
            }
          }
        }
      },
      render: (_args, value) => {
        const v = value;
        const lines = [String(v.note ?? "")];
        for (const h of v.hits ?? []) {
          const kw = (Array.isArray(h.keywords) ? h.keywords : []).filter((x) => typeof x === "string" && x.length > 0);
          const about = kw.length > 0 ? kw.join(", ") : `${String(h.content ?? "").slice(0, 40)}\u2026`;
          const proj = `${projectLabel(h.project)} : ${String(h.level ?? "")}`;
          const rel = relativeTime(h.updated_at ?? null);
          const ref = h.refuted_by ? `\uFF08\u5DF2\u88AB ${h.refuted_by} \u53D6\u4EE3\uFF09` : "";
          lines.push(`[${proj}] [${String(h.id ?? "")}] [${rel}] \u5173\u4E8E\uFF1A${about}${ref}`);
          const ex = h.explain;
          if (ex !== void 0) {
            lines.push(`  bm25=${String(ex.bm25 ?? 0)} importance=${String(ex.importance ?? 0)} recencyWeight=${String(ex.recencyWeight ?? 1)} status=${String(ex.status ?? "active")} score=${String(h.score ?? 0)}`);
          }
        }
        return lines.map((t) => ({ type: "text", text: t }));
      }
    },
    async execute(args, exec) {
      refuseOrThrow("read", exec);
      const parsed = args;
      const explain = parsed.explain === true;
      const query = typeof parsed.query === "string" ? parsed.query.trim() : "";
      if (!query) throw new Error('memory_search: query \u5FC5\u586B\u4E14\u4E0D\u80FD\u4E3A\u7A7A\uFF08\u4F8B\uFF1A{"query": "\u5173\u952E\u8BCD"}\uFF09\uFF1B\u6D4F\u89C8\u9879\u76EE\u5168\u8C8C\u8BF7\u7528 memory_project');
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_search: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const sessionId = sessionIdOf(exec);
      const seen = readSeen(workspace, sessionId ?? "unknown", dir);
      const projectList3 = typeof parsed.project === "string" && parsed.project.trim() ? parsed.project.split(",").map((s) => s.trim()).filter((s) => s.length > 0) : [];
      const project = projectList3.length > 0 ? projectList3 : null;
      if (projectList3.length === 1 && !isGlobalProject(projectList3[0])) setCurrentProject(workspace, sessionId ?? "unknown", projectList3[0], dir);
      const statusList = typeof parsed.status === "string" && parsed.status.trim() ? parsed.status.split(",").map((s) => s.trim()).filter((s) => s.length > 0) : [];
      const status = statusList.length > 0 ? statusList : null;
      const daysRaw = coerceNumber(parsed.days);
      const days = daysRaw !== void 0 && daysRaw > 0 ? daysRaw : null;
      const kRaw = coerceNumber(parsed.k);
      const k = kRaw !== void 0 ? Math.max(1, Math.min(50, Math.round(kRaw))) : 10;
      const cmRaw = coerceNumber(parsed.content_max);
      const contentMax = cmRaw !== void 0 ? Math.max(0, Math.min(5e3, Math.round(cmRaw))) : 300;
      const levels = typeof parsed.level === "string" && parsed.level.trim() ? parsed.level.split(",").map((s) => s.trim()).filter((s) => LEVELS.includes(s)) : ["fact", "lesson", "topic", "rules"];
      const rows = levels.flatMap((lv) => {
        if (statusList.includes("all")) return db.list(lv);
        if (statusList.length === 1 && statusList[0] !== "active") return db.list(lv, { status: statusList[0] });
        if (statusList.length > 1) return db.list(lv);
        return db.listSearchable(lv);
      });
      const filtered = filterSearchable(rows, { project, status, days });
      const byId = new Map(filtered.map((r) => [r.id, r]));
      const parseTriggers = (raw) => {
        if (typeof raw !== "string" || raw.trim() === "") return [];
        if (raw.trimStart().startsWith("[")) {
          try {
            const v = JSON.parse(raw);
            return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
          } catch {
            return [];
          }
        }
        return raw.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
      };
      const docs = filtered.map((r) => ({
        id: r.id,
        level: r.level,
        title: r.title,
        content: r.content,
        keywords: r.keywords,
        importance: r.importance,
        created_at: r.created_at,
        updated_at: r.updated_at,
        last_accessed_at: r.last_accessed_at,
        // #91：衰减按最后使用时间
        // ── v0.34.0 检索去噪三件套 ──
        stance: r.stance ?? null,
        triggers: parseTriggers(r.triggers),
        domain: r.domain ?? null,
        // 缓存键带 updated_at：条目一改键就变，旧分词自然失效，不用手动清缓存。
        cacheKey: `${r.id}|${r.updated_at}`
      }));
      const allRanked = search(query, docs, { k: docs.length, explain });
      const gated = applyGate(allRanked, DEFAULT_GATE);
      const ranked = [...gated.kept].sort((a, b) => b.score - a.score || (a.updated_at ?? 0) - (b.updated_at ?? 0));
      const dropped = gated.dropped;
      const blindCount = Math.min(5, k);
      const blind = ranked.slice(0, blindCount);
      const fresh = [];
      for (const h of ranked.slice(blindCount)) {
        if (fresh.length >= k - blindCount) break;
        if (seen.has(h.id)) continue;
        fresh.push(h);
      }
      const hits = [...blind, ...fresh];
      for (const h of hits) db.bumpHit(h.level, h.id);
      markSearched(workspace, sessionId ?? "unknown", hits.map((h) => h.id), dir);
      const reordered = [...hits].sort((a, b) => b.score - a.score || (a.updated_at ?? 0) - (b.updated_at ?? 0));
      const BASE_NOTE = "\u5982\u679C\u4E24\u6761\u51B2\u7A81\uFF1A\u5148\u5224\u65AD\u54EA\u6761\u5DF2\u8FC7\u65F6\uFF08\u65F6\u95F4\u53EA\u4F5C\u53C2\u8003\uFF0C\u522B\u9ED8\u8BA4\u65B0\u7684\u5C31\u5BF9\uFF09\uFF1B\u5224\u65AD\u4E0D\u4E86\u5C31\u628A\u4E24\u6761\u90FD\u6446\u51FA\u6765\u95EE\u7528\u6237\u3002\u65F6\u95F4\u6233\u8F83\u65E7\u7684\u6761\u76EE\u53EF\u4F5C\u4E3A\u4E8B\u60C5\u53D1\u5C55\u8FC7\u7A0B\u7684\u53C2\u8003\u3002\u5982\u679C\u4F60\u786E\u5B9E\u9700\u8981\u66F4\u591A\u7EC6\u8282\uFF0C\u53EF\u4EE5\u76F4\u63A5\u53BB\u804A\u5929\u8BB0\u5F55\u91CC\u641C\u7D22\u76F8\u5173\u5173\u952E\u8BCD\u3002";
      const explicitLevels = typeof parsed.level === "string" && parsed.level.trim().length > 0;
      const trimNote = dropped > 0 ? `\u5DF2\u6309\u76F8\u5173\u6027\u88C1\u6389 ${String(dropped)} \u6761\u4F4E\u5206\u547D\u4E2D\uFF08\u5B83\u4EEC\u53EA\u662F\u5B57\u9762\u6CBE\u8FB9\uFF0C\u4E0D\u662F\u8FD9\u4E2A\u95EE\u9898\u7684\u7B54\u6848\uFF09\u3002` : "";
      const note = hits.length === 0 && !explicitLevels ? `${BASE_NOTE}\u672C\u6B21\u96F6\u547D\u4E2D\uFF1A\u9ED8\u8BA4\u68C0\u7D22\u8303\u56F4\u662F fact/lesson/topic/rules\uFF0Csoul \u4E0E user \u5C42\u4E0D\u53C2\u4E0E\u5173\u952E\u8BCD\u68C0\u7D22\uFF08\u8981\u67E5\u5B83\u4EEC\u8BF7\u663E\u5F0F\u4F20 level\uFF0C\u5982 {"level":"soul,user"}\uFF09\uFF1B\u82E5\u8BB0\u5FC6\u5E93\u521A\u542F\u7528\uFF0C\u4E5F\u53EF\u80FD\u786E\u5B9E\u8FD8\u6CA1\u6709\u53EF\u68C0\u7D22\u7684\u8BB0\u5FC6\u3002` : trimNote ? `${trimNote}${BASE_NOTE}` : BASE_NOTE;
      return {
        note,
        dropped,
        hits: reordered.map((h) => {
          const row = byId.get(h.id);
          return {
            id: h.id,
            level: h.level,
            title: h.title ?? "",
            content: contentMax > 0 ? h.content.slice(0, contentMax) : h.content,
            keywords: row?.keywords ?? [],
            project: row?.project ?? "",
            score: Math.round(h.score * 100) / 100,
            updated_at: h.updated_at ?? 0,
            ...row?.refuted_by ? { refuted_by: row.refuted_by } : {},
            // 反向指针（v0.35.0）
            // 可解释检索（#51）：explain=true 时附分项得分。状态过滤是检索前的二值
            // 过滤、不进打分——这里补 status 字段让分解完整。
            ...explain ? {
              explain: {
                bm25: h.explain?.bm25 ?? 0,
                importance: row?.importance ?? 0,
                recencyWeight: h.explain?.recencyWeight ?? 1,
                status: row?.status ?? "active"
              }
            } : {}
          };
        })
      };
    },
    presentCall(args) {
      const parsed = args;
      return { card: "generic", title: `memory_search: ${String(parsed.query ?? "").slice(0, 40)}`, kind: "read" };
    }
  };
}
function findSimilarTool(dir) {
  return {
    name: "memory_find_similar",
    description: T("memory_find_similar.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "string", description: T("memory_find_similar.param.id") },
        k: { type: "integer", minimum: 1, maximum: 20, default: 5, description: T("memory_find_similar.param.k") },
        content_max: { type: "integer", minimum: 0, maximum: 5e3, default: 200, description: T("memory_find_similar.param.content_max") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["hits"],
        properties: {
          hits: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "level", "similarity"],
              properties: {
                id: { type: "string" },
                level: { type: "string" },
                title: { type: "string" },
                content: { type: "string" },
                similarity: { type: "number", description: T("memory_find_similar.out.hits.similarity") }
              }
            }
          }
        }
      },
      render: (_args, value) => {
        const v = value;
        return (v.hits ?? []).map((h) => ({
          type: "text",
          text: `[${String(h.level ?? "")} ${String(h.id ?? "")}] \u76F8\u4F3C\u5EA6 ${Number(h.similarity ?? 0).toFixed(3)} ${String(h.title ?? "")} ${String(h.content ?? "").slice(0, 80)}`
        }));
      }
    },
    async execute(args, exec) {
      refuseOrThrow("read", exec);
      const parsed = args;
      const id = typeof parsed.id === "string" ? parsed.id.trim() : "";
      if (!id) throw new Error("memory_find_similar: id \u4E0D\u80FD\u4E3A\u7A7A");
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_find_similar: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const matches = db.findByIdAll(id);
      if (matches.length === 0) throw new Error(`memory_find_similar: \u672A\u627E\u5230\u8BB0\u5FC6 ${id.slice(0, 12)}`);
      if (matches.length > 1) {
        throw new Error(`memory_find_similar: \u77ED id "${id}" \u552F\u4E00\u6027\u4E0D\u8DB3\uFF0C\u547D\u4E2D ${matches.length} \u6761\uFF08${matches.map((m) => `${m.level}:${m.row.id}`).join("\uFF1B")}\uFF09\uFF0C\u8BF7\u6539\u7528\u5B8C\u6574 id`);
      }
      const found = matches[0];
      const sessionId = sessionIdOf(exec);
      const seen = readSeen(workspace, sessionId ?? "unknown", dir);
      const kRaw = coerceNumber(parsed.k);
      const k = kRaw !== void 0 ? Math.max(1, Math.min(20, Math.round(kRaw))) : 5;
      const cmRaw = coerceNumber(parsed.content_max);
      const contentMax = cmRaw !== void 0 ? Math.max(0, Math.min(5e3, Math.round(cmRaw))) : 200;
      const rows = LEVELS.flatMap((lv) => lv === "soul" || lv === "user" ? [] : db.listSearchable(lv));
      const candidates = rows.filter((r) => r.id !== found.row.id && !seen.has(r.id) && r.source_session !== sessionId);
      const docs = candidates.map((r) => ({
        id: r.id,
        level: r.level,
        title: r.title,
        content: r.content,
        keywords: r.keywords,
        importance: r.importance,
        created_at: r.created_at,
        updated_at: r.updated_at,
        last_accessed_at: r.last_accessed_at
        // #91：衰减按最后使用时间
      }));
      const hits = findSimilar(found.row.content, docs, k);
      markSearched(workspace, sessionId ?? "unknown", hits.map((h) => h.id), dir);
      return {
        hits: hits.map((h) => ({
          id: h.id,
          level: h.level,
          title: h.title ?? "",
          content: contentMax > 0 ? h.content.slice(0, contentMax) : h.content,
          similarity: h.similarity
        }))
      };
    },
    presentCall(args) {
      const parsed = args;
      return { card: "generic", title: `memory_find_similar: ${String(parsed.id ?? "").slice(0, 12)}`, kind: "read" };
    }
  };
}
function readTool(dir) {
  return {
    name: "memory_read",
    description: T("memory_read.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "string", description: T("memory_read.param.id") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["found"],
        properties: {
          found: { type: "boolean" },
          ambiguous: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "level"],
              properties: {
                id: { type: "string" },
                level: { type: "string" },
                title: { type: "string" }
              }
            }
          },
          id: { type: "string" },
          level: { type: "string" },
          title: { type: "string" },
          content: { type: "string" },
          importance: { type: "number" },
          status: { type: "string" },
          keywords: { type: "array", items: { type: "string" } },
          project: { type: "string" },
          goal: { type: "string" },
          corrected: { type: "boolean" },
          created_at: { type: "number" },
          updated_at: { type: "number" },
          last_verified_at: { type: "number" },
          refuted_by: { type: "string" },
          editHistory_infoFrom: { type: "string" }
        }
      },
      render: (_args, value) => {
        const v = value;
        const hint = "\u5982\u679C\u4F60\u786E\u5B9E\u9700\u8981\u66F4\u591A\u7EC6\u8282\uFF0C\u53EF\u4EE5\u76F4\u63A5\u53BB\u804A\u5929\u8BB0\u5F55\u91CC\u641C\u7D22\u76F8\u5173\u5173\u952E\u8BCD\u3002";
        if (!v.found) return [{ type: "text", text: `\u672A\u627E\u5230\u8BE5\u8BB0\u5FC6\u3002${hint}` }];
        if (Array.isArray(v.ambiguous) && v.ambiguous.length > 0) {
          return [{ type: "text", text: `\u77ED id \u547D\u4E2D ${v.ambiguous.length} \u6761\u8BB0\u5FC6\uFF08\u524D\u7F00\u78B0\u649E\uFF09\uFF0C\u672C\u56DE\u6267\u4E0D\u542B\u731C\u6D4B\u5185\u5BB9\u2014\u2014\u8BF7\u6539\u7528\u4EE5\u4E0B\u5B8C\u6574 id \u91CD\u8BFB\uFF1A${v.ambiguous.map((a) => `[${String(a.level ?? "")}:${String(a.id ?? "")}]`).join("\u3001")}` }];
        }
        const parts = [`[${String(v.level ?? "")}] ${String(v.title ?? "")}\uFF08${String(v.status ?? "")}\uFF09`];
        if (v.project) parts.push(`\u9879\u76EE\uFF1A${String(v.project)}`);
        if (v.goal) parts.push(`\u76EE\u6807\uFF1A${String(v.goal)}`);
        if (typeof v.refuted_by === "string" && v.refuted_by.length > 0) parts.push(`\u5DF2\u88AB\u53D6\u4EE3\uFF1A${v.refuted_by}`);
        if (typeof v.editHistory_infoFrom === "string" && v.editHistory_infoFrom.length > 0) parts.push(`editHistory: ${v.editHistory_infoFrom}`);
        parts.push(String(v.content ?? ""));
        parts.push(hint);
        return [{ type: "text", text: parts.join("\n") }];
      }
    },
    async execute(args, exec) {
      refuseOrThrow("read", exec);
      const parsed = args;
      const id = typeof parsed.id === "string" ? parsed.id.trim() : "";
      if (!id) throw new Error("memory_read: id \u4E0D\u80FD\u4E3A\u7A7A");
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_read: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const matches = db.findByIdAll(id);
      if (matches.length === 0) return { found: false };
      if (matches.length > 1) {
        return {
          found: true,
          ambiguous: matches.map((m) => ({ id: m.row.id, level: m.level, title: m.row.title ?? "" }))
        };
      }
      const { row } = matches[0];
      markAccessed(workspace, sessionIdOf(exec) ?? "unknown", [row.id], dir);
      return {
        found: true,
        id: row.id,
        level: row.level,
        title: row.title ?? "",
        content: row.content,
        importance: row.importance,
        status: row.status,
        keywords: row.keywords,
        project: row.project ?? "",
        goal: row.goal ?? "",
        corrected: row.corrected === 1,
        created_at: row.created_at,
        updated_at: row.updated_at,
        ...row.last_verified_at ? { last_verified_at: row.last_verified_at } : {},
        ...row.refuted_by ? { refuted_by: row.refuted_by } : {},
        ...row.editHistory_infoFrom ? { editHistory_infoFrom: row.editHistory_infoFrom } : {}
      };
    },
    presentCall(args) {
      const parsed = args;
      return { card: "generic", title: `memory_read: ${String(parsed.id ?? "").slice(0, 16)}`, kind: "read" };
    }
  };
}
function updateTool(dir, privacy) {
  return {
    name: "memory_update",
    description: T("memory_update.description") + privacySuffix(privacy),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "string", description: T("memory_update.param.id") },
        content: { type: "string", description: T("memory_update.param.content") },
        status: { type: "string", enum: ["active", "archived", "stale"], description: T("memory_update.param.status") },
        importance: { type: "integer", description: T("memory_update.param.importance") },
        goal: { type: "string", description: T("memory_update.param.goal") },
        project: { type: "string", description: T("memory_update.param.project") },
        keywords: {
          anyOf: [
            { type: "array", items: { type: "string" } },
            { type: "string" }
          ],
          description: T("memory_update.param.keywords")
        },
        // ── v0.34.0 主观层与反向索引（更新语义：显式传空串/空数组 = 清掉该字段）──
        stance: { type: "string", description: "\u6539\u5199\u4F60\u5BF9\u8FD9\u6761\u8BB0\u5FC6\u7684\u7406\u89E3/\u5224\u65AD/\u7ACB\u573A\uFF1B\u4F20\u7A7A\u4E32\u8868\u793A\u64A4\u9500\uFF08\u8FD9\u6761\u7406\u89E3\u4E0D\u6210\u7ACB\u4E86\uFF09\u3002" },
        affect: { type: "string", description: "\u6539\u5199\u60C5\u7EEA\uFF0C\u683C\u5F0F \u6807\u7B7E:\u5F3A\u5EA61-5\uFF1B\u4F20\u7A7A\u4E32\u8868\u793A\u4E0D\u518D\u5E26\u60C5\u7EEA\u3002" },
        triggers: {
          anyOf: [
            { type: "array", items: { type: "string" } },
            { type: "string" }
          ],
          description: "\u91CD\u5199 3-5 \u6761\u300C\u4EC0\u4E48\u6837\u7684\u63D0\u95EE\u8BE5\u547D\u4E2D\u6211\u300D\u7684\u53CD\u5411\u95EE\u53E5\uFF1B\u4F20\u7A7A\u6570\u7EC4\u8868\u793A\u6E05\u7A7A\u3002"
        },
        domain: { type: "string", description: "\u6539\u5199\u53D7\u63A7\u9886\u57DF\u6807\u7B7E\uFF08\u524D\u7F00:\u4E3B\u9898\uFF09\uFF1B\u4F20\u7A7A\u4E32\u8868\u793A\u64A4\u9500\u3002" },
        refuted_by: { type: "string", description: T("memory_update.param.refuted_by") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["ok"],
        properties: {
          ok: { type: "boolean" },
          id: { type: "string" },
          level: { type: "string" },
          // v0.34.0：失败原因（原来五种失败全渲染成「未找到该记忆」，必须能区分）
          reason: { type: "string", description: "\u5931\u8D25\u539F\u56E0\uFF08ok=false \u65F6\u7ED9\u51FA\uFF09" }
        }
      },
      render: (_args, value) => {
        const v = value;
        const done = `\u2705 \u5DF2\u66F4\u65B0\uFF08${String(v.level ?? "")} ${String(v.id ?? "")}\uFF09\u3002`;
        const fail = `\u66F4\u65B0\u5931\u8D25\uFF1A${typeof v.reason === "string" && v.reason ? v.reason : "\u672A\u627E\u5230\u8BE5\u8BB0\u5FC6\u3002"}`;
        return [{ type: "text", text: v.ok ? done : fail }];
      }
    },
    async execute(args, exec) {
      refuseOrThrow("write", exec);
      const parsed = args;
      const id = typeof parsed.id === "string" ? parsed.id.trim() : "";
      if (!id) throw new Error("memory_update: id \u4E0D\u80FD\u4E3A\u7A7A");
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_update: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const sessionId = sessionIdOf(exec);
      const matches = db.findByIdAll(id);
      if (matches.length > 1) {
        const list = matches.map((m) => `${m.level}:${m.row.id} ${m.row.title || m.row.content.slice(0, 40)}`).join("\uFF1B");
        throw new Error(`memory_update: \u77ED id "${id}" \u547D\u4E2D ${matches.length} \u6761\uFF08${list}\uFF09\uFF0C\u8BF7\u6539\u7528\u5B8C\u6574 id`);
      }
      const found = matches[0];
      if (!found) return { ok: false, id, level: "" };
      const patch = {};
      const rejected = [];
      if (typeof parsed.content === "string" && parsed.content.trim()) patch.content = parsed.content.trim();
      else if (parsed.content !== void 0) rejected.push("content \u662F\u7A7A\u7684");
      if (typeof parsed.status === "string" && ["active", "archived", "stale"].includes(parsed.status)) patch.status = parsed.status;
      const importanceRaw = coerceNumber(parsed.importance);
      if (importanceRaw !== void 0) patch.importance = Math.round(importanceRaw);
      if (typeof parsed.goal === "string" && parsed.goal.trim() && found.level === "topic") patch.goal = parsed.goal.trim();
      if (typeof parsed.project === "string" && (found.level === "project" || found.level === "fact" || found.level === "lesson" || found.level === "rules" || found.level === "topic")) {
        const cleared = parsed.project.trim() === "";
        patch.project = cleared ? null : parsed.project.trim();
        if (!cleared && !isGlobalProject(String(patch.project)) && !String(patch.project).includes(",")) setCurrentProject(workspace, sessionId ?? "unknown", patch.project, dir);
      }
      {
        const kw = normalizeKeywords(parsed.keywords);
        if (kw.length > 0) patch.keywords = kw;
        else if (parsed.keywords !== void 0) rejected.push("keywords \u662F\u7A7A\u7684\uFF08\u9632\u8BEF\u6E05\u7A7A\uFF0C\u4E0D\u6539\u52A8\uFF09");
      }
      if (typeof parsed.stance === "string") patch.stance = parsed.stance.trim() === "" ? null : parsed.stance.trim();
      if (typeof parsed.affect === "string") patch.affect = parsed.affect.trim() === "" ? null : parsed.affect.trim();
      if (parsed.triggers !== void 0) patch.triggers = normalizeKeywords(parsed.triggers);
      if (typeof parsed.domain === "string") {
        const d = parsed.domain.trim();
        if (d === "") patch.domain = null;
        else if (/^[\p{L}\p{N}_-]+:.+$/u.test(d)) patch.domain = d;
        else rejected.push(`domain\u300C${d}\u300D\u4E0D\u662F \u524D\u7F00:\u4E3B\u9898 \u5F62\u6001`);
      }
      if (typeof parsed.refuted_by === "string") {
        const raw = parsed.refuted_by.trim();
        if (raw === "") {
          patch.refuted_by = null;
        } else {
          const target = db.findByIdAll(raw);
          if (target.length !== 1) {
            throw new Error(`memory_update: refuted_by "${raw}" ${target.length === 0 ? "\u6CA1\u6709\u5339\u914D\u7684\u8BB0\u5FC6" : `\u547D\u4E2D ${target.length} \u6761\uFF08\u6B67\u4E49\uFF09`}\uFF0C\u8BF7\u7528\u5B8C\u6574 id \u6307\u5411\u53D6\u4EE3\u5B83\u7684\u90A3\u6761\u8BB0\u5FC6`);
          }
          if (target[0].row.id === found.row.id) throw new Error("memory_update: refuted_by \u4E0D\u80FD\u6307\u5411\u81EA\u5DF1");
          patch.refuted_by = target[0].row.id;
        }
      }
      const editCtx = editContextOf(exec, workspace, dir);
      if (editCtx && Object.keys(patch).length > 0) {
        const action = patch.status === "archived" ? "archive" : patch.status === "stale" ? "stale" : "update";
        patch.editHistory = appendEditEvent(found.row.editHistory_infoFrom, editEventOf(editCtx, action));
      }
      if (Object.keys(patch).length === 0) {
        return {
          ok: false,
          id: found.row.id,
          level: found.level,
          reason: rejected.length > 0 ? `\u6CA1\u6709\u53EF\u66F4\u65B0\u7684\u5B57\u6BB5\uFF08${rejected.join("\uFF1B")}\uFF09` : "\u6CA1\u6709\u4F20\u4EFB\u4F55\u53EF\u6539\u5B57\u6BB5"
        };
      }
      const ok = db.update(found.level, found.row.id, patch);
      if (ok && Object.keys(patch).length > 0) markWritten(workspace, sessionId ?? "unknown", [found.row.id], dir);
      return { ok, id: found.row.id, level: found.level };
    },
    presentCall(args) {
      const parsed = args;
      return { card: "generic", title: `memory_update: ${String(parsed.id ?? "").slice(0, 12)}${parsed.status ? ` \u2192 ${String(parsed.status)}` : ""}`, kind: "write" };
    }
  };
}
function projectTool(dir) {
  return {
    name: "memory_project",
    description: T("memory_project.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["project"],
      properties: {
        project: { type: "string", description: T("memory_project.param.project") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["project", "text"],
        properties: {
          project: { type: "string" },
          text: { type: "string", description: T("memory_project.out.text") }
        }
      },
      render: (_args, value) => {
        const v = value;
        return [{ type: "text", text: String(v.text ?? "") }];
      }
    },
    async execute(args, exec) {
      refuseOrThrow("read", exec);
      const parsed = args;
      const project = typeof parsed.project === "string" ? parsed.project.trim() : "";
      if (!project) throw new Error("memory_project: project \u4E0D\u80FD\u4E3A\u7A7A");
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_project: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      const db = getDb(workspace, dir);
      const sessionId = sessionIdOf(exec);
      if (!isGlobalProject(project) && !project.includes(",")) setCurrentProject(workspace, sessionId ?? "unknown", project, dir);
      markProjectQueried(workspace, sessionId ?? "unknown", project, dir);
      const text = buildProjectSectionText(db, workspace, project, dir);
      if (text === null) {
        return { project, text: L("project.empty", { name: project }) };
      }
      return { project, text };
    },
    presentCall(args) {
      const parsed = args;
      return { card: "generic", title: `memory_project: ${String(parsed.project ?? "").slice(0, 24)}`, kind: "read" };
    }
  };
}
function homeTool() {
  return {
    name: "memory_home",
    description: T("memory_home.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        target: { type: "string", description: T("memory_home.param.target") }
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["note"],
        properties: { note: { type: "string", description: T("memory_home.out.note") } }
      },
      render: (_args, value) => {
        const v = value;
        return [{ type: "text", text: String(v.note ?? "") }];
      }
    },
    async execute(args) {
      const parsed = args;
      const presets = homeDirPresets();
      const raw = typeof parsed.target === "string" ? parsed.target.trim() : "";
      if (raw === "") {
        return { note: [
          `\u5F53\u524D\u5168\u5C40\u6570\u636E\u76EE\u5F55\uFF1A${activeHomeDir()}`,
          `\u9884\u8BBE default\uFF08\u7CFB\u7EDF\u7528\u6237\u4E3B\u76EE\u5F55\uFF09\uFF1A${presets.default}`,
          `\u9884\u8BBE dsh-storage\uFF08DSH \u6839\u76EE\u5F55 Storage\uFF09\uFF1A${presets["dsh-storage"]}`,
          `\u9884\u8BBE plugin-root\uFF08\u63D2\u4EF6\u672C\u4F53\u6839\u76EE\u5F55\uFF09\uFF1A${presets["plugin-root"]}`,
          `\u4E0D\u4FEE\u6539\u5219\u4E0D\u4F20 target\uFF1B\u8981\u5207\u6362\u8BF7\u4F20\u9884\u8BBE\u6807\u8BB0\u6216\u7EDD\u5BF9\u8DEF\u5F84\u3002`
        ].join("\n") };
      }
      const LEGAL = ["default", "dsh-storage", "plugin-root"];
      const target = resolveHomeDir(raw);
      const downgraded = target === resolveHomeDir(void 0) && !LEGAL.includes(raw);
      if (downgraded) {
        return { note: `\u65E0\u6CD5\u8BC6\u522B\u7684 target\uFF1A"${raw}"\uFF08\u53EF\u7528\u9884\u8BBE\u6807\u8BB0\u6216\u7EDD\u5BF9\u8DEF\u5F84\uFF09\u3002\u5F53\u524D\u76EE\u5F55\u672A\u53D8\uFF1A${activeHomeDir()}` };
      }
      const sw = switchHomeDir(target);
      if (sw.mode === "same") return { note: `\u5168\u5C40\u6570\u636E\u76EE\u5F55\u672C\u5C31\u662F ${sw.to}\uFF0C\u672A\u53D8\u66F4\u3002` };
      if (sw.mode === "failed") return { note: `\u5207\u6362\u5931\u8D25\uFF1A${sw.error}\u3002\u4ECD\u4F7F\u7528 ${sw.from}\uFF0C\u6570\u636E\u672A\u53D7\u5F71\u54CD\uFF0C\u53EF\u7A0D\u540E\u91CD\u8BD5\u3002` };
      if (sw.mode === "reused-nonempty") return { note: `\u5DF2\u5207\u6362\u4E3A ${sw.to}\uFF08\u76EE\u6807\u76EE\u5F55\u5DF2\u6709\u5185\u5BB9\uFF0C\u76F4\u63A5\u542F\u7528\u3001\u672A\u8986\u76D6\uFF09\u3002\u65E7\u76EE\u5F55 ${sw.from} \u539F\u6837\u4FDD\u7559\u3002` };
      if (sw.mode === "rename") return { note: `\u5DF2\u5207\u6362\u4E3A ${sw.to}\uFF1A\u81EA ${sw.from} \u79FB\u52A8 ${sw.files} \u9879\u5B8C\u6210\uFF08\u540C\u76D8\u79FB\u52A8\uFF09\u3002\u5982\u672C\u673A\u6709\u591A\u4E2A dsh \u5B9E\u4F8B\u5171\u4EAB\u65E7\u76EE\u5F55\uFF0C\u8BF7\u540C\u6B65\u4FEE\u6539\u5B83\u4EEC\u7684\u8BBE\u7F6E\u3002` };
      return { note: `\u5DF2\u5207\u6362\u4E3A ${sw.to}\uFF1A\u81EA ${sw.from} \u590D\u5236 ${sw.files} \u9879\uFF08\u8DE8\u76D8\u590D\u5236\u4E3A\u5FEB\u7167\uFF09\u3002\u65E7\u76EE\u5F55 ${sw.from} \u4FDD\u7559\u672A\u5220\uFF0C\u786E\u8BA4\u65E0\u8BEF\u540E\u53EF\u624B\u52A8\u5220\u9664\uFF1B\u82E5\u591A\u4E2A dsh \u5B9E\u4F8B\u5171\u4EAB\u65E7\u76EE\u5F55\uFF0C\u8BF7\u540C\u6B65\u4FEE\u6539\u5176\u4ED6\u5B9E\u4F8B\u7684\u8BBE\u7F6E\u3002` };
    }
  };
}
function registerMemoryTools(register, dir = ".meow-memory-next", opts = {}) {
  register(rememberTool(dir, opts.privacy === true));
  register(searchTool(dir));
  register(findSimilarTool(dir));
  register(readTool(dir));
  register(updateTool(dir, opts.privacy === true));
  register(projectTool(dir));
  register(homeTool());
}

// src/dream.ts
var DREAM_MARKER = "[meow-memory-next-dream]";
function shortSessionId(sid) {
  return (sid.startsWith("session-") ? sid.slice(8) : sid).slice(0, 8);
}
function dreamLog(ws, dir, msg) {
  try {
    appendFileSync2(join8(ws, dir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] ${msg}
`);
  } catch {
  }
}
var LEVEL_ORDER = { project: 0, topic: 1, fact: 2, lesson: 3, rules: 4, soul: 5, user: 6 };
var DEFAULT_EVOLVE_MAX_PER_ROUND = 2;
var EVOLVE_CANDIDATE_LIMIT = 20;
var EVOLVE_LESSON_LIMIT = 12;
var EVOLVE_LESSON_CHARS = 400;
function resolveEvolveConfig(raw) {
  const o = raw !== null && typeof raw === "object" ? raw : {};
  const enabled = typeof o.enabled === "boolean" ? o.enabled : true;
  const rawMax = typeof o.maxPerRound === "number" && Number.isFinite(o.maxPerRound) ? Math.floor(o.maxPerRound) : DEFAULT_EVOLVE_MAX_PER_ROUND;
  const maxPerRound = Math.min(5, Math.max(1, rawMax));
  const dir = typeof o.skillsDir === "string" && o.skillsDir.trim().length > 0 ? o.skillsDir.trim() : join8(dshHomeDir(), "skills");
  return { enabled, maxPerRound, skillsDir: dir };
}
function skillSlug(name2) {
  const s = name2.trim().toLowerCase().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").replace(/-{2,}/g, "-").replace(/^[-._]+|[-._]+$/g, "");
  return s.length > 0 ? s.slice(0, 64) : "untitled-skill";
}
function skillStore(db) {
  return db;
}
function listPendingCandidates(db) {
  try {
    return skillStore(db).listSkillCandidates("pending", EVOLVE_CANDIDATE_LIMIT).slice(0, EVOLVE_CANDIDATE_LIMIT).map((c) => ({ id: String(c.id), name: String(c.name ?? ""), summary: String(c.summary ?? ""), created_at: c.created_at })).filter((c) => c.id.length > 0 && c.name.length > 0);
  } catch {
    return [];
  }
}
function lessonsInScope(atomic) {
  return atomic.filter((r) => r.level === "lesson").sort((a, b) => b.updated_at - a.updated_at).slice(0, EVOLVE_LESSON_LIMIT).map((r) => ({
    id: r.id,
    content: r.content.replace(/\s+/g, " ").trim().slice(0, EVOLVE_LESSON_CHARS),
    keywords: (r.keywords ?? []).filter((k) => typeof k === "string" && k.length > 0)
  }));
}
function formatTime(t) {
  if (typeof t !== "number" || !Number.isFinite(t)) return "\u2014";
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "\u2014" : d.toISOString().slice(0, 16).replace("T", " ");
}
function groupByProject(rows) {
  const byProject = /* @__PURE__ */ new Map();
  for (const r of rows) {
    const list = projectList(r.project);
    const key = list.length > 0 ? list[0] : "";
    if (!byProject.has(key)) byProject.set(key, []);
    byProject.get(key).push(r);
  }
  for (const list of byProject.values()) {
    list.sort((a, b) => {
      const l = LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
      if (l !== 0) return l;
      return a.created_at - b.created_at;
    });
  }
  return [...byProject.entries()].sort((a, b) => a[0] === "" ? 1 : b[0] === "" ? -1 : a[0].localeCompare(b[0])).map(([name2, rows2]) => ({ name: name2, rows: rows2 }));
}
function collectDreamRounds(db, sessionId, workspace, dir = ".meow-memory-next", rulesReviewDays = DEFAULT_RULES_REVIEW_DAYS, evolve) {
  const seen = /* @__PURE__ */ new Set([...readSeen(workspace, sessionId, dir), ...readWritten(workspace, sessionId, dir)]);
  const atomic = [];
  const topic = [];
  for (const level of ["project", "fact", "lesson", "rules", "soul", "user"]) {
    for (const r of db.list(level)) {
      if (!(r.source_session === sessionId || seen.has(r.id))) continue;
      if (level === "rules" && rulesReviewDays > 0 && Date.now() - r.updated_at > rulesReviewDays * 864e5) continue;
      atomic.push(r);
    }
  }
  for (const r of db.list("topic")) {
    if (r.source_session === sessionId || seen.has(r.id)) topic.push(r);
  }
  const rounds = [];
  if (atomic.length > 0) rounds.push({ kind: "atomic", groups: groupByProject(atomic) });
  rounds.push({ kind: "topic", groups: groupByProject(topic) });
  const projects = /* @__PURE__ */ new Set();
  for (const r of [...atomic, ...topic]) for (const p of projectList(r.project)) projects.add(p);
  if (projects.size > 0) rounds.push({ kind: "project-summary", groups: [], projects: [...projects].sort() });
  const evo = resolveEvolveConfig(evolve);
  if (evo.enabled) {
    const candidates = listPendingCandidates(db);
    if (candidates.length > 0) {
      rounds.push({
        kind: "evolve",
        groups: [],
        candidates,
        lessons: lessonsInScope(atomic),
        target: { skillsDir: evo.skillsDir, maxPerRound: evo.maxPerRound }
      });
    }
  }
  return rounds;
}
function formatRow(r, kwLabel, noneLabel, lbl3) {
  const head = r.content.replace(/\s+/g, " ").trim();
  const meta = [r.level];
  if (r.level === "project" && r.subcategory) meta.push(r.subcategory);
  if (r.title) meta.push(`\u300A${r.title}\u300B`);
  if (r.status !== "active") meta.push(r.status);
  const times = [r.id, lbl3("dream.row.updated", { time: formatTime(r.updated_at) })];
  if (r.last_verified_at) times.push(lbl3("dream.row.verified", { time: formatTime(r.last_verified_at) }));
  meta.push(times.join(" "));
  const kw = (r.keywords ?? []).filter((k) => typeof k === "string" && k.length > 0);
  const kwLine = kw.length > 0 ? kw.join(", ") : noneLabel;
  return `- [${meta.join(" ")}] ${head}
  ${kwLabel} ${kwLine}`;
}
function buildDreamMessage(db, sessionId, T2, rounds, idx) {
  const round = rounds[idx];
  const lbl3 = (key, params) => fillTemplate(keyedValue("labels", key), params);
  const groupMarker = `[meow-dream-group ${idx + 1}/${rounds.length} ${lbl3(`dream.round.${round.kind}`)}]`;
  const lines = [
    `${DREAM_MARKER} ${lbl3("dream.title")}`,
    "",
    ...resolveSlotText("dream-header", {
      timestamp: formatTime(T2),
      idx: String(idx + 1),
      total: String(rounds.length),
      roundKind: lbl3(`dream.round.${round.kind}`)
    }).split("\n"),
    ""
  ];
  if (round.kind === "project-summary") {
    lines.push(...resolveSlotText("dream-project-summary", { projects: (round.projects ?? []).join("\u3001"), groupMarker }).split("\n"));
  } else if (round.kind === "evolve") {
    const target = round.target ?? { skillsDir: join8(dshHomeDir(), "skills"), maxPerRound: DEFAULT_EVOLVE_MAX_PER_ROUND };
    const kwLabel = lbl3("dream.row.keywordsLabel");
    const noneLabel = lbl3("dream.row.none");
    const candidates = (round.candidates ?? []).length === 0 ? `
${noneLabel}` : (round.candidates ?? []).map((c) => `- [id=${c.id}] \u300A${c.name}\u300B ${formatTime(c.created_at)}
  ${c.summary.replace(/\s+/g, " ").trim()}
  path: ${join8(target.skillsDir, skillSlug(c.name), "SKILL.md")}`).join("\n");
    const lessons = (round.lessons ?? []).length === 0 ? lbl3("dream.evolve.noLessons") : (round.lessons ?? []).map((l) => `- [${l.id}] ${l.content}
  ${kwLabel} ${l.keywords.length > 0 ? l.keywords.join(", ") : noneLabel}`).join("\n");
    lines.push(...resolveSlotText("dream-evolve", {
      candidates,
      lessons,
      skillsDir: target.skillsDir,
      max: String(target.maxPerRound),
      groupMarker
    }).split("\n"));
  } else {
    const kwLabel = lbl3("dream.row.keywordsLabel");
    const noneLabel = lbl3("dream.row.none");
    const groupsText = round.groups.map((g) => {
      const name2 = g.name === "" ? lbl3("dream.groupUnlabeled") : g.name;
      return `${lbl3("dream.groupHeader", { name: name2 })}
${g.rows.map((r) => formatRow(r, kwLabel, noneLabel, lbl3)).join("\n")}`;
    }).join("\n\n");
    const listBlock = round.groups.length === 0 ? `
${lbl3("dream.topic.empty")}` : `

${groupsText}`;
    lines.push(...resolveSlotText(round.kind === "topic" ? "dream-topic" : "dream-atomic", { list: listBlock, groupMarker }).split("\n"));
  }
  return createUserMessage2({ content: [{ type: "text", text: lines.join("\n") }], source: PLUGIN_SOURCE });
}
var DREAM_LEASE_MS = 30 * 6e4;
var DREAM_MAX_ATTEMPTS = 3;
var liveAgents = /* @__PURE__ */ new Map();
function getLiveAgent(sessionId) {
  return liveAgents.get(sessionId);
}
function registerLiveAgent(agent) {
  const id = agent.session?.header?.id;
  if (typeof id === "string" && id.length > 0) liveAgents.set(id, agent);
}
function newDreamOwner() {
  return `${process.pid}:${Math.random().toString(36).slice(2, 10)}`;
}
var DREAM_RETRIGGER_COOLDOWN_MS = 6 * 36e5;
function windowNeedsDream(w, now = Date.now()) {
  if (now - w.last_event_time > 24 * 36e5) return false;
  const lastDream = w.last_dream_time ?? 0;
  if (lastDream >= w.last_event_time) return false;
  if (lastDream > 0 && now - lastDream < DREAM_RETRIGGER_COOLDOWN_MS) return false;
  return true;
}
function safeSteer(agent, msg, workspace, dir, tag) {
  const steer = agent?.steer;
  if (typeof steer !== "function") return false;
  try {
    steer.call(agent, msg);
    return true;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    dreamLog(workspace, dir, `${tag} steer-failed err=${text}`);
    console.warn(`[meow-memory-next] ${tag}: agent.steer failed, dream skipped (${text})`);
    return false;
  }
}
var memoryTurnEnqueuedHook;
function setMemoryTurnEnqueuedHook(fn) {
  memoryTurnEnqueuedHook = fn;
}
var setMemoryTurnEnqueuedHookForTest = setMemoryTurnEnqueuedHook;
function sendMemoryTurn(agent, msg, workspace, dir, tag) {
  const followup = agent?.followup;
  if (typeof followup !== "function") return safeSteer(agent, msg, workspace, dir, tag);
  try {
    followup.call(agent, msg);
    memoryTurnEnqueuedHook?.(agent);
    return true;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    dreamLog(workspace, dir, `${tag} followup-failed err=${text}`);
    console.warn(`[meow-memory-next] ${tag}: agent.followup failed, memory task skipped (${text})`);
    return false;
  }
}
var DREAM_HEARTBEAT_MS = 6e4;
var HEARTBEAT_MAX_MS = 6 * 36e5;
var dreamHeartbeats = /* @__PURE__ */ new Map();
function armDreamHeartbeat(sessionId, workspace, dir) {
  if (dreamHeartbeats.has(sessionId)) return;
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const hb = dreamHeartbeats.get(sessionId);
    if (hb === void 0) return;
    try {
      if (Date.now() - hb.startedAt > HEARTBEAT_MAX_MS || !getDb(workspace, dir).touchDreamLease(sessionId)) {
        stopDreamHeartbeat(sessionId);
      }
    } catch {
      stopDreamHeartbeat(sessionId);
    }
  }, DREAM_HEARTBEAT_MS);
  if (typeof timer === "object" && timer !== null && typeof timer.unref === "function") timer.unref();
  dreamHeartbeats.set(sessionId, { timer, startedAt });
}
function stopDreamHeartbeat(sessionId) {
  const hb = dreamHeartbeats.get(sessionId);
  if (hb === void 0) return;
  dreamHeartbeats.delete(sessionId);
  clearInterval(hb.timer);
}
function disposeDreamHeartbeats() {
  for (const sid of [...dreamHeartbeats.keys()]) stopDreamHeartbeat(sid);
}
function startWindowDream(ctx, agent, workspace, dir = ".meow-memory-next", onDreamState, rulesReviewDays = DEFAULT_RULES_REVIEW_DAYS, evolve) {
  const sessionId = agent.session?.header?.id;
  if (!sessionId) return false;
  const db = getDb(workspace, dir);
  const rounds = collectDreamRounds(db, sessionId, workspace, dir, rulesReviewDays, evolve);
  if (rounds.length === 0) {
    db.finishDream(sessionId, Date.now());
    dreamLog(workspace, dir, `dream skip-empty sid=${shortSessionId(sessionId)}`);
    onDreamState?.(sessionId, "dreamed");
    return false;
  }
  const win = db.getWindow(sessionId);
  const T2 = win && win.last_event_time > 0 ? win.last_event_time : Date.now();
  if (!db.claimDream(sessionId, newDreamOwner(), T2, DREAM_LEASE_MS)) return false;
  try {
    db.setDreamMeta(`dreamplan:${sessionId}`, JSON.stringify(rounds));
    onDreamState?.(sessionId, "dreaming");
    const msg = buildDreamMessage(db, sessionId, T2, rounds, 0);
    if (!sendMemoryTurn(agent, msg, workspace, dir, `dream start sid=${shortSessionId(sessionId)}`)) {
      db.releaseDream(sessionId);
      return false;
    }
  } catch (error) {
    try {
      db.releaseDream(sessionId);
    } catch {
    }
    const text = error instanceof Error ? error.message : String(error);
    dreamLog(workspace, dir, `dream start failed sid=${shortSessionId(sessionId)} err=${text}`);
    console.warn(`[meow-memory-next] dream start failed, lease released (${text})`);
    onDreamState?.(sessionId, "active");
    return false;
  }
  armDreamHeartbeat(sessionId, workspace, dir);
  dreamLog(workspace, dir, `dream start pid=${process.pid} session=${shortSessionId(sessionId)} rounds=${rounds.length} T=${T2}`);
  return true;
}
function advanceDream(agent, dir = ".meow-memory-next", onDreamState, rulesReviewDays = DEFAULT_RULES_REVIEW_DAYS, evolve) {
  const sessionId = agent?.session?.header?.id;
  const ws = agent?.session?.header?.cwd;
  if (typeof sessionId !== "string" || typeof ws !== "string" || ws.length === 0) return;
  const db = getDb(ws, dir);
  const lease = db.getDreamLease(sessionId);
  if (lease === null) return;
  if (Date.now() - lease.progress_at > DREAM_LEASE_MS) {
    recoverInterruptedDream(db, sessionId, ws, dir);
    dreamLog(ws, dir, `advanceDream expired-recover sid=${shortSessionId(sessionId)}`);
    const wAfter = db.getWindow(sessionId);
    onDreamState?.(sessionId, wAfter !== void 0 && wAfter.last_dream_time !== null ? "dreamed" : "active");
    return;
  }
  const storedPlan = db.getDreamMeta(`dreamplan:${sessionId}`);
  const rounds = storedPlan !== void 0 ? JSON.parse(storedPlan) : collectDreamRounds(db, sessionId, ws, dir, rulesReviewDays, evolve);
  const nextIdx = lease.group_idx + 1;
  if (nextIdx < rounds.length) {
    if (db.advanceDreamLease(sessionId, lease.group_idx, DREAM_LEASE_MS)) {
      armDreamHeartbeat(sessionId, ws, dir);
      const tag = `dream group ${nextIdx + 1}/${rounds.length}`;
      try {
        const msg = buildDreamMessage(db, sessionId, lease.T, rounds, nextIdx);
        if (safeSteer(agent, msg, ws, dir, tag)) dreamLog(ws, dir, `${tag} steered`);
      } catch (error) {
        stopDreamHeartbeat(sessionId);
        try {
          db.releaseDream(sessionId);
        } catch {
        }
        const text = error instanceof Error ? error.message : String(error);
        dreamLog(ws, dir, `${tag} build-failed sid=${shortSessionId(sessionId)} err=${text}`);
        console.warn(`[meow-memory-next] ${tag}: build message failed, lease released (${text})`);
        onDreamState?.(sessionId, "active");
      }
    }
    return;
  }
  const lastRound = rounds[rounds.length - 1];
  if (storedPlan !== void 0 && lastRound?.kind === "evolve") {
    try {
      const r = reconcileEvolveRound(db, lastRound);
      db.logDream(`evolve: written=${r.written} rejected=${r.rejected} kept=${r.kept}`, { written: r.written, rejected: r.rejected, kept: r.kept });
      dreamLog(ws, dir, `evolve written=${r.written} rejected=${r.rejected} kept=${r.kept}`);
    } catch (e) {
      dreamLog(ws, dir, `evolve reconcile error: ${String(e)}`);
    }
  }
  finalizeDream(db, sessionId, ws, dir, lease.T, "done", rounds.length, onDreamState);
}
function reconcileEvolveRound(db, round) {
  const candidates = round.candidates ?? [];
  if (candidates.length === 0) return { written: 0, rejected: 0, kept: 0 };
  const target = round.target ?? { skillsDir: join8(dshHomeDir(), "skills"), maxPerRound: DEFAULT_EVOLVE_MAX_PER_ROUND };
  const store = skillStore(db);
  let written = 0;
  let rejected = 0;
  let kept = 0;
  const producedFlags = candidates.map((c) => {
    try {
      return existsSync6(join8(target.skillsDir, skillSlug(c.name), "SKILL.md"));
    } catch {
      return false;
    }
  });
  const producedTotal = producedFlags.filter(Boolean).length;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const produced = producedFlags[i] === true;
    if (produced) {
      written++;
      try {
        store.setSkillCandidateStatus(c.id, "written");
      } catch {
      }
      continue;
    }
    if (producedTotal >= target.maxPerRound) {
      kept++;
      continue;
    }
    try {
      if (store.setSkillCandidateStatus(c.id, "rejected")) rejected++;
      else kept++;
    } catch {
      kept++;
    }
  }
  return { written, rejected, kept };
}
function reviewedTargets(db, sessionId, groupsCount) {
  const raw = db.getDreamMeta(`dreamplan:${sessionId}`);
  if (raw === void 0) return db.idsBySession(sessionId);
  try {
    const rounds = JSON.parse(raw);
    const sent = rounds.slice(0, Math.max(1, groupsCount));
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const round of sent) {
      for (const g of round.groups ?? []) {
        for (const r of g.rows ?? []) {
          if (typeof r?.id !== "string" || typeof r?.level !== "string" || seen.has(r.id)) continue;
          seen.add(r.id);
          out.push({ level: r.level, id: r.id });
        }
      }
    }
    return out.length > 0 ? out : db.idsBySession(sessionId);
  } catch {
    return db.idsBySession(sessionId);
  }
}
function finalizeDream(db, sessionId, workspace, dir, T2, reason, groupsCount, onDreamState) {
  stopDreamHeartbeat(sessionId);
  try {
    const verified = reason === "done" ? db.stampVerified(reviewedTargets(db, sessionId, groupsCount), T2) : 0;
    db.finishDream(sessionId, Date.now());
    db.logDream(
      `window dream ${reason}: ${shortSessionId(sessionId)} groups=${groupsCount} verified=${verified} T=${new Date(T2).toISOString()}`,
      // #108：changes 落真实计数（此前两处调用硬编码 {before:undefined,after:undefined}
      // → JSON {}，查库的人会误读成"什么都没改"）。verified=本轮打上「上次确认」的条目数。
      { verified, groups: groupsCount }
    );
    dreamLog(workspace, dir, `dream ${reason} session=${shortSessionId(sessionId)} groups=${groupsCount} verified=${verified}`);
    onDreamState?.(sessionId, "dreamed");
  } catch (e) {
    dreamLog(workspace, dir, `dream ${reason} finish error: ${String(e)}`);
  }
}
function abortDream(agent, dir = ".meow-memory-next", onDreamState) {
  const sessionId = agent?.session?.header?.id;
  const ws = agent?.session?.header?.cwd;
  if (typeof sessionId !== "string" || typeof ws !== "string" || ws.length === 0) return;
  const db = getDb(ws, dir);
  const lease = db.getDreamLease(sessionId);
  if (lease === null) return;
  finalizeDream(db, sessionId, ws, dir, lease.T, "aborted", lease.group_idx + 1, onDreamState);
}
function dreamTool(ctx, dir = ".meow-memory-next", onDreamState, rulesReviewDays = DEFAULT_RULES_REVIEW_DAYS, workspaceDisabled, memoryUntrusted, evolve) {
  return {
    name: "memory_dream",
    description: keyedValue("tools", "memory_dream.description"),
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {}
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["ok"],
        properties: {
          ok: { type: "boolean" },
          note: { type: "string" }
        }
      },
      render: (_args, value) => {
        const v = value;
        return [{ type: "text", text: v.ok ? `\u{1F9E0} dream \u5DF2\u5B89\u6392\u3002${String(v.note ?? "")}` : `dream \u672A\u542F\u52A8\uFF1A${String(v.note ?? "")}` }];
      }
    },
    async execute(_args, exec) {
      const workspace = workspaceOf(exec);
      if (!workspace) throw new Error("memory_dream: \u65E0\u6CD5\u786E\u5B9A\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u2014\u2014\u8BB0\u5FC6\u5DE5\u5177\u9700\u5728\u6709\u5DE5\u4F5C\u533A cwd \u7684\u4F1A\u8BDD\u5185\u8C03\u7528\uFF0C\u5916\u90E8/\u65E0\u4F1A\u8BDD\u8C03\u7528\u94FE\u4E0D\u53D7\u652F\u6301\uFF08#94\uFF09");
      if (!exec.agent) throw new Error("memory_dream: \u65E0\u6CD5\u786E\u5B9A\u5F53\u524D agent");
      if (isSubagentAgent(exec.agent)) {
        return { ok: false, note: "\u5F53\u524D\u662F\u5B50\u4EE3\u7406\u4F1A\u8BDD\uFF0C\u6CA1\u6709\u72EC\u7ACB\u7684\u8BB0\u5FC6\u7A97\u53E3\uFF1B\u8BB0\u5FC6\u6574\u7406\u5F52\u7236\u7A97\u53E3\u8D1F\u8D23\uFF0C\u65E0\u9700\uFF08\u4E5F\u4E0D\u80FD\uFF09\u5728\u6B64\u89E6\u53D1 dream\u3002" };
      }
      if (workspaceDisabled?.(workspace) === true) return { ok: false, note: "\u8BE5\u5DE5\u4F5C\u533A\u5DF2\u505C\u7528\u8BB0\u5FC6\uFF08disabledWorkspaces \u540D\u5355\uFF09\uFF1Adream \u4E0D\u53EF\u7528\u3002" };
      if (memoryUntrusted?.(workspace) === true) return { ok: false, note: "\u6B64\u5DE5\u4F5C\u533A\u81EA\u5E26\u672A\u4FE1\u4EFB\u7684\u5916\u90E8\u8BB0\u5FC6\u5E93\uFF08.meow-memory-next \u975E\u672C\u673A\u521B\u5EFA\uFF09\uFF1Adream \u4E0D\u53EF\u7528\u3002\u786E\u8BA4\u8FD9\u662F\u81EA\u5DF1\u7684\u9879\u76EE\uFF0C\u8BF7\u8BA9\u7528\u6237\u70B9\u5DE5\u4F5C\u533A\u884C\u7684\u300C\u2026\u300D\u83DC\u5355 \u2192\u300C\u4FE1\u4EFB\u6B64\u5DE5\u4F5C\u533A\u7684\u8BB0\u5FC6\u5E93\u300D\u3002" };
      const rrd = typeof rulesReviewDays === "function" ? rulesReviewDays() : rulesReviewDays;
      const evo = typeof evolve === "function" ? evolve() : evolve;
      const ok = startWindowDream(ctx, exec.agent, workspace, dir, onDreamState, rrd, evo);
      if (ok) return { ok, note: "\u6574\u7406\u4EFB\u52A1\u5DF2\u5728\u540E\u53F0\u542F\u52A8\uFF0C\u4F1A\u8BDD\u6D41\u4E2D\u7684\u4EFB\u52A1\u6C14\u6CE1\u4F1A\u663E\u793A\u8FDB\u5EA6\u4E0E\u5B8C\u6210\u72B6\u6001\u3002" };
      const sessionId = exec.agent.session?.header?.id;
      const lease = typeof sessionId === "string" ? getDb(workspace, dir).getDreamLease(sessionId) : null;
      return {
        ok,
        note: lease !== null ? "\u672C\u7A97\u53E3\u5DF2\u6709 dream \u4EFB\u52A1\u5728\u8FDB\u884C\u4E2D\uFF08\u6216\u5F85\u8865\u6536\u5C3E\uFF09\u3002" : "\u672C\u7A97\u53E3\u6CA1\u6709\u9700\u8981\u6574\u7406\u7684\u8BB0\u5FC6\u3002"
      };
    },
    presentCall() {
      return { card: "generic", title: "memory_dream: \u6574\u7406\u672C\u7A97\u53E3\u8BB0\u5FC6", kind: "write" };
    }
  };
}
function dreamCommandDefinition(ctx, dir = ".meow-memory-next", onDreamState, rulesReviewDays = DEFAULT_RULES_REVIEW_DAYS, workspaceDisabled, memoryUntrusted, evolve) {
  return {
    name: "dream",
    description: "\u624B\u52A8\u5524\u8D77\u4E00\u6B21\u8BB0\u5FC6\u6574\u7406\uFF08dream\uFF09\uFF1A\u9010\u8F6E\u56DE\u987E\u672C\u7A97\u53E3\u5EFA\u7ACB/\u63D0\u53D6\u8FC7\u7684\u8DE8\u4F1A\u8BDD\u8BB0\u5FC6\u5E76\u5C01\u5B58\u3002\u4E0E memory_dream \u5DE5\u5177\u76F8\u540C\uFF0C\u624B\u52A8\u89E6\u53D1\u4E0D\u53D7\u5CF0\u65F6\u6291\u5236\u3002",
    handler(invocation) {
      const agent = invocation?.agent;
      if (!agent) return { kind: "error", text: "/dream \u65E0\u6CD5\u786E\u5B9A\u5F53\u524D\u7A97\u53E3\u7684\u4F1A\u8BDD\u3002" };
      const header = agent.session?.header;
      if (header?.origin === "subagent") {
        return { kind: "error", text: "/dream \u53EA\u80FD\u5728\u4E3B\u4F1A\u8BDD\u4F7F\u7528\uFF1A\u5B50\u4EE3\u7406\u6CA1\u6709\u72EC\u7ACB\u7684\u8BB0\u5FC6\u7A97\u53E3\u3002" };
      }
      const workspace = typeof header?.cwd === "string" && header.cwd.length > 0 ? header.cwd : null;
      if (workspace === null) {
        return { kind: "error", text: "/dream \u65E0\u6CD5\u786E\u5B9A\u5F53\u524D\u7A97\u53E3\u7684\u5DE5\u4F5C\u533A\uFF08\u4F1A\u8BDD\u65E0 cwd\uFF09\u3002" };
      }
      if (typeof header?.id !== "string" || header.id.length === 0) {
        return { kind: "error", text: "/dream \u65E0\u6CD5\u786E\u5B9A\u5F53\u524D\u7A97\u53E3\u7684\u4F1A\u8BDD id\u3002" };
      }
      if (workspaceDisabled?.(workspace) === true) {
        return { kind: "error", text: "\u8BE5\u5DE5\u4F5C\u533A\u5DF2\u505C\u7528\u8BB0\u5FC6\uFF08disabledWorkspaces \u540D\u5355\uFF09\uFF1A/dream \u4E0D\u53EF\u7528\u3002" };
      }
      if (memoryUntrusted?.(workspace) === true) {
        return { kind: "error", text: "\u6B64\u5DE5\u4F5C\u533A\u81EA\u5E26\u672A\u4FE1\u4EFB\u7684\u5916\u90E8\u8BB0\u5FC6\u5E93\uFF08.meow-memory-next \u975E\u672C\u673A\u521B\u5EFA\uFF09\uFF1A/dream \u4E0D\u53EF\u7528\u3002\u786E\u8BA4\u8FD9\u662F\u81EA\u5DF1\u7684\u9879\u76EE\uFF0C\u8BF7\u5148\u70B9\u5DE5\u4F5C\u533A\u884C\u7684\u300C\u2026\u300D\u83DC\u5355 \u2192\u300C\u4FE1\u4EFB\u6B64\u5DE5\u4F5C\u533A\u7684\u8BB0\u5FC6\u5E93\u300D\u3002" };
      }
      const rrd = typeof rulesReviewDays === "function" ? rulesReviewDays() : rulesReviewDays;
      const evo = typeof evolve === "function" ? evolve() : evolve;
      const ok = startWindowDream(ctx, agent, workspace, dir, onDreamState, rrd, evo);
      if (ok) return { kind: "success", text: "\u{1F9E0} dream \u5DF2\u89E6\u53D1\uFF1A\u6574\u7406\u4EFB\u52A1\u5DF2\u5728\u540E\u53F0\u8FD0\u884C\uFF0C\u4F1A\u8BDD\u6D41\u4E2D\u7684\u4EFB\u52A1\u6C14\u6CE1\u4F1A\u663E\u793A\u8FDB\u5EA6\u4E0E\u5B8C\u6210\u72B6\u6001\u3002" };
      const lease = getDb(workspace, dir).getDreamLease(header.id);
      return lease !== null ? { kind: "error", text: "\u672C\u7A97\u53E3\u5DF2\u6709 dream \u4EFB\u52A1\u5728\u8FDB\u884C\u4E2D\uFF08\u6216\u5F85\u8865\u6536\u5C3E\uFF09\uFF0C\u672A\u91CD\u590D\u542F\u52A8\u3002" } : { kind: "error", text: "\u672C\u7A97\u53E3\u6CA1\u6709\u9700\u8981\u6574\u7406\u7684\u8BB0\u5FC6\uFF08\u672C\u7A97\u53E3\u5EFA\u7ACB/\u63D0\u53D6\u8FC7\u7684\u8BB0\u5FC6\u4E3A\u7A7A\uFF09\u3002" };
    }
  };
}
function recoverInterruptedDream(db, sessionId, workspace, dir = ".meow-memory-next") {
  const lease = db.getDreamLease(sessionId);
  const w = db.getWindow(sessionId);
  const T2 = lease ? lease.T : w && w.last_event_time > 0 ? w.last_event_time : Date.now();
  const progressed = lease !== null && lease.group_idx > 0;
  if (!progressed) {
    const fails = db.recordDreamFailure(sessionId, T2);
    if (fails < DREAM_MAX_ATTEMPTS) {
      db.releaseDream(sessionId);
      dreamLog(workspace, dir, `dream recovered zero-progress session=${shortSessionId(sessionId)} fails=${fails}/${DREAM_MAX_ATTEMPTS} -> released (retry next sweep)`);
      return 0;
    }
    dreamLog(workspace, dir, `dream recovered zero-progress session=${shortSessionId(sessionId)} fails=${fails} -> sealed (cap reached)`);
    console.warn(`[meow-memory-next] dream \u8FDE\u7EED\u5931\u8D25 ${fails} \u6B21\u540E\u4E2D\u65AD\uFF08\u7A97\u53E3 ${shortSessionId(sessionId)}\uFF09\uFF0C\u6309\u5C01\u5B58\u6536\u5C3E\u4E0D\u518D\u81EA\u52A8\u91CD\u8BD5\uFF1B\u8BE5\u7A97\u53E3\u6B63\u5E38\u5BF9\u8BDD\u4EA7\u751F\u65B0\u6D3B\u52A8\u540E\u53EF\u91CD\u65B0\u81EA\u52A8\u6574\u7406\uFF0C\u6216\u624B\u52A8 /dream`);
  }
  db.finishDream(sessionId, Date.now());
  db.logDream(
    `window dream recovered (interrupted): ${shortSessionId(sessionId)} T=${new Date(T2).toISOString()}`,
    { verified: 0 }
    // 中断收尾没跑完，没有条目可以声称"检查过、还是对的"
  );
  dreamLog(workspace, dir, `dream recovered session=${shortSessionId(sessionId)} no-verified (review not completed)`);
  return 0;
}
function handleMemoryTurnFailure(db, sessionId, workspace, dir = ".meow-memory-next") {
  stopDreamHeartbeat(sessionId);
  const lease = db.getDreamLease(sessionId);
  if (lease === null) return "none";
  const fails = db.recordDreamFailure(sessionId, lease.T);
  if (fails >= DREAM_MAX_ATTEMPTS) {
    db.finishDream(sessionId, Date.now());
    dreamLog(workspace, dir, `dream turn-failed cap sid=${shortSessionId(sessionId)} fails=${fails} -> sealed (review not completed, no verified stamp)`);
    console.warn(`[meow-memory-next] dream \u8F6E\u8FDE\u7EED\u5931\u8D25 ${fails} \u6B21\uFF08\u7A97\u53E3 ${shortSessionId(sessionId)}\uFF09\uFF0C\u5DF2\u5C01\u5B58\u4E0D\u518D\u81EA\u52A8\u91CD\u8BD5\uFF1B\u8BE6\u89C1 dream-debug.log`);
    return "sealed";
  }
  db.releaseDream(sessionId);
  dreamLog(workspace, dir, `dream turn-failed sid=${shortSessionId(sessionId)} fails=${fails}/${DREAM_MAX_ATTEMPTS} -> released (retry next sweep)`);
  return "released";
}
function sealDreamForHostRejection(db, sessionId, workspace, dir = ".meow-memory-next") {
  stopDreamHeartbeat(sessionId);
  const lease = db.getDreamLease(sessionId);
  if (lease === null) return "none";
  const groups = lease.group_idx + 1;
  db.finishDream(sessionId, Date.now());
  db.logDream(
    `window dream host-rejected (auto-review overflow): ${shortSessionId(sessionId)} groups=${groups} verified=0 T=${new Date(lease.T).toISOString()}`,
    { verified: 0, groups }
  );
  dreamLog(workspace, dir, `dream host-reject sid=${shortSessionId(sessionId)} group=${groups} -> sealed (tools rejected before execution; review not completed, no verified stamp) (#148)`);
  return "sealed";
}
function hourInTimeZone(timeZone, date = /* @__PURE__ */ new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hour12: false }).formatToParts(date);
    const h = parts.find((p) => p.type === "hour")?.value;
    if (h !== void 0) return parseInt(h, 10) % 24;
  } catch {
  }
  return date.getHours();
}
function minutesInTimeZone(timeZone, date = /* @__PURE__ */ new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(date);
    const h = parseInt(parts.find((p) => p.type === "hour")?.value ?? "NaN", 10);
    const m = parseInt(parts.find((p) => p.type === "minute")?.value ?? "NaN", 10);
    if (!Number.isNaN(h) && !Number.isNaN(m)) return h % 24 * 60 + m;
  } catch {
  }
  const d = new Date(date);
  return d.getHours() * 60 + d.getMinutes();
}
function parseMinute(hhmm) {
  const mm = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!mm) return null;
  const h = parseInt(mm[1], 10);
  const m = parseInt(mm[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}
function isDreamSuppressed(cfg, date = /* @__PURE__ */ new Date()) {
  const m = minutesInTimeZone(cfg.timeZone, date);
  const lead = Math.max(0, Math.floor(cfg.suppressLeadMinutes));
  for (const w of cfg.suppressWindows) {
    const start = parseMinute(w.start);
    const end = parseMinute(w.end);
    if (start === null || end === null || start === end) continue;
    const from = (start - lead + 1440) % 1440;
    if (from === end) return true;
    if (from < end) {
      if (m >= from && m < end) return true;
    } else if (m >= from || m < end) {
      return true;
    }
  }
  return false;
}
function readLastRouteFromSessionLog(sessionId) {
  if (!/^[A-Za-z0-9_-]+$/.test(sessionId)) return null;
  const home = process.env.DSH_HOME || join8(homedir3(), ".dsh");
  for (const rootName of ["sessions", "archived-sessions"]) {
    const root = join8(home, rootName);
    let projDirs;
    try {
      if (!existsSync6(root)) continue;
      projDirs = readdirSync4(root);
    } catch {
      continue;
    }
    for (const proj of projDirs) {
      for (const file of [join8(root, proj, sessionId, "session.v4.jsonl.zstd"), join8(root, proj, sessionId, "session.jsonl.zstd")]) {
        if (!existsSync6(file)) continue;
        try {
          const lines = decompressAllFrames(readFileSync6(file)).toString("utf8").split("\n");
          for (let i = lines.length - 1; i >= 0; i--) {
            const line = lines[i];
            if (!line.includes('"request/header"')) continue;
            let ev;
            try {
              ev = JSON.parse(line);
            } catch {
              continue;
            }
            const cfg = ev?.data?.header?.config;
            if (cfg !== void 0 && cfg !== null && typeof cfg.provider === "string" && cfg.provider.length > 0 && typeof cfg.model === "string" && cfg.model.length > 0) return { provider: cfg.provider, model: cfg.model };
          }
        } catch {
        }
      }
    }
  }
  return null;
}
function resolveResumeRoute(ctx, sessionId) {
  const fromLog = readLastRouteFromSessionLog(sessionId);
  if (fromLog !== null) return { ...fromLog, source: "session-log" };
  try {
    const svc2 = ctx.get?.("agentDefaultModel");
    const sel = typeof svc2?.currentSelection === "function" ? svc2.currentSelection() : null;
    if (sel !== null && sel !== void 0 && typeof sel.provider === "string" && sel.provider.length > 0 && typeof sel.model === "string" && sel.model.length > 0) return { provider: sel.provider, model: sel.model, source: "default-selection" };
  } catch {
  }
  return null;
}
var resumeInFlight = /* @__PURE__ */ new Set();
var RESUME_BACKOFF_MS = 6 * 36e5;
var resumeFailedAt = /* @__PURE__ */ new Map();
function resumeBackoffActive(sessionId) {
  const at = resumeFailedAt.get(sessionId);
  return at !== void 0 && Date.now() - at < RESUME_BACKOFF_MS;
}
function markResumeFailed(sessionId) {
  resumeFailedAt.set(sessionId, Date.now());
  if (resumeFailedAt.size <= 512) return;
  const now = Date.now();
  for (const [sid, at] of resumeFailedAt) {
    if (now - at >= RESUME_BACKOFF_MS) resumeFailedAt.delete(sid);
  }
}
function isSubagentAgent(agent) {
  const header = agent?.session?.header;
  if (header === void 0 || header === null) return false;
  if (header.origin === "subagent") return true;
  return typeof header.delegationDepth === "number" && header.delegationDepth > 0;
}
var autoDreamSkipWindows = /* @__PURE__ */ new Set();
var resumeShapeWarned = /* @__PURE__ */ new Set();
async function resumeAndDream(ctx, sessionId, workspace, dir, onDreamState, cfg) {
  const log = (msg) => dreamLog(workspace, dir, msg);
  const sid = shortSessionId(sessionId);
  if (resumeInFlight.has(sessionId)) return;
  if (resumeBackoffActive(sessionId)) return;
  resumeInFlight.add(sessionId);
  try {
    const sessionsSvc = ctx.get?.("sessionController");
    let agent;
    if (sessionsSvc !== void 0 && typeof sessionsSvc.resolveAgent === "function") {
      log(`check resume owner sid=${sid} via sessionController`);
      const resolved = await sessionsSvc.resolveAgent(sessionId);
      const r = resolved;
      if (r === null || typeof r !== "object" || !("agent" in r) && !("error" in r)) {
        if (!resumeShapeWarned.has(sessionId)) {
          resumeShapeWarned.add(sessionId);
          const keys = r !== null && typeof r === "object" ? Object.keys(r).join(",") : String(r);
          log(`check resume owner sid=${sid} \u672A\u8BC6\u522B\u7684 resolveAgent \u8FD4\u56DE\u5F62\u72B6\uFF08keys=${keys}\uFF09-> \u672C\u5468\u671F\u8DF3\u8FC7\uFF0C\u4E0D\u8BB0\u6C38\u4E45\u8DF3\u8FC7`);
        }
        return;
      }
      if ("error" in r) throw new Error(String(r.error?.message ?? "resolveAgent error"));
      agent = r.agent;
    } else {
      const agentsSvc = ctx.get?.("agents");
      if (agentsSvc === void 0 || typeof agentsSvc.resume !== "function") {
        log(`check agent-resume-unavailable sid=${sid} service=${agentsSvc ? "yes" : "no"}`);
        return;
      }
      const route = resolveResumeRoute(ctx, sessionId);
      if (route === null) log(`check resume no-route sid=${sid} -> resume without agentOptions (turn-failed \u515C\u5E95)`);
      else log(`check resume route sid=${sid} provider=${route.provider} model=${route.model} source=${route.source}`);
      const resumed = await agentsSvc.resume({
        resumeSessionId: sessionId,
        ...route === null ? {} : { agentOptions: { provider: route.provider, model: route.model } }
      });
      agent = resumed?.agent ?? resumed;
    }
    const header = agent?.session?.header;
    if (header === void 0 || header === null || typeof header.id !== "string" || header.id.length === 0) {
      autoDreamSkipWindows.add(sessionId);
      log(`check resume unusable-agent sid=${sid} -> skip`);
      return;
    }
    log(`check agent-resumed sid=${sid}`);
    if (isSubagentAgent(agent)) {
      autoDreamSkipWindows.add(sessionId);
      log(`check resume skip-subagent sid=${sid}`);
      return;
    }
    const db = getDb(workspace, dir);
    const w = db.getWindow(sessionId);
    if (!w || !windowNeedsDream(w)) return;
    if (Date.now() - w.last_event_time < cfg.idleMinutes * 6e4) return;
    if (db.getDreamLease(sessionId) !== null) return;
    startWindowDream(ctx, agent, workspace, dir, onDreamState, cfg.rulesReviewDays, cfg.evolve);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes("not found")) markResumeFailed(sessionId);
    log(`check agent-resume-failed sid=${sid} err=${msg}`);
  } finally {
    resumeInFlight.delete(sessionId);
  }
}
function dreamSweepOnce(ctx, cfg, dir, windowIndex2, onDreamState, workspaceDisabled, evolve) {
  let evo = cfg.evolve;
  if (evolve !== void 0) {
    try {
      evo = typeof evolve === "function" ? evolve() : evolve;
    } catch {
      evo = cfg.evolve;
    }
  }
  const archived = /* @__PURE__ */ new Set();
  try {
    const reg = ctx.get?.("workspaceRegistry");
    for (const id of reg?.archivedSessionIds ?? []) archived.add(id);
  } catch {
  }
  const byWorkspace = /* @__PURE__ */ new Map();
  for (const [sessionId, workspace] of windowIndex2) {
    if (archived.has(sessionId)) continue;
    if (workspaceDisabled?.(workspace) === true) continue;
    if (autoDreamSkipWindows.has(sessionId)) continue;
    const list = byWorkspace.get(workspace);
    if (list === void 0) byWorkspace.set(workspace, [sessionId]);
    else list.push(sessionId);
  }
  for (const [workspace, sessionIds] of byWorkspace) {
    let started = false;
    try {
      withTempDb(workspace, dir, (db) => {
        started = sweepWorkspaceSessions(ctx, cfg, db, workspace, sessionIds, dir, onDreamState, evo);
      });
    } catch {
      continue;
    }
    if (started) return;
  }
}
function sweepWorkspaceSessions(ctx, cfg, db, workspace, sessionIds, dir, onDreamState, evolve) {
  for (const sessionId of sessionIds) {
    if (db.isDreamSkipped(sessionId)) continue;
    const w = db.getWindow(sessionId);
    if (!w || !windowNeedsDream(w)) continue;
    const lease = db.getDreamLease(sessionId);
    dreamLog(workspace, dir, `check sid=${shortSessionId(sessionId)} active=${lease !== null} idle=${Math.round((Date.now() - w.last_event_time) / 1e3)}s`);
    if (lease !== null) {
      if (Date.now() - lease.progress_at > DREAM_LEASE_MS) {
        recoverInterruptedDream(db, sessionId, workspace, dir);
        const wAfter = db.getWindow(sessionId);
        onDreamState?.(sessionId, wAfter !== void 0 && wAfter.last_dream_time !== null ? "dreamed" : "active");
      }
      continue;
    }
    if (Date.now() - w.last_event_time < cfg.idleMinutes * 6e4) continue;
    const agentsSvc = typeof ctx.get === "function" ? ctx.get("agents") : void 0;
    const agent = liveAgents.get(sessionId) ?? (agentsSvc !== void 0 && typeof agentsSvc.get === "function" ? agentsSvc.get(sessionId) : void 0);
    if (!agent) {
      dreamLog(workspace, dir, `check agent-missing sid=${shortSessionId(sessionId)} -> try resume`);
      void resumeAndDream(ctx, sessionId, workspace, dir, onDreamState, cfg);
      continue;
    }
    if (isSubagentAgent(agent)) {
      autoDreamSkipWindows.add(sessionId);
      dreamLog(workspace, dir, `check skip-subagent sid=${shortSessionId(sessionId)}`);
      continue;
    }
    if (startWindowDream(ctx, agent, workspace, dir, onDreamState, cfg.rulesReviewDays, evolve)) return true;
  }
  return false;
}
function dreamSweepTick(ctx, cfg, dir, windowIndex2, onDreamState, workspaceDisabled, evolve) {
  try {
    const c = typeof cfg === "function" ? cfg() : cfg;
    if (c === void 0 || !c.enabled) return;
    if (isDreamSuppressed(c)) return;
    const gateWorkspaces = [...new Set(windowIndex2.values())].sort();
    if (gateWorkspaces.length === 0 || !getDb(gateWorkspaces[0], dir).claimCheckGate(6e4)) return;
    dreamSweepOnce(ctx, c, dir, windowIndex2, onDreamState, workspaceDisabled, evolve);
  } catch (error) {
    console.warn(`[meow-memory-next] dream sweep failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
function scheduleDream(ctx, cfg, dir = ".meow-memory-next", windowIndex2, onDreamState, workspaceDisabled, evolve) {
  const read = typeof cfg === "function" ? cfg : () => cfg;
  const checkMinutesOf = (c) => typeof c?.checkMinutes === "number" && Number.isFinite(c.checkMinutes) && c.checkMinutes >= 1 ? c.checkMinutes : 15;
  let timer;
  let stopped = false;
  let lastEnabled;
  let lastTickAt = Date.now();
  const arm = (minutes) => {
    if (stopped) return;
    timer = setTimeout(tick, minutes * 6e4);
    if (typeof timer === "object" && timer !== null && typeof timer.unref === "function") timer.unref();
  };
  const tick = () => {
    let c;
    let deferred = false;
    const gapMs = Date.now() - lastTickAt;
    lastTickAt = Date.now();
    try {
      c = read();
      if (c !== void 0 && c.enabled !== lastEnabled) {
        lastEnabled = c.enabled;
        ctx.logger.info(`meow-memory-next: dream \u8C03\u5EA6\u5668${c.enabled ? "\u542F\u7528" : "\u505C\u7528"}\uFF08\u914D\u7F6E\u70ED\u751F\u6548\uFF0Cissue #26\uFF09`);
      }
      if (gapMs > checkMinutesOf(c) * 6e4 * 1.5 + 6e4) {
        deferred = true;
        ctx.logger.info(`meow-memory-next: dream \u8C03\u5EA6\u5668\u68C0\u6D4B\u5230\u7CFB\u7EDF\u6302\u8D77 ${Math.round(gapMs / 6e4)} \u5206\u949F\uFF0C\u672C\u6B21\u8DF3\u8FC7\u30015 \u5206\u949F\u540E\u518D\u67E5`);
      } else {
        dreamSweepTick(ctx, c, dir, windowIndex2, onDreamState, workspaceDisabled, evolve);
      }
    } finally {
      arm(deferred ? 5 : checkMinutesOf(c));
    }
  };
  let initial;
  try {
    initial = read();
  } catch {
  }
  arm(checkMinutesOf(initial));
  return () => {
    stopped = true;
    if (timer !== void 0) clearTimeout(timer);
  };
}
var lastActivityAt = Date.now();
function noteActivity() {
  lastActivityAt = Date.now();
}

// src/migrate.ts
import { existsSync as existsSync7, readFileSync as readFileSync7, renameSync as renameSync5 } from "node:fs";
import { join as join9 } from "node:path";
var CATEGORY_TO_LEVEL = {
  fact: { level: "fact" },
  mistake: { level: "lesson", corrected: 1 },
  preference: { level: "user" },
  user_said: { level: "project" },
  lesson: { level: "lesson" },
  detail: { level: "project" }
};
var PROJECT_HINTS = [
  [/femwa|femo|femgen|fe4m/i, "femo"],
  // 匹配词保留 femwa/femGen（老 PROJECT.md 里的写法），输出名统一 femo
  [/meow-eyes|猫眼/i, "meow-eyes"],
  [/meow-memory-next|memory-meow/i, "meow-memory-next"],
  [/dsh-meow|dsh 本体|3080|3081|known-event|agentPreset|apiproxy/i, "dsh"]
];
function guessProject(content) {
  for (const [re, name2] of PROJECT_HINTS) {
    if (re.test(content)) return name2;
  }
  return "dsh";
}
function routeDetail(content) {
  return /路径|仓库|端口|目录|结构|junction|文件|package\.json|\.dsh|node_modules|http|127\.0\.0\.1|api|ctx\.|插件|引擎|路由/i.test(
    content
  ) ? "project" : "fact";
}
function routeUserSaid(content) {
  return /纠正|教训|错了|错了|改口|拍板|确认/i.test(content) ? { level: "lesson", corrected: 1 } : { level: "project" };
}
function routeCategory(cat, content) {
  switch (cat) {
    case "detail":
      return { level: routeDetail(content) };
    case "user_said":
      return routeUserSaid(content);
    default:
      return CATEGORY_TO_LEVEL[cat] ?? { level: "fact" };
  }
}
function parseLegacy(text) {
  const core = [];
  const entries = [];
  let current = null;
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trimEnd();
    const sec = line.match(/^##\s+.+\(([a-z_]+)\)\s*$/);
    if (sec) {
      current = sec[1];
      continue;
    }
    if (line.startsWith("- ")) {
      const content = line.slice(2).trim();
      if (!content) continue;
      if (current) entries.push({ category: current, content });
      else core.push(content);
      continue;
    }
    if (!current) {
      const t = line.trim();
      if (t && !t.startsWith("#") && !t.startsWith(">") && !t.startsWith("=====")) core.push(t);
    }
  }
  return { core, entries };
}
function splitCoreLine(line) {
  return /ai|模型|我应该|作为|身份|自我|soul/i.test(line) ? "soul" : "user";
}
function migrateLegacy(db, workspace, dir = ".meow-memory-next") {
  const projectFile = join9(workspace, dir, "PROJECT.md");
  if (!db.isFresh() || !existsSync7(projectFile)) return null;
  const text = readFileSync7(projectFile, "utf8");
  const { core, entries } = parseLegacy(text);
  let imported = 0;
  const now = Date.now();
  for (const line of core) {
    const level = splitCoreLine(line);
    db.insert({ level, content: line, importance: 3, source_session: "migration", created_at: now });
    imported++;
  }
  for (const { category, content } of entries) {
    const routed = routeCategory(category, content);
    const level = routed.level;
    const project = level === "project" || level === "fact" || level === "lesson" ? guessProject(content) : null;
    db.insert({
      level,
      content,
      importance: 1,
      corrected: routed.corrected ?? 0,
      project,
      source_session: "migration",
      created_at: now
    });
    imported++;
  }
  try {
    renameSync5(projectFile, projectFile + ".imported");
  } catch {
  }
  return imported;
}

// src/auth-gate.ts
function connectionAuthOf(ctx) {
  let connection;
  try {
    connection = ctx.connection;
  } catch {
    connection = void 0;
  }
  if ((connection === void 0 || connection.requestRejection === void 0) && typeof ctx.get === "function") {
    try {
      connection = ctx.get("connection");
    } catch {
      connection = void 0;
    }
  }
  return connection;
}
function fenceHeader(headers, name2) {
  if (headers === void 0 || headers === null || typeof headers !== "object") return void 0;
  const h = headers;
  const getter = h.get;
  if (typeof getter === "function") {
    try {
      const v = h.get(name2);
      if (typeof v === "string") return v;
    } catch {
    }
  }
  const value = h[name2];
  if (typeof value === "string") return value;
  const lower = h[name2.toLowerCase()];
  return typeof lower === "string" ? lower : void 0;
}
function parseAuthority(authority) {
  try {
    const url = new URL(`http://${authority}`);
    return { hostname: url.hostname, host: url.host, port: url.port };
  } catch {
    return void 0;
  }
}
function isLoopbackHostname(hostname) {
  if (hostname === "localhost" || hostname === "[::1]") return true;
  const parts = hostname.split(".");
  return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
function canonicalAuthority(entry, entryUrl) {
  const port = entryUrl.port !== "" ? entryUrl.port : new URL(`https://${entry}`).port;
  return port === "" ? entryUrl.hostname : `${entryUrl.hostname}:${port}`;
}
function isTrustedAuthority(hostUrl, trustedHosts) {
  return trustedHosts.some((entry) => {
    const entryUrl = parseAuthority(entry);
    if (entryUrl === void 0) return false;
    return canonicalAuthority(entry, entryUrl) === entryUrl.hostname ? entryUrl.hostname === hostUrl.hostname : entryUrl.host === hostUrl.host;
  });
}
function legacyHostFence(req, trustedHosts) {
  const host = fenceHeader(req?.headers, "host");
  if (host === void 0) return false;
  const hostUrl = parseAuthority(host);
  if (hostUrl === void 0) return false;
  if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts)) return false;
  if (fenceHeader(req?.headers, "sec-fetch-site") === "cross-site") return false;
  const origin = fenceHeader(req?.headers, "origin");
  if (origin === void 0) return true;
  try {
    return new URL(origin).host === hostUrl.host;
  } catch {
    return false;
  }
}
function authGate(connection, handler) {
  return (req, res) => {
    const reject = connection?.requestRejection;
    if (typeof reject === "function") {
      const rejection = reject.call(connection, req);
      if (rejection !== void 0) {
        res.writeHead(rejection, { "content-type": "text/plain; charset=utf-8" });
        res.end(rejection === 401 ? "unauthorized" : "forbidden");
        return;
      }
      handler(req, res);
      return;
    }
    if (connection !== void 0) {
      if (!legacyHostFence(req, connection.trustedHosts ?? [])) {
        res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
        res.end("forbidden");
        return;
      }
      handler(req, res);
      return;
    }
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    res.end("meow-memory-next: authentication service unavailable");
  };
}
function authGateLazy(ctx, handler, opts = {}) {
  let degradedWarned = false;
  return (req, res) => {
    const connection = connectionAuthOf(ctx);
    if (connection === void 0) {
      if (!degradedWarned) {
        degradedWarned = true;
        opts.onDegraded?.();
      }
      if (!legacyHostFence(req, [])) {
        res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
        res.end("forbidden");
        return;
      }
      handler(req, res);
      return;
    }
    authGate(connection, handler)(req, res);
  };
}

// src/dream-signal.ts
import { existsSync as existsSync8 } from "node:fs";
var DREAM_SNAPSHOT_TTL_MS = 6e4;
var dreamSnapshots = /* @__PURE__ */ new Map();
function invalidateDreamSnapshot(workspace) {
  if (workspace === void 0) dreamSnapshots.clear();
  else {
    for (const key of [...dreamSnapshots.keys()]) {
      if (key.startsWith(`${workspace}\0`)) dreamSnapshots.delete(key);
    }
  }
}
function workspaceSnapshot(workspace, dir, now = Date.now()) {
  const key = `${workspace}\0${dir}`;
  const hit = dreamSnapshots.get(key);
  if (hit !== void 0 && now - hit.at <= DREAM_SNAPSHOT_TTL_MS) return hit.rows;
  const rows = [];
  if (existsSync8(memoryDbPath(workspace, dir))) {
    try {
      withTempDb(workspace, dir, (db) => {
        for (const w of db.listWindows()) {
          const lease = db.getDreamLease(w.session_id);
          rows.push({
            session_id: w.session_id,
            last_event_time: w.last_event_time ?? null,
            last_dream_time: w.last_dream_time ?? null,
            dreaming: lease !== null && now - lease.progress_at <= DREAM_LEASE_MS
          });
        }
      });
    } catch {
      rows.length = 0;
    }
  }
  dreamSnapshots.set(key, { at: now, rows });
  return rows;
}
function headerOf(s) {
  const h = s.header;
  if (h !== null && typeof h === "object") {
    return { id: typeof h.id === "string" ? h.id : "", cwd: typeof h.cwd === "string" && h.cwd.length > 0 ? h.cwd : void 0 };
  }
  return { id: typeof s.id === "string" ? s.id : "", cwd: typeof s.cwd === "string" && s.cwd.length > 0 ? s.cwd : void 0 };
}
function collectDreamStates(sessions, dir = ".meow-memory-next") {
  const dreamed = [];
  const dreaming = [];
  const opened = /* @__PURE__ */ new Set();
  for (const s of sessions) {
    const { cwd } = headerOf(s);
    if (typeof cwd !== "string" || cwd.length === 0 || opened.has(cwd)) continue;
    opened.add(cwd);
    for (const w of workspaceSnapshot(cwd, dir)) {
      if (w.dreaming) {
        dreaming.push(w.session_id);
      } else if (w.last_dream_time !== null && (w.last_event_time ?? 0) <= w.last_dream_time) {
        dreamed.push(w.session_id);
      }
    }
  }
  return { dreamed, dreaming };
}
var scopeSnapshots = /* @__PURE__ */ new Map();
function invalidateScopeSnapshot(workspace) {
  if (workspace === void 0) scopeSnapshots.clear();
  else {
    for (const key of [...scopeSnapshots.keys()]) {
      if (key.startsWith(`${workspace}\0`)) scopeSnapshots.delete(key);
    }
  }
}
function collectMemoryScopes(workspaces, dir = ".meow-memory-next", now = Date.now()) {
  const rows = [];
  for (const workspace of workspaces) {
    if (typeof workspace !== "string" || workspace.length === 0) continue;
    const key = `${workspace}\0${dir}`;
    const hit = scopeSnapshots.get(key);
    if (hit !== void 0 && now - hit.at <= DREAM_SNAPSHOT_TTL_MS) {
      rows.push(...hit.rows);
      continue;
    }
    const fresh = [];
    if (existsSync8(memoryDbPath(workspace, dir))) {
      try {
        withTempDb(workspace, dir, (db) => {
          for (const sc of db.listMemoryScopes()) {
            fresh.push({ session_id: sc.session_id, dream: sc.dream, inject: sc.inject, write: sc.write });
          }
        });
      } catch {
        fresh.length = 0;
      }
    }
    scopeSnapshots.set(key, { at: now, rows: fresh });
    rows.push(...fresh);
  }
  return rows;
}
var DreamStateBroadcast = class {
  /**
   * @param logger - 宿主 logger（写连接数等诊断）。
   * @param resolveWorkspace - #139：sessionId → workspace 的解析器（由 index.ts 用
   *   windowIndex 提供）。广播状态变化时顺手失效该工作区的快照缓存，保证下一次
   *   GUI 轮询不会拿旧快照把刚落地的状态盖回去；解析不到就不失效（该会话本来
   *   就没在索引里，也没有对应状态变化）。
   */
  constructor(logger, resolveWorkspace) {
    this.logger = logger;
    this.resolveWorkspace = resolveWorkspace;
  }
  clients = /* @__PURE__ */ new Set();
  /**
   * SSE 连接入口（路由 handler）：应答 200 text/event-stream 并挂起连接。
   * 连接关闭（客户端断开/服务端 res.end）时自动从集合移除。
   */
  handle(_req, res) {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "x-accel-buffering": "no"
    });
    res.write(": connected\n\n");
    this.clients.add(res);
    const drop = () => {
      this.clients.delete(res);
    };
    res.on("close", drop);
  }
  /**
   * 广播一个状态变化事件：'dreamed'=整理完成加月亮、'dreaming'=dream 开始呼吸灯、
   * 'active'=有新活动去月亮、'skip'/'unskip'=用户切换跳过自动 dream 标记
   * （v0.16.0；dream-icon 端按未知状态幂等忽略，dream-skip 端据此同步本地集合）。
   */
  broadcast(sessionId, state) {
    this.invalidate(sessionId);
    this.write(sessionId, state);
  }
  /**
   * 广播一次门控变化（issue #38：state='scope' + field/value 明细）。
   * dream 档变化时 host 会同时广播旧 'skip'/'unskip'（dream-icon 旧通道兼容），
   * inject/write 档只有 scope 事件——面板与行图标的新变体消费它。
   */
  broadcastScope(sessionId, field, value) {
    this.invalidate(sessionId);
    this.write(sessionId, "scope", { field, value });
  }
  /** #139：广播前失效该会话所属工作区的快照缓存（状态变了，缓存必须作废）。 */
  invalidate(sessionId) {
    try {
      const ws = this.resolveWorkspace?.(sessionId);
      if (ws !== void 0) {
        invalidateDreamSnapshot(ws);
        invalidateScopeSnapshot(ws);
      } else {
        invalidateDreamSnapshot();
        invalidateScopeSnapshot();
      }
    } catch {
    }
  }
  write(sessionId, state, detail) {
    const data = JSON.stringify(detail === void 0 ? { sessionId, state } : { sessionId, state, ...detail });
    for (const res of this.clients) {
      try {
        res.write(`event: dream
id: ${Date.now()}
data: ${data}

`);
      } catch {
        this.clients.delete(res);
      }
    }
  }
  /** 关闭全部连接（插件卸载时调用）。 */
  dispose() {
    for (const res of this.clients) {
      try {
        res.end();
      } catch {
      }
    }
    this.clients.clear();
  }
};

// src/index.ts
var WELCOME_GUIDE_SEEN_ID = "__welcomeGuide__";
var FIRST_CREATE_NOTICE_SEEN_ID = "__firstCreateNotice__";
var name = "meow-memory-next";
var inject = ["tools"];
var USER_MESSAGE_SOURCE_KINDS = ["user", "plugin:dsh-qq-bridge"];
var QQ_BRIDGE_DROP_NOTICE_PREFIX = "[QQ \u51FA\u7AD9\u88AB\u62D2]";
function isUserSourceKind(kind) {
  return typeof kind === "string" && USER_MESSAGE_SOURCE_KINDS.includes(kind);
}
function isUserFacingMessage(message) {
  const src = message?.source;
  const kind = src?.kind;
  const legacyQqBridge = kind === "plugin" && src?.plugin === "qq-bridge";
  if (!isUserSourceKind(kind) && !legacyQqBridge) return false;
  if (kind === "plugin:dsh-qq-bridge" || legacyQqBridge) {
    const blocks = Array.isArray(message?.content) ? message.content : [];
    const text = blocks.filter((b) => b?.type === "text" && typeof b?.text === "string").map((b) => b.text ?? "").join(" ").trimStart();
    if (text.startsWith(QQ_BRIDGE_DROP_NOTICE_PREFIX)) return false;
  }
  return true;
}
function isUserFacingEvent(event) {
  const e = event;
  return e?.type === "user/message" && isUserFacingMessage(e.data);
}
var META_SECTION_NAME2 = "__meta__";
function encodeMetaSection(meta) {
  return { name: META_SECTION_NAME2, text: JSON.stringify(meta) };
}
function createMemorySnapshotMessage(text, meta) {
  return createUserMessage3({
    content: [{ type: "text", text }],
    source: {
      ...PLUGIN_SOURCE,
      form: "snapshot",
      sections: [encodeMetaSection(meta), { name: "\u957F\u671F\u8BB0\u5FC6", text }]
    }
  });
}
function createMemoryNoticeMessage(text) {
  return createUserMessage3({
    content: [{ type: "text", text }],
    source: {
      ...PLUGIN_SOURCE,
      form: "notice",
      summary: boundContextSummary(text.replace(/\s+/g, " ").trim())
    }
  });
}
function getMemoryGuide() {
  return resolveSlotText("system-guide");
}
var applyCount = 0;
var evtCount = 0;
var perfBoot = Date.now();
var lastPerfLog = Date.now();
function perf(msg) {
  try {
    const file = join10(activeHomeDir(), "perf.log");
    mkdirSync6(dirname6(file), { recursive: true });
    appendFileSync3(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${msg}
`);
  } catch {
  }
}
function perfEvent() {
  evtCount++;
  const now = Date.now();
  if (now - lastPerfLog >= 5e3) {
    const elapsed = (now - perfBoot) / 1e3;
    perf(`evt total=${evtCount} elapsed=${elapsed.toFixed(1)}s rate=${(evtCount / Math.max(elapsed, 1e-3)).toFixed(1)}/s`);
    lastPerfLog = now;
  }
}
var LOG_RETENTION_MS = 48 * 60 * 60 * 1e3;
var PERF_LOG_ROTATE_BYTES = 5 * 1024 * 1024;
var HOME_LOGS = ["perf.log", "perf.log.old", "settings-register-error.log", "apply-error.log"];
function sweepHomeLogs(dir = activeHomeDir(), now = Date.now()) {
  const swept = [];
  const cutoff = now - LOG_RETENTION_MS;
  for (const name2 of HOME_LOGS) {
    if (!name2.endsWith(".log")) continue;
    try {
      const file = join10(dir, name2);
      if (statSync3(file).mtimeMs < cutoff) {
        unlinkSync(file);
        swept.push(name2);
      }
    } catch {
    }
  }
  let rotated = false;
  try {
    const cur = join10(dir, "perf.log");
    if (statSync3(cur).size > PERF_LOG_ROTATE_BYTES) {
      renameSync6(cur, join10(dir, "perf.log.old"));
      rotated = true;
    }
  } catch {
  }
  return { swept, rotated };
}
function homeDirPresetsDefault() {
  try {
    return homeDirPresets();
  } catch {
    return {};
  }
}
var config = z.object({
  /** 总开关：false 时注入、反思、工具全部停用。 */
  enabled: z.boolean().default(true),
  /** 记忆目录（相对工作区）。 */
  projectDir: z.string().default(".meow-memory-next"),
  /** 全局目录（实例级数据家：日志/window-index/prompts 覆盖层/migrate 状态）。
   *  'default'=平台用户主目录 | 'dsh-storage'=<DSH home>/storages/meow-memory-next |
   *  'plugin-root'=<插件根>/storage | 绝对路径=自定义。''/缺省=默认。
   *  变更即自动迁移旧目录内容（同盘移动/跨盘复制，旧目录绝不自动删）。 */
  homeDir: z.string().required(false),
  /** homeDirPresets（只读 meta，非配置）：三个全局目录预设的实际落点，设置页
   *  radio 旁显示。0.1.7 的 base 视图 = 宿主 resolveConfig(inherited) 后按 schema
   *  键投影——不在 schema 声明的键宿主永远剥掉，cordis.patch.yml 通道也走不通
   * （patch config 会撞设置写入的全等比对死锁，2026-09-25 实证），所以只能住进
   *  schema 默认值，由官方深填机带进 base/value 两视图。默认值在 schema 构建时
   *  取一次：预设落点因机器/安装位置而异、进程内不变（热切换只改 active，不改
   *  预设定义）。不进 CONFIG_DEFAULTS——「恢复默认」绝不能把它当字段写进 user 层；
   *  它也不是设置页 FieldSpec，页面与 resolveConfig 都不读它。 */
  homeDirPresets: z.dict(z.string()).default(homeDirPresetsDefault()),
  /** 关键词命中条数上限（fact/lesson/rules/topic 短条目，每条用户消息命中注入）。 */
  hitTopK: z.number().min(0).max(10).default(2),
  /** #122：命中链路停用词扩展——内置中文功能词表之外，用户可追加领域流程词
   *  （如「拍板」「测试」这类高频但无检索意义的词）。仅作用于命中注入链路，
   *  memory_search/find_similar 检索不受影响。 */
  hitStopwords: z.array(z.string().min(1)).max(200).default([]),
  /** 导引标题截断长度。 */
  titleMax: z.number().min(10).max(200).default(40),
  /** 首轮画像条数上限（soul+user 合并池按 importance 降序、同重要性按更新时间新→旧
   *  截 top N；0=全量默认，现状不变）。只作用于画像层：rules 区不受影响（已有
   *  全局+importance≥2 双门槛）。被截条目仍可用 memory_search 显式 level 检索。 */
  profileMax: z.number().min(0).max(500).default(0),
  /** 是否在 ReAct 任务结束后自动注入反思。 */
  reflect: z.boolean().default(true),
  /** 单任务内连续工具 step 达到该值才在结束时触发反思（用户拍板：react ≥7 轮）。
   *  #149：上限 50 → 500。现场开发环境一个 turn 动辄上百次工具调用，50 顶格时仍有
   *  三成多的 turn 会触发反思；只放宽可配范围，默认值 7 不变。 */
  reflectTurns: z.number().min(1).max(500).default(7),
  /** #127：上下文压缩（compaction）落地后是否重新注入长期记忆块。默认开；关闭 = 压缩
   *  后不再补注入——第三方高频压缩插件（少量多次切刀，每刀都触发一次全量重注入）的
   *  止损旋钮。代价：官方大压缩把已注入记忆块压掉后也不会再补（#113 的反面），设置页
   *  hint 已写明。 */
  reinject: z.boolean().default(true),
  /** 首次打开库时自动迁移旧 PROJECT.md。 */
  autoMigrate: z.boolean().default(true),
  /** prompt 语言（prompts/<lang>/ 语言包目录名）：决定注入/反思/dream 文案、工具
   *  描述与 BM25 分词的语言。**首次使用建议显式配置**——记忆条目语言必须与 BM25
   *  关键词语言一致，否则检索匹配率崩（详见 README）。zh=内置默认；en 等社区语言包
   *  放 lib/prompts/（随包）或 homedir/.meow-memory-next/prompts/（实例覆盖，可只覆盖部分槽位）。
   *  不设置（undefined）：运行时按 zh 跑，且插件生效后的第一条真实用户消息会注入
   *  「首次设置」引导任务（AI 判断用户语言并完成配置，每会话至多提醒一次）。 */
  promptLang: z.string().required(false),
  /** 空闲整理（dream）。 */
  dream: z.object({
    enabled: z.boolean().default(true),
    /** 窗口空闲多少分钟后允许 dream（用户拍板 2026-08-19：3 小时）。 */
    idleMinutes: z.number().min(1).default(180),
    /** 抑制时段（目标时区，"HH:MM" 起止）：这些时段内不触发 dream。 */
    suppressWindows: z.array(z.object({ start: z.string(), end: z.string() })).default([{ start: "09:00", end: "12:00" }, { start: "14:00", end: "18:00" }]),
    /** 每个抑制时段开始前追加的不触发分钟数（峰时前 15 分钟也不触发）。 */
    suppressLeadMinutes: z.number().min(0).max(120).default(15),
    checkMinutes: z.number().min(1).default(15),
    // 用户系统是美区时间（隐私设置），抑制时段按中国时区计算
    timeZone: z.string().default("Asia/Shanghai"),
    /** rules 防 churn（测评 2026-08-25）：内容超该天数没改过的稳定准则不进 dream 第 1 轮清单；0=不过滤。 */
    rulesReviewDays: z.number().min(0).default(DEFAULT_RULES_REVIEW_DAYS)
  }).default({}),
  /** v0.34.0 自我进化：反思/整理时把可复用的做法写成 skill（~\.dsh\/skills\/<slug>\/SKILL.md）。
   *  默认开——元首的诉求是「反思环节加上自我进化的部分」，关掉等于没这个版本。 */
  evolve: z.object({
    enabled: z.boolean().default(true),
    /** 每轮最多产出几条 skill：写多了就是刷文件，没人读等于没写。 */
    maxPerRound: z.number().min(0).max(10).default(2)
  }).default({}),
  /** 记忆停用工作区名单（#28）：cwd 精确匹配（路径归一：斜杠统一 + 去尾斜杠 + 大小写
   *  不敏感）。命中的工作区完全停用记忆（读/整理/写全拒，含手动 /dream）——一次性
   *  任务的工作区不污染记忆库。 */
  disabledWorkspaces: z.array(z.string()).default([]),
  /** 记忆库自动备份（#37，默认关）：每次 dream 收尾把 memory.db 快照轮转到
   *  memory.db.bak（VACUUM INTO 一致性备份，mtime 判增量）。注册期消费，改动需重载。 */
  backup: z.object({
    enabled: z.boolean().default(false)
  }).default({}),
  /** 隐私倾向（默认关=记忆如实记录）：开启后在 memory_remember / memory_update 的
   *  工具描述中追加红线句，要求模型不记录密钥/Token 等敏感信息原文。prompt 级约束
   *  （模型可能不听、认不出的凭据形态照样漏），不是写入闸门——取舍由设置页 hint 向
   *  用户说明。注册期消费，改动需重载。 */
  privacy: z.object({
    enabled: z.boolean().default(false)
  }).default({}),
  /** 整理任务的模型（可选换模型）。反思/梦境永远在主窗口执行（steer）——配置了
   *  model 时仅在这两类轮的请求上经 agent/request waterfall 覆盖 provider/model，
   *  轮次结束自动换回主模型；不再提供"独立执行"开关（v0.24 移除）。 */
  delegate: z.object({
    /** 反思/梦境轮换用模型：留空 = 全程主模型；'provider/model'（dsh route 格式）
     *  指定 provider+model，'model' 只换 model（provider 继承主会话）。 */
    model: z.string().required(false),
    /** 换用模型的思考档位（'inherit' = 沿用主会话；显式值 = 整理轮用该档位）。
     *  #142：这一项此前只存在于前端默认值里、宿主 schema 未声明——设置页保存的
     *  effort 会被 schema 丢弃（用户表现为「改完思考强度会被初始化」），而运行时
     *  解析又明明读它。两类模型档位不同（主 Medium / 整理 Low）时必须可持久化。 */
    effort: z.string().required(false)
  }).default({})
});
Object.assign(config.meta, { volatile: true });
var SETTINGS_NS = "meow-memory-next";
var TIME_OF_DAY_RE = /^\d{1,2}:\d{2}$/;
function validateConfigUserLayer(value) {
  if (value === void 0 || value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("\u914D\u7F6E\u5FC5\u987B\u662F\u5BF9\u8C61");
  }
  const v = value;
  const reqBool = (k) => {
    if (v[k] !== void 0 && typeof v[k] !== "boolean") throw new Error(`${k} \u5FC5\u987B\u662F\u5E03\u5C14`);
  };
  const reqStr = (k) => {
    if (v[k] !== void 0 && typeof v[k] !== "string") throw new Error(`${k} \u5FC5\u987B\u662F\u5B57\u7B26\u4E32`);
  };
  const reqNum = (k) => {
    if (v[k] === void 0) return;
    if (typeof v[k] !== "number" || !Number.isFinite(v[k])) throw new Error(`${k} \u5FC5\u987B\u662F\u6570\u5B57`);
  };
  reqBool("enabled");
  reqStr("projectDir");
  reqStr("homeDir");
  reqNum("hitTopK");
  reqNum("titleMax");
  reqNum("profileMax");
  reqBool("reflect");
  reqBool("reinject");
  reqNum("reflectTurns");
  reqBool("autoMigrate");
  reqStr("promptLang");
  const d = v.dream;
  if (d !== void 0) {
    if (d === null || typeof d !== "object" || Array.isArray(d)) throw new Error("dream \u5FC5\u987B\u662F\u5BF9\u8C61");
    const dd = d;
    if (dd.enabled !== void 0 && typeof dd.enabled !== "boolean") throw new Error("dream.enabled \u5FC5\u987B\u662F\u5E03\u5C14");
    reqNum("dream.idleMinutes");
    if (dd.idleMinutes !== void 0 && (typeof dd.idleMinutes !== "number" || !Number.isFinite(dd.idleMinutes))) throw new Error("dream.idleMinutes \u5FC5\u987B\u662F\u6570\u5B57");
    for (const k of ["suppressLeadMinutes", "checkMinutes", "rulesReviewDays"]) {
      if (dd[k] !== void 0 && (typeof dd[k] !== "number" || !Number.isFinite(dd[k]))) throw new Error(`dream.${k} \u5FC5\u987B\u662F\u6570\u5B57`);
    }
    if (dd.timeZone !== void 0 && typeof dd.timeZone !== "string") throw new Error("dream.timeZone \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
    if (dd.suppressWindows !== void 0) {
      if (!Array.isArray(dd.suppressWindows)) throw new Error("dream.suppressWindows \u5FC5\u987B\u662F\u6570\u7EC4");
      for (const w of dd.suppressWindows) {
        const win = w;
        if (typeof win !== "object" || win === null || typeof win.start !== "string" || typeof win.end !== "string" || !TIME_OF_DAY_RE.test(win.start) || !TIME_OF_DAY_RE.test(win.end)) {
          throw new Error('dream.suppressWindows \u6BCF\u9879\u5FC5\u987B\u662F { start: "HH:MM", end: "HH:MM" }');
        }
      }
    }
  }
  const dg = v.delegate;
  if (dg !== void 0) {
    if (dg === null || typeof dg !== "object" || Array.isArray(dg)) throw new Error("delegate \u5FC5\u987B\u662F\u5BF9\u8C61");
    const ddg = dg;
    if (ddg.model !== void 0 && typeof ddg.model !== "string") throw new Error("delegate.model \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
    if (ddg.effort !== void 0 && typeof ddg.effort !== "string") throw new Error("delegate.effort \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
  }
  const pv = v.privacy;
  if (pv !== void 0) {
    if (pv === null || typeof pv !== "object" || Array.isArray(pv)) throw new Error("privacy \u5FC5\u987B\u662F\u5BF9\u8C61");
    const pvp = pv;
    if (pvp.enabled !== void 0 && typeof pvp.enabled !== "boolean") throw new Error("privacy.enabled \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
  }
  if (v.projectDir !== void 0) {
    if (v.projectDir === null || typeof v.projectDir !== "string") throw new Error("projectDir \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
    if (/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(v.projectDir.trim())) {
      throw new Error("projectDir \u5FC5\u987B\u662F\u76F8\u5BF9\u5DE5\u4F5C\u533A\u7684\u8DEF\u5F84\uFF08\u5982 .meow-memory-next\uFF09\u2014\u2014\u8BB0\u5FC6\u5E93\u6309\u5DE5\u4F5C\u533A\u9694\u79BB\u662F\u8BBE\u8BA1\u5185\u884C\u4E3A\uFF0C\u8DE8\u5DE5\u4F5C\u533A\u5171\u4EAB\u8BB0\u5FC6\u6682\u65E0\u652F\u6301");
    }
  }
  if (v.disabledWorkspaces !== void 0) {
    if (!Array.isArray(v.disabledWorkspaces)) throw new Error("disabledWorkspaces \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u6570\u7EC4");
    for (const p of v.disabledWorkspaces) {
      if (typeof p !== "string" || p.trim().length === 0) throw new Error("disabledWorkspaces \u6BCF\u9879\u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
    }
  }
  if (v.backup !== void 0) {
    if (v.backup === null || typeof v.backup !== "object" || Array.isArray(v.backup)) throw new Error("backup \u5FC5\u987B\u662F\u5BF9\u8C61");
    const bkv = v.backup;
    if (bkv.enabled !== void 0 && typeof bkv.enabled !== "boolean") throw new Error("backup.enabled \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
  }
}
function readConfigRoot(value) {
  const ref = value;
  return ref !== null && typeof ref === "object" && typeof ref.get === "function" ? ref.get() : value;
}
function mergeConfigLayer(patch, user) {
  patch = readConfigRoot(patch);
  user = readConfigRoot(user);
  if (user === void 0 || user === null || typeof user !== "object") return patch;
  const base = typeof patch === "object" && patch !== null ? { ...patch } : {};
  for (const [key, value] of Object.entries(user)) {
    if (key === "dream" || key === "delegate") {
      const pv = base[key] ?? {};
      const uv = typeof value === "object" && value !== null ? value : {};
      base[key] = { ...pv, ...uv };
    } else {
      base[key] = value;
    }
  }
  return base;
}
function resolveConfig(config2) {
  const c = config2 ?? {};
  const d = c.dream ?? {};
  const ev = c.evolve ?? {};
  const dg = c.delegate ?? {};
  const bk = c.backup ?? {};
  const pv = c.privacy ?? {};
  return {
    enabled: c.enabled ?? true,
    projectDir: c.projectDir ?? ".meow-memory-next",
    homeDir: typeof c.homeDir === "string" ? c.homeDir : void 0,
    hitTopK: c.hitTopK ?? 2,
    hitStopwords: c.hitStopwords ?? [],
    titleMax: c.titleMax ?? 40,
    // 手编 settings.yaml 不经 zod/设置页校验——这里兜底防御（非有限数字/负数回落全量）。
    profileMax: typeof c.profileMax === "number" && Number.isFinite(c.profileMax) ? Math.max(0, Math.round(c.profileMax)) : 0,
    reflect: c.reflect ?? true,
    reflectTurns: c.reflectTurns ?? 7,
    reinject: c.reinject ?? true,
    autoMigrate: c.autoMigrate ?? true,
    promptLang: typeof c.promptLang === "string" && c.promptLang.trim() ? c.promptLang.trim() : void 0,
    dream: {
      enabled: d.enabled ?? true,
      idleMinutes: d.idleMinutes ?? 180,
      suppressWindows: d.suppressWindows ?? [{ start: "09:00", end: "12:00" }, { start: "14:00", end: "18:00" }],
      suppressLeadMinutes: d.suppressLeadMinutes ?? 15,
      checkMinutes: d.checkMinutes ?? 15,
      timeZone: d.timeZone ?? "Asia/Shanghai",
      rulesReviewDays: d.rulesReviewDays ?? DEFAULT_RULES_REVIEW_DAYS
    },
    // 手编 settings.yaml 不经 zod 校验，这里同样兜底（非有限数字/负数回默认）。
    evolve: {
      enabled: ev.enabled ?? true,
      maxPerRound: typeof ev.maxPerRound === "number" && Number.isFinite(ev.maxPerRound) ? Math.max(0, Math.min(10, Math.round(ev.maxPerRound))) : 2
    },
    delegate: (() => {
      const effortRaw = typeof dg.effort === "string" ? dg.effort.trim() : "";
      return { modelSpec: parseModelSpec(dg.model), effort: effortRaw === "" ? void 0 : effortRaw };
    })(),
    disabledWorkspaces: Array.isArray(c.disabledWorkspaces) ? c.disabledWorkspaces.map((p) => String(p).trim()).filter((p) => p.length > 0) : [],
    backup: {
      enabled: bk.enabled ?? false
    },
    privacy: {
      enabled: pv.enabled ?? false
    }
  };
}
function workspaceOfAgent(agent) {
  const cwd = agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : null;
}
function sessionIdOfAgent(agent) {
  const id = agent?.session?.header?.id;
  return typeof id === "string" && id.length > 0 ? id : "unknown";
}
function sessionEventsOf(session) {
  if (typeof session?.ownEvents === "function") {
    const evs2 = session.ownEvents();
    return Array.isArray(evs2) ? evs2 : [];
  }
  const evs = session?.events;
  return Array.isArray(evs) ? evs : [];
}
function wasDreamTurn(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "turn/start") break;
    if (e?.type === "user/message" && isMeowSource(e.data?.source)) {
      if ((e.data.content ?? []).some((b) => b.type === "text" && typeof b.text === "string" && isMeowTaskMessage(e.data?.source, b.text, [DREAM_MARKER]))) return true;
    }
  }
  return false;
}
function isMemoryTaskTurn(events) {
  let startIdx = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i]?.type === "turn/start") {
      startIdx = i;
      break;
    }
  }
  if (startIdx < 0) return false;
  for (let i = startIdx; i < events.length; i++) {
    const e = events[i];
    if (e?.type !== "user/message") continue;
    if (isUserFacingMessage(e.data)) continue;
    const text = (e.data?.content ?? []).filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text ?? "").join(" ");
    if (isMeowTaskMessage(e.data?.source, text, [REFLECT_MARKER, DREAM_MARKER])) return true;
  }
  return false;
}
function mainRouteOf(config2) {
  return { provider: config2.provider, model: config2.model, ...config2.reasoningEffort === void 0 ? {} : { reasoningEffort: String(config2.reasoningEffort) } };
}
function userSelectedAfterOverride(events, route) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "model/selection") return true;
    if (e?.type === "request/header") {
      const c = e.data?.header?.config;
      if (c?.provider !== route.provider || c?.model !== route.model) return false;
    }
  }
  return false;
}
function lastTurnEndReason(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "turn/start") break;
    if (e?.type === "turn/end" && typeof e.data?.reason?.kind === "string") return e.data.reason.kind;
  }
  return null;
}
function lastTurnErrorInfo(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "turn/start") break;
    if (e?.type === "turn/end" && e.data?.reason?.kind === "error") {
      return {
        code: String(e.data.reason.error?.code ?? ""),
        message: String(e.data.reason.error?.message ?? "")
      };
    }
  }
  return null;
}
function isContextWindowError(code, message) {
  return code === "CONTEXT_WINDOW_EXCEEDED" || /contextwindow|context window|egress_window_fuse|body itself exceeds|outbound body measures/i.test(message);
}
function isReviewOverflowResult(data) {
  if (data === null || typeof data !== "object") return false;
  const d = data;
  const err = d.error;
  const info = err !== null && typeof err === "object" && "info" in err ? err.info : err;
  const code = typeof info?.code === "string" ? info.code : typeof info?.name === "string" ? info.name : "";
  if (code !== "AUTO_REVIEW_FAILED" && code !== "AutoReviewFailedError") return false;
  const text = (d.message?.content ?? []).filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join(" ");
  return /auto-review/i.test(text) && (isContextWindowError("", text) || /CONTEXT_WINDOW_EXCEEDED/i.test(text));
}
var REFLECT_DEFER_MAX_MS = 30 * 6e4;
function reflectDeferExpired(deferredAt, now, maxMs = REFLECT_DEFER_MAX_MS) {
  return now - deferredAt > maxMs;
}
async function apply(ctx, config2) {
  try {
    return await applyInner(ctx, config2);
  } catch (e) {
    try {
      const errFile = join10(activeHomeDir(), "apply-error.log");
      mkdirSync6(dirname6(errFile), { recursive: true });
      appendFileSync3(errFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${e instanceof Error ? e.stack ?? e.message : String(e)}
`);
    } catch {
    }
    throw e;
  }
}
function installSettingsSectionCompat(settingsCtx, ownerCtx, ns, schema, entry, hooks) {
  const sctx = settingsCtx;
  const settings = sctx.settings;
  if (typeof settings.installSection === "function") {
    settings.installSection(ownerCtx, ns, schema, entry, hooks);
    return;
  }
  const register = settings.register;
  if (typeof register !== "function") {
    const proto = Object.getPrototypeOf(settings);
    if (proto !== null && typeof proto.describe === "function") return;
    ownerCtx.logger.warn("meow-memory-next: settings \u670D\u52A1\u65E0 installSection/register\uFF08\u975E 0.1.7+ \u5F62\u6001\uFF09\uFF0C\u8DF3\u8FC7\u8BBE\u7F6E\u533A\u6CE8\u518C\uFF08\u914D\u7F6E\u8D70 patch \u5C42\uFF09");
    return;
  }
  const scope = register.call(settings, ns, schema, {
    base: entry,
    ...hooks.validate === void 0 ? {} : { validate: hooks.validate }
  });
  hooks.setSource(() => scope.get());
  sctx.effect(() => () => {
    const state = ownerCtx.fiber?.state;
    if (state === 4 || state === 5) return;
    hooks.setSource(() => entry);
    hooks.onChange();
  });
  hooks.onChange();
  scope.watch(() => {
    const state = ownerCtx.fiber?.state;
    if (state === 4 || state === 5) return;
    hooks.onChange();
  });
}
var SETTINGS_SOURCE_WAIT_MS = 250;
var LIVE_CONFIG_KEYS = ["hitTopK", "hitStopwords", "titleMax", "reflect", "reinject", "reflectTurns", "autoMigrate", "promptLang", "disabledWorkspaces", "evolve"];
var LIVE_DREAM_KEYS = ["enabled", "idleMinutes", "suppressWindows", "suppressLeadMinutes", "checkMinutes", "timeZone", "rulesReviewDays"];
function workspaceDisabledMatch(list, ws) {
  const n = normalizeWorkspacePath(ws);
  return list.some((p) => normalizeWorkspacePath(p) === n);
}
function liveConfigReader(patch, getSource, minIntervalMs) {
  let lastSource;
  let lastPatch;
  let lastAt = Number.NEGATIVE_INFINITY;
  let cached;
  return () => {
    const now = Date.now();
    if (cached !== void 0 && now - lastAt < minIntervalMs) return cached;
    let source;
    try {
      source = readConfigRoot(getSource());
    } catch {
      source = void 0;
    }
    const currentPatch = readConfigRoot(patch);
    if (cached === void 0 || source !== lastSource || currentPatch !== lastPatch) {
      lastSource = source;
      lastPatch = currentPatch;
      cached = resolveConfig(mergeConfigLayer(currentPatch, source));
    }
    lastAt = now;
    return cached;
  };
}
function applyLiveConfig(resolved, readLiveConfig) {
  const defineLive = (obj, key, live) => {
    const fallback = obj[key];
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: true,
      get: () => {
        const cur = live();
        return cur === obj ? fallback : cur[key];
      }
    });
  };
  for (const key of LIVE_CONFIG_KEYS) defineLive(resolved, key, readLiveConfig);
  const dreamView = {};
  for (const key of LIVE_DREAM_KEYS) defineLive(dreamView, key, () => readLiveConfig().dream);
  Object.defineProperty(resolved, "dream", { configurable: true, enumerable: true, get: () => dreamView });
  return resolved;
}
function logHomeDirSwitch(ctx, sw) {
  if (sw.mode === "copy") {
    ctx.logger.warn(`meow-memory-next: \u5168\u5C40\u76EE\u5F55\u5DF2\u5207\u6362\u4E3A ${sw.to}\uFF08\u81EA ${sw.from} \u590D\u5236 ${sw.files} \u9879\uFF09\u3002\u65E7\u76EE\u5F55\u4FDD\u7559\u672A\u5220\uFF0C\u786E\u8BA4\u65E0\u8BEF\u540E\u53EF\u624B\u52A8\u5220\u9664\uFF1B\u82E5\u591A\u4E2A dsh \u5B9E\u4F8B\u5171\u4EAB\u65E7\u76EE\u5F55\uFF0C\u8BF7\u540C\u6B65\u4FEE\u6539\u5176\u4ED6\u5B9E\u4F8B\u7684\u8BBE\u7F6E`);
  } else if (sw.migrated) {
    ctx.logger.info(`meow-memory-next: \u5168\u5C40\u76EE\u5F55\u5DF2\u5207\u6362\u4E3A ${sw.to}\uFF08\u81EA ${sw.from} \u79FB\u52A8 ${sw.files} \u9879\uFF09`);
  } else if (sw.changed) {
    ctx.logger.info(`meow-memory-next: \u5168\u5C40\u76EE\u5F55\u5207\u6362\u4E3A ${sw.to}\uFF08\u76EE\u6807\u5DF2\u6709\u5185\u5BB9\uFF0C\u76F4\u63A5\u542F\u7528\u672A\u8986\u76D6\uFF09`);
  } else if (sw.mode === "failed") {
    ctx.logger.warn(`meow-memory-next: \u5168\u5C40\u76EE\u5F55\u5207\u6362\u5931\u8D25\uFF08${sw.error}\uFF09\uFF0C\u7EE7\u7EED\u4F7F\u7528 ${sw.from}`);
  }
}
function hotSwitchHomeDir(ctx, config2, get) {
  try {
    const merged = mergeConfigLayer(config2, get?.());
    const resolved = resolveConfig(merged);
    const target = resolveHomeDir(resolved.homeDir);
    if (target === activeHomeDir()) return;
    void Promise.resolve().then(() => {
      try {
        const sw = switchHomeDir(target);
        logHomeDirSwitch(ctx, sw);
        if (sw.changed) {
          loadWindowIndex(resolved.projectDir ?? ".meow-memory-next");
          enableWorkspaceTrust();
          seedTrustedWorkspaces();
        }
      } catch {
      }
    });
  } catch {
  }
}
async function applyInner(ctx, config2) {
  const settingsBase = { ...mergeConfigLayer(CONFIG_DEFAULTS, config2), homeDirPresets: homeDirPresets() };
  let settingsGet;
  let markSourceReady;
  const sourceReady = new Promise((resolve3) => {
    markSourceReady = resolve3;
  });
  let sourceWaitArmed = false;
  let resolvedView;
  const refreshPromptLang = () => {
    if (resolvedView === void 0) return;
    setPromptLang(resolvedView.promptLang ?? "zh");
  };
  try {
    ctx.inject(["settings"], (settingsCtx) => {
      try {
        const svc2 = settingsCtx.settings;
        const proto = Object.getPrototypeOf(svc2);
        if (proto !== void 0 && typeof proto.write === "function" && proto.__writeProbe !== true) {
          proto.__writeProbe = true;
          const rawWrite = proto.write.bind(svc2);
          proto.write = (...args) => {
            const result = rawWrite(...args);
            if (result instanceof Promise) {
              return result.catch((e) => {
                try {
                  const diagFile = join10(activeHomeDir(), "settings-diag.log");
                  mkdirSync6(dirname6(diagFile), { recursive: true });
                  appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] write(ns=${String(args[0])}) rejected: ${e instanceof Error ? `${e.message}
${e.stack ?? ""}` : String(e)}
`);
                } catch {
                }
                throw e;
              });
            }
            return result;
          };
        }
      } catch {
      }
      try {
        const ce = svc.ownerContext?.configEditor;
        if (ce && typeof ce.entries === "function") {
          const rows = ce.entries().map((entry) => {
            const o = entry;
            return {
              id: o.options?.id,
              state: o.fiber?.state,
              parent: o.parent?.tree?.ctx?.fiber?.entry?.id ?? null,
              hasRuntimeConfig: o.fiber?.runtime !== void 0 && "Config" in o.fiber.runtime,
              configRaw: o.options?.config ?? null
            };
          });
          const diagFile2 = join10(activeHomeDir(), "settings-diag.log");
          mkdirSync6(dirname6(diagFile2), { recursive: true });
          appendFileSync3(diagFile2, `[${(/* @__PURE__ */ new Date()).toISOString()}] configEditor entries: ${JSON.stringify(rows)}
`);
        }
        if (typeof ce.edit === "function" && ce.__editProbe !== true) {
          ;
          ce.__editProbe = true;
          const origEdit = ce.edit.bind(ce);
          ce.edit = async function(entry, change) {
            const result = await origEdit(entry, change).catch((e) => {
              try {
                const f = join10(activeHomeDir(), "settings-diag.log");
                mkdirSync6(dirname6(f), { recursive: true });
                appendFileSync3(f, `[${(/* @__PURE__ */ new Date()).toISOString()}] edit THREW ns=${String(entry?.options?.id)}: ${e instanceof Error ? `${e.message}
${String(e.stack).split("\n").slice(1, 4).join("\n")}` : String(e)}
`);
              } catch {
              }
              throw e;
            });
            try {
              const f = join10(activeHomeDir(), "settings-diag.log");
              mkdirSync6(dirname6(f), { recursive: true });
              appendFileSync3(f, `[${(/* @__PURE__ */ new Date()).toISOString()}] edit OK ns=${String(entry?.options?.id)}
`);
            } catch {
            }
            return result;
          };
        }
      } catch {
      }
      try {
        const svcAny = settingsCtx.settings;
        if (typeof svcAny.describe === "function") {
          const dumpDescribe = () => {
            try {
              const view = svcAny.describe();
              const diagFile = join10(activeHomeDir(), "settings-diag.log");
              mkdirSync6(dirname6(diagFile), { recursive: true });
              const info = {
                isArray: Array.isArray(view),
                keys: view && typeof view === "object" && !Array.isArray(view) ? Object.keys(view) : null,
                length: Array.isArray(view) ? view.length : null,
                nsList: Array.isArray(view) ? view.map((row) => row?.ns) : null
              };
              appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] describe shape: ${JSON.stringify(info)}
`);
              const meowRow = Array.isArray(view) ? view.find((row) => row?.ns === "meow-memory-next") : void 0;
              if (meowRow !== void 0) {
                appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] meow view: ${JSON.stringify({
                  revision: meowRow.revision,
                  value: meowRow.value,
                  base: meowRow.base,
                  user: meowRow.user
                })}
`);
                const schemaObj = meowRow.schema;
                const schemaKeys = schemaObj && typeof schemaObj === "object" ? Object.keys(schemaObj) : null;
                appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] meow schema: ${JSON.stringify({
                  schemaKeys,
                  homeDirDeclared: schemaKeys !== null && schemaKeys.includes("homeDir"),
                  schemaFull: JSON.stringify(schemaObj).slice(0, 3e3)
                })}
`);
              }
            } catch (e) {
              try {
                appendFileSync3(join10(activeHomeDir(), "settings-diag.log"), `describe dump err: ${String(e)}
`);
              } catch {
              }
            }
          };
          dumpDescribe();
          setTimeout(dumpDescribe, 5e3);
        }
      } catch {
      }
      if (typeof settingsCtx.settings.installSection !== "function") {
        try {
          const svcAny = settingsCtx.settings;
          const proto = Object.getPrototypeOf(svcAny);
          if (proto !== null && typeof proto.describe === "function" && proto.__meowValueRefresh !== true) {
            proto.__meowValueRefresh = true;
            const rawDescribe = proto.describe.bind(svcAny);
            proto.describe = (...args) => {
              const rows = rawDescribe(...args);
              try {
                if (Array.isArray(rows)) {
                  const row = rows.find((r) => r?.ns === SETTINGS_NS);
                  if (row !== void 0 && row.base !== void 0 && row.base !== null && typeof row.base === "object") {
                    const cleanBase = { ...row.base };
                    delete cleanBase.homeDirPresets;
                    row.base = { ...cleanBase, homeDirPresets: homeDirPresets() };
                    row.value = mergeConfigLayer(cleanBase, row.user);
                  }
                }
              } catch {
              }
              return rows;
            };
            settingsGet = () => {
              const rows = svcAny.describe();
              const row = Array.isArray(rows) ? rows.find((r) => r?.ns === SETTINGS_NS) : void 0;
              return row?.value;
            };
            markSourceReady?.();
          }
          if (proto !== null && typeof proto.write === "function" && proto.__meowWriteHook !== true) {
            proto.__meowWriteHook = true;
            const rawWriteHooked = proto.write.bind(svcAny);
            proto.write = (...args) => {
              const result = rawWriteHooked(...args);
              if (result instanceof Promise) {
                return result.then((v) => {
                  if (String(args[0]) === SETTINGS_NS) {
                    ctx.logger.info("meow-memory-next: \u914D\u7F6E\u5DF2\u901A\u8FC7\u8BBE\u7F6E\u9875\u66F4\u65B0\uFF08\u91CD\u8F7D/\u91CD\u542F\u63D2\u4EF6\u540E\u751F\u6548\uFF09");
                    hotSwitchHomeDir(ctx, config2, settingsGet);
                    refreshPromptLang();
                  }
                  return v;
                });
              }
              return result;
            };
          }
        } catch {
        }
      }
      installSettingsSectionCompat(settingsCtx, ctx, SETTINGS_NS, z.dict(z.any()), settingsBase, {
        validate: (value) => {
          validateConfigUserLayer(value);
        },
        setSource: (get) => {
          settingsGet = get;
          markSourceReady?.();
        },
        onChange: () => {
          ctx.logger.info("meow-memory-next: \u914D\u7F6E\u5DF2\u901A\u8FC7\u8BBE\u7F6E\u9875\u66F4\u65B0\uFF08\u91CD\u8F7D/\u91CD\u542F\u63D2\u4EF6\u540E\u751F\u6548\uFF09");
          hotSwitchHomeDir(ctx, config2, settingsGet);
          refreshPromptLang();
        }
      });
    });
    sourceWaitArmed = true;
  } catch (e) {
    const msg = `meow-memory-next: \u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4\u6CE8\u518C\u5931\u8D25\uFF08\u6807\u7B7E\u9875\u4E0D\u53EF\u7528\uFF0C\u914D\u7F6E\u8D70 patch \u5C42\uFF09\uFF1A${e instanceof Error ? e.stack ?? e.message : String(e)}`;
    ctx.logger.warn(msg);
    try {
      const regErrFile = join10(activeHomeDir(), "settings-register-error.log");
      mkdirSync6(dirname6(regErrFile), { recursive: true });
      appendFileSync3(regErrFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${msg}
`);
    } catch {
    }
  }
  try {
    ctx.inject(["configEditor"], (ce) => {
      try {
        const rows = ce.entries().map((entry) => ({
          id: entry.options?.id,
          state: entry.fiber?.state,
          parent: entry.parent?.tree?.ctx?.fiber?.entry?.id ?? null,
          hasConfig: entry.fiber?.runtime !== void 0 && "Config" in entry.fiber.runtime
        }));
        const diagFile = join10(activeHomeDir(), "settings-diag.log");
        mkdirSync6(dirname6(diagFile), { recursive: true });
        appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] configEditor entries: ${JSON.stringify(rows)}
`);
      } catch {
      }
    });
  } catch {
  }
  try {
    const settingsSvc = ctx.get?.("settings");
    const proto = settingsSvc !== void 0 ? Object.getPrototypeOf(settingsSvc) : void 0;
    if (proto !== void 0 && typeof proto.write === "function" && proto.__writeProbe !== true) {
      proto.__writeProbe = true;
      const rawWrite = proto.write.bind(settingsSvc);
      proto.write = (...args) => {
        const result = rawWrite(...args);
        if (result instanceof Promise) {
          return result.catch((e) => {
            try {
              const diagFile = join10(activeHomeDir(), "settings-diag.log");
              mkdirSync6(dirname6(diagFile), { recursive: true });
              appendFileSync3(diagFile, `[${(/* @__PURE__ */ new Date()).toISOString()}] write(ns=${String(args[0])}) rejected: ${e instanceof Error ? `${e.message}
${e.stack ?? ""}` : String(e)}
`);
            } catch {
            }
            throw e;
          });
        }
        return result;
      };
    }
  } catch {
  }
  if (sourceWaitArmed) {
    await Promise.race([
      sourceReady,
      new Promise((resolve3) => {
        setTimeout(resolve3, SETTINGS_SOURCE_WAIT_MS);
      })
    ]);
  }
  const merged = mergeConfigLayer(config2, settingsGet?.());
  const readLiveConfig = liveConfigReader(config2, () => settingsGet?.(), SETTINGS_SOURCE_WAIT_MS);
  const resolved = applyLiveConfig(resolveConfig(merged), readLiveConfig);
  resolvedView = resolved;
  if (sourceWaitArmed && settingsGet === void 0) {
    ctx.logger.warn("meow-memory-next: settings \u670D\u52A1\u5728\u6709\u754C\u7B49\u5F85\u5185\u672A\u5C31\u7EEA\u2014\u2014\u6CE8\u518C\u671F\u5B57\u6BB5\u672C\u6B21\u542F\u52A8\u6309 patch \u5C42\u9ED8\u8BA4\u503C\u751F\u6548\uFF08\u9700\u91CD\u8F7D\u7EA0\u6B63\uFF09\uFF1B\u70ED\u5B57\u6BB5\uFF08\u6CE8\u5165/\u53CD\u601D/dream\uFF09\u4F1A\u5728\u547D\u540D\u7A7A\u95F4\u5C31\u7EEA\u540E\u81EA\u52A8\u7EA0\u6B63\uFF08issue #26\uFF09");
  }
  const workspaceDisabled = (ws) => workspaceDisabledMatch(readLiveConfig().disabledWorkspaces, ws);
  const memoryReadOff = (ws, sid) => {
    if (workspaceDisabled(ws)) return true;
    if (!existsSync9(memoryDbPath(ws, resolved.projectDir))) return false;
    try {
      return getDb(ws, resolved.projectDir).getMemoryScope(sid).inject;
    } catch {
      return false;
    }
  };
  logHomeDirSwitch(ctx, switchHomeDir(resolveHomeDir(resolved.homeDir)));
  ctx.logger.info(`meow-memory-next: config resolved (sourceReady=${settingsGet !== void 0}, enabled=${resolved.enabled}, dream.enabled=${resolved.dream?.enabled ?? "default"}, promptLang=${resolved.promptLang ?? "zh"}, projectDir=${resolved.projectDir ?? ".meow-memory-next"})`);
  if (!resolved.enabled) {
    ctx.logger.info("meow-memory-next: disabled by config");
    return;
  }
  setPromptLang(resolved.promptLang ?? "zh");
  applyCount++;
  perf(`apply #${applyCount} pid=${process.pid}`);
  const sweptHome = sweepHomeLogs();
  if (sweptHome.swept.length > 0 || sweptHome.rotated) {
    perf(`home-log sweep: ${sweptHome.swept.join(",") || "-"}${sweptHome.rotated ? " +perf.log->old" : ""}`);
  }
  loadWindowIndex(resolved.projectDir);
  enableWorkspaceTrust();
  const seededTrust = seedTrustedWorkspaces();
  if (seededTrust.listed > 0) {
    ctx.logger.info(`meow-memory-next: workspace trust gate on (seeded ${seededTrust.trusted}/${seededTrust.listed} from window-index)`);
  }
  void ensureV0SessionsMigrated(resolved.projectDir, (m) => ctx.logger.info(m)).catch((e) => {
    ctx.logger.warn(`meow-memory-next: migrate-v0 failed (non-fatal): ${e instanceof Error ? e.message : String(e)}`);
  });
  perf(`window-index restored ${windowIndex.size} windows`);
  const toolDisposers = [];
  setMemoryToolGate({
    refuseRead: (ws, sid) => {
      if (workspaceDisabled(ws)) return "\u8BB0\u5FC6\u5BF9\u8BE5\u5DE5\u4F5C\u533A\u5DF2\u505C\u7528\uFF08disabledWorkspaces \u540D\u5355\uFF09\uFF1Amemory \u5DE5\u5177\u4E0D\u53EF\u7528\uFF0C\u8BF7\u66F4\u6362\u5DE5\u4F5C\u533A\u6216\u8C03\u6574\u914D\u7F6E\u3002";
      if (isUntrustedMemoryWorkspace(ws)) return "\u6B64\u5DE5\u4F5C\u533A\u81EA\u5E26\u672A\u4FE1\u4EFB\u7684\u5916\u90E8\u8BB0\u5FC6\u5E93\uFF08.meow-memory-next \u975E\u672C\u673A\u521B\u5EFA\uFF0C#64\uFF09\uFF1Amemory \u5DE5\u5177\u5DF2\u6682\u505C\u3002\u786E\u8BA4\u8FD9\u662F\u81EA\u5DF1\u7684\u9879\u76EE\uFF0C\u8BF7\u8BA9\u7528\u6237\u70B9\u5DE5\u4F5C\u533A\u884C\u7684\u300C\u2026\u300D\u83DC\u5355 \u2192\u300C\u4FE1\u4EFB\u6B64\u5DE5\u4F5C\u533A\u7684\u8BB0\u5FC6\u5E93\u300D\u6062\u590D\u3002";
      if (sid === null || !existsSync9(memoryDbPath(ws, resolved.projectDir))) return null;
      return getDb(ws, resolved.projectDir).getMemoryScope(sid).inject ? "\u6B64\u7A97\u53E3\u5DF2\u505C\u6B62\u8BFB\u5165\u8BB0\u5FC6\uFF08\u8BB0\u5FC6\u53C2\u4E0E\u5F00\u5173\uFF09\uFF1A\u6CE8\u5165\u4E0E\u68C0\u7D22\u5747\u5DF2\u5173\u95ED\u3002" : null;
    },
    refuseWrite: (ws, sid) => {
      if (workspaceDisabled(ws)) return "\u8BB0\u5FC6\u5BF9\u8BE5\u5DE5\u4F5C\u533A\u5DF2\u505C\u7528\uFF08disabledWorkspaces \u540D\u5355\uFF09\uFF1A\u5199\u5165\u88AB\u62D2\u7EDD\u3002";
      if (isUntrustedMemoryWorkspace(ws)) return "\u6B64\u5DE5\u4F5C\u533A\u81EA\u5E26\u672A\u4FE1\u4EFB\u7684\u5916\u90E8\u8BB0\u5FC6\u5E93\uFF08.meow-memory-next \u975E\u672C\u673A\u521B\u5EFA\uFF0C#64\uFF09\uFF1A\u5199\u5165\u88AB\u62D2\u7EDD\u3002\u786E\u8BA4\u8FD9\u662F\u81EA\u5DF1\u7684\u9879\u76EE\uFF0C\u8BF7\u8BA9\u7528\u6237\u70B9\u5DE5\u4F5C\u533A\u884C\u7684\u300C\u2026\u300D\u83DC\u5355 \u2192\u300C\u4FE1\u4EFB\u6B64\u5DE5\u4F5C\u533A\u7684\u8BB0\u5FC6\u5E93\u300D\u6062\u590D\u3002";
      if (sid === null || !existsSync9(memoryDbPath(ws, resolved.projectDir))) return null;
      if (isPluginTurn.get(sid) === true) return null;
      return getDb(ws, resolved.projectDir).getMemoryScope(sid).write ? "\u6B64\u7A97\u53E3\u5DF2\u505C\u6B62\u5199\u5165\u8BB0\u5FC6\uFF08\u8BB0\u5FC6\u53C2\u4E0E\u5F00\u5173\uFF09\u3002" : null;
    }
  });
  const toolRegFailures = [];
  const registerTool = (t) => {
    try {
      const dispose = ctx.tools.register(t);
      return typeof dispose === "function" ? dispose : void 0;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      toolRegFailures.push(`${t.name}\uFF08${text}\uFF09`);
      ctx.logger.warn(`[meow-memory-next] \u5DE5\u5177 ${t.name} \u6CE8\u518C\u5931\u8D25\uFF0C\u5DF2\u8DF3\u8FC7\u8BE5\u5DE5\u5177\u3001\u63D2\u4EF6\u5176\u4F59\u529F\u80FD\u7167\u5E38\uFF1A${text}`);
      return void 0;
    }
  };
  registerMemoryTools((t) => {
    const dispose = registerTool(t);
    if (typeof dispose === "function") toolDisposers.push(dispose);
  }, resolved.projectDir, { privacy: resolved.privacy.enabled });
  const broadcast = new DreamStateBroadcast(ctx.logger, (sid) => windowIndex.get(sid));
  const signalDreamState = (sessionId, state) => {
    broadcast.broadcast(sessionId, state);
    if (state === "dreamed" && resolved.backup.enabled) {
      const wsB = windowIndex.get(sessionId);
      if (wsB !== void 0) {
        try {
          if (backupMemoryDb(wsB, resolved.projectDir)) ctx.logger.info(`meow-memory-next: memory.db \u5DF2\u5907\u4EFD\uFF08dream \u6536\u5C3E\u89E6\u53D1\uFF0C${shortSessionId(sessionId)}\uFF09`);
        } catch {
        }
      }
    }
  };
  const disposeDreamTool = registerTool(dreamTool(ctx, resolved.projectDir, signalDreamState, () => resolved.dream.rulesReviewDays, workspaceDisabled, isUntrustedMemoryWorkspace, () => readLiveConfig().evolve));
  if (typeof disposeDreamTool === "function") toolDisposers.push(disposeDreamTool);
  if (toolRegFailures.length > 0) {
    ctx.logger.error(`[meow-memory-next] ${toolRegFailures.length} \u4E2A\u5DE5\u5177\u6CE8\u518C\u5931\u8D25\uFF08\u591A\u4E3A\u522B\u7684\u63D2\u4EF6\u5360\u7528\u540C\u540D\u5168\u5C40\u5DE5\u5177\uFF0C\u6216\u672C\u63D2\u4EF6\u88AB\u88C5\u4E86\u591A\u4EFD\uFF09\uFF1A${toolRegFailures.join("\uFF1B")}\u3002\u8BB0\u5FC6\u6CE8\u5165/\u68C0\u7D22/\u53CD\u601D/dream \u4E0D\u53D7\u5F71\u54CD\uFF1B\u8BF7\u505C\u7528\u91CD\u590D\u63D2\u4EF6\u6216\u8C03\u6574\u914D\u7F6E\u540E\u91CD\u542F\u3002`);
  } else {
    ctx.logger.info("meow-memory-next: memory_remember/search/read/update + memory_dream registered");
  }
  let guideRegistered = false;
  let guideTimer = 0;
  const tryRegisterGuideSection = (attempt) => {
    if (guideRegistered) return;
    const svc2 = ctx.get?.("systemPrompt");
    if (svc2 === void 0 || typeof svc2.section !== "function") {
      if (attempt < 20) {
        guideTimer = setTimeout(() => tryRegisterGuideSection(attempt + 1), 1e3);
      } else {
        ctx.logger.warn("meow-memory-next: systemPrompt \u670D\u52A1 20s \u5185\u672A\u5C31\u7EEA\uFF0C\u8BB0\u5FC6\u624B\u518C\u672A\u6302\u8FDB system prompt\uFF08memory_* \u5DE5\u5177\u4E0D\u53D7\u5F71\u54CD\uFF09");
      }
      return;
    }
    try {
      const dispose = svc2.section({ name: "meow-memory-next:guide", order: 130, text: getMemoryGuide() });
      guideRegistered = true;
      if (typeof dispose === "function") toolDisposers.push(dispose);
      ctx.logger.info("meow-memory-next: guide section registered into system prompt");
    } catch (e) {
      ctx.logger.warn(`meow-memory-next: guide section \u6CE8\u518C\u5931\u8D25\uFF08\u8BB0\u5FC6\u624B\u518C\u7F3A\u5931\uFF0C\u4E0D\u5F71\u54CD\u5176\u4F59\u529F\u80FD\uFF09: ${e instanceof Error ? e.message : String(e)}`);
      guideRegistered = true;
    }
  };
  tryRegisterGuideSection(0);
  toolDisposers.push(() => clearTimeout(guideTimer));
  const lastWindowWrite = /* @__PURE__ */ new Map();
  const isPluginTurn = /* @__PURE__ */ new Map();
  const turnHadMessage = /* @__PURE__ */ new Map();
  const turnRealUser = /* @__PURE__ */ new Map();
  const PLUGIN_TURN_STEP_CAP = 30;
  const PLUGIN_TURN_STEP_CAP_GRACE = 6;
  const pluginTurnSteps = /* @__PURE__ */ new Map();
  const pluginTurnCapAbort = /* @__PURE__ */ new Map();
  const pluginEnvAbort = /* @__PURE__ */ new Map();
  ctx.on("session/event", (session, event) => {
    perfEvent();
    noteActivity();
    noteEffortEvent(session, event);
    const t = event?.type;
    const sid = session?.id;
    const cwd = session?.header?.cwd;
    if (t === "compaction/summary" || t === "compaction/start") {
      if (typeof sid === "string" && typeof cwd === "string") {
        releaseSeen(cwd, sid, resolved.projectDir);
        ctx.logger.info(`meow-memory-next: compaction signal, released seen memory for session ${shortSessionId(sid)}`);
      }
      return;
    }
    if (t === "compaction/end") {
      const err = event.data?.error;
      if (resolved.reinject && (err === void 0 || err === null || err === "") && typeof sid === "string" && typeof cwd === "string") {
        markReinjectPending(cwd, sid, resolved.projectDir);
        ctx.logger.info(`meow-memory-next: compaction finished, memory re-injection armed for session ${shortSessionId(sid)}`);
      }
      return;
    }
    if (typeof sid === "string") {
      if (t === "turn/start") {
        isPluginTurn.set(sid, false);
        turnHadMessage.set(sid, false);
        turnRealUser.delete(sid);
        pluginTurnSteps.delete(sid);
        pluginTurnCapAbort.delete(sid);
        pluginEnvAbort.delete(sid);
        return;
      }
      if (t === "user/message") {
        turnHadMessage.set(sid, true);
        const data = event.data;
        const src = data?.source;
        if (isUserFacingMessage(data)) {
          turnRealUser.set(sid, true);
          isPluginTurn.set(sid, false);
          pluginTurnSteps.delete(sid);
          pluginTurnCapAbort.delete(sid);
          pluginEnvAbort.delete(sid);
        }
        if (!isUserFacingMessage(data)) {
          const msgText = (data?.content ?? []).filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text ?? "").join(" ");
          const noForm = src?.form === void 0;
          const isTaskMessage = noForm && isMeowTaskMessage(src, msgText, [REFLECT_MARKER, DREAM_MARKER]);
          const isDelegateMark = noForm && (msgText.includes(REFLECT_DELEGATE_MARKER) || msgText.includes(DREAM_DELEGATE_MARKER) || msgText.includes(REFLECT_DONE_DELEGATE_MARKER));
          if (isTaskMessage || isDelegateMark) {
            if (turnRealUser.get(sid) !== true) {
              isPluginTurn.set(sid, true);
              pluginTurnSteps.delete(sid);
              pluginTurnCapAbort.delete(sid);
            }
            return;
          }
        }
      }
      if (t === "tool/result" && pluginEnvAbort.get(sid) !== true && isPluginTurn.get(sid) === true && turnRealUser.get(sid) !== true && isReviewOverflowResult(event.data)) {
        pluginEnvAbort.set(sid, true);
        let outcome = "none";
        let restored = false;
        if (typeof cwd === "string" && existsSync9(memoryDbPath(cwd, resolved.projectDir))) {
          try {
            outcome = sealDreamForHostRejection(getDb(cwd, resolved.projectDir), sid, cwd, resolved.projectDir);
          } catch {
          }
          restored = restoreMainModelFor(sid);
          try {
            appendFileSync3(join10(cwd, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] dream host-reject abort sid=${shortSessionId(sid)} outcome=${outcome} restored=${restored} (#148)
`);
          } catch {
          }
          if (outcome !== "none") broadcast.broadcast(sid, "active");
        }
        ctx.logger.warn(`[meow-memory-next] \u6574\u7406\u8F6E\u7684\u5DE5\u5177\u88AB\u5BBF\u4E3B\u5728\u6267\u884C\u524D\u62D2\u7EDD\uFF08auto-review \u5BA1\u67E5\u5668\u8D85\u7A97\uFF09\uFF0C\u63D0\u524D\u4E2D\u6B62\u672C\u8F6E\u3001\u4E0D\u63A8\u8FDB\u4E0B\u4E00\u7EC4 (#148) sid=${shortSessionId(sid)} outcome=${outcome}`);
      }
      if (t === "turn/end" && event.data?.reason?.kind === "error") {
        const pluginTurn = isPluginTurn.get(sid) === true;
        const nakedTurn = turnHadMessage.get(sid) === false;
        if ((pluginTurn || nakedTurn) && typeof cwd === "string" && existsSync9(memoryDbPath(cwd, resolved.projectDir))) {
          const errCode = String(event.data?.reason?.error?.code ?? "");
          const errMsg = String(event.data?.reason?.error?.message ?? "");
          const cwFail = isContextWindowError(errCode, errMsg);
          if (errCode === "TRANSPORT" || !cwFail && /transport|network|connection|ECONN/i.test(errMsg)) {
            try {
              getDb(cwd, resolved.projectDir).releaseDream(sid);
              appendFileSync3(join10(cwd, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] dream transport-fail sid=${shortSessionId(sid)} -> released (not counted, #106)
`);
            } catch {
            }
            broadcast.broadcast(sid, "active");
          } else if (cwFail) {
            const restored = restoreMainModelFor(sid);
            const outcome = handleMemoryTurnFailure(getDb(cwd, resolved.projectDir), sid, cwd, resolved.projectDir);
            try {
              appendFileSync3(join10(cwd, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] dream context-window-fail sid=${shortSessionId(sid)} restored=${restored} outcome=${outcome} (#118)
`);
            } catch {
            }
            broadcast.broadcast(sid, "active");
          } else {
            const outcome = handleMemoryTurnFailure(getDb(cwd, resolved.projectDir), sid, cwd, resolved.projectDir);
            if (outcome !== "none") broadcast.broadcast(sid, "active");
          }
        }
      }
      if (isPluginTurn.get(sid)) return;
    }
    if (t !== "user/message" && t !== "turn/end" && t !== "assistant/message" && t !== "tool/result") return;
    if (session?.header?.origin === "subagent") return;
    if (typeof sid !== "string" || typeof cwd !== "string" || typeof event?.time !== "number") return;
    const now = Date.now();
    const last = lastWindowWrite.get(sid) ?? 0;
    if (now - last < 5e3) return;
    lastWindowWrite.set(sid, now);
    const db = getDb(cwd, resolved.projectDir);
    db.touchWindow(sid, cwd, event.time);
    const win = db.getWindow(sid);
    if (win !== void 0 && win.last_dream_time !== null) broadcast.broadcast(sid, "active");
    windowIndex.set(sid, cwd);
    persistWindowIndex();
  });
  const firstUserHandled = /* @__PURE__ */ new Set();
  ctx.on("agent/pre-step", async ({ agent, messages, signal }, next) => {
    const envHeader = agent?.session?.header;
    if (typeof envHeader?.id === "string" && envHeader?.origin !== "subagent" && pluginEnvAbort.get(envHeader.id) === true) {
      throw new Error("[meow-memory-next] \u6574\u7406\u8F6E\u7684\u5DE5\u5177\u88AB\u5BBF\u4E3B\u5728\u6267\u884C\u524D\u62D2\u7EDD\uFF08auto-review \u5BA1\u67E5\u5668\u8D85\u7A97\uFF09\uFF0C\u63D0\u524D\u4E2D\u6B62\u672C\u8F6E\u3001\u4E0D\u518D\u91CD\u8BD5 (#148)");
    }
    const capSid = agent?.session?.header?.id;
    const capWs = typeof capSid === "string" ? workspaceOfAgent(agent) : null;
    const capActive = typeof capSid === "string" && signal?.aborted !== true && agent?.session?.header?.origin !== "subagent" && isPluginTurn.get(capSid) === true && turnRealUser.get(capSid) !== true;
    let capN = 0;
    if (capActive) {
      if (pluginTurnCapAbort.get(capSid) === true) {
        throw new Error(`[meow-memory-next] \u6574\u7406\u8F6E\u6B65\u6570\u786C\u4E0A\u9650\u89E6\u53D1\uFF08${PLUGIN_TURN_STEP_CAP}+${PLUGIN_TURN_STEP_CAP_GRACE} \u6B65\uFF09\u2014\u2014\u63D0\u9192\u6536\u5C3E\u540E\u4ECD\u6301\u7EED\u8C03\u7528\u5DE5\u5177\uFF0C\u5224\u5B9A\u6A21\u578B\u9000\u5316\u5FAA\u73AF\uFF0C\u7194\u65AD\u672C\u8F6E (#120)`);
      }
      capN = (pluginTurnSteps.get(capSid) ?? 0) + 1;
      pluginTurnSteps.set(capSid, capN);
      if (capN > PLUGIN_TURN_STEP_CAP + PLUGIN_TURN_STEP_CAP_GRACE) {
        pluginTurnSteps.delete(capSid);
        pluginTurnCapAbort.set(capSid, true);
        let outcome = "none";
        if (typeof capWs === "string" && capWs.length > 0) {
          try {
            outcome = handleMemoryTurnFailure(getDb(capWs, resolved.projectDir), capSid, capWs, resolved.projectDir);
          } catch {
          }
          try {
            appendFileSync3(
              join10(capWs, resolved.projectDir, "dream-debug.log"),
              `[${(/* @__PURE__ */ new Date()).toISOString()}] dream step-cap abort sid=${shortSessionId(capSid)} steps=${PLUGIN_TURN_STEP_CAP}+${PLUGIN_TURN_STEP_CAP_GRACE} outcome=${outcome} (#120)
`
            );
          } catch {
          }
          broadcast.broadcast(capSid, "active");
        }
        ctx.logger.warn(`[meow-memory-next] \u6574\u7406\u8F6E\u6B65\u6570\u786C\u4E0A\u9650\u89E6\u53D1\uFF08${PLUGIN_TURN_STEP_CAP}+${PLUGIN_TURN_STEP_CAP_GRACE} \u6B65\uFF09\u2014\u2014\u63D0\u9192\u6536\u5C3E\u540E\u4ECD\u6301\u7EED\u8C03\u7528\u5DE5\u5177\uFF0C\u5224\u5B9A\u6A21\u578B\u9000\u5316\u5FAA\u73AF\uFF0C\u7194\u65AD\u672C\u8F6E (#120)`);
        throw new Error(`[meow-memory-next] \u6574\u7406\u8F6E\u6B65\u6570\u786C\u4E0A\u9650\u89E6\u53D1\uFF08${PLUGIN_TURN_STEP_CAP}+${PLUGIN_TURN_STEP_CAP_GRACE} \u6B65\uFF09\u2014\u2014\u63D0\u9192\u6536\u5C3E\u540E\u4ECD\u6301\u7EED\u8C03\u7528\u5DE5\u5177\uFF0C\u5224\u5B9A\u6A21\u578B\u9000\u5316\u5FAA\u73AF\uFF0C\u7194\u65AD\u672C\u8F6E (#120)`);
      }
    }
    const decision = await next();
    if (capActive && capN === PLUGIN_TURN_STEP_CAP + 1) {
      try {
        if (typeof capWs === "string" && capWs.length > 0) {
          appendFileSync3(
            join10(capWs, resolved.projectDir, "dream-debug.log"),
            `[${(/* @__PURE__ */ new Date()).toISOString()}] dream step-cap steer sid=${shortSessionId(capSid)} step=${PLUGIN_TURN_STEP_CAP + 1}
`
          );
        }
      } catch {
      }
      if (decision?.kind === "enter" && Array.isArray(decision.messages)) {
        const wrapUp = createUserMessage3({
          content: [{ type: "text", text: `\uFF08meow-memory-next \u6574\u7406\u8F6E\u5DF2\u8FBE ${PLUGIN_TURN_STEP_CAP} \u6B65\u4E0A\u9650\uFF1A\u8BF7\u7ACB\u5373\u505C\u6B62\u8C03\u7528\u5DE5\u5177\uFF0C\u76F4\u63A5\u7ED9\u51FA\u4E00\u53E5\u7B80\u77ED\u6536\u5C3E\u6587\u672C\u5E76\u7ED3\u675F\u672C\u8F6E\u3002\uFF09` }],
          source: PLUGIN_SOURCE
        });
        return { ...decision, messages: [...decision.messages, wrapUp] };
      }
    }
    try {
      return await preStepInject({ agent, signal }, decision);
    } catch (e) {
      try {
        ctx.logger.warn(`meow-memory-next: pre-step \u6CE8\u5165\u5931\u8D25\uFF08fail-open \u653E\u884C\u539F\u59CB\u6D88\u606F\uFF09: ${e instanceof Error ? e.message : String(e)}`);
      } catch {
      }
      return decision;
    }
  });
  const preStepInject = async ({ agent, signal }, decision) => {
    const t0 = Date.now();
    if (decision === void 0 || decision.kind !== "enter" || signal.aborted) return decision;
    if (decision.messages.length === 0) return decision;
    if (agent.session.header.origin === "subagent") return decision;
    registerLiveAgent(agent);
    const sid = sessionIdOfAgent(agent);
    const ws = workspaceOfAgent(agent);
    const userMsgs = decision.messages.filter((m) => isUserFacingMessage(m));
    if (userMsgs.length === 0) return decision;
    if (ws !== null && isUntrustedMemoryWorkspace(ws) && existsSync9(join10(ws, resolved.projectDir))) {
      if (!hasExternalNoticeShown(ws)) {
        markExternalNoticeShown(ws);
        try {
          const notice = resolveSlotText("external-memory-notice");
          const rewritten = [...decision.messages];
          rewritten.splice(rewritten.indexOf(userMsgs[0]), 0, createMemoryNoticeMessage(notice));
          ctx.logger.info("meow-memory-next: external memory library detected \u2014 paused until the workspace menu trust action");
          return { ...decision, messages: rewritten };
        } catch {
        }
      }
      return decision;
    }
    if (ws !== null && memoryReadOff(ws, sid)) return decision;
    if (ws && isReinjectPending(ws, sid, resolved.projectDir)) {
      const lastUser = userMsgs[userMsgs.length - 1];
      const db = getDb(ws, resolved.projectDir);
      const reinj = buildReinjection(db, ws, sid, readProjectQueried(ws, sid, resolved.projectDir), {
        hitTopK: resolved.hitTopK,
        titleMax: resolved.titleMax,
        profileMax: resolved.profileMax
      }, resolved.projectDir);
      clearReinjectPending(ws, sid, resolved.projectDir);
      if (reinj !== null) {
        const rewritten = [...decision.messages];
        rewritten.splice(rewritten.indexOf(lastUser), 0, createMemorySnapshotMessage(reinj.text, { kind: "reinjection", ids: reinj.injectedIds }));
        ctx.logger.info(`meow-memory-next: post-compaction memory re-injected (${reinj.text.length} chars)`);
        return { ...decision, messages: rewritten };
      }
      return decision;
    }
    if (!firstUserHandled.has(sid)) {
      firstUserHandled.add(sid);
      let priorUser = 0;
      for (const e of sessionEventsOf(agent.session)) {
        const evt = e;
        if (isUserFacingEvent(evt)) priorUser++;
      }
      if (ws) {
        try {
          appendFileSync3(join10(ws, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] pre-step first pid=${process.pid} sid=${shortSessionId(sid)} priorUser=${priorUser} userMsgs=${userMsgs.length}
`);
        } catch {
        }
      }
      if (priorUser === 0) {
        if (ws) {
          const firstUser = userMsgs[0];
          const db = getDb(ws, resolved.projectDir);
          if (resolved.autoMigrate && existsSync9(join10(ws, resolved.projectDir, "PROJECT.md"))) {
            const n = migrateLegacy(db, ws, resolved.projectDir);
            if (n !== null) ctx.logger.info(`meow-memory-next: migrated legacy PROJECT.md \u2192 SQLite (${n} entries)`);
          }
          const firstText = firstUser.content.filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text ?? "").join(" ");
          const injected = buildInjection(db, ws, sid, firstText, {
            hitTopK: resolved.hitTopK,
            titleMax: resolved.titleMax,
            profileMax: resolved.profileMax
          }, resolved.projectDir);
          if (injected) {
            const rewritten = [...decision.messages];
            rewritten.splice(rewritten.indexOf(firstUser), 0, createMemorySnapshotMessage(injected.text, { kind: "initial", ids: injected.injectedIds }));
            ctx.logger.info(`meow-memory-next: inserted memory snapshot (${injected.text.length} chars) before first user message`);
            return { ...decision, messages: rewritten };
          }
        }
        try {
          if (getDb(ws, resolved.projectDir).isFresh() && !readSeen(ws, sid, resolved.projectDir).has(FIRST_CREATE_NOTICE_SEEN_ID)) {
            const firstUser2 = userMsgs[0];
            markAccessed(ws, sid, [FIRST_CREATE_NOTICE_SEEN_ID], resolved.projectDir);
            const notice = resolveSlotText("first-create-notice", { dbPath: join10(ws, resolved.projectDir, "memory.db"), homePath: homedir4() });
            const rewritten = [...decision.messages];
            rewritten.splice(rewritten.indexOf(firstUser2), 0, createMemoryNoticeMessage(notice));
            ctx.logger.info("meow-memory-next: first-create notice injected (fresh memory.db)");
            return { ...decision, messages: rewritten };
          }
        } catch {
        }
        return decision;
      }
    }
    if (resolved.promptLang === void 0 && ws) {
      const seen = readSeen(ws, sid, resolved.projectDir);
      if (!seen.has(WELCOME_GUIDE_SEEN_ID)) {
        const lastUser = [...decision.messages].reverse().find((m) => isUserFacingMessage(m));
        if (lastUser !== void 0) {
          markAccessed(ws, sid, [WELCOME_GUIDE_SEEN_ID], resolved.projectDir);
          const guide = resolveSlotText("welcome-guide", { homePath: homedir4() });
          const rewritten = [...decision.messages];
          rewritten.splice(rewritten.indexOf(lastUser), 0, createMemoryNoticeMessage(guide));
          ctx.logger.info("meow-memory-next: first-run lang guide injected as independent notice (promptLang unset)");
          return { ...decision, messages: rewritten };
        }
      }
    }
    if (ws) {
      const lastUser = [...decision.messages].reverse().find((m) => isUserFacingMessage(m));
      if (lastUser !== void 0) {
        const text = lastUser.content.filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text ?? "").join(" ");
        const db = getDb(ws, resolved.projectDir);
        const hit = buildHitInjection(db, ws, sid, text, {
          hitTopK: resolved.hitTopK,
          hitStopwords: resolved.hitStopwords,
          titleMax: resolved.titleMax
        }, resolved.projectDir);
        try {
          appendFileSync3(join10(ws, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] hit-chain pid=${process.pid} sid=${shortSessionId(sid)} textLen=${text.length} hit=${hit === null ? "null" : "yes"}
`);
        } catch {
        }
        if (hit !== null) {
          const rewritten = [...decision.messages];
          rewritten.splice(rewritten.indexOf(lastUser), 0, createMemorySnapshotMessage(hit.text, { kind: "hit", ids: hit.injectedIds }));
          return { ...decision, messages: rewritten };
        }
      }
      if (Date.now() - t0 > 10) perf(`pre-step hit ${Date.now() - t0}ms sid=${shortSessionId(sid)}`);
    }
    return decision;
  };
  const reflectQueuedTurn = /* @__PURE__ */ new Map();
  const MAX_REFLECT_TRACKED = 512;
  const reflectDeferred = /* @__PURE__ */ new Map();
  const subagentTreeRunning = (agent) => {
    try {
      const svc2 = typeof ctx.get === "function" ? ctx.get("subagents") : void 0;
      if (typeof svc2?.capacityOf !== "function") return null;
      const running = Number(svc2.capacityOf(agent)?.running);
      return Number.isFinite(running) && running > 0 ? running : 0;
    } catch {
      return null;
    }
  };
  ctx.on("agent/turn-stopping", ({ agent, turn }) => {
    try {
      turnStoppingCore(agent, turn);
    } catch (e) {
      try {
        ctx.logger.warn(`meow-memory-next: turn-stopping \u5904\u7406\u5931\u8D25\uFF08\u5DF2\u5FFD\u7565\uFF09: ${e instanceof Error ? e.message : String(e)}`);
      } catch {
      }
    }
  });
  const turnStoppingCore = (agent, turn) => {
    const t0 = Date.now();
    if (agent.session.header.origin === "subagent") return;
    registerLiveAgent(agent);
    const sidTs = sessionIdOfAgent(agent);
    if (delegateRestore.has(sidTs) && typeof agent.model?.select === "function") {
      try {
        const remembered = delegateRestore.get(sidTs);
        const cur = mainRouteOf(agent.model.current() ?? {});
        if (cur.provider === remembered.route.provider && cur.model === remembered.route.model) {
          ;
          agent.model.select({
            provider: remembered.main.provider,
            model: remembered.main.model,
            ...remembered.main.reasoningEffort === void 0 ? {} : { reasoningEffort: remembered.main.reasoningEffort }
          });
          delegateRestore.delete(sidTs);
          ctx.logger.info(`meow-memory-next: restore main model ${remembered.main.provider}/${remembered.main.model} at memory turn end (#110)`);
        }
      } catch {
      }
    }
    const endReason = lastTurnEndReason(sessionEventsOf(agent.session));
    const dreamTurn = wasDreamTurn(sessionEventsOf(agent.session));
    const wsTs = workspaceOfAgent(agent);
    if (wsTs) {
      try {
        appendFileSync3(join10(wsTs, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] turn-stopping pid=${process.pid} sid=${shortSessionId(sidTs)} reason=${endReason ?? "none"} wasDream=${dreamTurn}
`);
      } catch {
      }
    }
    if (endReason === "aborted" || endReason === "interrupted") {
      if (dreamTurn) abortDream(agent, resolved.projectDir, signalDreamState);
      return;
    }
    if (dreamTurn) {
      if (endReason === "error") {
        const err = lastTurnErrorInfo(sessionEventsOf(agent.session));
        if (wsTs && sidTs && err !== null && isContextWindowError(err.code, err.message)) {
          try {
            handleMemoryTurnFailure(getDb(wsTs, resolved.projectDir), sidTs, wsTs, resolved.projectDir);
          } catch {
          }
          return;
        }
        try {
          if (wsTs && sidTs) getDb(wsTs, resolved.projectDir).releaseDream(sidTs);
        } catch {
        }
        return;
      }
      advanceDream(agent, resolved.projectDir, signalDreamState, resolved.dream.rulesReviewDays, () => readLiveConfig().evolve);
      try {
        if (wsTs && sidTs && getDb(wsTs, resolved.projectDir).getDreamLease(sidTs) === null) {
          const doneDb = getDb(wsTs, resolved.projectDir);
          doneDb.checkpoint();
          doneDb.pruneMeta();
          doneDb.pruneDreamLog();
        }
      } catch {
      }
      return;
    }
    if (wsTs !== null) {
      try {
        if (isUntrustedMemoryWorkspace(wsTs) || workspaceDisabled(wsTs) || existsSync9(memoryDbPath(wsTs, resolved.projectDir)) && getDb(wsTs, resolved.projectDir).getMemoryScope(sidTs).dream) return;
      } catch {
      }
    }
    if (!resolved.reflect) return;
    const ws = workspaceOfAgent(agent);
    if (!ws) return;
    const { sawToolCall, lastToolName, sawReflect, turnText } = scanTurn(sessionEventsOf(agent.session));
    if (sawReflect) {
      reflectQueuedTurn.delete(sidTs);
      reflectDeferred.delete(sidTs);
      return;
    }
    if (turn !== void 0 && reflectQueuedTurn.get(sidTs) === turn) return;
    const volunteered = lastToolName !== void 0 && lastToolName.startsWith("memory_");
    const deferredAt = reflectDeferred.get(sidTs);
    if (deferredAt === void 0) {
      if (!sawToolCall) return;
      if (volunteered) return;
      if (consecutiveToolSteps(sessionEventsOf(agent.session)) < resolved.reflectTurns) return;
    } else if (volunteered) {
      reflectDeferred.delete(sidTs);
      return;
    }
    const running = subagentTreeRunning(agent);
    if (running !== null && running > 0 && (deferredAt === void 0 || !reflectDeferExpired(deferredAt, Date.now()))) {
      if (deferredAt === void 0) {
        reflectDeferred.set(sidTs, Date.now());
        while (reflectDeferred.size > MAX_REFLECT_TRACKED) {
          const oldest = reflectDeferred.keys().next().value;
          if (oldest === void 0) break;
          reflectDeferred.delete(oldest);
        }
        ctx.logger.info(`meow-memory-next: reflect deferred: subagent tree busy (running=${running}) sid=${shortSessionId(sidTs)} (#145)`);
        try {
          appendFileSync3(join10(ws, resolved.projectDir, "dream-debug.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] reflect defer sid=${shortSessionId(sidTs)} running=${running} turn=${turn ?? "none"} (#145)
`);
        } catch {
        }
      }
      return;
    }
    const message = buildReflectMessage(ws, turnText, resolved.projectDir, sidTs);
    if (sendMemoryTurn(agent, message, ws, resolved.projectDir, `reflect sid=${shortSessionId(sidTs)}`)) {
      if (deferredAt !== void 0) reflectDeferred.delete(sidTs);
      if (turn !== void 0) {
        reflectQueuedTurn.set(sidTs, turn);
        while (reflectQueuedTurn.size > MAX_REFLECT_TRACKED) {
          const oldest = reflectQueuedTurn.keys().next().value;
          if (oldest === void 0) break;
          reflectQueuedTurn.delete(oldest);
        }
      }
      ctx.logger.info(deferredAt === void 0 ? `meow-memory-next: reflect sent as standalone turn after ${resolved.reflectTurns}+ tool turns` : `meow-memory-next: reflect sent as deferred turn sid=${shortSessionId(sidTs)} running=${running ?? "n/a"} waited=${Math.round((Date.now() - deferredAt) / 1e3)}s (#145)`);
    } else {
      ctx.logger.warn("meow-memory-next: reflect \u53D1\u9001\u5931\u8D25\uFF08\u672C\u8F6E\u4E0D\u53CD\u601D\uFF0C\u4E0B\u8F6E\u91CD\u8BD5\uFF09");
    }
    if (Date.now() - t0 > 20) perf(`turn-stopping slow ${Date.now() - t0}ms`);
  };
  const delegateRestore = /* @__PURE__ */ new Map();
  const MAX_DELEGATE_TRACKED = 512;
  const rememberOverride = (sid, main, route) => {
    if (sid === "unknown") {
      ctx.logger.info("meow-memory-next: delegate override skipped (session id unknown) \u2014 restore pairing not recorded (#114)");
      return;
    }
    const prev = delegateRestore.get(sid);
    if (prev === void 0) {
      delegateRestore.set(sid, { main, route });
    } else {
      const complete = (r) => r.provider !== void 0 && r.model !== void 0;
      delegateRestore.set(sid, { main: complete(prev.main) ? prev.main : complete(main) ? main : prev.main, route: prev.route });
    }
    while (delegateRestore.size > MAX_DELEGATE_TRACKED) {
      const oldest = delegateRestore.keys().next().value;
      if (oldest === void 0) break;
      delegateRestore.delete(oldest);
    }
  };
  const restoreMainModelFor = (sid) => {
    const agent = getLiveAgent(sid);
    if (agent === void 0 || typeof agent.model?.select !== "function" || typeof agent.model?.current !== "function") return false;
    try {
      const remembered = delegateRestore.get(sid);
      if (remembered === void 0) return false;
      const cur = mainRouteOf(agent.model.current() ?? {});
      if (cur.provider === remembered.route.provider && cur.model === remembered.route.model) {
        ;
        agent.model.select({
          provider: remembered.main.provider,
          model: remembered.main.model,
          ...remembered.main.reasoningEffort === void 0 ? {} : { reasoningEffort: remembered.main.reasoningEffort }
        });
        delegateRestore.delete(sid);
        ctx.logger.info(`meow-memory-next: restore main model ${remembered.main.provider}/${remembered.main.model} after memory-turn failure (#118)`);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };
  const pendingEffort = /* @__PURE__ */ new Map();
  const ordinaryBatch = /* @__PURE__ */ new Set();
  const finishEffort = (sid) => {
    const saved = pendingEffort.get(sid);
    if (saved === void 0) return;
    const current = saved.agent.model?.current?.();
    if (current !== void 0 && current.provider === saved.main.provider && current.model === saved.main.model && current.reasoningEffort === resolved.delegate.effort) {
      saved.agent.model?.select?.(saved.main);
    }
    pendingEffort.delete(sid);
  };
  const noteEffortEvent = (session, event) => {
    if (pendingEffort.size === 0 && ordinaryBatch.size === 0) return;
    const sid = session?.header?.id ?? session?.id;
    if (typeof sid !== "string") return;
    if (event?.type === "step/start" || event?.type === "turn/end") ordinaryBatch.delete(sid);
    if (event?.type === "turn/end") finishEffort(sid);
  };
  if (resolved.delegate.modelSpec !== void 0) {
    const spec = resolved.delegate.modelSpec;
    const delegateEffort = resolved.delegate.effort;
    const sameRoute = (r) => r.model !== void 0 && (spec.provider ?? r.provider) === r.provider && (spec.model ?? r.model) === r.model;
    const effortOnly = (r) => delegateEffort !== void 0 && delegateEffort !== "inherit" && r !== void 0 && sameRoute(r);
    ctx.on("agent/inbox/claimed", (payload) => {
      const agent = payload?.agent;
      if (agent === void 0 || typeof agent.model?.select !== "function" || typeof agent.model?.current !== "function") return;
      if (agent.session?.header?.origin === "subagent") return;
      const sid = sessionIdOfAgent(agent);
      if (sid === "unknown") return;
      const content = Array.isArray(payload.message?.content) ? payload.message.content : [];
      const memory = content.some((b) => b.type === "text" && typeof b.text === "string" && isMeowTaskMessage(payload.message?.source, b.text, [DREAM_MARKER, REFLECT_MARKER]));
      if (!memory) {
        ordinaryBatch.add(sid);
        finishEffort(sid);
        return;
      }
      if (ordinaryBatch.has(sid) || pendingEffort.has(sid) || delegateRestore.has(sid)) return;
      const main = mainRouteOf(agent.model.current() ?? {});
      if (!effortOnly(main)) return;
      pendingEffort.set(sid, { agent, main });
      if (main.reasoningEffort !== delegateEffort) agent.model.select({ ...main, reasoningEffort: delegateEffort });
      ctx.logger.info(`meow-memory-next: memory turn \u2192 effort override ${String(delegateEffort)} on ${main.provider}/${main.model} (#142)`);
    });
    ctx.on("agent/status", (payload) => {
      if (payload?.status !== "idle") return;
      const agent = payload.agent;
      if (agent === void 0) return;
      const sid = sessionIdOfAgent(agent);
      ordinaryBatch.delete(sid);
      finishEffort(sid);
    });
    setMemoryTurnEnqueuedHook((agent) => {
      if (typeof agent.model?.select !== "function") return;
      const sid = sessionIdOfAgent(agent);
      const cur = mainRouteOf(agent.model.current() ?? {});
      if (pendingEffort.has(sid) || effortOnly(cur) && !delegateRestore.has(sid)) return;
      const route = { provider: spec.provider ?? cur.provider, model: spec.model ?? cur.model };
      rememberOverride(sid, cur, route);
      agent.model.select(
        delegateEffort === "inherit" && cur.reasoningEffort !== void 0 ? { provider: route.provider, model: route.model, reasoningEffort: String(cur.reasoningEffort) } : delegateEffort !== void 0 && delegateEffort !== "inherit" ? { provider: route.provider, model: route.model, reasoningEffort: delegateEffort } : { provider: route.provider, model: route.model }
      );
      ctx.logger.info(`meow-memory-next: memory task turn \u2192 model override at turn entry ${route.provider}/${route.model}`);
    });
    ctx.on("agent/pre-step", async (payload, next) => {
      const agent = payload?.agent;
      if (agent === void 0 || typeof agent.model?.select !== "function") return next();
      if (agent.session?.header?.origin === "subagent") return next();
      const sel = payload.modelSelection;
      const sid = sessionIdOfAgent(agent);
      if (pendingEffort.has(sid) || effortOnly(sel) && !delegateRestore.has(sid)) return next();
      const events = sessionEventsOf(agent.session);
      if (isMemoryTaskTurn(events)) {
        const route = { provider: spec.provider ?? sel?.provider, model: spec.model ?? sel?.model };
        rememberOverride(sid, mainRouteOf(sel ?? {}), route);
        ctx.logger.info(`meow-memory-next: memory task turn \u2192 model override ${route.provider}/${route.model}${delegateEffort === void 0 ? " (effort stripped)" : ` (effort ${delegateEffort})`}`);
        agent.model.select(
          delegateEffort === "inherit" && sel?.reasoningEffort !== void 0 ? { provider: route.provider, model: route.model, reasoningEffort: String(sel.reasoningEffort) } : delegateEffort !== void 0 && delegateEffort !== "inherit" ? { provider: route.provider, model: route.model, reasoningEffort: delegateEffort } : { provider: route.provider, model: route.model }
        );
        return next();
      }
      const remembered = delegateRestore.get(sid);
      if (remembered === void 0) return next();
      delegateRestore.delete(sid);
      if (userSelectedAfterOverride(events, remembered.route)) return next();
      if (sel?.provider !== remembered.route.provider || sel?.model !== remembered.route.model) return next();
      ctx.logger.info(`meow-memory-next: restore main model ${remembered.main.provider}/${remembered.main.model} after memory task turn`);
      agent.model.select({
        provider: remembered.main.provider,
        model: remembered.main.model,
        ...remembered.main.reasoningEffort === void 0 ? {} : { reasoningEffort: remembered.main.reasoningEffort }
      });
      return next();
    });
    ctx.on("agent/request", async (payload, next) => {
      const config3 = await next();
      const agent = payload?.agent;
      if (agent === void 0 || typeof agent.model?.select === "function") return config3;
      if (agent.session?.header?.origin === "subagent") return config3;
      const sid = sessionIdOfAgent(agent);
      const events = sessionEventsOf(agent.session);
      if (isMemoryTaskTurn(events)) {
        const route = { provider: spec.provider ?? config3.provider, model: spec.model ?? config3.model };
        rememberOverride(sid, mainRouteOf(config3), route);
        ctx.logger.info(`meow-memory-next: memory task turn \u2192 model override ${spec.provider ?? "(inherit)"}/${spec.model ?? ""}${resolved.delegate.effort === void 0 ? " (effort stripped)" : ` (effort ${resolved.delegate.effort})`}`);
        const { reasoningEffort: _mainEffort, ...rest2 } = config3;
        return {
          ...rest2,
          ...spec.provider !== void 0 ? { provider: spec.provider } : {},
          ...spec.model !== void 0 ? { model: spec.model } : {},
          ...resolved.delegate.effort !== void 0 && resolved.delegate.effort !== "inherit" ? { reasoningEffort: resolved.delegate.effort } : resolved.delegate.effort === "inherit" && _mainEffort !== void 0 ? { reasoningEffort: String(_mainEffort) } : {}
        };
      }
      const remembered = delegateRestore.get(sid);
      if (remembered === void 0) return config3;
      delegateRestore.delete(sid);
      if (userSelectedAfterOverride(events, remembered.route)) return config3;
      if (config3.provider !== remembered.route.provider || config3.model !== remembered.route.model) return config3;
      ctx.logger.info(`meow-memory-next: restore main model ${remembered.main.provider}/${remembered.main.model} after memory task turn`);
      const { reasoningEffort: _inherited, ...rest } = config3;
      return { ...rest, provider: remembered.main.provider, model: remembered.main.model, ...remembered.main.reasoningEffort === void 0 ? {} : { reasoningEffort: remembered.main.reasoningEffort } };
    });
    ctx.logger.info(`meow-memory-next: model override armed for reflect/dream turns (${spec.provider ?? "(inherit)"}/${spec.model ?? ""}, effort ${resolved.delegate.effort ?? "stripped"} \u2014 #98: target model with undeclared reasoning efforts fails UNSUPPORTED_REASONING_EFFORT unless stripped; set delegate.effort to override)`);
  }
  const dreamSweepBlocked = (ws) => workspaceDisabled(ws) || isUntrustedMemoryWorkspace(ws);
  const stopDream = scheduleDream(ctx, resolved.dream, resolved.projectDir, windowIndex, signalDreamState, dreamSweepBlocked, () => readLiveConfig().evolve);
  ctx.logger.info(
    `meow-memory-next: dream scheduled (idle ${resolved.dream.idleMinutes}m, suppress ${resolved.dream.suppressWindows.map((w) => `${w.start}-${w.end}`).join(" ")} lead ${resolved.dream.suppressLeadMinutes}m, every ${resolved.dream.checkMinutes}m, tz ${resolved.dream.timeZone}, rules review ${resolved.dream.rulesReviewDays}d)`
  );
  const dbSweepTimer = setInterval(() => {
    try {
      const closed = sweepIdleDbs(void 0, DREAM_LEASE_MS);
      if (closed > 0) ctx.logger.info(`meow-memory-next: \u5173\u95ED ${closed} \u4E2A\u7A7A\u95F2\u8BB0\u5FC6\u5E93\u53E5\u67C4\uFF08#139\uFF0C\u7A7A\u95F2 ${Math.round(DB_IDLE_TTL_MS / 6e4)} \u5206\u949F\uFF09`);
    } catch (error) {
      try {
        ctx.logger.warn(`meow-memory-next: \u7A7A\u95F2\u5E93\u56DE\u6536\u5931\u8D25\uFF08\u5FFD\u7565\uFF09: ${error instanceof Error ? error.message : String(error)}`);
      } catch {
      }
    }
  }, 5 * 6e4);
  if (typeof dbSweepTimer === "object" && dbSweepTimer !== null && typeof dbSweepTimer.unref === "function") dbSweepTimer.unref();
  ctx.effect(() => () => clearInterval(dbSweepTimer));
  const routeDisposers = [];
  let routeTimer = 0;
  const tryRegisterDreamRoutes = (attempt) => {
    const ws = ctx.get?.("webServer");
    if (ws !== void 0 && typeof ws.register === "function") {
      const gated = (handler) => authGateLazy(ctx, handler, {
        onDegraded: () => {
          ctx.logger.warn("meow-memory-next: connection \u670D\u52A1\u4E0D\u53EF\u7528\uFF0C/meow-memory-next/* \u8DEF\u7531\u964D\u7EA7\u4E3A\u73AF\u56DE fence\uFF08#78\uFF1A\u65E0 cookie \u8BA4\u8BC1\uFF0C\u8DE8\u7AD9\u8BFB\u5199\u4ECD\u5168\u6321\uFF09");
        }
      });
      const registerOne = (route) => {
        try {
          routeDisposers.push(ctx.effect(() => ws.register(route)));
        } catch (e) {
          ctx.logger.warn(`meow-memory-next: route ${route.path} \u6CE8\u518C\u5931\u8D25: ${e instanceof Error ? e.message : String(e)}`);
        }
      };
      registerOne({
        kind: "exact",
        path: "/meow-memory-next/dreamed-sessions",
        handler: gated((_req, res) => {
          void (async () => {
            try {
              const sessionPersistence = ctx.get?.("sessionPersistence");
              const sessions = typeof sessionPersistence?.list === "function" ? await sessionPersistence.list() : [];
              const states = collectDreamStates(sessions, resolved.projectDir);
              writeJson(res, 200, { sessionIds: states.dreamed, dreamingIds: states.dreaming });
            } catch (e) {
              writeJson(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
            }
          })();
        })
      });
      registerOne({
        kind: "exact",
        path: "/meow-memory-next/dream-events",
        handler: gated((req, res) => broadcast.handle(req, res))
      });
      registerOne({
        kind: "exact",
        path: "/meow-memory-next/skip-dreams",
        handler: gated((req, res) => {
          void (async () => {
            try {
              if (req.method === "POST") {
                const body = await readJsonBody(req);
                const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
                if (sessionId.length === 0) return writeJson(res, 400, { ok: false, error: "sessionId required" });
                let field = "dream";
                let value = body.skip === true;
                if (body.field !== void 0) {
                  if (body.field !== "dream" && body.field !== "inject" && body.field !== "write") {
                    return writeJson(res, 400, { ok: false, error: "field must be dream|inject|write" });
                  }
                  field = body.field;
                  value = body.value === true;
                }
                const ws2 = await resolveWorkspaceForSession(ctx, sessionId);
                if (ws2 === null) return writeJson(res, 404, { ok: false, error: "unknown session (no workspace)" });
                getDb(ws2, resolved.projectDir).setMemoryScopeField(sessionId, field, value);
                if (field === "dream") broadcast.broadcast(sessionId, value ? "skip" : "unskip");
                broadcast.broadcastScope(sessionId, field, value);
                ctx.logger.info(`meow-memory-next: memory scope ${field}=${value ? "on" : "off"} for ${shortSessionId(sessionId)}`);
                return writeJson(res, 200, { ok: true, field, value });
              }
              const workspaces = /* @__PURE__ */ new Set();
              for (const [, w] of windowIndex) {
                if (typeof w === "string" && w.length > 0) workspaces.add(w);
              }
              const ids = /* @__PURE__ */ new Set();
              const scopes = [];
              for (const sc of collectMemoryScopes(workspaces, resolved.projectDir)) {
                scopes.push({ sessionId: sc.session_id, dream: sc.dream, inject: sc.inject, write: sc.write });
                if (sc.dream) ids.add(sc.session_id);
              }
              writeJson(res, 200, { sessionIds: [...ids], scopes });
            } catch (e) {
              writeJson(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
            }
          })();
        })
      });
      registerOne({
        kind: "exact",
        path: "/meow-memory-next/trust-status",
        handler: gated((req, res) => {
          void (async () => {
            try {
              const isDirectory = (p) => {
                try {
                  return existsSync9(p) && statSync3(p).isDirectory();
                } catch {
                  return false;
                }
              };
              if (req.method === "POST") {
                if (!trustGateEnabled()) return writeJson(res, 409, { ok: false, error: "trust gate not enabled" });
                const body = await readJsonBody(req);
                const target2 = typeof body.path === "string" ? body.path.trim() : "";
                if (target2.length === 0) return writeJson(res, 400, { ok: false, error: "path required" });
                if (!isDirectory(target2)) return writeJson(res, 400, { ok: false, error: "path is not an existing directory" });
                if (!trustWorkspace(target2, "meow-trust")) {
                  return writeJson(res, 500, { ok: false, error: "write trust registry failed" });
                }
                ctx.logger.info(`meow-memory-next: workspace memory library trusted via workspace menu: ${target2}`);
                return writeJson(res, 200, { ok: true, trusted: true });
              }
              let target = "";
              const rawUrl = req.url;
              try {
                target = new URL(typeof rawUrl === "string" ? rawUrl : "", "http://localhost").searchParams.get("path") ?? "";
              } catch {
                target = "";
              }
              const valid = target.length > 0 && isDirectory(target);
              return writeJson(res, 200, {
                enabled: trustGateEnabled(),
                trusted: valid ? isTrustedWorkspace(target) : false
              });
            } catch (e) {
              writeJson(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
            }
          })();
        })
      });
      ctx.logger.info("meow-memory-next: dreamed-sessions snapshot + dream-events SSE + skip-dreams routes registered (behind auth gate)");
      return;
    }
    if (attempt < 20) {
      routeTimer = setTimeout(() => tryRegisterDreamRoutes(attempt + 1), 1e3);
    } else {
      ctx.logger.warn("meow-memory-next: webServer \u670D\u52A1 20s \u5185\u672A\u5C31\u7EEA\uFF0C\u4F1A\u8BDD\u5217\u8868 dream \u56FE\u6807\u6570\u636E\u8DEF\u7531\u672A\u6CE8\u518C");
    }
  };
  tryRegisterDreamRoutes(0);
  const commandDisposers = [];
  let commandTimer = 0;
  const tryRegisterDreamCommand = (attempt) => {
    const commands = ctx.get?.("commands");
    if (commands !== void 0 && typeof commands.register === "function") {
      try {
        const register = commands.register.bind(commands);
        commandDisposers.push(ctx.effect(() => register(dreamCommandDefinition(ctx, resolved.projectDir, signalDreamState, () => resolved.dream.rulesReviewDays, workspaceDisabled, isUntrustedMemoryWorkspace, () => readLiveConfig().evolve))));
        ctx.logger.info("meow-memory-next: /dream user command registered");
      } catch (e) {
        ctx.logger.warn(`meow-memory-next: /dream \u547D\u4EE4\u6CE8\u518C\u5931\u8D25: ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    if (attempt < 20) {
      commandTimer = setTimeout(() => tryRegisterDreamCommand(attempt + 1), 1e3);
    } else {
      ctx.logger.warn("meow-memory-next: commands \u670D\u52A1 20s \u5185\u672A\u5C31\u7EEA\uFF0C/dream \u7528\u6237\u547D\u4EE4\u672A\u6CE8\u518C\uFF08memory_dream \u5DE5\u5177\u4E0D\u53D7\u5F71\u54CD\uFF09");
    }
  };
  tryRegisterDreamCommand(0);
  const drainLifecycleDisposers = () => {
    for (const dispose of toolDisposers) {
      try {
        dispose();
      } catch {
      }
    }
    for (const dispose of routeDisposers) {
      try {
        dispose();
      } catch {
      }
    }
    for (const dispose of commandDisposers) {
      try {
        dispose();
      } catch {
      }
    }
  };
  ctx.effect(() => drainLifecycleDisposers);
  ctx.on("dispose", () => {
    drainLifecycleDisposers();
    clearTimeout(routeTimer);
    clearTimeout(commandTimer);
    stopDream();
    disposeDreamHeartbeats();
    pluginTurnSteps.clear();
    pluginTurnCapAbort.clear();
    pluginEnvAbort.clear();
    broadcast.dispose();
    invalidateDreamSnapshot();
    invalidateScopeSnapshot();
    try {
      closeAllDbs();
    } catch {
    }
  });
}
function writeJson(res, status, body) {
  try {
    const r = res;
    r.writeHead?.(status, { "content-type": "application/json" });
    r.end?.(JSON.stringify(body));
  } catch {
  }
}
function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve3, reject) => {
    const r = req;
    const chunks = [];
    let size = 0;
    r.on?.("data", (chunk) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buf.length;
      if (size > maxBytes) {
        reject(new Error("request body too large"));
        return;
      }
      chunks.push(buf);
    });
    r.on?.("end", () => {
      if (chunks.length === 0) {
        resolve3({});
        return;
      }
      try {
        resolve3(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    r.on?.("error", (e) => reject(e instanceof Error ? e : new Error(String(e))));
  });
}
async function resolveWorkspaceForSession(ctx, sessionId) {
  const direct = windowIndex.get(sessionId);
  if (typeof direct === "string" && direct.length > 0) return direct;
  try {
    const sp = ctx.get?.("sessionPersistence");
    const sessions = typeof sp?.list === "function" ? await sp.list() : [];
    const hit = sessions.map(headerOf).find((h) => h.id === sessionId);
    if (hit && typeof hit.cwd === "string" && hit.cwd.length > 0) {
      windowIndex.set(sessionId, hit.cwd);
      persistWindowIndex();
      return hit.cwd;
    }
  } catch {
  }
  return null;
}
var windowIndex = /* @__PURE__ */ new Map();
function loadWindowIndex(dir = ".meow-memory-next", indexFile = join10(activeHomeDir(), "window-index.json")) {
  const workspaces = /* @__PURE__ */ new Set();
  try {
    const merged = JSON.parse(readFileSync8(indexFile, "utf8"));
    for (const [sid, ws] of Object.entries(merged)) {
      if (typeof ws === "string" && ws.length > 0) {
        windowIndex.set(sid, ws);
        workspaces.add(ws);
      }
    }
  } catch {
  }
  for (const ws of workspaces) {
    if (!existsSync9(ws) || !existsSync9(memoryDbPath(ws, dir))) continue;
    try {
      withTempDb(ws, dir, (db) => {
        for (const w of db.listWindows()) {
          if (typeof w.workspace === "string" && w.workspace.length > 0) windowIndex.set(w.session_id, w.workspace);
        }
      });
    } catch {
    }
  }
}
function persistWindowIndex() {
  const indexFile = join10(activeHomeDir(), "window-index.json");
  try {
    mkdirSync6(dirname6(indexFile), { recursive: true });
    let merged = {};
    try {
      merged = JSON.parse(readFileSync8(indexFile, "utf8"));
    } catch {
    }
    for (const [sid, ws] of windowIndex) merged[sid] = ws;
    writeFileSync5(indexFile, JSON.stringify(merged), "utf8");
  } catch {
  }
}
export {
  ACCESS_WEIGHT,
  CONFIG_DEFAULTS,
  config as Config,
  DB_IDLE_TTL_MS,
  DEFAULT_HOME_DIR,
  DEFAULT_LANG,
  DREAM_DELEGATE_MARKER,
  DREAM_LEASE_MS,
  DREAM_MARKER,
  DreamStateBroadcast,
  GLOBAL_PROJECT_CANON,
  GLOBAL_PROJECT_CANON_EN,
  LEVELS,
  MAX_REINJECT_PROJECTS,
  MAX_REINJECT_WRITTEN,
  MemoryDb,
  PLUGIN_SOURCE,
  PROJECT_SUBCATEGORIES,
  REFLECT_DEFER_MAX_MS,
  REFLECT_DELEGATE_MARKER,
  REFLECT_DONE_DELEGATE_MARKER,
  REFLECT_MARKER,
  SETTINGS_NS,
  SLOTS,
  USER_MESSAGE_SOURCE_KINDS,
  abortDream,
  activeHomeDir,
  advanceDream,
  apply,
  applyLiveConfig,
  authGate,
  authGateLazy,
  backupMemoryDb,
  buildDreamMessage,
  buildHitInjection,
  buildInjection,
  buildProjectSectionText,
  buildReflectMessage,
  buildReinjection,
  clearReinjectPending,
  closeAllDbs,
  collectDreamRounds,
  collectDreamStates,
  collectMemoryScopes,
  connectionAuthOf,
  consecutiveToolSteps,
  decayWeight,
  disableWorkspaceTrust,
  dreamCommandDefinition,
  dreamSweepOnce,
  dreamSweepTick,
  dshHomeDir,
  enableWorkspaceTrust,
  factoryDefaultOf,
  fillTemplate,
  findSimilar,
  getCurrentProject,
  getDb,
  getMemoryGuide,
  getPromptLang,
  globalProjectMarker,
  handleMemoryTurnFailure,
  hasExternalNoticeShown,
  headerOf,
  homeDirPresets,
  hourInTimeZone,
  inject,
  invalidateDreamSnapshot,
  invalidateScopeSnapshot,
  isDreamSuppressed,
  isGlobalProject,
  isGlobalScope,
  isMemoryTaskTurn,
  isMeowTaskMessage,
  isReinjectPending,
  isReviewOverflowResult,
  isSubagentAgent,
  isTrustedWorkspace,
  isUntrustedMemoryWorkspace,
  isUserFacingEvent,
  isUserFacingMessage,
  isUserSourceKind,
  keyedValue,
  liveConfigReader,
  loadWindowIndex,
  markAccessed,
  markExternalNoticeShown,
  markInjected,
  markProjectQueried,
  markReinjectPending,
  markSearched,
  markWritten,
  memoryDbPath,
  mergeConfigLayer,
  migrateLegacy,
  minutesInTimeZone,
  name,
  newId,
  normalizeWorkspacePath,
  noteActivity,
  openDbCount,
  parseModelSpec,
  pluginRootDir,
  projectCovers,
  projectLabel,
  projectList,
  readInjected,
  readProjectQueried,
  readSeen,
  readWritten,
  recencyWeight,
  recoverInterruptedDream,
  reflectDeferExpired,
  registerCreatedWorkspace,
  registerMemoryTools,
  relativeTime,
  releaseSeen,
  resolveHomeDir,
  resolveSlotText,
  resumeAndDream,
  scanTurn,
  sealDreamForHostRejection,
  search,
  seedTrustedWorkspaces,
  sendMemoryTurn,
  sessionEventsOf,
  sessionsFile,
  setActiveHomeDir,
  setCurrentProject,
  setMemoryToolGate,
  setMemoryTurnEnqueuedHookForTest,
  setPromptLang,
  startWindowDream,
  stemEn,
  sweepHomeLogs,
  sweepIdleDbs,
  switchHomeDir,
  tokenize,
  topicDrift,
  trustGateEnabled,
  trustWorkspace,
  validateConfigUserLayer,
  windowNeedsDream,
  withTempDb,
  workspaceDisabledMatch
};
//# sourceMappingURL=index.js.map
