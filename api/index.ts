import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  return res.status(200).json({
    name: 'Context Cache API',
    version: '1.0.0',
    description: 'Token-efficient context caching for iterative development',
    endpoints: {
      'POST /api/analyze': 'Analyze code content for token count',
      'POST /api/parse': 'Parse code to extract semantic information',
      'GET /api/health': 'Health check endpoint',
    },
    usage: {
      analyze: {
        method: 'POST',
        body: { content: 'string', filename: 'string (optional)' },
        response: { language: 'string', tokens: 'number', lines: 'number' },
      },
      parse: {
        method: 'POST',
        body: { content: 'string', filename: 'string (optional)' },
        response: {
          language: 'string',
          functions: 'FunctionInfo[]',
          classes: 'ClassInfo[]',
          imports: 'ImportInfo[]',
          exports: 'ExportInfo[]',
        },
      },
    },
  });
}
