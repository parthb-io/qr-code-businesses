import type { VercelRequest, VercelResponse } from '@vercel/node';
import { estimateTokens, formatTokens } from '../src/utils/tokens';
import { detectLanguage } from '../src/utils/language';

interface AnalyzeRequest {
  content: string;
  filename?: string;
}

interface AnalyzeResponse {
  filename?: string;
  language: string;
  tokens: number;
  formattedTokens: string;
  lines: number;
  characters: number;
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  // CORS headers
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
    const { content, filename } = req.body as AnalyzeRequest;

    if (!content) {
      return res.status(400).json({ error: 'Content is required' });
    }

    const language = filename ? detectLanguage(filename) : 'unknown';
    const tokens = estimateTokens(content, language);

    const response: AnalyzeResponse = {
      filename,
      language,
      tokens,
      formattedTokens: formatTokens(tokens),
      lines: content.split('\n').length,
      characters: content.length,
    };

    return res.status(200).json(response);
  } catch (error) {
    return res.status(500).json({
      error: 'Analysis failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}
