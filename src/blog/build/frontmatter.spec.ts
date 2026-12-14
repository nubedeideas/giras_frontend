import { describe, expect, it } from 'vitest'
import { isValidDate, splitFrontmatter, validateMeta } from './frontmatter'

const FULL = {
  title: 'Qué es un day sheet',
  description:
    'Qué debe llevar un day sheet, cuándo enviarlo y cómo hacer que cada persona lo lea.',
  slug: 'que-es-un-day-sheet',
  date: '2026-12-14',
  updated: '2026-12-15',
  author: 'giras',
  cover: '/blog/que-es-un-day-sheet.jpg',
  coverAlt: 'Hoja del día en un móvil',
  tags: ['day sheet', 'logística de gira'],
  draft: false,
}
const FILE = 'que-es-un-day-sheet.md'
const validate = (data: Record<string, unknown>, file = FILE) => validateMeta(data, { file })
const without = (key: string) => {
  const copy: Record<string, unknown> = { ...FULL }
  delete copy[key]
  return copy
}

describe('splitFrontmatter', () => {
  it('separa YAML y cuerpo; una fecha sin comillas sigue siendo texto', () => {
    const raw = '---\ntitle: Hola\ndate: 2026-12-14\n---\n\nCuerpo\n'
    const r = splitFrontmatter(raw)
    expect(r.error).toBeNull()
    expect(r.data).toEqual({ title: 'Hola', date: '2026-12-14' })
    expect(r.body).toBe('\nCuerpo\n')
  })

  it('acepta CRLF y BOM', () => {
    const r = splitFrontmatter('\uFEFF---\r\ntitle: Hola\r\n---\r\nCuerpo')
    expect(r.error).toBeNull()
    expect(r.data).toEqual({ title: 'Hola' })
    expect(r.body).toBe('Cuerpo')
  })

  it('sin bloque --- da un error claro', () => {
    const r = splitFrontmatter('title: Hola\n\nCuerpo')
    expect(r.error).toMatch(/frontmatter/)
  })

  it('YAML roto da error', () => {
    expect(splitFrontmatter('---\ntitle: [a\n---\n').error).toMatch(/YAML no válido/)
  })
})

describe('validateMeta', () => {
  it('frontmatter completo', () => {
    const r = validate(FULL)
    expect(r.errors).toEqual([])
    expect(r.meta).toEqual({ ...FULL })
  })

  it('frontmatter mínimo con valores por defecto', () => {
    const r = validate({ ...without('updated'), tags: undefined, draft: undefined })
    expect(r.errors).toEqual([])
    expect(r.meta).toMatchObject({ tags: [], draft: false, updated: null })
  })

  it.each(['title', 'description', 'slug', 'date', 'author'])('falta %s → error', (key) => {
    const r = validate(without(key))
    expect(r.meta).toBeNull()
    expect(r.errors).toContain(`${FILE}: ${key}: obligatorio`)
  })

  it.each([
    ['slug con mayúsculas', { slug: 'Que-Es' }, 'que-es.md'],
    ['slug con tildes', { slug: 'qué-es' }, 'qué-es.md'],
  ])('%s → error', (_name, patch, file) => {
    const r = validate({ ...FULL, ...patch }, file)
    expect(r.errors.some((e) => e.startsWith(`${file}: slug:`))).toBe(true)
  })

  it('slug distinto del nombre del archivo → error', () => {
    const r = validate({ ...FULL, slug: 'otro-slug' })
    expect(r.errors).toEqual([
      `${FILE}: slug: debe ser igual al nombre del archivo («que-es-un-day-sheet»)`,
    ])
  })

  it('slug «autor» reservado para las páginas de autor → error', () => {
    const r = validate({ ...FULL, slug: 'autor' }, 'autor.md')
    expect(r.meta).toBeNull()
    expect(r.errors).toEqual([
      'autor.md: slug: «autor» está reservado para las páginas de autor (/blog/autor/...)',
    ])
    expect(validate({ ...FULL, slug: 'autores' }, 'autores.md').errors).toEqual([])
  })

  it('fecha imposible y updated anterior → error', () => {
    expect(validate({ ...FULL, date: '2026-02-30' }).errors[0]).toMatch(/: date: /)
    expect(validate({ ...FULL, updated: '2026-12-01' }).errors[0]).toMatch(/: updated: no puede/)
    expect(isValidDate('2028-02-29')).toBe(true)
    expect(isValidDate('2026-2-3')).toBe(false)
  })

  it('autor desconocido → error; eddy existe', () => {
    expect(validate({ ...FULL, author: 'nadie' }).errors[0]).toMatch(/: author: autor desconocido/)
    expect(validate({ ...FULL, author: 'eddy' }).errors).toEqual([])
  })

  it('clave desconocida (errata) → error', () => {
    expect(validate({ ...FULL, drfat: true }).errors).toEqual([
      expect.stringMatching(/^que-es-un-day-sheet\.md: drfat: clave desconocida/),
    ])
  })

  it('portada fuera de /blog/ o en .webp → error', () => {
    expect(validate({ ...FULL, cover: '/img/a.jpg' }).errors[0]).toMatch(/: cover: /)
    expect(validate({ ...FULL, cover: '/blog/a.webp' }).errors[0]).toMatch(/: cover: /)
    expect(validate({ ...FULL, cover: '/blog/a.jpeg' }).errors).toEqual([])
  })

  it('cover sin coverAlt → error', () => {
    expect(validate(without('coverAlt')).errors[0]).toMatch(/: coverAlt: obligatorio/)
    expect(validate({ ...FULL, coverAlt: '  ' }).errors[0]).toMatch(/: coverAlt: obligatorio/)
  })

  it('publicado sin cover → error; borrador sin cover → válido', () => {
    const noCover = { ...without('cover'), coverAlt: undefined }
    expect(validate(noCover).errors).toEqual([`${FILE}: cover: obligatoria si no es borrador`])
    const draft = validate({ ...noCover, draft: true })
    expect(draft.errors).toEqual([])
    expect(draft.meta).toMatchObject({ cover: null, coverAlt: null, draft: true })
  })

  it('varios errores del mismo archivo salen juntos, con archivo y campo', () => {
    const r = validate({ ...FULL, title: '', date: '2026-13-01', author: 'x', drfat: 1 })
    expect(r.meta).toBeNull()
    expect(r.errors.map((e) => e.split(':')[1].trim())).toEqual([
      'drfat',
      'title',
      'date',
      'author',
    ])
    expect(r.errors.every((e) => e.startsWith(`${FILE}: `))).toBe(true)
  })

  it('avisos (no errores) por título > 60 y descripción > 160', () => {
    const r = validate({ ...FULL, title: 'a'.repeat(61), description: 'b'.repeat(161) })
    expect(r.errors).toEqual([])
    expect(r.warnings).toHaveLength(2)
  })

  it('tags fuera de rango → error', () => {
    expect(validate({ ...FULL, tags: ['a'.repeat(31)] }).errors[0]).toMatch(/: tags\[0\]: /)
    expect(validate({ ...FULL, tags: 'uno' }).errors[0]).toMatch(/: tags: /)
  })
})
