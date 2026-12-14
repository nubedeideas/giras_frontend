// Firmas de los artículos (`author:` del frontmatter). Puro: lo usan el build, el JSON-LD y la
// página de autor. Un autor con `slug` tiene página propia en `/blog/autor/<slug>`; `bio` está en
// español, como los artículos (es contenido, no texto de la interfaz).

export interface BlogAuthor {
  name: string
  type: 'Person' | 'Organization'
  /** Perfil externo para autores sin página propia. Con `slug`, la url es siempre su página
   *  (`blogAuthorUrl`): no se escribe a mano para que firma y JSON-LD no diverjan. */
  url?: string
  /** Segmento de su página `/blog/autor/<slug>` (sin slug, sin página). */
  slug?: string
  /** Presentación del autor (español): H1 de su página, meta description y JSON-LD. */
  bio?: string
}

/** Prefijo de las páginas de autor. `autor` es por eso un slug reservado para los artículos. */
export const BLOG_AUTHOR_PATH_SEGMENT = 'autor'

export const BLOG_AUTHORS: Record<string, BlogAuthor> = {
  giras: { name: 'Equipo de Giras', type: 'Organization', url: 'https://giras.pro' },
  eddy: {
    name: 'Eddy',
    type: 'Person',
    slug: 'eddy',
    bio: 'Eddy es el avatar editorial de Giras. Firma los artículos del blog sobre logística de giras, day sheets y comunicación con el equipo, que se escriben con ayuda de inteligencia artificial y que el equipo de Giras revisa antes de publicarlos.',
  },
}

/** Firma por defecto si una clave no existe (el build ya rechaza autores desconocidos). */
export const DEFAULT_BLOG_AUTHOR = 'giras'

export function blogAuthor(key: string): BlogAuthor {
  return BLOG_AUTHORS[key] ?? BLOG_AUTHORS[DEFAULT_BLOG_AUTHOR]
}

/** Ruta de la página del autor, o null si no tiene. */
export function blogAuthorPath(author: BlogAuthor): string | null {
  return author.slug ? `/blog/${BLOG_AUTHOR_PATH_SEGMENT}/${author.slug}` : null
}

/** URL absoluta del autor: su página si tiene `slug`; si no, `url` (o null). */
export function blogAuthorUrl(author: BlogAuthor): string | null {
  const path = blogAuthorPath(author)
  return path ? `https://giras.pro${path}` : (author.url ?? null)
}

/** Claves de BLOG_AUTHORS con página propia, por slug. */
export function blogAuthorPages(): { key: string; slug: string }[] {
  return Object.entries(BLOG_AUTHORS)
    .filter(([, a]) => a.slug)
    .map(([key, a]) => ({ key, slug: a.slug! }))
}
