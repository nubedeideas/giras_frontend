// Frontmatter de los artículos (spec 2026-12-14-blog §4.2). Solo lo importan vite-plugins/blog.ts
// y los tests: nunca el cliente (lo comprueba src/blog/content.spec.ts). Imports relativos.
import { parse } from 'yaml'
import { BLOG_AUTHORS, BLOG_AUTHOR_PATH_SEGMENT } from '../authors'
import type { BlogPostMeta } from '../types'

export type FrontmatterMeta = Omit<
  BlogPostMeta,
  'readingMinutes' | 'wordCount' | 'publishedTime' | 'modifiedTime'
>

export interface SplitResult {
  data: unknown
  body: string
  error: string | null
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const COVER_RE = /^\/blog\/.+\.jpe?g$/

const KNOWN_KEYS = [
  'title',
  'description',
  'slug',
  'date',
  'updated',
  'author',
  'cover',
  'coverAlt',
  'tags',
  'draft',
] as const

/** Separa el bloque YAML entre `---` del cuerpo. YAML con el esquema `core`: las fechas son strings. */
export function splitFrontmatter(raw: string): SplitResult {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const match = text.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  if (!match) {
    return {
      data: null,
      body: text,
      error: 'falta el bloque de frontmatter (--- ... ---) al principio del archivo',
    }
  }
  const body = text.slice(match[0].length)
  try {
    return { data: parse(match[1]) ?? {}, body, error: null }
  } catch (e) {
    const msg = e instanceof Error ? e.message.split('\n')[0] : String(e)
    return { data: null, body, error: `YAML no válido en el frontmatter: ${msg}` }
  }
}

/** `YYYY-MM-DD` y fecha de calendario real (sin `2026-02-30`). */
export function isValidDate(value: string): boolean {
  const m = value.match(DATE_RE)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

export interface ValidateContext {
  /** Nombre del archivo (`que-es-un-day-sheet.md`): el slug debe coincidir y nombra los errores. */
  file: string
}

export interface ValidateResult {
  meta: FrontmatterMeta | null
  errors: string[]
  warnings: string[]
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Valida el frontmatter. Devuelve todos los errores del archivo a la vez, con archivo y campo. */
export function validateMeta(data: unknown, ctx: ValidateContext): ValidateResult {
  const errors: string[] = []
  const warnings: string[] = []
  const err = (field: string, msg: string) => errors.push(`${ctx.file}: ${field}: ${msg}`)
  const warn = (field: string, msg: string) => warnings.push(`${ctx.file}: ${field}: ${msg}`)

  if (!isRecord(data)) {
    err('frontmatter', 'debe ser un mapa de claves YAML')
    return { meta: null, errors, warnings }
  }

  for (const key of Object.keys(data)) {
    if (!(KNOWN_KEYS as readonly string[]).includes(key)) {
      err(key, `clave desconocida (válidas: ${KNOWN_KEYS.join(', ')})`)
    }
  }

  const str = (field: string, required: boolean): string | null => {
    const v = data[field]
    if (v === undefined || v === null) {
      if (required) err(field, 'obligatorio')
      return null
    }
    if (typeof v !== 'string') {
      err(field, 'debe ser texto')
      return null
    }
    return v.trim()
  }

  const title = str('title', true)
  if (title !== null) {
    if (title.length < 1 || title.length > 90) err('title', 'entre 1 y 90 caracteres')
    else if (title.length > 60)
      warn('title', `${title.length} caracteres (> 60: se corta en buscadores)`)
  }

  const description = str('description', true)
  if (description !== null) {
    if (description.length < 50 || description.length > 200)
      err('description', `entre 50 y 200 caracteres (tiene ${description.length})`)
    else if (description.length > 160)
      warn('description', `${description.length} caracteres (> 160: se corta en buscadores)`)
  }

  const slug = str('slug', true)
  if (slug !== null) {
    if (!SLUG_RE.test(slug)) err('slug', 'solo minúsculas sin tildes, números y guiones')
    if (slug === BLOG_AUTHOR_PATH_SEGMENT)
      err('slug', `«${slug}» está reservado para las páginas de autor (/blog/${slug}/...)`)
    const expected = ctx.file.replace(/\.md$/, '')
    if (slug !== expected) err('slug', `debe ser igual al nombre del archivo («${expected}»)`)
  }

  const date = str('date', true)
  if (date !== null && !isValidDate(date)) err('date', 'fecha YYYY-MM-DD válida')

  const updated = str('updated', false)
  if (updated !== null) {
    if (!isValidDate(updated)) err('updated', 'fecha YYYY-MM-DD válida')
    else if (date !== null && isValidDate(date) && updated < date)
      err('updated', 'no puede ser anterior a date')
  }

  const author = str('author', true)
  if (author !== null && !(author in BLOG_AUTHORS)) {
    err('author', `autor desconocido (válidos: ${Object.keys(BLOG_AUTHORS).join(', ')})`)
  }

  let draft = false
  if (data.draft !== undefined && data.draft !== null) {
    if (typeof data.draft !== 'boolean') err('draft', 'debe ser true o false')
    else draft = data.draft
  }

  const cover = str('cover', false)
  if (data.cover == null && !draft) err('cover', 'obligatoria si no es borrador')
  if (cover !== null && !COVER_RE.test(cover)) {
    err('cover', 'debe empezar por /blog/ y terminar en .jpg o .jpeg')
  }

  const coverAlt = str('coverAlt', false)
  if (cover !== null && (data.coverAlt == null || coverAlt === '')) {
    err('coverAlt', 'obligatorio si hay cover (texto alternativo de la portada)')
  }

  let tags: string[] = []
  if (data.tags !== undefined && data.tags !== null) {
    if (!Array.isArray(data.tags)) err('tags', 'debe ser una lista')
    else {
      data.tags.forEach((tag, i) => {
        if (typeof tag !== 'string') err(`tags[${i}]`, 'debe ser texto')
        else if (tag.trim().length < 1 || tag.trim().length > 30)
          err(`tags[${i}]`, 'entre 1 y 30 caracteres')
      })
      tags = data.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim())
    }
  }

  if (errors.length) return { meta: null, errors, warnings }
  return {
    meta: {
      slug: slug!,
      title: title!,
      description: description!,
      date: date!,
      updated,
      author: author!,
      cover,
      coverAlt: cover !== null ? coverAlt : null,
      tags,
      draft,
    },
    errors,
    warnings,
  }
}
