import { Edge } from 'edge.js'

/**
 * Mount location is resolved relative to this module using `new URL`,
 * following the official edge.js getting-started guide.
 * In dev (tsx) this resolves to `<root>/views`; in prod (node dist/src/server.js)
 * it resolves to `<root>/dist/views`, which the build copies via scripts/copy-assets.mjs.
 */
export function createViewRenderer(): Edge {
  const edge = Edge.create({ cache: process.env.NODE_ENV === 'production' })
  edge.mount(new URL('../views', import.meta.url))
  return edge
}

export type ViewRenderer = Edge
