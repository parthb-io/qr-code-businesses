/**
 * Database schema definitions for SQLite
 */

export const SCHEMA_VERSION = 1;

export const CREATE_TABLES_SQL = `
-- Files table: tracks all indexed files
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT UNIQUE NOT NULL,
  hash TEXT NOT NULL,
  size INTEGER NOT NULL,
  modified_at INTEGER NOT NULL,
  language TEXT NOT NULL,
  token_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Semantic summaries table
CREATE TABLE IF NOT EXISTS semantic_summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL,
  summary_json TEXT NOT NULL,
  token_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
);

-- Dependencies table: tracks import relationships
CREATE TABLE IF NOT EXISTS dependencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_file TEXT NOT NULL,
  to_file TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'static',
  created_at INTEGER NOT NULL,
  UNIQUE(from_file, to_file)
);

-- Cache metadata table
CREATE TABLE IF NOT EXISTS cache_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_files_path ON files(path);
CREATE INDEX IF NOT EXISTS idx_files_hash ON files(hash);
CREATE INDEX IF NOT EXISTS idx_files_language ON files(language);
CREATE INDEX IF NOT EXISTS idx_deps_from ON dependencies(from_file);
CREATE INDEX IF NOT EXISTS idx_deps_to ON dependencies(to_file);
CREATE INDEX IF NOT EXISTS idx_semantic_file ON semantic_summaries(file_id);
`;

export const DROP_TABLES_SQL = `
DROP TABLE IF EXISTS semantic_summaries;
DROP TABLE IF EXISTS dependencies;
DROP TABLE IF EXISTS cache_meta;
DROP TABLE IF EXISTS files;
`;
