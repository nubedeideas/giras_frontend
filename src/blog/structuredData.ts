// JSON-LD del blog (spec 2026-12-14-blog §4.6 y página de autor). Solo lo importan las vistas del
// blog: nunca src/utils/structuredData.ts, que va en los chunks de la landing y el soporte.
import { blogAuthorPath, blogAuthorUrl, type BlogAuthor } from './authors'
import type { BlogPostMeta } from './types'

const SITE_URL = 'https://giras.pro'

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
    datePublished: meta.publishedTime,
    dateModified: meta.modifiedTime,
    author: {
      '@type': author.type,
      name: author.name,
      ...(blogAuthorUrl(author) ? { url: blogAuthorUrl(author) } : {}),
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
