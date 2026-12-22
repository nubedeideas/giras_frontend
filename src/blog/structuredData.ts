// JSON-LD del blog (spec 2026-12-14-blog §4.6 y página de autor). Solo lo importan las vistas del
// blog: nunca src/utils/structuredData.ts, que va en los chunks de la landing y el soporte.
import { blogAuthorPath, blogAuthorUrl, type BlogAuthor } from './authors'
import type { BlogFaqItem, BlogPostMeta } from './types'

const SITE_URL = 'https://giras.pro'

// @id estables del grafo del sitio (las declara la portada en src/utils/structuredData.ts, que el
// blog no puede importar). Deben coincidir: lo comprueba structuredData.spec.ts.
export const ORGANIZATION_ID = `${SITE_URL}/#organization`
export const WEBSITE_ID = `${SITE_URL}/#website`
export const SOFTWARE_ID = `${SITE_URL}/#software`

/** Sección de los artículos en BlogPosting.articleSection. */
export const BLOG_ARTICLE_SECTION = 'Logística de giras'

/** Medidas de las portadas: JPG 1200×630 por convención (skill blog-giras, `cover.sh`); el build solo valida existencia y peso. */
const COVER_WIDTH = 1200
const COVER_HEIGHT = 630

/** Logo raster de Giras para `publisher` (Google no acepta SVG). */
export const PUBLISHER_LOGO_URL = `${SITE_URL}/web-app-manifest-512x512.png`

function publisherSchema() {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'Giras',
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: PUBLISHER_LOGO_URL },
  }
}

const absolute = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`)

/** URL canónica de un artículo. */
export const blogPostUrl = (slug: string) => `${SITE_URL}/blog/${slug}`

export function blogPostingSchema(meta: BlogPostMeta, author: BlogAuthor) {
  const url = blogPostUrl(meta.slug)
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    headline: meta.title,
    description: meta.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': SOFTWARE_ID },
    ...(meta.cover
      ? {
          image: {
            '@type': 'ImageObject',
            url: absolute(meta.cover),
            width: COVER_WIDTH,
            height: COVER_HEIGHT,
            ...(meta.coverAlt ? { caption: meta.coverAlt } : {}),
          },
        }
      : {}),
    datePublished: meta.publishedTime,
    dateModified: meta.modifiedTime,
    author: {
      '@type': author.type,
      name: author.name,
      ...(blogAuthorUrl(author) ? { url: blogAuthorUrl(author) } : {}),
    },
    publisher: publisherSchema(),
    inLanguage: 'es',
    articleSection: BLOG_ARTICLE_SECTION,
    wordCount: meta.wordCount,
    ...(meta.tags.length ? { keywords: meta.tags.join(', ') } : {}),
  }
}

/**
 * FAQPage de un artículo con su sección «Preguntas frecuentes» (mismo formato que `faqNode` de las
 * páginas públicas; aquí el WebPage del artículo es su URL). Null sin preguntas.
 */
export function blogFaqSchema(slug: string, items: BlogFaqItem[]) {
  if (!items.length) return null
  const url = blogPostUrl(slug)
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    isPartOf: { '@id': url },
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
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
      datePublished: p.publishedTime,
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
