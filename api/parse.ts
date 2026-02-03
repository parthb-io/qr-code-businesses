import type { VercelRequest, VercelResponse } from '@vercel/node';
import { detectLanguage } from '../src/utils/language';
import { estimateTokens } from '../src/utils/tokens';

interface ParseRequest {
  content: string;
  filename?: string;
}

interface FunctionInfo {
  name: string;
  line: number;
  isAsync: boolean;
  isExported: boolean;
}

interface ClassInfo {
  name: string;
  line: number;
  methods: string[];
  isExported: boolean;
}

interface ImportInfo {
  source: string;
  line: number;
}

interface ExportInfo {
  name: string;
  type: string;
  line: number;
}

function extractFunctions(content: string, language: string): FunctionInfo[] {
  const functions: FunctionInfo[] = [];
  const lines = content.split('\n');

  if (language === 'typescript' || language === 'javascript') {
    const funcRegex = /^(\s*)(export\s+)?(async\s+)?function\s+(\w+)/gm;
    let match;
    while ((match = funcRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      functions.push({
        name: match[4],
        line,
        isAsync: !!match[3],
        isExported: !!match[2],
      });
    }

    // Arrow functions
    const arrowRegex = /^(\s*)(export\s+)?(const|let)\s+(\w+)\s*=\s*(async\s+)?\([^)]*\)\s*=>/gm;
    while ((match = arrowRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      functions.push({
        name: match[4],
        line,
        isAsync: !!match[5],
        isExported: !!match[2],
      });
    }
  } else if (language === 'python') {
    const funcRegex = /^(async\s+)?def\s+(\w+)\s*\(/gm;
    let match;
    while ((match = funcRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      functions.push({
        name: match[2],
        line,
        isAsync: !!match[1],
        isExported: !match[2].startsWith('_'),
      });
    }
  }

  return functions;
}

function extractClasses(content: string, language: string): ClassInfo[] {
  const classes: ClassInfo[] = [];

  if (language === 'typescript' || language === 'javascript') {
    const classRegex = /^(\s*)(export\s+)?class\s+(\w+)/gm;
    let match;
    while ((match = classRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      const methods: string[] = [];

      // Extract methods from class body
      const classStart = content.indexOf('{', match.index);
      if (classStart !== -1) {
        let depth = 1;
        let i = classStart + 1;
        while (i < content.length && depth > 0) {
          if (content[i] === '{') depth++;
          if (content[i] === '}') depth--;
          i++;
        }
        const classBody = content.slice(classStart, i);
        const methodRegex = /(?:async\s+)?(\w+)\s*\([^)]*\)\s*\{/g;
        let methodMatch;
        while ((methodMatch = methodRegex.exec(classBody)) !== null) {
          if (methodMatch[1] !== 'constructor' && methodMatch[1] !== 'if' && methodMatch[1] !== 'for') {
            methods.push(methodMatch[1]);
          }
        }
      }

      classes.push({
        name: match[3],
        line,
        methods,
        isExported: !!match[2],
      });
    }
  } else if (language === 'python') {
    const classRegex = /^class\s+(\w+)/gm;
    let match;
    while ((match = classRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      classes.push({
        name: match[1],
        line,
        methods: [],
        isExported: !match[1].startsWith('_'),
      });
    }
  }

  return classes;
}

function extractImports(content: string, language: string): ImportInfo[] {
  const imports: ImportInfo[] = [];

  if (language === 'typescript' || language === 'javascript') {
    const importRegex = /import\s+.*?\s+from\s+['"]([^'"]+)['"]/g;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      imports.push({ source: match[1], line });
    }

    const requireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = requireRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      imports.push({ source: match[1], line });
    }
  } else if (language === 'python') {
    const importRegex = /^(?:from\s+(\S+)\s+)?import\s+/gm;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      imports.push({ source: match[1] || 'module', line });
    }
  }

  return imports;
}

function extractExports(content: string, language: string): ExportInfo[] {
  const exports: ExportInfo[] = [];

  if (language === 'typescript' || language === 'javascript') {
    const exportRegex = /^export\s+(?:default\s+)?(function|class|const|let|var|interface|type|enum)\s+(\w+)/gm;
    let match;
    while ((match = exportRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      exports.push({
        name: match[2],
        type: match[1],
        line,
      });
    }
  }

  return exports;
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { content, filename } = req.body as ParseRequest;

    if (!content) {
      return res.status(400).json({ error: 'Content is required' });
    }

    const language = filename ? detectLanguage(filename) : 'unknown';

    const summary = {
      filename,
      language,
      tokens: estimateTokens(content, language),
      functions: extractFunctions(content, language),
      classes: extractClasses(content, language),
      imports: extractImports(content, language),
      exports: extractExports(content, language),
    };

    return res.status(200).json(summary);
  } catch (error) {
    return res.status(500).json({
      error: 'Parse failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}
