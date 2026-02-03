/**
 * Dependency Graph - tracks import/require relationships between files
 */

import * as path from 'path';
import * as fs from 'fs';
import type {
  DependencyNode,
  DependencyGraph,
  DependencyEdge,
  SemanticSummary,
  ProjectConfig,
} from '../types';
import { DatabaseManager } from '../db';
import { SemanticAnalyzer } from './semantic-analyzer';

export class DependencyTracker {
  private db: DatabaseManager;
  private analyzer: SemanticAnalyzer;
  private config: ProjectConfig;
  private graph: Map<string, DependencyNode>;

  constructor(db: DatabaseManager, analyzer: SemanticAnalyzer, config: ProjectConfig) {
    this.db = db;
    this.analyzer = analyzer;
    this.config = config;
    this.graph = new Map();
  }

  /**
   * Build or rebuild the dependency graph
   */
  build(): DependencyGraph {
    this.graph.clear();
    const files = this.db.getAllFiles();

    // First pass: create nodes and extract dependencies
    for (const file of files) {
      const summary = this.analyzer.getSummary(file.path);
      if (!summary) continue;

      const deps = this.resolveDependencies(file.path, summary);

      this.graph.set(file.path, {
        filePath: file.path,
        imports: deps,
        importedBy: [],
        depth: -1,
      });

      // Store in database
      const edges: DependencyEdge[] = deps.map(dep => ({
        from: file.path,
        to: dep,
        type: 'static' as const,
      }));
      this.db.setDependencies(file.path, edges);
    }

    // Second pass: populate importedBy
    for (const [filePath, node] of this.graph) {
      for (const dep of node.imports) {
        const depNode = this.graph.get(dep);
        if (depNode) {
          depNode.importedBy.push(filePath);
        }
      }
    }

    // Third pass: calculate depths
    this.calculateDepths();

    return {
      nodes: this.graph,
      entryPoints: this.findEntryPoints(),
      updatedAt: Date.now(),
    };
  }

  /**
   * Resolve import paths to actual file paths
   */
  private resolveDependencies(filePath: string, summary: SemanticSummary): string[] {
    const deps: string[] = [];
    const fileDir = path.dirname(filePath);

    for (const imp of summary.imports) {
      const resolved = this.resolveImport(imp.source, fileDir);
      if (resolved && resolved !== filePath) {
        deps.push(resolved);
      }
    }

    return [...new Set(deps)];
  }

  /**
   * Resolve an import specifier to an absolute file path
   */
  private resolveImport(source: string, fromDir: string): string | null {
    // Skip external packages
    if (!source.startsWith('.') && !source.startsWith('/')) {
      return null;
    }

    // Resolve relative path
    const basePath = path.resolve(fromDir, source);

    // Try various extensions
    const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', ''];
    const indexFiles = ['index.ts', 'index.tsx', 'index.js', 'index.jsx'];

    for (const ext of extensions) {
      const fullPath = basePath + ext;
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return fullPath;
      }
    }

    // Try as directory with index file
    if (fs.existsSync(basePath) && fs.statSync(basePath).isDirectory()) {
      for (const indexFile of indexFiles) {
        const indexPath = path.join(basePath, indexFile);
        if (fs.existsSync(indexPath)) {
          return indexPath;
        }
      }
    }

    return null;
  }

  /**
   * Calculate depth from entry points using BFS
   */
  private calculateDepths(): void {
    const entryPoints = this.findEntryPoints();
    const visited = new Set<string>();
    const queue: { path: string; depth: number }[] = [];

    // Initialize with entry points
    for (const ep of entryPoints) {
      queue.push({ path: ep, depth: 0 });
    }

    while (queue.length > 0) {
      const { path: currentPath, depth } = queue.shift()!;

      if (visited.has(currentPath)) continue;
      visited.add(currentPath);

      const node = this.graph.get(currentPath);
      if (node) {
        node.depth = depth;

        for (const dep of node.imports) {
          if (!visited.has(dep)) {
            queue.push({ path: dep, depth: depth + 1 });
          }
        }
      }
    }

    // Mark unreachable nodes
    for (const [, node] of this.graph) {
      if (node.depth === -1) {
        node.depth = Infinity;
      }
    }
  }

  /**
   * Find entry points (files with no importers or specific patterns)
   */
  private findEntryPoints(): string[] {
    const entryPatterns = [
      /index\.[jt]sx?$/,
      /main\.[jt]sx?$/,
      /app\.[jt]sx?$/,
      /server\.[jt]sx?$/,
      /cli\.[jt]sx?$/,
    ];

    const entryPoints: string[] = [];

    for (const [filePath, node] of this.graph) {
      // No importers
      if (node.importedBy.length === 0) {
        entryPoints.push(filePath);
        continue;
      }

      // Matches entry patterns
      const basename = path.basename(filePath);
      if (entryPatterns.some(p => p.test(basename))) {
        entryPoints.push(filePath);
      }
    }

    return entryPoints;
  }

  /**
   * Get files that depend on a given file (directly or transitively)
   */
  getDependents(filePath: string, maxDepth = Infinity): string[] {
    const dependents: Set<string> = new Set();
    const queue: { path: string; depth: number }[] = [{ path: filePath, depth: 0 }];

    while (queue.length > 0) {
      const { path: currentPath, depth } = queue.shift()!;

      if (depth > maxDepth) continue;

      const node = this.graph.get(currentPath);
      if (!node) continue;

      for (const dep of node.importedBy) {
        if (!dependents.has(dep)) {
          dependents.add(dep);
          queue.push({ path: dep, depth: depth + 1 });
        }
      }
    }

    return [...dependents];
  }

  /**
   * Get files that a given file depends on (directly or transitively)
   */
  getDependencies(filePath: string, maxDepth = Infinity): string[] {
    const dependencies: Set<string> = new Set();
    const queue: { path: string; depth: number }[] = [{ path: filePath, depth: 0 }];

    while (queue.length > 0) {
      const { path: currentPath, depth } = queue.shift()!;

      if (depth > maxDepth) continue;

      const node = this.graph.get(currentPath);
      if (!node) continue;

      for (const dep of node.imports) {
        if (!dependencies.has(dep)) {
          dependencies.add(dep);
          queue.push({ path: dep, depth: depth + 1 });
        }
      }
    }

    return [...dependencies];
  }

  /**
   * Get related files (dependencies + dependents)
   */
  getRelatedFiles(filePath: string, maxDepth = 2): string[] {
    const deps = this.getDependencies(filePath, maxDepth);
    const dependents = this.getDependents(filePath, maxDepth);
    return [...new Set([...deps, ...dependents])];
  }

  /**
   * Detect circular dependencies
   */
  findCircularDependencies(): string[][] {
    const circles: string[][] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const dfs = (path: string, stack: string[]): void => {
      visited.add(path);
      recursionStack.add(path);

      const node = this.graph.get(path);
      if (!node) return;

      for (const dep of node.imports) {
        if (!visited.has(dep)) {
          dfs(dep, [...stack, path]);
        } else if (recursionStack.has(dep)) {
          // Found a cycle
          const cycleStart = stack.indexOf(dep);
          if (cycleStart !== -1) {
            circles.push([...stack.slice(cycleStart), path, dep]);
          } else {
            circles.push([...stack, path, dep]);
          }
        }
      }

      recursionStack.delete(path);
    };

    for (const [filePath] of this.graph) {
      if (!visited.has(filePath)) {
        dfs(filePath, []);
      }
    }

    return circles;
  }

  /**
   * Get files affected by changes to a set of files
   */
  getAffectedFiles(changedFiles: string[]): string[] {
    const affected = new Set<string>(changedFiles);

    for (const file of changedFiles) {
      const dependents = this.getDependents(file);
      for (const dep of dependents) {
        affected.add(dep);
      }
    }

    return [...affected];
  }

  /**
   * Get statistics about the dependency graph
   */
  getStats(): {
    totalFiles: number;
    totalEdges: number;
    avgDependencies: number;
    maxDependencies: number;
    circularDependencies: number;
    orphanFiles: number;
  } {
    let totalEdges = 0;
    let maxDeps = 0;
    let orphans = 0;

    for (const [, node] of this.graph) {
      totalEdges += node.imports.length;
      maxDeps = Math.max(maxDeps, node.imports.length);
      if (node.imports.length === 0 && node.importedBy.length === 0) {
        orphans++;
      }
    }

    const circles = this.findCircularDependencies();

    return {
      totalFiles: this.graph.size,
      totalEdges,
      avgDependencies: this.graph.size > 0 ? totalEdges / this.graph.size : 0,
      maxDependencies: maxDeps,
      circularDependencies: circles.length,
      orphanFiles: orphans,
    };
  }

  /**
   * Get the current graph
   */
  getGraph(): DependencyGraph {
    return {
      nodes: this.graph,
      entryPoints: this.findEntryPoints(),
      updatedAt: Date.now(),
    };
  }

  /**
   * Load graph from database
   */
  loadFromDatabase(): void {
    const edges = this.db.getAllDependencies();
    const files = this.db.getAllFiles();

    this.graph.clear();

    // Initialize nodes
    for (const file of files) {
      this.graph.set(file.path, {
        filePath: file.path,
        imports: [],
        importedBy: [],
        depth: -1,
      });
    }

    // Add edges
    for (const edge of edges) {
      const fromNode = this.graph.get(edge.from);
      if (fromNode) {
        fromNode.imports.push(edge.to);
      }

      const toNode = this.graph.get(edge.to);
      if (toNode) {
        toNode.importedBy.push(edge.from);
      }
    }

    this.calculateDepths();
  }
}
