// JSON-LD de las páginas públicas fijas (landing, TM, soporte). El del blog está en
// src/blog/structuredData.ts: este archivo no importa nada de `@/blog/*` (lo comprueba
// test/entryGraph.spec.ts) para que el código del blog no entre en los chunks de esas páginas.
//
// Grafo común con @id estables (spec 2026-12-22-seo-home-tm-analisis §7.3.5): la portada declara
// `#organization`, `#website` y `#software`; el resto de páginas los referencia por @id en su
// WebPage, sin volver a declarar la aplicación.

const SITE_URL = 'https://giras.pro'

export const ORGANIZATION_ID = `${SITE_URL}/#organization`
export const WEBSITE_ID = `${SITE_URL}/#website`
export const SOFTWARE_ID = `${SITE_URL}/#software`

/** Raster cuadrado ≥ 112 px: Google no acepta SVG como logo de Organization. */
const LOGO_URL = `${SITE_URL}/web-app-manifest-512x512.png`

/** Perfiles públicos de Giras (los mismos que enlaza el footer de la landing). */
export const SOCIAL_PROFILES = ['https://x.com/giraspro_', 'https://www.instagram.com/giraspro/']

/** Texto de empresa (no la meta description del producto). */
const ORGANIZATION_DESCRIPTION =
  'Giras es una plataforma española de gestión y logística de giras musicales, desarrollada por Nube de Ideas.'

/** Prioridades del producto + confirmación de lectura y grupos por rol. */
const FEATURE_LIST = [
  'Importa itinerarios en PDF, Excel, foto, iCal o calendario y la IA crea la agenda de la gira',
  'Avisos personalizados por WhatsApp a cada persona del equipo',
  'Day sheet diario para cada persona del equipo',
  'Confirmación de lectura de cada aviso',
  'Grupos por rol: backline, producción, músicos, catering, iluminación',
]

export interface PlanOffer {
  name: string
  price: string
  priceCurrency?: string
}

type Node = Record<string, unknown>

export interface FaqItem {
  q: string
  a: string
}

/** URL absoluta de una ruta del sitio (`/` → `https://giras.pro/`). */
export function pageUrl(path: string): string {
  return `${SITE_URL}${path}`
}

/** Envuelve los nodos en un único bloque JSON-LD. */
export function graphSchema(nodes: Node[]) {
  return { '@context': 'https://schema.org', '@graph': nodes }
}

export function organizationNode(): Node {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'Giras',
    legalName: 'Nube de Ideas',
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: LOGO_URL, width: 512, height: 512 },
    email: 'giras@nubedeideas.com',
    description: ORGANIZATION_DESCRIPTION,
    sameAs: SOCIAL_PROFILES,
  }
}

export function websiteNode(): Node {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: SITE_URL,
    name: 'Giras',
    inLanguage: 'es',
    publisher: { '@id': ORGANIZATION_ID },
  }
}

/** La aplicación, con los precios por gira (sin aggregateRating: no hay valoraciones reales). */
export function softwareNode(description: string, offers: PlanOffer[]): Node {
  return {
    '@type': 'SoftwareApplication',
    '@id': SOFTWARE_ID,
    name: 'Giras',
    url: SITE_URL,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, iOS, Android',
    description,
    featureList: FEATURE_LIST,
    publisher: { '@id': ORGANIZATION_ID },
    offers: offers.map((o) => {
      const priceCurrency = o.priceCurrency ?? 'EUR'
      return {
        '@type': 'Offer',
        name: o.name,
        price: o.price,
        priceCurrency,
        url: `${SITE_URL}/#precios`,
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: o.price,
          priceCurrency,
          unitText: 'gira',
        },
      }
    }),
  }
}

export interface VideoInfo {
  name: string
  description: string
  /** Paths starting with "/" (made absolute here) */
  contentPath: string
  thumbnailPath: string
  /** ISO 8601 duration, e.g. "PT45S" */
  duration: string
  uploadDate: string
}

export function videoObjectSchema(v: VideoInfo) {
  return {
    '@type': 'VideoObject',
    name: v.name,
    description: v.description,
    contentUrl: `${SITE_URL}${v.contentPath}`,
    thumbnailUrl: `${SITE_URL}${v.thumbnailPath}`,
    duration: v.duration,
    uploadDate: v.uploadDate,
    inLanguage: 'es',
  }
}

/** WebPage de una ruta, parte del sitio y sobre la aplicación (ambos por @id). */
export function webPageNode(opts: {
  path: string
  name: string
  description: string
  audience?: string
  videos?: VideoInfo[]
}): Node {
  const url = `${SITE_URL}${opts.path}`
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: opts.name,
    description: opts.description,
    inLanguage: 'es',
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': SOFTWARE_ID },
    publisher: { '@id': ORGANIZATION_ID },
    ...(opts.audience ? { audience: { '@type': 'Audience', audienceType: opts.audience } } : {}),
    ...(opts.videos?.length ? { video: opts.videos.map(videoObjectSchema) } : {}),
  }
}

/**
 * FAQPage de una página, dentro de su @graph y parte de su WebPage (spec
 * 2026-12-22-contenidos-web §4.1). Solo las preguntas visibles en esa página; solo el texto.
 */
export function faqNode(url: string, items: FaqItem[]): Node {
  return {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    isPartOf: { '@id': `${url}#webpage` },
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  }
}

/** Portada: declara organización, sitio y aplicación, más su WebPage (y su FAQ si la hay). */
export function homeSchema(opts: {
  name: string
  description: string
  offers: PlanOffer[]
  faq?: FaqItem[]
}) {
  return graphSchema([
    organizationNode(),
    websiteNode(),
    softwareNode(opts.description, opts.offers),
    webPageNode({ path: '/', name: opts.name, description: opts.description }),
    ...(opts.faq?.length ? [faqNode(pageUrl('/'), opts.faq)] : []),
  ])
}

/**
 * Landing para un público: su WebPage (con vídeos) y su FAQ si la hay; la app y la organización
 * van por @id.
 */
export function landingPageSchema(opts: {
  path: string
  name: string
  description: string
  audience: string
  videos: VideoInfo[]
  faq?: FaqItem[]
}) {
  const { faq, ...page } = opts
  return graphSchema([
    webPageNode(page),
    ...(faq?.length ? [faqNode(pageUrl(opts.path), faq)] : []),
  ])
}

/** FAQPage suelto de /soporte (fuera del @graph). */
export function faqPageSchema(items: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  }
}
