/**
 * Language detection and configuration utilities
 */

import * as path from 'path';
import type { SupportedLanguage, LanguageConfig } from '../types';

const LANGUAGE_CONFIGS: Record<SupportedLanguage, LanguageConfig> = {
  typescript: {
    extensions: ['.ts', '.tsx', '.mts', '.cts'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /import\s+(?:type\s+)?(?:(\{[^}]+\})|(\*\s+as\s+\w+)|(\w+))(?:\s*,\s*(?:(\{[^}]+\})|(\w+)))?\s+from\s+['"]([^'"]+)['"]/g,
      /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ],
    exportPatterns: [
      /export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+(\w+)/g,
      /export\s+\{([^}]+)\}/g,
      /export\s+\*\s+from\s+['"]([^'"]+)['"]/g,
    ],
  },
  javascript: {
    extensions: ['.js', '.jsx', '.mjs', '.cjs'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /import\s+(?:(\{[^}]+\})|(\*\s+as\s+\w+)|(\w+))(?:\s*,\s*(?:(\{[^}]+\})|(\w+)))?\s+from\s+['"]([^'"]+)['"]/g,
      /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ],
    exportPatterns: [
      /export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+(\w+)/g,
      /export\s+\{([^}]+)\}/g,
      /module\.exports\s*=/g,
    ],
  },
  python: {
    extensions: ['.py', '.pyw', '.pyi'],
    commentSingle: '#',
    commentMultiStart: '"""',
    commentMultiEnd: '"""',
    importPatterns: [
      /^import\s+(\w+(?:\s*,\s*\w+)*)/gm,
      /^from\s+(\S+)\s+import/gm,
    ],
    exportPatterns: [
      /^def\s+(\w+)\s*\(/gm,
      /^class\s+(\w+)/gm,
      /^(\w+)\s*=/gm,
    ],
  },
  go: {
    extensions: ['.go'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /import\s+(?:\(\s*)?["']([^"']+)["']/g,
      /import\s+\w+\s+["']([^"']+)["']/g,
    ],
    exportPatterns: [
      /^func\s+([A-Z]\w*)/gm,
      /^type\s+([A-Z]\w*)/gm,
      /^var\s+([A-Z]\w*)/gm,
      /^const\s+([A-Z]\w*)/gm,
    ],
  },
  rust: {
    extensions: ['.rs'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /use\s+(?:crate::)?([^;{]+)/g,
      /mod\s+(\w+);/g,
    ],
    exportPatterns: [
      /^pub\s+(?:async\s+)?fn\s+(\w+)/gm,
      /^pub\s+struct\s+(\w+)/gm,
      /^pub\s+enum\s+(\w+)/gm,
      /^pub\s+trait\s+(\w+)/gm,
    ],
  },
  java: {
    extensions: ['.java'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /import\s+(?:static\s+)?([^;]+);/g,
    ],
    exportPatterns: [
      /public\s+(?:static\s+)?(?:final\s+)?(?:class|interface|enum)\s+(\w+)/g,
      /public\s+(?:static\s+)?(?:synchronized\s+)?(?:\w+(?:<[^>]+>)?)\s+(\w+)\s*\(/g,
    ],
  },
  c: {
    extensions: ['.c', '.h'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /#include\s*[<"]([^>"]+)[>"]/g,
    ],
    exportPatterns: [
      /^(?:extern\s+)?(?:static\s+)?(?:inline\s+)?(?:\w+\s+\*?\s*)(\w+)\s*\([^)]*\)\s*\{/gm,
    ],
  },
  cpp: {
    extensions: ['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx'],
    commentSingle: '//',
    commentMultiStart: '/*',
    commentMultiEnd: '*/',
    importPatterns: [
      /#include\s*[<"]([^>"]+)[>"]/g,
    ],
    exportPatterns: [
      /^(?:class|struct)\s+(\w+)/gm,
      /^(?:template\s*<[^>]*>\s*)?(?:class|struct)\s+(\w+)/gm,
    ],
  },
  unknown: {
    extensions: [],
    commentSingle: '#',
    commentMultiStart: '',
    commentMultiEnd: '',
    importPatterns: [],
    exportPatterns: [],
  },
};

export function detectLanguage(filePath: string): SupportedLanguage {
  const ext = path.extname(filePath).toLowerCase();

  for (const [lang, config] of Object.entries(LANGUAGE_CONFIGS)) {
    if (config.extensions.includes(ext)) {
      return lang as SupportedLanguage;
    }
  }

  return 'unknown';
}

export function getLanguageConfig(language: SupportedLanguage): LanguageConfig {
  return LANGUAGE_CONFIGS[language] ?? LANGUAGE_CONFIGS.unknown;
}

export function isSourceFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  const allExtensions = Object.values(LANGUAGE_CONFIGS).flatMap(c => c.extensions);
  return allExtensions.includes(ext);
}

export function getFileExtensions(): string[] {
  return Object.values(LANGUAGE_CONFIGS).flatMap(c => c.extensions);
}
