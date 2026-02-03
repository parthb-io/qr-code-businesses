/**
 * Tests for language detection utilities
 */

import { detectLanguage, isSourceFile, getLanguageConfig } from '../src/utils/language';

describe('Language Utilities', () => {
  describe('detectLanguage', () => {
    it('should detect TypeScript files', () => {
      expect(detectLanguage('file.ts')).toBe('typescript');
      expect(detectLanguage('file.tsx')).toBe('typescript');
      expect(detectLanguage('/path/to/file.ts')).toBe('typescript');
    });

    it('should detect JavaScript files', () => {
      expect(detectLanguage('file.js')).toBe('javascript');
      expect(detectLanguage('file.jsx')).toBe('javascript');
      expect(detectLanguage('file.mjs')).toBe('javascript');
    });

    it('should detect Python files', () => {
      expect(detectLanguage('file.py')).toBe('python');
      expect(detectLanguage('file.pyi')).toBe('python');
    });

    it('should detect Go files', () => {
      expect(detectLanguage('file.go')).toBe('go');
    });

    it('should detect Rust files', () => {
      expect(detectLanguage('file.rs')).toBe('rust');
    });

    it('should detect Java files', () => {
      expect(detectLanguage('file.java')).toBe('java');
    });

    it('should detect C/C++ files', () => {
      expect(detectLanguage('file.c')).toBe('c');
      expect(detectLanguage('file.h')).toBe('c');
      expect(detectLanguage('file.cpp')).toBe('cpp');
      expect(detectLanguage('file.hpp')).toBe('cpp');
    });

    it('should return unknown for unsupported files', () => {
      expect(detectLanguage('file.txt')).toBe('unknown');
      expect(detectLanguage('file.md')).toBe('unknown');
      expect(detectLanguage('file')).toBe('unknown');
    });
  });

  describe('isSourceFile', () => {
    it('should return true for source files', () => {
      expect(isSourceFile('file.ts')).toBe(true);
      expect(isSourceFile('file.js')).toBe(true);
      expect(isSourceFile('file.py')).toBe(true);
    });

    it('should return false for non-source files', () => {
      expect(isSourceFile('file.txt')).toBe(false);
      expect(isSourceFile('file.md')).toBe(false);
      expect(isSourceFile('file.json')).toBe(false);
    });
  });

  describe('getLanguageConfig', () => {
    it('should return config for known languages', () => {
      const tsConfig = getLanguageConfig('typescript');
      expect(tsConfig.extensions).toContain('.ts');
      expect(tsConfig.commentSingle).toBe('//');
    });

    it('should return default config for unknown language', () => {
      const config = getLanguageConfig('unknown');
      expect(config.extensions).toEqual([]);
    });
  });
});
