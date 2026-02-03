/**
 * Core types and interfaces for the context caching system
 */

// File tracking types
export interface FileEntry {
  path: string;
  hash: string;
  size: number;
  modifiedAt: number;
  language: string;
  tokenCount: number;
}

export interface FileChange {
  path: string;
  type: 'added' | 'modified' | 'deleted';
  oldHash?: string;
  newHash?: string;
}

// Semantic analysis types
export interface FunctionInfo {
  name: string;
  params: string[];
  returnType?: string;
  line: number;
  isExported: boolean;
  isAsync: boolean;
  complexity: number;
}

export interface ClassInfo {
  name: string;
  methods: string[];
  properties: string[];
  line: number;
  isExported: boolean;
  extends?: string;
  implements?: string[];
}

export interface ImportInfo {
  source: string;
  specifiers: string[];
  isDefault: boolean;
  isDynamic: boolean;
  line: number;
}

export interface ExportInfo {
  name: string;
  type: 'function' | 'class' | 'variable' | 'type' | 'default' | 're-export';
  line: number;
}

export interface SemanticSummary {
  filePath: string;
  language: string;
  functions: FunctionInfo[];
  classes: ClassInfo[];
  imports: ImportInfo[];
  exports: ExportInfo[];
  variables: VariableInfo[];
  types: TypeInfo[];
  summary: string;
  tokenCount: number;
  createdAt: number;
}

export interface VariableInfo {
  name: string;
  type?: string;
  isExported: boolean;
  isConst: boolean;
  line: number;
}

export interface TypeInfo {
  name: string;
  kind: 'interface' | 'type' | 'enum';
  isExported: boolean;
  line: number;
}

// Dependency graph types
export interface DependencyNode {
  filePath: string;
  imports: string[];
  importedBy: string[];
  depth: number;
}

export interface DependencyGraph {
  nodes: Map<string, DependencyNode>;
  entryPoints: string[];
  updatedAt: number;
}

export interface DependencyEdge {
  from: string;
  to: string;
  type: 'static' | 'dynamic';
}

// Context building types
export interface ContextOptions {
  maxTokens: number;
  includeFullContent: boolean;
  priorityFiles?: string[];
  excludePatterns?: string[];
  depthLimit?: number;
}

export interface ContextEntry {
  filePath: string;
  content: string;
  type: 'full' | 'summary';
  tokenCount: number;
  priority: number;
  relevanceScore: number;
}

export interface ContextResult {
  entries: ContextEntry[];
  totalTokens: number;
  budgetUsed: number;
  filesIncluded: number;
  filesAsSummary: number;
  filesExcluded: number;
  generatedAt: number;
}

// Cache status types
export interface CacheStats {
  totalFiles: number;
  cachedFiles: number;
  totalTokens: number;
  summarizedTokens: number;
  savingsPercent: number;
  lastUpdated: number;
}

export interface ProjectConfig {
  rootDir: string;
  cacheDir: string;
  includePatterns: string[];
  excludePatterns: string[];
  maxFileSize: number;
  defaultTokenBudget: number;
}

// Language support
export type SupportedLanguage =
  | 'typescript'
  | 'javascript'
  | 'python'
  | 'go'
  | 'rust'
  | 'java'
  | 'c'
  | 'cpp'
  | 'unknown';

export interface LanguageConfig {
  extensions: string[];
  commentSingle: string;
  commentMultiStart: string;
  commentMultiEnd: string;
  importPatterns: RegExp[];
  exportPatterns: RegExp[];
}

// Database types
export interface DBFileEntry {
  id: number;
  path: string;
  hash: string;
  size: number;
  modified_at: number;
  language: string;
  token_count: number;
  created_at: number;
  updated_at: number;
}

export interface DBSemanticEntry {
  id: number;
  file_id: number;
  summary_json: string;
  token_count: number;
  created_at: number;
}

export interface DBDependencyEntry {
  id: number;
  from_file: string;
  to_file: string;
  type: string;
  created_at: number;
}
