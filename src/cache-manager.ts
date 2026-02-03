/**
 * Cache Manager - main entry point for the context caching system
 */

import * as path from 'path';
import * as fs from 'fs';
import type {
  ProjectConfig,
  CacheStats,
  FileChange,
  ContextOptions,
  ContextResult,
} from './types';
import { DatabaseManager } from './db';
import { FileIndex, SemanticAnalyzer, DependencyTracker, ContextBuilder } from './core';

const DEFAULT_CONFIG: Partial<ProjectConfig> = {
  includePatterns: [
    '**/*.ts',
    '**/*.tsx',
    '**/*.js',
    '**/*.jsx',
    '**/*.py',
    '**/*.go',
    '**/*.rs',
    '**/*.java',
  ],
  excludePatterns: [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/.git/**',
    '**/coverage/**',
    '**/*.min.js',
    '**/*.bundle.js',
    '**/vendor/**',
    '**/__pycache__/**',
    '**/target/**',
  ],
  maxFileSize: 1024 * 1024, // 1MB
  defaultTokenBudget: 100000,
};

export class CacheManager {
  private config: ProjectConfig;
  private db: DatabaseManager;
  private fileIndex: FileIndex;
  private analyzer: SemanticAnalyzer;
  private depTracker: DependencyTracker;
  private contextBuilder: ContextBuilder;
  private initialized = false;

  constructor(rootDir: string, options: Partial<ProjectConfig> = {}) {
    this.config = {
      rootDir: path.resolve(rootDir),
      cacheDir: path.join(rootDir, '.ctx-cache'),
      includePatterns: options.includePatterns ?? DEFAULT_CONFIG.includePatterns!,
      excludePatterns: options.excludePatterns ?? DEFAULT_CONFIG.excludePatterns!,
      maxFileSize: options.maxFileSize ?? DEFAULT_CONFIG.maxFileSize!,
      defaultTokenBudget: options.defaultTokenBudget ?? DEFAULT_CONFIG.defaultTokenBudget!,
    };

    this.db = new DatabaseManager(this.config.cacheDir);
    this.fileIndex = new FileIndex(this.db, this.config);
    this.analyzer = new SemanticAnalyzer(this.db, this.fileIndex);
    this.depTracker = new DependencyTracker(this.db, this.analyzer, this.config);
    this.contextBuilder = new ContextBuilder(
      this.db,
      this.fileIndex,
      this.analyzer,
      this.depTracker,
      this.config
    );
  }

  /**
   * Initialize the cache system
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.fileIndex.initialize();
    this.saveConfig();
    this.initialized = true;
  }

  /**
   * Scan the project and update the cache
   */
  async scan(options: { analyze?: boolean; buildDeps?: boolean } = {}): Promise<{
    changes: FileChange[];
    analyzed: number;
  }> {
    await this.initialize();

    const { analyze = true, buildDeps = true } = options;

    // Scan for file changes
    const changes = await this.fileIndex.scan();

    let analyzed = 0;

    // Analyze changed/new files
    if (analyze) {
      for (const change of changes) {
        if (change.type !== 'deleted') {
          this.analyzer.analyzeAndCache(change.path);
          analyzed++;
        }
      }
    }

    // Rebuild dependency graph
    if (buildDeps) {
      this.depTracker.build();
    }

    return { changes, analyzed };
  }

  /**
   * Full rebuild of the cache
   */
  async rebuild(): Promise<{
    files: number;
    analyzed: number;
  }> {
    await this.initialize();

    // Clear existing cache
    this.db.clear();

    // Scan all files
    const { changes } = await this.scan({ analyze: false, buildDeps: false });

    // Analyze all files
    const files = this.fileIndex.getAllFiles();
    let analyzed = 0;

    for (const file of files) {
      this.analyzer.analyzeAndCache(file.path);
      analyzed++;
    }

    // Build dependency graph
    this.depTracker.build();

    return { files: files.length, analyzed };
  }

  /**
   * Generate optimized context
   */
  generateContext(options: Partial<ContextOptions> = {}): ContextResult {
    const fullOptions: ContextOptions = {
      maxTokens: options.maxTokens ?? this.config.defaultTokenBudget,
      includeFullContent: options.includeFullContent ?? true,
      priorityFiles: options.priorityFiles,
      excludePatterns: options.excludePatterns ?? this.config.excludePatterns,
      depthLimit: options.depthLimit ?? 3,
    };

    return this.contextBuilder.build(fullOptions);
  }

  /**
   * Generate context focused on specific files
   */
  generateContextForFiles(
    files: string[],
    options: Partial<ContextOptions> = {}
  ): ContextResult {
    const fullOptions: ContextOptions = {
      maxTokens: options.maxTokens ?? this.config.defaultTokenBudget,
      includeFullContent: options.includeFullContent ?? true,
      priorityFiles: files,
      excludePatterns: options.excludePatterns ?? this.config.excludePatterns,
      depthLimit: options.depthLimit ?? 2,
    };

    return this.contextBuilder.buildForFiles(files, fullOptions);
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    return this.db.getStats();
  }

  /**
   * Get dependency graph statistics
   */
  getDependencyStats() {
    return this.depTracker.getStats();
  }

  /**
   * Find circular dependencies
   */
  findCircularDependencies(): string[][] {
    return this.depTracker.findCircularDependencies();
  }

  /**
   * Get files related to a given file
   */
  getRelatedFiles(filePath: string, depth = 2): string[] {
    const absPath = path.resolve(this.config.rootDir, filePath);
    return this.depTracker.getRelatedFiles(absPath, depth);
  }

  /**
   * Get files affected by changes
   */
  getAffectedFiles(changedFiles: string[]): string[] {
    const absPaths = changedFiles.map(f => path.resolve(this.config.rootDir, f));
    return this.depTracker.getAffectedFiles(absPaths);
  }

  /**
   * Export context to string
   */
  exportContext(result: ContextResult): string {
    return this.contextBuilder.exportToString(result);
  }

  /**
   * Export context to JSON
   */
  exportContextJSON(result: ContextResult): string {
    return this.contextBuilder.exportToJSON(result);
  }

  /**
   * Get the configuration
   */
  getConfig(): ProjectConfig {
    return { ...this.config };
  }

  /**
   * Save configuration to disk
   */
  private saveConfig(): void {
    const configPath = path.join(this.config.cacheDir, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify(this.config, null, 2));
  }

  /**
   * Close the cache manager
   */
  close(): void {
    this.db.close();
  }
}
