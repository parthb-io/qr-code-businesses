/**
 * Semantic Analyzer - generates compact summaries of code files
 */

import type {
  SemanticSummary,
  FunctionInfo,
  ClassInfo,
  ImportInfo,
  ExportInfo,
  VariableInfo,
  TypeInfo,
  SupportedLanguage,
} from '../types';
import { DatabaseManager } from '../db';
import { FileIndex } from './file-index';
import { detectLanguage, getLanguageConfig } from '../utils/language';
import { estimateSummaryTokens } from '../utils/tokens';

export class SemanticAnalyzer {
  private db: DatabaseManager;
  private fileIndex: FileIndex;

  constructor(db: DatabaseManager, fileIndex: FileIndex) {
    this.db = db;
    this.fileIndex = fileIndex;
  }

  /**
   * Analyze a file and generate its semantic summary
   */
  analyze(filePath: string): SemanticSummary | null {
    const content = this.fileIndex.readFile(filePath);
    if (!content) return null;

    const language = detectLanguage(filePath);

    const summary: SemanticSummary = {
      filePath,
      language,
      functions: this.extractFunctions(content, language),
      classes: this.extractClasses(content, language),
      imports: this.extractImports(content, language),
      exports: this.extractExports(content, language),
      variables: this.extractVariables(content, language),
      types: this.extractTypes(content, language),
      summary: '',
      tokenCount: 0,
      createdAt: Date.now(),
    };

    summary.summary = this.generateTextSummary(summary);
    summary.tokenCount = estimateSummaryTokens(summary);

    return summary;
  }

  /**
   * Analyze and cache a file's summary
   */
  analyzeAndCache(filePath: string): SemanticSummary | null {
    const summary = this.analyze(filePath);
    if (summary) {
      this.db.upsertSummary(filePath, summary);
    }
    return summary;
  }

  /**
   * Get cached summary or analyze if needed
   */
  getSummary(filePath: string): SemanticSummary | null {
    const cached = this.db.getSummary(filePath);
    if (cached) return cached;
    return this.analyzeAndCache(filePath);
  }

  /**
   * Extract function definitions
   */
  private extractFunctions(content: string, language: SupportedLanguage): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    const lines = content.split('\n');

    switch (language) {
      case 'typescript':
      case 'javascript':
        functions.push(...this.extractJSFunctions(content, lines));
        break;
      case 'python':
        functions.push(...this.extractPythonFunctions(content, lines));
        break;
      case 'go':
        functions.push(...this.extractGoFunctions(content, lines));
        break;
      case 'rust':
        functions.push(...this.extractRustFunctions(content, lines));
        break;
      default:
        // Generic extraction for other languages
        functions.push(...this.extractGenericFunctions(content, lines));
    }

    return functions;
  }

  private extractJSFunctions(content: string, lines: string[]): FunctionInfo[] {
    const functions: FunctionInfo[] = [];

    // Function declarations
    const funcRegex = /^(\s*)(export\s+)?(async\s+)?function\s+(\w+)\s*\(([^)]*)\)(?:\s*:\s*([^{]+))?\s*\{/gm;
    let match;

    while ((match = funcRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      functions.push({
        name: match[4],
        params: this.parseParams(match[5]),
        returnType: match[6]?.trim(),
        line,
        isExported: !!match[2],
        isAsync: !!match[3],
        complexity: this.estimateComplexity(content, match.index),
      });
    }

    // Arrow functions assigned to variables
    const arrowRegex = /^(\s*)(export\s+)?(const|let|var)\s+(\w+)\s*(?::\s*[^=]+)?\s*=\s*(async\s+)?\([^)]*\)\s*(?::\s*[^=]+)?\s*=>/gm;

    while ((match = arrowRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      functions.push({
        name: match[4],
        params: [],
        line,
        isExported: !!match[2],
        isAsync: !!match[5],
        complexity: 1,
      });
    }

    // Method definitions in classes (handled separately in extractClasses)

    return functions;
  }

  private extractPythonFunctions(content: string, lines: string[]): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    const funcRegex = /^(async\s+)?def\s+(\w+)\s*\(([^)]*)\)(?:\s*->\s*(\w+))?\s*:/gm;
    let match;

    while ((match = funcRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      const name = match[2];
      const isPrivate = name.startsWith('_');

      functions.push({
        name,
        params: this.parseParams(match[3]),
        returnType: match[4],
        line,
        isExported: !isPrivate,
        isAsync: !!match[1],
        complexity: this.estimateComplexity(content, match.index),
      });
    }

    return functions;
  }

  private extractGoFunctions(content: string, lines: string[]): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    const funcRegex = /^func\s+(?:\([^)]+\)\s+)?(\w+)\s*\(([^)]*)\)(?:\s*\(([^)]+)\)|\s*(\w+))?\s*\{/gm;
    let match;

    while ((match = funcRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      const name = match[1];
      const isExported = name[0] === name[0].toUpperCase();

      functions.push({
        name,
        params: this.parseParams(match[2]),
        returnType: match[3] || match[4],
        line,
        isExported,
        isAsync: false,
        complexity: this.estimateComplexity(content, match.index),
      });
    }

    return functions;
  }

  private extractRustFunctions(content: string, lines: string[]): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    const funcRegex = /^(\s*)(pub\s+)?(async\s+)?fn\s+(\w+)\s*(?:<[^>]+>)?\s*\(([^)]*)\)(?:\s*->\s*([^{]+))?\s*\{/gm;
    let match;

    while ((match = funcRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      functions.push({
        name: match[4],
        params: this.parseParams(match[5]),
        returnType: match[6]?.trim(),
        line,
        isExported: !!match[2],
        isAsync: !!match[3],
        complexity: this.estimateComplexity(content, match.index),
      });
    }

    return functions;
  }

  private extractGenericFunctions(content: string, lines: string[]): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    // Generic function pattern
    const funcRegex = /(?:function|func|def|fn)\s+(\w+)\s*\(/g;
    let match;

    while ((match = funcRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      functions.push({
        name: match[1],
        params: [],
        line,
        isExported: false,
        isAsync: false,
        complexity: 1,
      });
    }

    return functions;
  }

  /**
   * Extract class definitions
   */
  private extractClasses(content: string, language: SupportedLanguage): ClassInfo[] {
    const classes: ClassInfo[] = [];

    switch (language) {
      case 'typescript':
      case 'javascript':
        classes.push(...this.extractJSClasses(content));
        break;
      case 'python':
        classes.push(...this.extractPythonClasses(content));
        break;
      default:
        classes.push(...this.extractGenericClasses(content));
    }

    return classes;
  }

  private extractJSClasses(content: string): ClassInfo[] {
    const classes: ClassInfo[] = [];
    const classRegex = /^(\s*)(export\s+)?(abstract\s+)?class\s+(\w+)(?:\s+extends\s+(\w+))?(?:\s+implements\s+([^{]+))?\s*\{/gm;
    let match;

    while ((match = classRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      const classBody = this.extractBlock(content, match.index + match[0].length - 1);

      classes.push({
        name: match[4],
        methods: this.extractClassMethods(classBody),
        properties: this.extractClassProperties(classBody),
        line,
        isExported: !!match[2],
        extends: match[5],
        implements: match[6]?.split(',').map(s => s.trim()),
      });
    }

    return classes;
  }

  private extractPythonClasses(content: string): ClassInfo[] {
    const classes: ClassInfo[] = [];
    const classRegex = /^class\s+(\w+)(?:\(([^)]*)\))?\s*:/gm;
    let match;

    while ((match = classRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      const classBody = this.extractPythonBlock(content, match.index);
      const name = match[1];

      classes.push({
        name,
        methods: this.extractPythonMethods(classBody),
        properties: [],
        line,
        isExported: !name.startsWith('_'),
        extends: match[2]?.split(',')[0]?.trim(),
      });
    }

    return classes;
  }

  private extractGenericClasses(content: string): ClassInfo[] {
    const classes: ClassInfo[] = [];
    const classRegex = /(?:class|struct|type)\s+(\w+)/g;
    let match;

    while ((match = classRegex.exec(content)) !== null) {
      const line = this.getLineNumber(content, match.index);
      classes.push({
        name: match[1],
        methods: [],
        properties: [],
        line,
        isExported: false,
      });
    }

    return classes;
  }

  private extractClassMethods(classBody: string): string[] {
    const methods: string[] = [];
    const methodRegex = /(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?(\w+)\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/g;
    let match;

    while ((match = methodRegex.exec(classBody)) !== null) {
      if (match[1] !== 'constructor') {
        methods.push(match[1]);
      }
    }

    return methods;
  }

  private extractClassProperties(classBody: string): string[] {
    const properties: string[] = [];
    const propRegex = /(?:private|public|protected|readonly|static)?\s*(\w+)\s*(?::\s*[^;=]+)?(?:\s*=\s*[^;]+)?;/g;
    let match;

    while ((match = propRegex.exec(classBody)) !== null) {
      properties.push(match[1]);
    }

    return properties;
  }

  private extractPythonMethods(classBody: string): string[] {
    const methods: string[] = [];
    const methodRegex = /def\s+(\w+)\s*\(/g;
    let match;

    while ((match = methodRegex.exec(classBody)) !== null) {
      methods.push(match[1]);
    }

    return methods;
  }

  /**
   * Extract imports
   */
  private extractImports(content: string, language: SupportedLanguage): ImportInfo[] {
    const imports: ImportInfo[] = [];
    const config = getLanguageConfig(language);

    for (const pattern of config.importPatterns) {
      const regex = new RegExp(pattern.source, pattern.flags);
      let match;

      while ((match = regex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        const source = match[match.length - 1] || match[1];
        const isDynamic = match[0].includes('import(') || match[0].includes('require(');

        const specifiers: string[] = [];
        for (let i = 1; i < match.length - 1; i++) {
          if (match[i]) {
            const cleaned = match[i].replace(/[{}]/g, '').trim();
            if (cleaned && !cleaned.includes('*')) {
              specifiers.push(...cleaned.split(',').map(s => s.trim()).filter(Boolean));
            }
          }
        }

        imports.push({
          source,
          specifiers,
          isDefault: !match[0].includes('{') && !match[0].includes('*'),
          isDynamic,
          line,
        });
      }
    }

    return imports;
  }

  /**
   * Extract exports
   */
  private extractExports(content: string, language: SupportedLanguage): ExportInfo[] {
    const exports: ExportInfo[] = [];

    if (language === 'typescript' || language === 'javascript') {
      // Named exports
      const namedExportRegex = /^export\s+(?:async\s+)?(function|class|const|let|var|interface|type|enum)\s+(\w+)/gm;
      let match;

      while ((match = namedExportRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        exports.push({
          name: match[2],
          type: match[1] as ExportInfo['type'],
          line,
        });
      }

      // Default export
      const defaultExportRegex = /^export\s+default\s+(?:(function|class)\s+)?(\w+)?/gm;
      while ((match = defaultExportRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        exports.push({
          name: match[2] || 'default',
          type: 'default',
          line,
        });
      }

      // Re-exports
      const reExportRegex = /^export\s+(?:\{[^}]+\}|\*)\s+from\s+['"]([^'"]+)['"]/gm;
      while ((match = reExportRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        exports.push({
          name: match[1],
          type: 're-export',
          line,
        });
      }
    }

    return exports;
  }

  /**
   * Extract variable declarations
   */
  private extractVariables(content: string, language: SupportedLanguage): VariableInfo[] {
    const variables: VariableInfo[] = [];

    if (language === 'typescript' || language === 'javascript') {
      const varRegex = /^(\s*)(export\s+)?(const|let|var)\s+(\w+)(?:\s*:\s*([^=;]+))?/gm;
      let match;

      while ((match = varRegex.exec(content)) !== null) {
        // Skip if it's a function assignment (handled in extractFunctions)
        const restOfLine = content.slice(match.index + match[0].length, content.indexOf('\n', match.index));
        if (restOfLine.includes('=>') || restOfLine.includes('function')) {
          continue;
        }

        const line = this.getLineNumber(content, match.index);
        variables.push({
          name: match[4],
          type: match[5]?.trim(),
          isExported: !!match[2],
          isConst: match[3] === 'const',
          line,
        });
      }
    }

    return variables;
  }

  /**
   * Extract type definitions
   */
  private extractTypes(content: string, language: SupportedLanguage): TypeInfo[] {
    const types: TypeInfo[] = [];

    if (language === 'typescript') {
      // Interfaces
      const interfaceRegex = /^(\s*)(export\s+)?interface\s+(\w+)/gm;
      let match;

      while ((match = interfaceRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        types.push({
          name: match[3],
          kind: 'interface',
          isExported: !!match[2],
          line,
        });
      }

      // Type aliases
      const typeRegex = /^(\s*)(export\s+)?type\s+(\w+)/gm;
      while ((match = typeRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        types.push({
          name: match[3],
          kind: 'type',
          isExported: !!match[2],
          line,
        });
      }

      // Enums
      const enumRegex = /^(\s*)(export\s+)?enum\s+(\w+)/gm;
      while ((match = enumRegex.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        types.push({
          name: match[3],
          kind: 'enum',
          isExported: !!match[2],
          line,
        });
      }
    }

    return types;
  }

  /**
   * Generate a human-readable text summary
   */
  private generateTextSummary(summary: SemanticSummary): string {
    const parts: string[] = [];

    if (summary.exports.length > 0) {
      const exportNames = summary.exports.map(e => e.name).join(', ');
      parts.push(`Exports: ${exportNames}`);
    }

    if (summary.classes.length > 0) {
      for (const cls of summary.classes) {
        let classDesc = `Class ${cls.name}`;
        if (cls.extends) classDesc += ` extends ${cls.extends}`;
        if (cls.methods.length > 0) {
          classDesc += ` (methods: ${cls.methods.join(', ')})`;
        }
        parts.push(classDesc);
      }
    }

    if (summary.functions.length > 0) {
      const funcs = summary.functions
        .filter(f => f.isExported || !f.name.startsWith('_'))
        .map(f => {
          let desc = f.name;
          if (f.isAsync) desc = 'async ' + desc;
          if (f.params.length > 0) desc += `(${f.params.join(', ')})`;
          if (f.returnType) desc += `: ${f.returnType}`;
          return desc;
        });
      if (funcs.length > 0) {
        parts.push(`Functions: ${funcs.join('; ')}`);
      }
    }

    if (summary.types.length > 0) {
      const typeNames = summary.types.map(t => `${t.kind} ${t.name}`).join(', ');
      parts.push(`Types: ${typeNames}`);
    }

    if (summary.imports.length > 0) {
      const deps = [...new Set(summary.imports.map(i => i.source))];
      parts.push(`Dependencies: ${deps.join(', ')}`);
    }

    return parts.join('\n');
  }

  // Helper methods
  private getLineNumber(content: string, index: number): number {
    return content.slice(0, index).split('\n').length;
  }

  private parseParams(paramString: string): string[] {
    if (!paramString.trim()) return [];
    return paramString
      .split(',')
      .map(p => p.split(':')[0].split('=')[0].trim())
      .filter(p => p && !p.startsWith('...'));
  }

  private extractBlock(content: string, startIndex: number): string {
    let depth = 1;
    let i = startIndex + 1;

    while (i < content.length && depth > 0) {
      if (content[i] === '{') depth++;
      if (content[i] === '}') depth--;
      i++;
    }

    return content.slice(startIndex, i);
  }

  private extractPythonBlock(content: string, startIndex: number): string {
    const lines = content.slice(startIndex).split('\n');
    const firstLine = lines[0];
    const baseIndent = firstLine.match(/^(\s*)/)?.[1].length ?? 0;

    let endLine = 1;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '') continue;
      const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
      if (indent <= baseIndent && line.trim() !== '') break;
      endLine = i + 1;
    }

    return lines.slice(0, endLine).join('\n');
  }

  private estimateComplexity(content: string, startIndex: number): number {
    const block = this.extractBlock(content, content.indexOf('{', startIndex));
    let complexity = 1;

    // Count control flow statements
    const patterns = [/\bif\b/g, /\belse\b/g, /\bfor\b/g, /\bwhile\b/g, /\bswitch\b/g, /\bcatch\b/g, /\?\s*[^:]/g];

    for (const pattern of patterns) {
      const matches = block.match(pattern);
      complexity += matches?.length ?? 0;
    }

    return complexity;
  }
}
