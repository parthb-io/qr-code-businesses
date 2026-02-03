/**
 * Token estimation utilities
 * Uses a simple approximation based on character/word counts
 */

// Average tokens per character for code (approximate)
const TOKENS_PER_CHAR = 0.25;

// More accurate estimates per language
const LANGUAGE_MULTIPLIERS: Record<string, number> = {
  typescript: 0.28,
  javascript: 0.28,
  python: 0.22,
  go: 0.25,
  rust: 0.30,
  java: 0.32,
  c: 0.24,
  cpp: 0.26,
  unknown: 0.25,
};

/**
 * Estimate token count for a string
 */
export function estimateTokens(content: string, language = 'unknown'): number {
  if (!content) return 0;

  const multiplier = LANGUAGE_MULTIPLIERS[language] ?? TOKENS_PER_CHAR;

  // Count characters (excluding excessive whitespace)
  const normalized = content.replace(/\s+/g, ' ');
  const charCount = normalized.length;

  // Count words for better accuracy
  const words = content.split(/\s+/).filter(w => w.length > 0);
  const wordCount = words.length;

  // Combine character and word-based estimates
  const charBasedEstimate = charCount * multiplier;
  const wordBasedEstimate = wordCount * 1.3; // Average ~1.3 tokens per word

  // Use weighted average
  return Math.ceil((charBasedEstimate + wordBasedEstimate) / 2);
}

/**
 * Estimate tokens for a summary structure
 */
export function estimateSummaryTokens(summary: {
  functions?: unknown[];
  classes?: unknown[];
  imports?: unknown[];
  exports?: unknown[];
  variables?: unknown[];
  types?: unknown[];
  summary?: string;
}): number {
  let tokens = 0;

  // Rough estimates for each section
  tokens += (summary.functions?.length ?? 0) * 15;
  tokens += (summary.classes?.length ?? 0) * 25;
  tokens += (summary.imports?.length ?? 0) * 8;
  tokens += (summary.exports?.length ?? 0) * 5;
  tokens += (summary.variables?.length ?? 0) * 8;
  tokens += (summary.types?.length ?? 0) * 10;

  if (summary.summary) {
    tokens += estimateTokens(summary.summary);
  }

  return tokens;
}

/**
 * Format token count for display
 */
export function formatTokens(count: number): string {
  if (count < 1000) {
    return count.toString();
  } else if (count < 1000000) {
    return `${(count / 1000).toFixed(1)}K`;
  } else {
    return `${(count / 1000000).toFixed(2)}M`;
  }
}

/**
 * Calculate token budget allocation
 */
export interface TokenBudget {
  total: number;
  used: number;
  remaining: number;
  percentUsed: number;
}

export function calculateBudget(total: number, used: number): TokenBudget {
  return {
    total,
    used,
    remaining: Math.max(0, total - used),
    percentUsed: total > 0 ? Math.round((used / total) * 100) : 0,
  };
}
