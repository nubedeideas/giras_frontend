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
  /** Palabras del texto visible del cuerpo, calculadas en build (BlogPosting.wordCount). */
  wordCount: number
  /** `date` a las 00:00 de Madrid con su desfase (`2026-12-14T00:00:00+01:00`), calculado en build. */
  publishedTime: string
  /** `updated ?? date` con la misma forma que `publishedTime`. */
  modifiedTime: string
}

/** Una pregunta de la sección «Preguntas frecuentes» del artículo, en texto plano. */
export interface BlogFaqItem {
  q: string
  a: string
}

/**
 * Artículo completo: metadatos, cuerpo ya convertido a HTML y FAQ extraída en el build. La FAQ va
 * aquí y no en `meta` para que no entre en el chunk del índice (`virtual:blog/posts`).
 */
export interface BlogPost {
  meta: BlogPostMeta
  html: string
  /** Vacío si el artículo no tiene sección de preguntas frecuentes con al menos 2 preguntas. */
  faq: BlogFaqItem[]
}
