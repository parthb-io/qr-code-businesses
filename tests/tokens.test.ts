/**
 * Tests for token estimation utilities
 */

import { estimateTokens, formatTokens, calculateBudget } from '../src/utils/tokens';

describe('Token Utilities', () => {
  describe('estimateTokens', () => {
    it('should return 0 for empty string', () => {
      expect(estimateTokens('')).toBe(0);
    });

    it('should estimate tokens for simple text', () => {
      const text = 'Hello world';
      const tokens = estimateTokens(text);
      expect(tokens).toBeGreaterThan(0);
      expect(tokens).toBeLessThan(10);
    });

    it('should estimate tokens for code', () => {
      const code = `
        function add(a: number, b: number): number {
          return a + b;
        }
      `;
      const tokens = estimateTokens(code, 'typescript');
      expect(tokens).toBeGreaterThan(10);
    });

    it('should use language-specific multipliers', () => {
      const code = 'const x = 1;';
      const tsTokens = estimateTokens(code, 'typescript');
      const pyTokens = estimateTokens(code, 'python');
      // Different multipliers should give slightly different results
      expect(tsTokens).not.toEqual(pyTokens);
    });
  });

  describe('formatTokens', () => {
    it('should format small numbers as-is', () => {
      expect(formatTokens(100)).toBe('100');
      expect(formatTokens(999)).toBe('999');
    });

    it('should format thousands with K suffix', () => {
      expect(formatTokens(1000)).toBe('1.0K');
      expect(formatTokens(5500)).toBe('5.5K');
    });

    it('should format millions with M suffix', () => {
      expect(formatTokens(1000000)).toBe('1.00M');
      expect(formatTokens(2500000)).toBe('2.50M');
    });
  });

  describe('calculateBudget', () => {
    it('should calculate budget correctly', () => {
      const budget = calculateBudget(100, 25);
      expect(budget.total).toBe(100);
      expect(budget.used).toBe(25);
      expect(budget.remaining).toBe(75);
      expect(budget.percentUsed).toBe(25);
    });

    it('should handle zero total', () => {
      const budget = calculateBudget(0, 0);
      expect(budget.percentUsed).toBe(0);
    });

    it('should not go negative on remaining', () => {
      const budget = calculateBudget(100, 150);
      expect(budget.remaining).toBe(0);
    });
  });
});
