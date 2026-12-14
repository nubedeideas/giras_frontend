// JSON-LD de las páginas públicas fijas (landing, TM, soporte). El del blog está en
// src/blog/structuredData.ts: este archivo no importa nada de `@/blog/*` (lo comprueba
// test/entryGraph.spec.ts) para que el código del blog no entre en los chunks de esas páginas.

const SITE_URL = 'https://giras.pro'

export interface PlanOffer {
  name: string
  price: string
  priceCurrency?: string
}

/** Perfiles públicos de Giras (los mismos que enlaza el footer de la landing). */
export const SOCIAL_PROFILES = ['https://x.com/giraspro_', 'https://www.instagram.com/giraspro/']

/** `logoUrl` debe ser raster cuadrado ≥ 112 px: Google no acepta SVG como logo de Organization. */
export function organizationSchema(logoUrl: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Giras',
    url: SITE_URL,
    logo: logoUrl,
    description,
    sameAs: SOCIAL_PROFILES,
  }
}

export function softwareApplicationSchema(description: string, offers: PlanOffer[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Giras',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: SITE_URL,
    description,
    offers: offers.map((o) => ({
      '@type': 'Offer',
      name: o.name,
      price: o.price,
      priceCurrency: o.priceCurrency ?? 'EUR',
    })),
  }
}

export function faqPageSchema(items: { q: string; a: string }[]) {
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

/** WebPage aimed at an audience, with its videos and the Giras SoftwareApplication (no prices). */
export function landingPageSchema(opts: {
  path: string
  name: string
  description: string
  audience: string
  videos: VideoInfo[]
}) {
  const url = `${SITE_URL}${opts.path}`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: opts.name,
        description: opts.description,
        inLanguage: 'es',
        isPartOf: { '@type': 'WebSite', name: 'Giras', url: SITE_URL },
        audience: { '@type': 'Audience', audienceType: opts.audience },
        about: { '@id': `${url}#app` },
        video: opts.videos.map(videoObjectSchema),
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${url}#app`,
        name: 'Giras',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: SITE_URL,
        description: opts.description,
        publisher: { '@type': 'Organization', name: 'Giras', url: SITE_URL },
      },
    ],
  }
}
