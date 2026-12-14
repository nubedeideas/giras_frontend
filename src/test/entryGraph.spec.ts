import { describe, expect, it } from 'vitest'

// Grafo de imports estáticos sin build (spec 2026-12-14-landing-ligera, §6.1, parte de F1): lo
// que se alcanza desde `main.ts` acaba en el chunk de entrada que descarga cualquier página
// pública. Solo se siguen imports estáticos; `import type` e `import()` no cuentan.
// (Se lee con ?raw, como test/indexHtml.spec.ts: el proyecto no tiene @types/node.)

const sources = import.meta.glob('/src/**/*.{ts,vue}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const stripComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * Especificadores de los imports estáticos de un archivo. La cláusula solo admite identificadores,
 * llaves, comas y `* as`, para que un `export type X = {…}` no se trague el import siguiente.
 */
function staticSpecifiers(code: string): string[] {
  const out: string[] = []
  const text = stripComments(code)
  const re =
    /(?:^|[\s;}])(import|export)\s+(type\s+)?([\w$*{},\s]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]/g
  for (const m of text.matchAll(re)) {
    if (m[5]) {
      out.push(m[5])
      continue
    }
    if (m[2]) continue // import type / export type
    // `import { type A, type B } from`: todo tipos, se borra al compilar.
    const names = m[3].replace(/[{}]/g, '').split(',').map((n) => n.trim()).filter(Boolean)
    if (names.length && names.every((n) => n.startsWith('type '))) continue
    out.push(m[4])
  }
  return out
}

function dirname(file: string) {
  return file.slice(0, file.lastIndexOf('/'))
}

function normalizePath(path: string) {
  const parts: string[] = []
  for (const p of path.split('/')) {
    if (p === '..') parts.pop()
    else if (p !== '.' && p !== '') parts.push(p)
  }
  return '/' + parts.join('/')
}

/** Archivo de `src` (clave del glob) o, si es un paquete, `pkg:<nombre>`. `null` = css, svg… */
function resolve(from: string, spec: string): string | null {
  const bare = spec.split('?')[0]
  let base: string
  if (bare.startsWith('@/')) base = '/src/' + bare.slice(2)
  else if (bare.startsWith('.')) base = normalizePath(`${dirname(from)}/${bare}`)
  else if (bare.startsWith('/')) base = bare
  else {
    const name = bare.startsWith('@') ? bare.split('/').slice(0, 2).join('/') : bare.split('/')[0]
    return `pkg:${name}`
  }
  for (const c of [base, `${base}.ts`, `${base}.vue`, `${base}/index.ts`]) {
    if (c in sources) return c
  }
  if (/\.(css|svg|png|jpe?g|webp|json|html)$/.test(base)) return null
  throw new Error(`No resuelvo «${spec}» desde ${from}`)
}

function reachable(root: string): Set<string> {
  const seen = new Set<string>()
  const stack = [root]
  while (stack.length) {
    const file = stack.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    if (file.startsWith('pkg:')) continue
    const code = sources[file]
    if (code === undefined) throw new Error(`No existe ${file}`)
    for (const spec of staticSpecifiers(code)) {
      const dep = resolve(file, spec)
      if (dep) stack.push(dep)
    }
  }
  return seen
}

/** Rutas de producción alcanzadas que caen en alguno de los prohibidos. */
function forbiddenIn(graph: Set<string>, forbidden: (f: string) => boolean) {
  return [...graph].filter(forbidden).sort()
}

const isStore = (f: string) => f.startsWith('/src/stores/')
const isLuxon = (f: string) => f === 'pkg:luxon'
const isApiClient = (f: string) => f === '/src/utils/apiClient.ts'
const isAppLayout = (f: string) => f === '/src/layouts/AppLayout.vue'
const isAppComposable = (f: string) =>
  f.startsWith('/src/composables/') && f !== '/src/composables/useConsent.ts'

describe('lector del grafo', () => {
  it('distingue imports estáticos de tipos e import() dinámicos', () => {
    const code = [
      "import { a } from './a'",
      "import type { B } from './b'",
      "import { type C, type D } from './c'",
      "import { type E, f } from './e'",
      "export type G = { x: 1 }",
      "import H from '@/h'",
      "export { i } from './i'",
      "import './side.css'",
      "const lazy = () => import('./lazy')",
      '// import { nope } from "./comment"',
      'import {',
      '  multi,',
      '  line,',
      "} from 'pkg'",
    ].join('\n')
    expect(staticSpecifiers(code)).toEqual(['./a', './e', '@/h', './i', './side.css', 'pkg'])
  })

  it('control positivo: AppLayout sí alcanza la store de sesión, luxon y apiClient', () => {
    const graph = reachable('/src/layouts/AppLayout.vue')
    expect(graph.has('/src/stores/auth.ts')).toBe(true)
    expect(graph.has('pkg:luxon')).toBe(true)
    expect(graph.has('/src/utils/apiClient.ts')).toBe(true)
  })

  it('control positivo: main.ts alcanza App, el router, i18n y la landing no (es perezosa)', () => {
    const graph = reachable('/src/main.ts')
    expect(graph.has('/src/App.vue')).toBe(true)
    expect(graph.has('/src/router/index.ts')).toBe(true)
    expect(graph.has('/src/i18n/index.ts')).toBe(true)
    expect(graph.has('/src/utils/sessionKeys.ts')).toBe(true)
    expect(graph.has('/src/views/LandingView.vue')).toBe(false)
  })
})

describe('chunk de entrada (F1)', () => {
  const graph = reachable('/src/main.ts')

  it('main.ts no alcanza ninguna store', () => {
    expect(forbiddenIn(graph, isStore)).toEqual([])
  })

  it('main.ts no alcanza luxon', () => {
    expect(forbiddenIn(graph, isLuxon)).toEqual([])
  })

  it('main.ts no alcanza apiClient ni AppLayout', () => {
    expect(forbiddenIn(graph, (f) => isApiClient(f) || isAppLayout(f))).toEqual([])
  })

  it('main.ts no alcanza composables de la app (salvo useConsent)', () => {
    expect(forbiddenIn(graph, isAppComposable)).toEqual([])
  })
})

describe('páginas públicas (F1)', () => {
  it.each([
    '/src/views/LandingView.vue',
    '/src/views/TourManagersLandingView.vue',
    '/src/views/NotFoundView.vue',
    '/src/views/SupportView.vue',
    '/src/views/TermsView.vue',
    '/src/views/PrivacyView.vue',
    '/src/layouts/PublicLayout.vue',
  ])('%s no alcanza stores, luxon ni AppLayout', (root) => {
    const graph = reachable(root)
    expect(forbiddenIn(graph, (f) => isStore(f) || isLuxon(f) || isAppLayout(f))).toEqual([])
  })
})
