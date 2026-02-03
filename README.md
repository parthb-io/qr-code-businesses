# Context Cache

A token-efficient context caching system for iterative development. Reduces token usage by 60-80% by intelligently caching file content, generating semantic summaries, and tracking dependencies.

## Features

- **File Hash Index**: Tracks all project files using content hashes (xxHash) for fast change detection
- **Semantic Analyzer**: Generates compact summaries of code files (functions, classes, exports, imports)
- **Dependency Graph**: Tracks import/require relationships between files
- **Context Builder**: Assembles optimized context within a configurable token budget
- **CLI Tool**: Command-line interface for initialization, context generation, and status

## Installation

```bash
npm install
npm run build
```

## CLI Usage

### Initialize Cache

```bash
# Initialize in current directory
npx ctx-cache init

# Initialize with custom options
npx ctx-cache init --dir /path/to/project --budget 50000
```

### Scan for Changes

```bash
# Scan and update cache
npx ctx-cache scan

# Scan without analysis
npx ctx-cache scan --no-analyze
```

### Generate Context

```bash
# Generate optimized context
npx ctx-cache context

# Generate context for specific files
npx ctx-cache context -f src/main.ts,src/utils.ts

# Generate with custom token budget
npx ctx-cache context -b 50000

# Output to file
npx ctx-cache context -o context.txt

# Output as JSON
npx ctx-cache context --json -o context.json
```

### Check Status

```bash
# Show cache status
npx ctx-cache status

# Include dependency statistics
npx ctx-cache status --deps

# Check for circular dependencies
npx ctx-cache status --circular
```

### Find Related Files

```bash
# Find files related to a specific file
npx ctx-cache related src/main.ts

# Limit traversal depth
npx ctx-cache related src/main.ts --depth 3
```

### Find Affected Files

```bash
# Find files affected by changes
npx ctx-cache affected src/api.ts src/types.ts
```

### Rebuild Cache

```bash
# Full rebuild
npx ctx-cache rebuild
```

### Clear Cache

```bash
# Clear cache (requires --force)
npx ctx-cache clear --force
```

## Programmatic Usage

```typescript
import { CacheManager } from 'context-cache';

// Initialize
const manager = new CacheManager('/path/to/project', {
  defaultTokenBudget: 100000,
});
await manager.initialize();

// Scan for changes
const { changes, analyzed } = await manager.scan();

// Generate context
const context = manager.generateContext({
  maxTokens: 50000,
  includeFullContent: true,
});

// Generate context for specific files
const focusedContext = manager.generateContextForFiles(
  ['src/main.ts', 'src/utils.ts'],
  { maxTokens: 30000 }
);

// Export context
const contextString = manager.exportContext(context);

// Get statistics
const stats = manager.getStats();
console.log(`Potential savings: ${stats.savingsPercent}%`);

// Close when done
manager.close();
```

## Configuration

The cache stores its data in `.ctx-cache/` directory. Configuration options:

| Option | Default | Description |
|--------|---------|-------------|
| `includePatterns` | `['**/*.ts', '**/*.js', ...]` | Glob patterns for files to include |
| `excludePatterns` | `['**/node_modules/**', ...]` | Glob patterns for files to exclude |
| `maxFileSize` | `1MB` | Maximum file size to process |
| `defaultTokenBudget` | `100000` | Default token budget for context generation |

## How It Works

1. **Indexing**: Files are hashed using xxHash for fast change detection
2. **Analysis**: Each file is parsed to extract semantic information (functions, classes, imports, exports)
3. **Dependency Tracking**: Import relationships are resolved to build a dependency graph
4. **Context Building**: Files are scored by relevance and selected within the token budget
5. **Optimization**: High-priority files get full content; others get compact summaries

## Supported Languages

- TypeScript/JavaScript
- Python
- Go
- Rust
- Java
- C/C++

## License

MIT
