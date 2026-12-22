// Etiquetas de <head> comunes a las páginas del blog (cliente).
import { useHead } from '@unhead/vue'

export const BLOG_RSS_URL = 'https://giras.pro/blog/rss.xml'

/** Sufijo de marca de los titles del sitio (spec 2026-12-22-seo-home-tm-analisis §7). */
export const TITLE_SUFFIX = ' | Giras'
export const TITLE_MAX_LENGTH = 60

/**
 * `<title>` de un artículo: `<título> | Giras`, o solo el título si con el sufijo pasa de 60
 * caracteres (Google corta hacia ahí y la marca ya va en og:site_name).
 */
export function blogPostTitle(title: string): string {
  const withSuffix = `${title}${TITLE_SUFFIX}`
  return withSuffix.length > TITLE_MAX_LENGTH ? title : withSuffix
}

/** `<link rel="alternate">` al RSS del blog (solo si hay artículos publicados). */
export function useBlogRssLink() {
  useHead({
    link: [
      { rel: 'alternate', type: 'application/rss+xml', title: 'Blog de Giras', href: BLOG_RSS_URL },
    ],
  })
}
