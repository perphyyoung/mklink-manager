import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { sourcesEquivalent } from "../src/lib/transfer";
import type { LinkKind, LinkRecord, LinkType } from "../src/lib/types";

export interface NewLinkInput {
  sourcePath: string;
  targetPath: string;
  type: LinkType;
  linkKind: LinkKind;
  createTime: string;
}

export interface UpdateLinkInput {
  sourcePath: string;
  targetPath: string;
  type: LinkType;
  linkKind: LinkKind;
}

export interface MergeResult {
  added: number;
  updated: number;
  unchanged: number;
  conflicts: number;
  conflictDetails: string[];
}

export interface DbStore {
  listLinks(): LinkRecord[];
  getLink(id: number): LinkRecord | null;
  getLinkByTarget(targetPath: string): LinkRecord | null;
  insertLink(input: NewLinkInput): LinkRecord;
  updateLink(id: number, input: UpdateLinkInput): LinkRecord;
  deleteLink(id: number): boolean;
  mergeLinks(records: NewLinkInput[]): MergeResult;
  close(): void;
}

export interface OpenDatabaseResult {
  store: DbStore;
  startupWarning?: string;
}

const SCHEMA_VERSION = 1;

interface LinkRow {
  id: number;
  source_path: string;
  target_path: string;
  type: LinkType;
  link_kind: LinkKind;
  created_at: string;
}

function mapRow(row: LinkRow): LinkRecord {
  return {
    id: Number(row.id),
    sourcePath: row.source_path,
    targetPath: row.target_path,
    type: row.type,
    linkKind: row.link_kind,
    createTime: row.created_at,
  };
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_path TEXT NOT NULL DEFAULT '',
      target_path TEXT NOT NULL COLLATE NOCASE UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('Directory', 'File')),
      link_kind TEXT NOT NULL CHECK (link_kind IN ('Junction', 'SymbolicLink')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_links_source ON links(source_path);
    CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_path);
  `);

  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
    | { value: string }
    | undefined;
  if (!row) {
    db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(
      String(SCHEMA_VERSION),
    );
    return;
  }
  const current = Number.parseInt(row.value, 10);
  if (!Number.isFinite(current) || current > SCHEMA_VERSION) {
    throw new Error(`数据库版本不受支持：${row.value}`);
  }
  /* 后续迁移按版本递增；当前仅 v1 */
}

function createStore(dbPath: string): DbStore {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA foreign_keys = ON");
    ensureSchema(db);
  } catch (error) {
    try {
      db.close();
    } catch {
      /* 忽略关闭异常 */
    }
    throw error;
  }

  const listStmt = db.prepare(
    "SELECT id, source_path, target_path, type, link_kind, created_at FROM links ORDER BY id ASC",
  );
  const getStmt = db.prepare(
    "SELECT id, source_path, target_path, type, link_kind, created_at FROM links WHERE id = ?",
  );
  const findTargetStmt = db.prepare(
    "SELECT id, source_path, target_path, type, link_kind, created_at FROM links WHERE target_path = ? LIMIT 1",
  );
  const insertStmt = db.prepare(
    "INSERT INTO links (source_path, target_path, type, link_kind, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  const updateStmt = db.prepare(
    "UPDATE links SET source_path = ?, type = ?, link_kind = ?, created_at = ? WHERE id = ?",
  );
  const updateIdentityStmt = db.prepare(
    "UPDATE links SET source_path = ?, target_path = ?, type = ?, link_kind = ? WHERE id = ?",
  );
  const deleteStmt = db.prepare("DELETE FROM links WHERE id = ?");

  function insertRow(input: NewLinkInput): LinkRecord {
    const result = insertStmt.run(
      input.sourcePath,
      input.targetPath,
      input.type,
      input.linkKind,
      input.createTime,
    );
    return { id: Number(result.lastInsertRowid), ...input };
  }

  return {
    listLinks() {
      return (listStmt.all() as unknown as LinkRow[]).map(mapRow);
    },
    getLink(id) {
      const row = getStmt.get(id) as unknown as LinkRow | undefined;
      return row ? mapRow(row) : null;
    },
    getLinkByTarget(targetPath) {
      const row = findTargetStmt.get(targetPath) as unknown as LinkRow | undefined;
      return row ? mapRow(row) : null;
    },
    insertLink(input) {
      const existing = findTargetStmt.get(input.targetPath);
      if (existing) throw new Error(`该 Target 已有记录：${input.targetPath}`);
      return insertRow(input);
    },
    updateLink(id, input) {
      const existing = getStmt.get(id) as unknown as LinkRow | undefined;
      if (!existing) throw new Error("记录不存在。");
      const conflict = findTargetStmt.get(input.targetPath) as unknown as LinkRow | undefined;
      if (conflict && Number(conflict.id) !== id) {
        throw new Error(`该 Target 已有记录：${input.targetPath}`);
      }
      updateIdentityStmt.run(input.sourcePath, input.targetPath, input.type, input.linkKind, id);
      return {
        id,
        sourcePath: input.sourcePath,
        targetPath: input.targetPath,
        type: input.type,
        linkKind: input.linkKind,
        createTime: existing.created_at,
      };
    },
    deleteLink(id) {
      const result = deleteStmt.run(id);
      return Number(result.changes) > 0;
    },
    mergeLinks(records) {
      db.exec("BEGIN IMMEDIATE");
      try {
        let added = 0;
        let updated = 0;
        let unchanged = 0;
        let conflicts = 0;
        const conflictDetails: string[] = [];
        for (const record of records) {
          const row = findTargetStmt.get(record.targetPath) as unknown as LinkRow | undefined;
          if (!row) {
            insertRow(record);
            added += 1;
            continue;
          }
          const existing = mapRow(row);
          if (existing.sourcePath === "" && record.sourcePath !== "") {
            updateStmt.run(
              record.sourcePath,
              record.type,
              record.linkKind,
              record.createTime,
              existing.id,
            );
            updated += 1;
            continue;
          }
          if (record.sourcePath === "" && existing.sourcePath !== "") {
            unchanged += 1;
            continue;
          }
          if (
            existing.sourcePath !== "" &&
            record.sourcePath !== "" &&
            !sourcesEquivalent(existing.sourcePath, record.sourcePath)
          ) {
            conflicts += 1;
            conflictDetails.push(
              `Target：${record.targetPath}\n现有 Source：${existing.sourcePath}\n导入 Source：${record.sourcePath}`,
            );
            continue;
          }
          if (
            existing.type === record.type &&
            existing.linkKind === record.linkKind &&
            existing.createTime === record.createTime
          ) {
            unchanged += 1;
            continue;
          }
          updateStmt.run(
            existing.sourcePath,
            record.type,
            record.linkKind,
            record.createTime,
            existing.id,
          );
          updated += 1;
        }
        db.exec("COMMIT");
        return { added, updated, unchanged, conflicts, conflictDetails };
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {
          /* 忽略回滚异常 */
        }
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function formatStamp(date: Date): string {
  return `${date.getFullYear()}${padTwo(date.getMonth() + 1)}${padTwo(date.getDate())}-${padTwo(
    date.getHours(),
  )}${padTwo(date.getMinutes())}${padTwo(date.getSeconds())}`;
}

/**
 * 打开数据库；打开 / PRAGMA / 迁移失败时把库文件（含 -wal / -shm）改名为
 * mkl.db.broken-<时间戳>，新建空库并返回 startupWarning。
 */
export function openDatabase(dbPath: string): OpenDatabaseResult {
  mkdirSync(dirname(dbPath), { recursive: true });
  try {
    return { store: createStore(dbPath) };
  } catch (originalError) {
    const backupBase = `${dbPath}.broken-${formatStamp(new Date())}`;
    const failures: string[] = [];
    for (const suffix of ["", "-wal", "-shm"]) {
      const from = `${dbPath}${suffix}`;
      const to = `${backupBase}${suffix}`;
      if (!existsSync(from)) continue;
      try {
        renameSync(from, to);
      } catch (error) {
        failures.push(`${from}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const store = createStore(dbPath);
    const reason = originalError instanceof Error ? originalError.message : String(originalError);
    const lines = [
      "数据库读取失败，已从空列表开始。",
      `原因：${reason}`,
      failures.length > 0 ? `备份未完成：${failures.join("；")}` : `已备份到：${backupBase}`,
    ];
    return { store, startupWarning: lines.join("\n") };
  }
}
