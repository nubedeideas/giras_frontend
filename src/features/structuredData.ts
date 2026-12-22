// JSON-LD de las páginas de funcionalidad y del hub (spec 2026-12-22-contenidos-web §4.4.1).
// Fuera de utils/structuredData.ts para no engordar los chunks de la portada y de /tour-managers;
// reutiliza de allí los @id del grafo común (`#website`, `#software`): la aplicación no se vuelve
// a declarar.
// No importa nada de `@/blog/*`.

import {
  faqNode,
  graphSchema,
  pageUrl,
  webPageNode,
  type FaqItem,
  type VideoInfo,
} from '@/utils/structuredData'

export interface Crumb {
  name: string
  /** Ruta que empieza por `/`. */
  path: string
}

/** BreadcrumbList de una página: `{url}#breadcrumb`, posiciones desde 1. */
export function breadcrumbNode(path: string, crumbs: Crumb[]) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${pageUrl(path)}#breadcrumb`,
    itemListElement: crumbs.map((c, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: c.name,
      item: pageUrl(c.path),
    })),
  }
}

/** Página de una funcionalidad: WebPage (con su vídeo si lo hay) + BreadcrumbList + FAQPage. */
export function featurePageSchema(opts: {
  path: string
  name: string
  description: string
  crumbs: Crumb[]
  faq: FaqItem[]
  video?: VideoInfo
}) {
  const url = pageUrl(opts.path)
  return graphSchema([
    {
      ...webPageNode({
        path: opts.path,
        name: opts.name,
        description: opts.description,
        videos: opts.video ? [opts.video] : undefined,
      }),
      breadcrumb: { '@id': `${url}#breadcrumb` },
    },
    breadcrumbNode(opts.path, opts.crumbs),
    faqNode(url, opts.faq),
  ])
}

/** Hub: CollectionPage con la lista de funcionalidades (ItemList) + BreadcrumbList. */
export function featuresHubSchema(opts: {
  path: string
  name: string
  description: string
  crumbs: Crumb[]
  items: Crumb[]
}) {
  const url = pageUrl(opts.path)
  return graphSchema([
    {
      ...webPageNode({ path: opts.path, name: opts.name, description: opts.description }),
      '@type': 'CollectionPage',
      breadcrumb: { '@id': `${url}#breadcrumb` },
      mainEntity: { '@id': `${url}#itemlist` },
    },
    {
      '@type': 'ItemList',
      '@id': `${url}#itemlist`,
      itemListElement: opts.items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        url: pageUrl(item.path),
      })),
    },
    breadcrumbNode(opts.path, opts.crumbs),
  ])
}
