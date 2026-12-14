// Tipos del blog compartidos entre el build (src/blog/build, vite-plugins/blog.ts) y el cliente
// (vistas, módulos virtuales). Puro: sin imports de Vue ni del navegador (spec 2026-12-14-blog §4.4).

/** Metadatos de un artículo, tal como salen de su frontmatter validado. */
export interface BlogPostMeta {
  slug: string
  title: string
  description: string
  /** YYYY-MM-DD */
  date: string
  /** YYYY-MM-DD */
  updated: string | null
  /** Clave de BLOG_AUTHORS (src/blog/authors.ts). */
  author: string
  cover: string | null
  coverAlt: string | null
  tags: string[]
  draft: boolean
  /** ceil(palabras / 200), mínimo 1 */
  readingMinutes: number
  /** `date` a las 00:00 de Madrid con su desfase (`2026-12-14T00:00:00+01:00`), calculado en build. */
  publishedTime: string
  /** `updated ?? date` con la misma forma que `publishedTime`. */
  modifiedTime: string
}

/** Artículo completo: metadatos y cuerpo ya convertido a HTML en el build. */
export interface BlogPost {
  meta: BlogPostMeta
  html: string
}
