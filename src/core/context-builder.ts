/**
 * Context Builder - assembles optimized context within a token budget
 */

import * as path from 'path';
import type {
  ContextOptions,
  ContextEntry,
  ContextResult,
  FileEntry,
  SemanticSummary,
  ProjectConfig,
} from '../types';
import { DatabaseManager } from '../db';
import { FileIndex } from './file-index';
import { SemanticAnalyzer } from './semantic-analyzer';
import { DependencyTracker } from './dependency-graph';
import { estimateTokens } from '../utils/tokens';

interface ScoredFile {
  path: string;
  entry: FileEntry;
  score: number;
  summary: SemanticSummary | null;
}

export class ContextBuilder {
  private db: DatabaseManager;
  private fileIndex: FileIndex;
  private analyzer: SemanticAnalyzer;
  private depTracker: DependencyTracker;
  private config: ProjectConfig;

  constructor(
    db: DatabaseManager,
    fileIndex: FileIndex,
    analyzer: SemanticAnalyzer,
    depTracker: DependencyTracker,
    config: ProjectConfig
  ) {
    this.db = db;
    this.fileIndex = fileIndex;
    this.analyzer = analyzer;
    this.depTracker = depTracker;
    this.config = config;
  }

  /**
   * Build optimized context for a set of files
   */
  build(options: ContextOptions): ContextResult {
    const {
      maxTokens,
      includeFullContent,
      priorityFiles = [],
      excludePatterns = [],
      depthLimit = 3,
    } = options;

    // Get all candidate files
    const allFiles = this.fileIndex.getAllFiles();
    const candidates = this.filterFiles(allFiles, excludePatterns);

    // Score and rank files
    const scored = this.scoreFiles(candidates, priorityFiles, depthLimit);

    // Select files within budget
    const selected = this.selectWithinBudget(
      scored,
      maxTokens,
      includeFullContent
    );

    return this.buildResult(selected, maxTokens);
  }

  /**
   * Build context focused on specific files
   */
  buildForFiles(files: string[], options: ContextOptions): ContextResult {
    const {
      maxTokens,
      includeFullContent,
      excludePatterns = [],
      depthLimit = 2,
    } = options;

    // Start with priority files and their related files
    const relatedFiles = new Set<string>(files);

    for (const file of files) {
      const related = this.depTracker.getRelatedFiles(file, depthLimit);
      for (const r of related) {
        relatedFiles.add(r);
      }
    }

    // Get file entries
    const entries: FileEntry[] = [];
    for (const filePath of relatedFiles) {
      const entry = this.fileIndex.getFile(filePath);
      if (entry) {
        entries.push(entry);
      }
    }

    // Filter and score
    const filtered = this.filterFiles(entries, excludePatterns);
    const scored = this.scoreFiles(filtered, files, depthLimit);

    // Select within budget
    const selected = this.selectWithinBudget(
      scored,
      maxTokens,
      includeFullContent
    );

    return this.buildResult(selected, maxTokens);
  }

  /**
   * Build incremental context for changed files
   */
  buildIncremental(
    changedFiles: string[],
    previousContext: ContextResult,
    options: ContextOptions
  ): ContextResult {
    const { maxTokens, depthLimit = 2 } = options;

    // Get affected files
    const affected = this.depTracker.getAffectedFiles(changedFiles);

    // Determine which files need full refresh
    const needsRefresh = new Set(changedFiles);
    const canReuse = new Set<string>();

    for (const entry of previousContext.entries) {
      if (!needsRefresh.has(entry.filePath) && !affected.includes(entry.filePath)) {
        canReuse.add(entry.filePath);
      }
    }

    // Build new context for affected files
    return this.buildForFiles([...needsRefresh, ...affected], options);
  }

  /**
   * Filter files based on exclude patterns
   */
  private filterFiles(files: FileEntry[], excludePatterns: string[]): FileEntry[] {
    if (excludePatterns.length === 0) return files;

    return files.filter(file => {
      const relativePath = path.relative(this.config.rootDir, file.path);
      return !excludePatterns.some(pattern => {
        if (pattern.includes('*')) {
          const regex = new RegExp(pattern.replace(/\*/g, '.*'));
          return regex.test(relativePath);
        }
        return relativePath.includes(pattern);
      });
    });
  }

  /**
   * Score files for relevance
   */
  private scoreFiles(
    files: FileEntry[],
    priorityFiles: string[],
    depthLimit: number
  ): ScoredFile[] {
    const prioritySet = new Set(priorityFiles);
    const scored: ScoredFile[] = [];

    for (const entry of files) {
      let score = 0;

      // Priority file bonus
      if (prioritySet.has(entry.path)) {
        score += 100;
      }

      // Related to priority files
      for (const pf of priorityFiles) {
        const deps = this.depTracker.getDependencies(pf, depthLimit);
        const dependents = this.depTracker.getDependents(pf, depthLimit);

        if (deps.includes(entry.path)) {
          score += 50 / (deps.indexOf(entry.path) + 1);
        }
        if (dependents.includes(entry.path)) {
          score += 30 / (dependents.indexOf(entry.path) + 1);
        }
      }

      // Recently modified bonus
      const daysSinceModified = (Date.now() - entry.modifiedAt) / (1000 * 60 * 60 * 24);
      if (daysSinceModified < 1) score += 20;
      else if (daysSinceModified < 7) score += 10;
      else if (daysSinceModified < 30) score += 5;

      // Entry point bonus
      const basename = path.basename(entry.path);
      if (/^(index|main|app|server)\.[jt]sx?$/.test(basename)) {
        score += 15;
      }

      // Export count bonus
      const summary = this.analyzer.getSummary(entry.path);
      if (summary) {
        score += Math.min(summary.exports.length * 2, 20);
        score += Math.min(summary.classes.length * 3, 15);
      }

      scored.push({
        path: entry.path,
        entry,
        score,
        summary,
      });
    }

    // Sort by score descending
    return scored.sort((a, b) => b.score - a.score);
  }

  /**
   * Select files within token budget
   */
  private selectWithinBudget(
    scored: ScoredFile[],
    maxTokens: number,
    includeFullContent: boolean
  ): ContextEntry[] {
    const entries: ContextEntry[] = [];
    let usedTokens = 0;

    // Reserve some budget for summaries of remaining files
    const fullContentBudget = Math.floor(maxTokens * 0.7);
    const summaryBudget = maxTokens - fullContentBudget;

    // First pass: include full content for high-priority files
    if (includeFullContent) {
      for (const file of scored) {
        if (usedTokens >= fullContentBudget) break;

        const content = this.fileIndex.readFile(file.path);
        if (!content) continue;

        const tokens = file.entry.tokenCount;

        if (usedTokens + tokens <= fullContentBudget) {
          entries.push({
            filePath: file.path,
            content,
            type: 'full',
            tokenCount: tokens,
            priority: file.score,
            relevanceScore: file.score,
          });
          usedTokens += tokens;
        }
      }
    }

    // Second pass: include summaries for remaining files
    const includedPaths = new Set(entries.map(e => e.filePath));
    let summaryTokens = 0;

    for (const file of scored) {
      if (includedPaths.has(file.path)) continue;
      if (summaryTokens >= summaryBudget) break;

      if (file.summary) {
        const summaryContent = this.formatSummary(file.summary);
        const tokens = estimateTokens(summaryContent);

        if (summaryTokens + tokens <= summaryBudget) {
          entries.push({
            filePath: file.path,
            content: summaryContent,
            type: 'summary',
            tokenCount: tokens,
            priority: file.score,
            relevanceScore: file.score,
          });
          summaryTokens += tokens;
        }
      }
    }

    return entries;
  }

  /**
   * Format a semantic summary for context
   */
  private formatSummary(summary: SemanticSummary): string {
    const parts: string[] = [];
    parts.push(`// File: ${summary.filePath}`);
    parts.push(`// Language: ${summary.language}`);

    if (summary.exports.length > 0) {
      parts.push(`// Exports: ${summary.exports.map(e => e.name).join(', ')}`);
    }

    if (summary.classes.length > 0) {
      for (const cls of summary.classes) {
        let line = `// Class: ${cls.name}`;
        if (cls.extends) line += ` extends ${cls.extends}`;
        if (cls.methods.length > 0) {
          line += ` { ${cls.methods.join(', ')} }`;
        }
        parts.push(line);
      }
    }

    if (summary.functions.length > 0) {
      const funcs = summary.functions.slice(0, 10); // Limit to top 10
      for (const fn of funcs) {
        let line = `// Function: ${fn.isAsync ? 'async ' : ''}${fn.name}`;
        if (fn.params.length > 0) {
          line += `(${fn.params.join(', ')})`;
        }
        if (fn.returnType) {
          line += `: ${fn.returnType}`;
        }
        parts.push(line);
      }
    }

    if (summary.types.length > 0) {
      parts.push(`// Types: ${summary.types.map(t => t.name).join(', ')}`);
    }

    if (summary.imports.length > 0) {
      const deps = [...new Set(summary.imports.map(i => i.source))];
      parts.push(`// Dependencies: ${deps.slice(0, 10).join(', ')}`);
    }

    return parts.join('\n');
  }

  /**
   * Build the final context result
   */
  private buildResult(entries: ContextEntry[], maxTokens: number): ContextResult {
    const totalTokens = entries.reduce((sum, e) => sum + e.tokenCount, 0);
    const fullContent = entries.filter(e => e.type === 'full');
    const summaries = entries.filter(e => e.type === 'summary');
    const allFiles = this.fileIndex.getAllFiles();

    return {
      entries,
      totalTokens,
      budgetUsed: maxTokens > 0 ? totalTokens / maxTokens : 0,
      filesIncluded: fullContent.length,
      filesAsSummary: summaries.length,
      filesExcluded: allFiles.length - entries.length,
      generatedAt: Date.now(),
    };
  }

  /**
   * Export context to a string
   */
  exportToString(result: ContextResult): string {
    const parts: string[] = [];

    parts.push('='.repeat(60));
    parts.push('CONTEXT SUMMARY');
    parts.push('='.repeat(60));
    parts.push(`Total tokens: ${result.totalTokens}`);
    parts.push(`Files (full): ${result.filesIncluded}`);
    parts.push(`Files (summary): ${result.filesAsSummary}`);
    parts.push(`Files excluded: ${result.filesExcluded}`);
    parts.push(`Budget used: ${(result.budgetUsed * 100).toFixed(1)}%`);
    parts.push('='.repeat(60));
    parts.push('');

    // Full content files first
    const fullFiles = result.entries.filter(e => e.type === 'full');
    if (fullFiles.length > 0) {
      parts.push('--- FULL CONTENT ---');
      parts.push('');

      for (const entry of fullFiles) {
        parts.push(`### ${entry.filePath} (${entry.tokenCount} tokens)`);
        parts.push('```');
        parts.push(entry.content);
        parts.push('```');
        parts.push('');
      }
    }

    // Summaries
    const summaries = result.entries.filter(e => e.type === 'summary');
    if (summaries.length > 0) {
      parts.push('--- SUMMARIES ---');
      parts.push('');

      for (const entry of summaries) {
        parts.push(entry.content);
        parts.push('');
      }
    }

    return parts.join('\n');
  }

  /**
   * Export context to JSON
   */
  exportToJSON(result: ContextResult): string {
    return JSON.stringify(result, null, 2);
  }
}
