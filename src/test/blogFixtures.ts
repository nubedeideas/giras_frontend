// Artículos de prueba del blog (src/test/blog-fixtures), independientes del contenido real de
// content/blog. vitest.config.ts los usa también para los módulos virtuales `virtual:blog/*`.
import type { BlogSourceFile } from '@/blog/build/collection'
import { madridDateTime } from '@/blog/build/dates'
import type { BlogPostMeta } from '@/blog/types'

const raw = import.meta.glob('/src/test/blog-fixtures/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

export const blogFixtureFiles: BlogSourceFile[] = Object.entries(raw).map(([path, text]) => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  raw: text,
}))

export function blogFixture(name: string): BlogSourceFile {
  const file = blogFixtureFiles.find((f) => f.name === name)
  if (!file) throw new Error(`No existe el fixture ${name}`)
  return file
}

/**
 * Metadatos sueltos para tests de vistas y JSON-LD. `publishedTime`/`modifiedTime` salen de
 * `date`/`updated` como en el build, salvo que se pasen.
 */
export function makeMeta(overrides: Partial<BlogPostMeta> = {}): BlogPostMeta {
  const meta = {
    slug: 'segundo-articulo',
    title: 'Horarios <de> gira & equipo',
    description: 'Segundo artículo de prueba, actualizado, con caracteres que hay que escapar.',
    date: '2026-12-07',
    updated: '2026-12-10',
    author: 'giras',
    cover: '/blog/segundo-articulo.jpg',
    coverAlt: 'Portada del segundo artículo de prueba',
    tags: ['day sheet', 'equipo'],
    draft: false,
    readingMinutes: 1,
    wordCount: 120,
    ...overrides,
  }
  return {
    publishedTime: madridDateTime(meta.date),
    modifiedTime: madridDateTime(meta.updated ?? meta.date),
    ...meta,
  }
}
