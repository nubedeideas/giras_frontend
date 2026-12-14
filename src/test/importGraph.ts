// Lector del grafo de imports de `src` sin build (spec 2026-12-14-landing-ligera, §6.1 y §6.2). Lo
// usan test/entryGraph.spec.ts (qué entra en el chunk de entrada) e i18n/scopes.spec.ts (qué
// textos usa cada página pública). Se lee con ?raw, como test/indexHtml.spec.ts: el proyecto no
// tiene @types/node.

export const sources = import.meta.glob('/src/**/*.{ts,vue}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

export const stripComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * Especificadores de los imports estáticos de un archivo. La cláusula solo admite identificadores,
 * llaves, comas y `* as`, para que un `export type X = {…}` no se trague el import siguiente.
 */
export function staticSpecifiers(code: string): string[] {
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
export function resolve(from: string, spec: string): string | null {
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

/** Especificadores de los `import('…')` dinámicos con ruta literal. */
export function dynamicSpecifiers(code: string): string[] {
  return [...stripComments(code).matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1])
}

export interface ReachOptions {
  /** Sigue también los `import()` dinámicos (por defecto, solo los estáticos). */
  dynamic?: boolean
  /** No entra en estos archivos (ni los cuenta). */
  skip?: (file: string) => boolean
}

/** Archivos de `src` (y `pkg:<nombre>`) alcanzables desde `root`. */
export function reachable(root: string, options: ReachOptions = {}): Set<string> {
  const seen = new Set<string>()
  const stack = [root]
  while (stack.length) {
    const file = stack.pop()!
    if (seen.has(file) || options.skip?.(file)) continue
    seen.add(file)
    if (file.startsWith('pkg:')) continue
    const code = sources[file]
    if (code === undefined) throw new Error(`No existe ${file}`)
    const specs = staticSpecifiers(code)
    if (options.dynamic) specs.push(...dynamicSpecifiers(code))
    for (const spec of specs) {
      const dep = resolve(file, spec)
      if (dep) stack.push(dep)
    }
  }
  return seen
}
