// Colección de artículos (spec 2026-12-14-blog §4.4): valida cada .md, lo convierte a HTML y
// devuelve los artículos ordenados. Pura: el disco lo lee vite-plugins/blog.ts y se lo pasa.
import { madridDateTime } from './dates'
import { BlogContentError } from './errors'
import { splitFrontmatter, validateMeta } from './frontmatter'
import { renderMarkdown } from './markdown'
import type { BlogPost } from '../types'

export interface BlogSourceFile {
  /** Nombre del archivo, p. ej. `que-es-un-day-sheet.md`. */
  name: string
  raw: string
}

export interface CollectionOptions {
  includeDrafts: boolean
  /** Fecha del build (YYYY-MM-DD, UTC): solo para avisar de fechas futuras. */
  today: string
  /** Comprueba que la portada existe en `public/` (sin función: no se comprueba). */
  coverExists?: (cover: string) => boolean
  /** Bytes de la portada, o null si no se sabe (sin función: no se avisa por peso). */
  coverBytes?: (cover: string) => number | null
}

export interface Collection {
  posts: BlogPost[]
  warnings: string[]
}

export const MAX_COVER_BYTES = 400 * 1024

/** Fecha descendente; con la misma fecha, slug ascendente. */
export function comparePosts(a: { date: string; slug: string }, b: { date: string; slug: string }) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
}

/**
 * Valida y convierte todos los archivos. Con cualquier error lanza `BlogContentError` con la lista
 * completa (todos los archivos, todos los campos). Los borradores se validan siempre, pero solo
 * se devuelven con `includeDrafts` (y a ellos no se les exige portada).
 */
export function buildCollection(files: BlogSourceFile[], opts: CollectionOptions): Collection {
  const errors: string[] = []
  const warnings: string[] = []
  const posts: BlogPost[] = []
  const seen = new Map<string, string>()

  for (const file of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const split = splitFrontmatter(file.raw)
    if (split.error) {
      errors.push(`${file.name}: frontmatter: ${split.error}`)
      continue
    }
    const result = validateMeta(split.data, { file: file.name })
    errors.push(...result.errors)
    warnings.push(...result.warnings)

    const rendered = renderMarkdown(split.body)
    errors.push(...rendered.errors.map((e) => `${file.name}: cuerpo: ${e}`))

    const meta = result.meta
    if (!meta) continue

    const previous = seen.get(meta.slug)
    if (previous)
      errors.push(`${file.name}: slug: «${meta.slug}» repetido (ya está en ${previous})`)
    seen.set(meta.slug, file.name)

    if (meta.cover && opts.coverExists && !opts.coverExists(meta.cover)) {
      // A un borrador no se le exige portada: si la declara y aún no está, solo se avisa.
      const msg = `${file.name}: cover: no existe public${meta.cover}`
      if (meta.draft) warnings.push(msg)
      else errors.push(msg)
    } else if (meta.cover && opts.coverBytes) {
      const bytes = opts.coverBytes(meta.cover)
      if (bytes !== null && bytes > MAX_COVER_BYTES) {
        warnings.push(`${file.name}: cover: pesa ${Math.round(bytes / 1024)} KB (> 400 KB)`)
      }
    }

    if (meta.date > opts.today) {
      warnings.push(
        `${file.name}: date: ${meta.date} es posterior a hoy (${opts.today}); sale en el siguiente deploy con esa fecha`
      )
    }

    if (meta.draft && !opts.includeDrafts) continue
    posts.push({
      meta: {
        ...meta,
        readingMinutes: rendered.readingMinutes,
        wordCount: rendered.wordCount,
        publishedTime: madridDateTime(meta.date),
        modifiedTime: madridDateTime(meta.updated ?? meta.date),
      },
      html: rendered.html,
      faq: rendered.faq,
    })
  }

  if (errors.length) throw new BlogContentError(errors)
  posts.sort((a, b) => comparePosts(a.meta, b.meta))
  return { posts, warnings }
}
