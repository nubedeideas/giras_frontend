// Etiquetas de <head> comunes a las páginas del blog (cliente).
import { useHead } from '@unhead/vue'

export const BLOG_RSS_URL = 'https://giras.pro/blog/rss.xml'

/** `<link rel="alternate">` al RSS del blog (solo si hay artículos publicados). */
export function useBlogRssLink() {
  useHead({
    link: [
      { rel: 'alternate', type: 'application/rss+xml', title: 'Blog de Giras', href: BLOG_RSS_URL },
    ],
  })
}
