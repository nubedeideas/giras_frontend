import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useHead } from '@unhead/vue'

const SITE_URL = 'https://giras.pro'
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`

export interface PageMetaOptions {
  title: string
  description: string
  /** Path starting with "/", e.g. "/soporte" */
  path: string
  ogImage?: string
  /** Emite `og:type` (index.html trae `website` por defecto). */
  ogType?: 'website' | 'article' | 'profile'
  /** Texto alternativo de la imagen: `og:image:alt` y `twitter:image:alt`. */
  ogImageAlt?: string
  /** Metas adicionales (p. ej. `article:published_time`, un `article:tag` por tag). */
  extraMeta?: { property?: string; name?: string; content: string }[]
}

/** Sets title, meta description, canonical, Open Graph and Twitter Card tags for one route. */
export function usePageMeta(options: PageMetaOptions) {
  const url = `${SITE_URL}${options.path}`
  const ogImage = options.ogImage ?? DEFAULT_OG_IMAGE

  // Un `key` propio a los repetidos (varios `article:tag`): unhead deduplica por property/name.
  const counts = new Map<string, number>()
  for (const m of options.extraMeta ?? []) {
    const id = m.property ?? m.name ?? ''
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const extra = (options.extraMeta ?? []).map((m, i) => {
    const id = m.property ?? m.name ?? ''
    return (counts.get(id) ?? 0) > 1 ? { ...m, key: `${id}:${i}` } : m
  })

  useHead({
    title: options.title,
    meta: [
      ...(options.ogType ? [{ property: 'og:type', content: options.ogType }] : []),
      { name: 'description', content: options.description },
      { property: 'og:url', content: url },
      { property: 'og:title', content: options.title },
      { property: 'og:description', content: options.description },
      { property: 'og:image', content: ogImage },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: options.title },
      { name: 'twitter:description', content: options.description },
      { name: 'twitter:image', content: ogImage },
      ...(options.ogImageAlt
        ? [
            { property: 'og:image:alt', content: options.ogImageAlt },
            { name: 'twitter:image:alt', content: options.ogImageAlt },
          ]
        : []),
      ...extra,
    ],
    link: [{ rel: 'canonical', href: url }],
  })
}

/**
 * Una sola `<meta name="robots">` para la ruta. unhead deduplica por `name`: si una vista llama a
 * esto y a `useNoIndex`, gana la última; las vistas eligen una de las dos, nunca ambas.
 */
export function useRobots(content: string) {
  useHead({
    meta: [{ name: 'robots', content }],
  })
}

/** Marks the current route as not-for-indexing — for authenticated app/admin routes. */
export function useNoIndex() {
  useRobots('noindex, nofollow')
}

/** Injects one JSON-LD structured data block (schema.org). */
export function useJsonLd(schema: MaybeRefOrGetter<Record<string, unknown>>) {
  // Acepta un getter o un computed: así el bloque sigue al idioma (p. ej. la FAQ de la portada).
  // `<` escapado: un texto con `</script>` (título de un artículo) no cierra el bloque.
  const innerHTML = computed(() => JSON.stringify(toValue(schema)).replace(/</g, '\\u003c'))
  useHead({
    script: [{ type: 'application/ld+json', innerHTML }],
  })
}
