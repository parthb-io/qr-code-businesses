#!/usr/bin/env node

/**
 * CLI for Context Cache - Token-efficient context caching system
 */

import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs';
import { CacheManager } from './cache-manager';
import { formatTokens } from './utils/tokens';

const program = new Command();

program
  .name('ctx-cache')
  .description('Token-efficient context caching for iterative development')
  .version('1.0.0');

// Init command
program
  .command('init')
  .description('Initialize context cache in the current directory')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('--include <patterns>', 'Include patterns (comma-separated)')
  .option('--exclude <patterns>', 'Exclude patterns (comma-separated)')
  .option('--budget <tokens>', 'Default token budget', '100000')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);

    console.log(`Initializing context cache in ${rootDir}...`);

    const config: Record<string, unknown> = {};

    if (options.include) {
      config.includePatterns = options.include.split(',').map((p: string) => p.trim());
    }
    if (options.exclude) {
      config.excludePatterns = options.exclude.split(',').map((p: string) => p.trim());
    }
    if (options.budget) {
      config.defaultTokenBudget = parseInt(options.budget);
    }

    const manager = new CacheManager(rootDir, config);
    await manager.initialize();

    console.log('Scanning project files...');
    const { changes, analyzed } = await manager.scan();

    const stats = manager.getStats();

    console.log('\n✓ Context cache initialized successfully!\n');
    console.log('Statistics:');
    console.log(`  Files indexed: ${stats.totalFiles}`);
    console.log(`  Files analyzed: ${analyzed}`);
    console.log(`  Total tokens: ${formatTokens(stats.totalTokens)}`);
    console.log(`  Summarized tokens: ${formatTokens(stats.summarizedTokens)}`);
    console.log(`  Potential savings: ${stats.savingsPercent}%`);

    manager.close();
  });

// Scan command
program
  .command('scan')
  .description('Scan for file changes and update cache')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('--no-analyze', 'Skip semantic analysis')
  .option('--no-deps', 'Skip dependency graph update')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);
    const manager = new CacheManager(rootDir);
    await manager.initialize();

    console.log('Scanning for changes...');
    const { changes, analyzed } = await manager.scan({
      analyze: options.analyze !== false,
      buildDeps: options.deps !== false,
    });

    if (changes.length === 0) {
      console.log('No changes detected.');
    } else {
      console.log(`\nDetected ${changes.length} change(s):`);

      const added = changes.filter(c => c.type === 'added');
      const modified = changes.filter(c => c.type === 'modified');
      const deleted = changes.filter(c => c.type === 'deleted');

      if (added.length > 0) {
        console.log(`  + ${added.length} added`);
      }
      if (modified.length > 0) {
        console.log(`  ~ ${modified.length} modified`);
      }
      if (deleted.length > 0) {
        console.log(`  - ${deleted.length} deleted`);
      }

      if (options.analyze !== false) {
        console.log(`\nAnalyzed ${analyzed} file(s)`);
      }
    }

    manager.close();
  });

// Rebuild command
program
  .command('rebuild')
  .description('Fully rebuild the cache')
  .option('-d, --dir <path>', 'Project directory', '.')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);
    const manager = new CacheManager(rootDir);

    console.log('Rebuilding cache...');
    const { files, analyzed } = await manager.rebuild();

    const stats = manager.getStats();

    console.log('\n✓ Cache rebuilt successfully!\n');
    console.log('Statistics:');
    console.log(`  Files indexed: ${files}`);
    console.log(`  Files analyzed: ${analyzed}`);
    console.log(`  Total tokens: ${formatTokens(stats.totalTokens)}`);
    console.log(`  Summarized tokens: ${formatTokens(stats.summarizedTokens)}`);
    console.log(`  Potential savings: ${stats.savingsPercent}%`);

    manager.close();
  });

// Status command
program
  .command('status')
  .description('Show cache status and statistics')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('--deps', 'Show dependency statistics')
  .option('--circular', 'Check for circular dependencies')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);
    const cacheDir = path.join(rootDir, '.ctx-cache');

    if (!fs.existsSync(cacheDir)) {
      console.log('No cache found. Run "ctx-cache init" first.');
      process.exit(1);
    }

    const manager = new CacheManager(rootDir);
    await manager.initialize();

    const stats = manager.getStats();
    const config = manager.getConfig();

    console.log('Context Cache Status\n');
    console.log('Configuration:');
    console.log(`  Root: ${config.rootDir}`);
    console.log(`  Cache: ${config.cacheDir}`);
    console.log(`  Token budget: ${formatTokens(config.defaultTokenBudget)}`);

    console.log('\nStatistics:');
    console.log(`  Total files: ${stats.totalFiles}`);
    console.log(`  Cached summaries: ${stats.cachedFiles}`);
    console.log(`  Total tokens: ${formatTokens(stats.totalTokens)}`);
    console.log(`  Summarized tokens: ${formatTokens(stats.summarizedTokens)}`);
    console.log(`  Potential savings: ${stats.savingsPercent}%`);

    if (stats.lastUpdated > 0) {
      const lastScan = new Date(stats.lastUpdated);
      console.log(`  Last scan: ${lastScan.toLocaleString()}`);
    }

    if (options.deps) {
      const depStats = manager.getDependencyStats();
      console.log('\nDependency Graph:');
      console.log(`  Total edges: ${depStats.totalEdges}`);
      console.log(`  Avg dependencies: ${depStats.avgDependencies.toFixed(1)}`);
      console.log(`  Max dependencies: ${depStats.maxDependencies}`);
      console.log(`  Orphan files: ${depStats.orphanFiles}`);
    }

    if (options.circular) {
      const circles = manager.findCircularDependencies();
      console.log('\nCircular Dependencies:');
      if (circles.length === 0) {
        console.log('  None detected');
      } else {
        console.log(`  Found ${circles.length} circular dependency chain(s)`);
        for (const circle of circles.slice(0, 5)) {
          console.log(`  - ${circle.map(p => path.basename(p)).join(' → ')}`);
        }
        if (circles.length > 5) {
          console.log(`  ... and ${circles.length - 5} more`);
        }
      }
    }

    manager.close();
  });

// Context command
program
  .command('context')
  .description('Generate optimized context')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('-b, --budget <tokens>', 'Token budget')
  .option('-f, --files <paths>', 'Focus on specific files (comma-separated)')
  .option('-o, --output <path>', 'Output file path')
  .option('--json', 'Output as JSON')
  .option('--summary-only', 'Only include summaries, no full content')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);
    const manager = new CacheManager(rootDir);
    await manager.initialize();

    const contextOptions: Record<string, unknown> = {
      includeFullContent: !options.summaryOnly,
    };

    if (options.budget) {
      contextOptions.maxTokens = parseInt(options.budget);
    }

    let result;

    if (options.files) {
      const files = options.files.split(',').map((f: string) => path.resolve(rootDir, f.trim()));
      result = manager.generateContextForFiles(files, contextOptions);
    } else {
      result = manager.generateContext(contextOptions);
    }

    const output = options.json
      ? manager.exportContextJSON(result)
      : manager.exportContext(result);

    if (options.output) {
      fs.writeFileSync(options.output, output);
      console.log(`Context written to ${options.output}`);
      console.log(`  Files (full): ${result.filesIncluded}`);
      console.log(`  Files (summary): ${result.filesAsSummary}`);
      console.log(`  Total tokens: ${formatTokens(result.totalTokens)}`);
      console.log(`  Budget used: ${(result.budgetUsed * 100).toFixed(1)}%`);
    } else {
      console.log(output);
    }

    manager.close();
  });

// Related command
program
  .command('related <file>')
  .description('Find files related to a given file')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('--depth <n>', 'Maximum traversal depth', '2')
  .action(async (file, options) => {
    const rootDir = path.resolve(options.dir);
    const manager = new CacheManager(rootDir);
    await manager.initialize();

    const depth = parseInt(options.depth);
    const related = manager.getRelatedFiles(file, depth);

    if (related.length === 0) {
      console.log('No related files found.');
    } else {
      console.log(`Files related to ${file}:\n`);
      for (const f of related) {
        const rel = path.relative(rootDir, f);
        console.log(`  ${rel}`);
      }
      console.log(`\nTotal: ${related.length} file(s)`);
    }

    manager.close();
  });

// Affected command
program
  .command('affected <files...>')
  .description('Find files affected by changes to given files')
  .option('-d, --dir <path>', 'Project directory', '.')
  .action(async (files, options) => {
    const rootDir = path.resolve(options.dir);
    const manager = new CacheManager(rootDir);
    await manager.initialize();

    const affected = manager.getAffectedFiles(files);

    if (affected.length === 0) {
      console.log('No affected files found.');
    } else {
      console.log(`Files affected by changes to ${files.join(', ')}:\n`);
      for (const f of affected) {
        const rel = path.relative(rootDir, f);
        console.log(`  ${rel}`);
      }
      console.log(`\nTotal: ${affected.length} file(s)`);
    }

    manager.close();
  });

// Clear command
program
  .command('clear')
  .description('Clear the cache')
  .option('-d, --dir <path>', 'Project directory', '.')
  .option('--force', 'Skip confirmation')
  .action(async (options) => {
    const rootDir = path.resolve(options.dir);
    const cacheDir = path.join(rootDir, '.ctx-cache');

    if (!fs.existsSync(cacheDir)) {
      console.log('No cache found.');
      return;
    }

    if (!options.force) {
      console.log('This will delete all cached data. Use --force to confirm.');
      return;
    }

    fs.rmSync(cacheDir, { recursive: true });
    console.log('Cache cleared.');
  });

// Parse and execute
program.parse();
