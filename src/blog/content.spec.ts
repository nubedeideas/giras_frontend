import { describe, expect, it } from 'vitest'
import { sources, staticSpecifiers, dynamicSpecifiers } from '@/test/importGraph'
import { splitFrontmatter, validateMeta } from './build/frontmatter'
import { renderMarkdown } from './build/markdown'

// Contenido real del blog: una errata en un .md (subido desde la web de GitHub, por ejemplo) falla
// ya en el paso de tests del CI. Las portadas no se comprueban aquí: lo hace el build.
const articles = import.meta.glob('/content/blog/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('content/blog', () => {
  const files = Object.entries(articles)

  // Sin artículos, una suite vacía haría fallar a Vitest.
  if (!files.length) it('sin artículos todavía', () => expect(files).toEqual([]))

  it.each(files)('%s es válido', (path, raw) => {
    const name = path.slice(path.lastIndexOf('/') + 1)
    const split = splitFrontmatter(raw)
    expect(split.error).toBeNull()
    const meta = validateMeta(split.data, { file: name })
    const body = renderMarkdown(split.body)
    expect([...meta.errors, ...body.errors]).toEqual([])
  })
})

describe('el cliente no importa el código de build del blog', () => {
  const isAllowed = (f: string) =>
    f.startsWith('/src/blog/build/') || f.endsWith('.spec.ts') || f.startsWith('/src/test/')
  const forbidden = (spec: string) =>
    /^(markdown-it|yaml)(\/|$)/.test(spec) ||
    spec.startsWith('@/blog/build') ||
    /(^|\/)build\//.test(spec)

  it('ningún archivo de src fuera de src/blog/build importa markdown-it, yaml ni blog/build', () => {
    const offenders = Object.keys(sources)
      .filter((f) => !isAllowed(f))
      .filter((f) =>
        [...staticSpecifiers(sources[f]), ...dynamicSpecifiers(sources[f])].some(forbidden)
      )
    expect(offenders).toEqual([])
  })

  it('control positivo: el detector ve los imports de src/blog/build', () => {
    const md = staticSpecifiers(sources['/src/blog/build/markdown.ts'])
    expect(md.some(forbidden)).toBe(true)
    expect(forbidden('./build/markdown')).toBe(true)
    expect(forbidden('@/blog/routes')).toBe(false)
  })
})
