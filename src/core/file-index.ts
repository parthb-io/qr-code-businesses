/**
 * File Hash Index - tracks files using content hashes for change detection
 */

import * as fs from 'fs';
import * as path from 'path';
import { glob } from 'glob';
import type { FileEntry, FileChange, ProjectConfig } from '../types';
import { DatabaseManager } from '../db';
import { detectLanguage } from '../utils/language';
import { estimateTokens } from '../utils/tokens';

// Dynamic import for xxhash-wasm (ESM module)
let xxhash: { h64ToString: (input: string) => string } | null = null;

async function getHasher(): Promise<{ h64ToString: (input: string) => string }> {
  if (!xxhash) {
    const module = await import('xxhash-wasm');
    xxhash = await module.default();
  }
  return xxhash;
}

// Fallback hash using built-in crypto
import { createHash } from 'crypto';

function fallbackHash(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

export class FileIndex {
  private db: DatabaseManager;
  private config: ProjectConfig;
  private hasher: { h64ToString: (input: string) => string } | null = null;

  constructor(db: DatabaseManager, config: ProjectConfig) {
    this.db = db;
    this.config = config;
  }

  async initialize(): Promise<void> {
    try {
      this.hasher = await getHasher();
    } catch (error) {
      console.warn('xxhash-wasm not available, using fallback hash');
      this.hasher = null;
    }
  }

  private computeHash(content: string): string {
    if (this.hasher) {
      return this.hasher.h64ToString(content);
    }
    return fallbackHash(content);
  }

  /**
   * Scan the project directory and detect changes
   */
  async scan(): Promise<FileChange[]> {
    const changes: FileChange[] = [];
    const currentFiles = new Set<string>();

    // Get all files matching include patterns
    const files = await this.getProjectFiles();

    for (const filePath of files) {
      currentFiles.add(filePath);

      try {
        const stats = fs.statSync(filePath);
        if (stats.size > this.config.maxFileSize) {
          continue; // Skip files that are too large
        }

        const content = fs.readFileSync(filePath, 'utf-8');
        const hash = this.computeHash(content);
        const language = detectLanguage(filePath);
        const tokenCount = estimateTokens(content, language);

        const existingEntry = this.db.getFile(filePath);

        if (!existingEntry) {
          // New file
          changes.push({
            path: filePath,
            type: 'added',
            newHash: hash,
          });

          this.db.upsertFile({
            path: filePath,
            hash,
            size: stats.size,
            modifiedAt: stats.mtimeMs,
            language,
            tokenCount,
          });
        } else if (existingEntry.hash !== hash) {
          // Modified file
          changes.push({
            path: filePath,
            type: 'modified',
            oldHash: existingEntry.hash,
            newHash: hash,
          });

          this.db.upsertFile({
            path: filePath,
            hash,
            size: stats.size,
            modifiedAt: stats.mtimeMs,
            language,
            tokenCount,
          });
        }
      } catch (error) {
        // File read error, skip
        console.warn(`Error processing file ${filePath}:`, error);
      }
    }

    // Check for deleted files
    const allIndexedFiles = this.db.getAllFiles();
    for (const entry of allIndexedFiles) {
      if (!currentFiles.has(entry.path)) {
        changes.push({
          path: entry.path,
          type: 'deleted',
          oldHash: entry.hash,
        });
        this.db.deleteFile(entry.path);
      }
    }

    // Update last scan timestamp
    this.db.setMeta('last_scan', Date.now().toString());

    return changes;
  }

  /**
   * Get all project files matching the configuration
   */
  private async getProjectFiles(): Promise<string[]> {
    const files: string[] = [];

    for (const pattern of this.config.includePatterns) {
      const matches = await glob(pattern, {
        cwd: this.config.rootDir,
        absolute: true,
        nodir: true,
        ignore: this.config.excludePatterns,
      });
      files.push(...matches);
    }

    // Deduplicate
    return [...new Set(files)];
  }

  /**
   * Get files that have changed since last scan
   */
  getChangedFiles(): FileChange[] {
    const changes: FileChange[] = [];
    const allFiles = this.db.getAllFiles();

    for (const entry of allFiles) {
      try {
        if (!fs.existsSync(entry.path)) {
          changes.push({
            path: entry.path,
            type: 'deleted',
            oldHash: entry.hash,
          });
          continue;
        }

        const content = fs.readFileSync(entry.path, 'utf-8');
        const hash = this.computeHash(content);

        if (hash !== entry.hash) {
          changes.push({
            path: entry.path,
            type: 'modified',
            oldHash: entry.hash,
            newHash: hash,
          });
        }
      } catch {
        // Skip on error
      }
    }

    return changes;
  }

  /**
   * Get a specific file entry
   */
  getFile(filePath: string): FileEntry | null {
    return this.db.getFile(filePath);
  }

  /**
   * Get all indexed files
   */
  getAllFiles(): FileEntry[] {
    return this.db.getAllFiles();
  }

  /**
   * Get files by language
   */
  getFilesByLanguage(language: string): FileEntry[] {
    return this.db.getFilesByLanguage(language);
  }

  /**
   * Check if a file needs to be re-indexed
   */
  async needsReindex(filePath: string): Promise<boolean> {
    const entry = this.db.getFile(filePath);
    if (!entry) return true;

    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const hash = this.computeHash(content);
      return hash !== entry.hash;
    } catch {
      return true;
    }
  }

  /**
   * Read file content
   */
  readFile(filePath: string): string | null {
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch {
      return null;
    }
  }

  /**
   * Get total token count for all indexed files
   */
  getTotalTokens(): number {
    const files = this.db.getAllFiles();
    return files.reduce((sum, f) => sum + f.tokenCount, 0);
  }
}
