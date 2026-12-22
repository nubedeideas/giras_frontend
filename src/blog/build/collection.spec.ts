import { describe, expect, it } from 'vitest'
import { blogFixture, blogFixtureFiles } from '@/test/blogFixtures'
import { buildCollection, type BlogSourceFile } from './collection'
import { BlogContentError } from './errors'

const TODAY = '2026-12-14'
const base = { includeDrafts: false, today: TODAY }

function md(slug: string, fm: Record<string, string | boolean>, body = 'Texto.'): BlogSourceFile {
  const lines = Object.entries({
    title: `Artículo ${slug}`,
    description: 'Descripción de prueba con la longitud mínima de cincuenta caracteres.',
    slug,
    date: '2026-12-01',
    author: 'giras',
    cover: `/blog/${slug}.jpg`,
    coverAlt: 'Portada',
    ...fm,
  }).map(([k, v]) => `${k}: ${typeof v === 'string' ? JSON.stringify(v) : v}`)
  return { name: `${slug}.md`, raw: `---\n${lines.join('\n')}\n---\n\n${body}\n` }
}

function errorsOf(fn: () => unknown): string[] {
  try {
    fn()
  } catch (e) {
    if (e instanceof BlogContentError) return e.errors
    throw e
  }
  return []
}

describe('buildCollection', () => {
  it('borradores fuera con includeDrafts false y dentro con true', () => {
    const live = buildCollection(blogFixtureFiles, base).posts.map((p) => p.meta.slug)
    expect(live).toEqual(['segundo-articulo', 'primer-articulo'])
    const all = buildCollection(blogFixtureFiles, { ...base, includeDrafts: true }).posts
    expect(all.map((p) => p.meta.slug)).toEqual(['borrador', 'segundo-articulo', 'primer-articulo'])
  })

  it('orden: fecha descendente y, con la misma fecha, slug ascendente', () => {
    const files = [
      md('b', { date: '2026-12-01' }),
      md('a', { date: '2026-12-01' }),
      md('c', { date: '2026-12-05' }),
    ]
    expect(buildCollection(files, base).posts.map((p) => p.meta.slug)).toEqual(['c', 'a', 'b'])
  })

  it('devuelve metadatos con minutos de lectura y el HTML', () => {
    const [post] = buildCollection([blogFixture('primer-articulo.md')], base).posts
    expect(post.meta).toMatchObject({
      slug: 'primer-articulo',
      tags: ['logística'],
      readingMinutes: 1,
      wordCount: expect.any(Number),
      publishedTime: '2026-11-30T00:00:00+01:00',
      modifiedTime: '2026-11-30T00:00:00+01:00',
    })
    expect(post.html).toContain('<h2 id="como-enviarlo">')
    expect(post.html).toContain('&lt;script&gt;')
    expect(post.meta.wordCount).toBeGreaterThan(0)
    // Sin sección de preguntas frecuentes.
    expect(post.faq).toEqual([])
  })

  it('slug repetido → error', () => {
    const errors = errorsOf(() => buildCollection([md('a', {}), md('a', {})], base))
    expect(errors).toEqual([expect.stringMatching(/^a\.md: slug: «a» repetido/)])
  })

  it('portada inexistente: error en un publicado, nada en un borrador', () => {
    const coverExists = () => false
    expect(errorsOf(() => buildCollection([md('a', {})], { ...base, coverExists }))).toEqual([
      'a.md: cover: no existe public/blog/a.jpg',
    ])
    const draft = md('a', { draft: true })
    expect(errorsOf(() => buildCollection([draft], { ...base, coverExists }))).toEqual([])
  })

  it('errores de varios archivos juntos, incluido el cuerpo', () => {
    const errors = errorsOf(() =>
      buildCollection([md('a', { author: 'x' }), md('b', {}, '# H1')], base)
    )
    expect(errors).toHaveLength(2)
    expect(errors[0]).toMatch(/^a\.md: author:/)
    expect(errors[1]).toMatch(/^b\.md: cuerpo: h1 en el cuerpo/)
  })

  it('avisos (no errores): fecha futura, portada > 400 KB y título > 60', () => {
    const { posts, warnings } = buildCollection(
      [md('a', { date: '2026-12-20', title: 'x'.repeat(61) })],
      { ...base, coverExists: () => true, coverBytes: () => 500 * 1024 }
    )
    expect(posts).toHaveLength(1)
    expect(warnings).toHaveLength(3)
    expect(warnings.join('\n')).toMatch(/title: 61 caracteres/)
    expect(warnings.join('\n')).toMatch(/cover: pesa 500 KB/)
    expect(warnings.join('\n')).toMatch(/date: 2026-12-20 es posterior a hoy/)
  })
})
