import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: tests drive the Worker through Wrangler themselves.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 30000, hookTimeout: 60000 } });
