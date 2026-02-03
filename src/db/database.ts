/**
 * SQLite database manager for context caching
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { CREATE_TABLES_SQL, SCHEMA_VERSION } from './schema';
import type {
  FileEntry,
  SemanticSummary,
  DependencyEdge,
  CacheStats,
} from '../types';

export class DatabaseManager {
  private db: Database.Database;
  private dbPath: string;

  constructor(cacheDir: string) {
    this.dbPath = path.join(cacheDir, 'context-cache.db');

    // Ensure cache directory exists
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }

    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.initialize();
  }

  private initialize(): void {
    // Check schema version
    const versionStmt = this.db.prepare(
      "SELECT value FROM cache_meta WHERE key = 'schema_version'"
    );

    try {
      const row = versionStmt.get() as { value: string } | undefined;
      if (!row || parseInt(row.value) < SCHEMA_VERSION) {
        this.createTables();
      }
    } catch {
      // Tables don't exist yet
      this.createTables();
    }
  }

  private createTables(): void {
    this.db.exec(CREATE_TABLES_SQL);

    const now = Date.now();
    const insertMeta = this.db.prepare(
      'INSERT OR REPLACE INTO cache_meta (key, value, updated_at) VALUES (?, ?, ?)'
    );
    insertMeta.run('schema_version', SCHEMA_VERSION.toString(), now);
    insertMeta.run('created_at', now.toString(), now);
  }

  // File operations
  getFile(filePath: string): FileEntry | null {
    const stmt = this.db.prepare('SELECT * FROM files WHERE path = ?');
    const row = stmt.get(filePath) as any;

    if (!row) return null;

    return {
      path: row.path,
      hash: row.hash,
      size: row.size,
      modifiedAt: row.modified_at,
      language: row.language,
      tokenCount: row.token_count,
    };
  }

  getFileById(id: number): FileEntry | null {
    const stmt = this.db.prepare('SELECT * FROM files WHERE id = ?');
    const row = stmt.get(id) as any;

    if (!row) return null;

    return {
      path: row.path,
      hash: row.hash,
      size: row.size,
      modifiedAt: row.modified_at,
      language: row.language,
      tokenCount: row.token_count,
    };
  }

  getFileId(filePath: string): number | null {
    const stmt = this.db.prepare('SELECT id FROM files WHERE path = ?');
    const row = stmt.get(filePath) as { id: number } | undefined;
    return row?.id ?? null;
  }

  upsertFile(entry: FileEntry): number {
    const now = Date.now();
    const stmt = this.db.prepare(`
      INSERT INTO files (path, hash, size, modified_at, language, token_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET
        hash = excluded.hash,
        size = excluded.size,
        modified_at = excluded.modified_at,
        language = excluded.language,
        token_count = excluded.token_count,
        updated_at = excluded.updated_at
    `);

    const result = stmt.run(
      entry.path,
      entry.hash,
      entry.size,
      entry.modifiedAt,
      entry.language,
      entry.tokenCount,
      now,
      now
    );

    return result.lastInsertRowid as number;
  }

  deleteFile(filePath: string): void {
    const stmt = this.db.prepare('DELETE FROM files WHERE path = ?');
    stmt.run(filePath);
  }

  getAllFiles(): FileEntry[] {
    const stmt = this.db.prepare('SELECT * FROM files ORDER BY path');
    const rows = stmt.all() as any[];

    return rows.map(row => ({
      path: row.path,
      hash: row.hash,
      size: row.size,
      modifiedAt: row.modified_at,
      language: row.language,
      tokenCount: row.token_count,
    }));
  }

  getFilesByLanguage(language: string): FileEntry[] {
    const stmt = this.db.prepare('SELECT * FROM files WHERE language = ? ORDER BY path');
    const rows = stmt.all(language) as any[];

    return rows.map(row => ({
      path: row.path,
      hash: row.hash,
      size: row.size,
      modifiedAt: row.modified_at,
      language: row.language,
      tokenCount: row.token_count,
    }));
  }

  // Semantic summary operations
  getSummary(filePath: string): SemanticSummary | null {
    const fileId = this.getFileId(filePath);
    if (!fileId) return null;

    const stmt = this.db.prepare(
      'SELECT * FROM semantic_summaries WHERE file_id = ? ORDER BY created_at DESC LIMIT 1'
    );
    const row = stmt.get(fileId) as any;

    if (!row) return null;

    return JSON.parse(row.summary_json);
  }

  upsertSummary(filePath: string, summary: SemanticSummary): void {
    const fileId = this.getFileId(filePath);
    if (!fileId) {
      throw new Error(`File not found in database: ${filePath}`);
    }

    // Delete old summaries
    const deleteStmt = this.db.prepare('DELETE FROM semantic_summaries WHERE file_id = ?');
    deleteStmt.run(fileId);

    // Insert new summary
    const insertStmt = this.db.prepare(`
      INSERT INTO semantic_summaries (file_id, summary_json, token_count, created_at)
      VALUES (?, ?, ?, ?)
    `);
    insertStmt.run(fileId, JSON.stringify(summary), summary.tokenCount, Date.now());
  }

  deleteSummary(filePath: string): void {
    const fileId = this.getFileId(filePath);
    if (!fileId) return;

    const stmt = this.db.prepare('DELETE FROM semantic_summaries WHERE file_id = ?');
    stmt.run(fileId);
  }

  // Dependency operations
  getDependencies(filePath: string): string[] {
    const stmt = this.db.prepare('SELECT to_file FROM dependencies WHERE from_file = ?');
    const rows = stmt.all(filePath) as { to_file: string }[];
    return rows.map(r => r.to_file);
  }

  getDependents(filePath: string): string[] {
    const stmt = this.db.prepare('SELECT from_file FROM dependencies WHERE to_file = ?');
    const rows = stmt.all(filePath) as { from_file: string }[];
    return rows.map(r => r.from_file);
  }

  setDependencies(filePath: string, dependencies: DependencyEdge[]): void {
    const deleteStmt = this.db.prepare('DELETE FROM dependencies WHERE from_file = ?');
    const insertStmt = this.db.prepare(`
      INSERT OR REPLACE INTO dependencies (from_file, to_file, type, created_at)
      VALUES (?, ?, ?, ?)
    `);

    const now = Date.now();

    this.db.transaction(() => {
      deleteStmt.run(filePath);
      for (const dep of dependencies) {
        insertStmt.run(dep.from, dep.to, dep.type, now);
      }
    })();
  }

  getAllDependencies(): DependencyEdge[] {
    const stmt = this.db.prepare('SELECT * FROM dependencies');
    const rows = stmt.all() as any[];

    return rows.map(row => ({
      from: row.from_file,
      to: row.to_file,
      type: row.type as 'static' | 'dynamic',
    }));
  }

  // Cache metadata operations
  getMeta(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM cache_meta WHERE key = ?');
    const row = stmt.get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO cache_meta (key, value, updated_at) VALUES (?, ?, ?)'
    );
    stmt.run(key, value, Date.now());
  }

  // Statistics
  getStats(): CacheStats {
    const filesStmt = this.db.prepare('SELECT COUNT(*) as count, SUM(token_count) as tokens FROM files');
    const filesRow = filesStmt.get() as { count: number; tokens: number };

    const summariesStmt = this.db.prepare(`
      SELECT COUNT(*) as count, SUM(token_count) as tokens
      FROM semantic_summaries
    `);
    const summariesRow = summariesStmt.get() as { count: number; tokens: number };

    const lastUpdated = parseInt(this.getMeta('last_scan') ?? '0');

    const totalTokens = filesRow.tokens ?? 0;
    const summarizedTokens = summariesRow.tokens ?? 0;
    const savingsPercent = totalTokens > 0
      ? Math.round((1 - summarizedTokens / totalTokens) * 100)
      : 0;

    return {
      totalFiles: filesRow.count,
      cachedFiles: summariesRow.count,
      totalTokens,
      summarizedTokens,
      savingsPercent,
      lastUpdated,
    };
  }

  // Maintenance
  vacuum(): void {
    this.db.exec('VACUUM');
  }

  clear(): void {
    this.db.exec('DELETE FROM semantic_summaries');
    this.db.exec('DELETE FROM dependencies');
    this.db.exec('DELETE FROM files');
    this.setMeta('last_scan', '0');
  }

  close(): void {
    this.db.close();
  }

  // Transaction support
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }
}
