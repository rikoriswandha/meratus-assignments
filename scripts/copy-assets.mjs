import { cpSync } from 'node:fs'

// Copy non-TS static assets (edge templates) into the tsc output directory
// so `new URL('../views', import.meta.url)` resolves at runtime in production.
cpSync('views', 'dist/views', { recursive: true })
