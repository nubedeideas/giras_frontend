import { blogAuthorPath, type BlogAuthor } from '@/blog/authors'
import { blogDateTime } from '@/blog/format'
import type { BlogPostMeta } from '@/blog/types'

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

// ─── Blog (spec 2026-12-14-blog §4.6) ───────────────────────────────────────────────────────────

/** Logo raster de Giras para `publisher` (Google no acepta SVG). */
export const PUBLISHER_LOGO_URL = `${SITE_URL}/web-app-manifest-512x512.png`

function publisherSchema() {
  return {
    '@type': 'Organization',
    name: 'Giras',
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: PUBLISHER_LOGO_URL },
  }
}

const absolute = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`)

export function blogPostingSchema(meta: BlogPostMeta, author: BlogAuthor) {
  const url = `${SITE_URL}/blog/${meta.slug}`
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: meta.title,
    description: meta.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(meta.cover ? { image: absolute(meta.cover) } : {}),
    datePublished: blogDateTime(meta.date),
    dateModified: blogDateTime(meta.updated ?? meta.date),
    author: {
      '@type': author.type,
      name: author.name,
      ...(author.url ? { url: author.url } : {}),
    },
    publisher: publisherSchema(),
    inLanguage: 'es',
    ...(meta.tags.length ? { keywords: meta.tags.join(', ') } : {}),
  }
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absolute(item.path),
    })),
  }
}

export const BLOG_SCHEMA_MAX_POSTS = 20

export function blogSchema(posts: BlogPostMeta[], description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Blog de Giras',
    url: `${SITE_URL}/blog`,
    description,
    inLanguage: 'es',
    publisher: publisherSchema(),
    blogPost: posts.slice(0, BLOG_SCHEMA_MAX_POSTS).map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      url: `${SITE_URL}/blog/${p.slug}`,
      datePublished: blogDateTime(p.date),
    })),
  }
}

/**
 * Página de un autor del blog (`/blog/autor/<slug>`): ProfilePage con el autor como `mainEntity`.
 * Null si el autor no tiene página.
 */
export function profilePageSchema(author: BlogAuthor) {
  const path = blogAuthorPath(author)
  if (!path) return null
  const url = `${SITE_URL}${path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    inLanguage: 'es',
    mainEntity: {
      '@type': author.type,
      name: author.name,
      url,
      ...(author.bio ? { description: author.bio } : {}),
    },
  }
}
