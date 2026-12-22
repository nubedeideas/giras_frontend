// sitemap.xml, llms.txt y blog/rss.xml (spec 2026-12-14-blog §4.7). Puro y determinista: ninguna
// fecha sale del reloj del build, solo del frontmatter.
import type { SitemapPage } from '../../seo/sitemapPages'
import { BLOG_AUTHORS, blogAuthorPath, type BlogAuthor } from '../authors'
import type { BlogPostMeta } from '../types'

export const SITE_URL = 'https://giras.pro'
export const BLOG_TITLE = 'Blog de Giras'
/** Igual que `blog.meta.description` en español (el contenido del blog va en español). */
export const BLOG_DESCRIPTION =
  'Guías prácticas para tour managers: day sheets, avisos al equipo, hojas de ruta y logística de gira sin caos.'
export const RSS_MAX_ITEMS = 50

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** `2026-12-07` → `Mon, 07 Dec 2026 00:00:00 GMT` (RFC 822, medianoche UTC). */
export function rfc822Date(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toUTCString()
}

const published = (posts: BlogPostMeta[]) => posts.filter((p) => !p.draft)
const lastmodOf = (p: BlogPostMeta) => p.updated ?? p.date
const postUrl = (slug: string) => `${SITE_URL}/blog/${slug}`
const latestLastmod = (posts: BlogPostMeta[]) =>
  posts.map(lastmodOf).reduce((a, b) => (b > a ? b : a))

function urlEntry(loc: string, lastmod: string, changefreq: string, priority: string): string {
  return [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
    `    <changefreq>${escapeXml(changefreq)}</changefreq>`,
    `    <priority>${escapeXml(priority)}</priority>`,
    '  </url>',
  ].join('\n')
}

/**
 * Las páginas fijas en su orden y, si hay artículos publicados, `/blog`, cada artículo y la página
 * de cada autor que tenga página y al menos un artículo publicado (sin artículos es `noindex`).
 */
export function buildSitemap(
  pages: SitemapPage[],
  posts: BlogPostMeta[],
  authors: Record<string, BlogAuthor> = BLOG_AUTHORS
): string {
  const entries = pages.map((p) =>
    urlEntry(`${SITE_URL}${p.path}`, p.lastmod, p.changefreq, p.priority)
  )
  const live = published(posts)
  if (live.length) {
    entries.push(urlEntry(`${SITE_URL}/blog`, latestLastmod(live), 'weekly', '0.6'))
    for (const p of live) entries.push(urlEntry(postUrl(p.slug), lastmodOf(p), 'monthly', '0.6'))
    for (const [key, author] of Object.entries(authors).sort(([a], [b]) => a.localeCompare(b))) {
      const path = blogAuthorPath(author)
      const own = live.filter((p) => p.author === key)
      if (path && own.length)
        entries.push(urlEntry(`${SITE_URL}${path}`, latestLastmod(own), 'monthly', '0.4'))
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n')
}

/** RSS 2.0 sin cuerpo completo: título, enlace, fecha, descripción y tags. */
export function buildRss(posts: BlogPostMeta[]): string {
  const live = published(posts).slice(0, RSS_MAX_ITEMS)
  const items = live.map((p) => {
    const url = escapeXml(postUrl(p.slug))
    return [
      '    <item>',
      `      <title>${escapeXml(p.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      `      <pubDate>${rfc822Date(p.date)}</pubDate>`,
      `      <description>${escapeXml(p.description)}</description>`,
      ...p.tags.map((t) => `      <category>${escapeXml(t)}</category>`),
      '    </item>',
    ].join('\n')
  })
  const lastBuild = live.length
    ? `    <lastBuildDate>${rfc822Date(latestLastmod(live))}</lastBuildDate>`
    : null
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(BLOG_TITLE)}</title>`,
    `    <link>${SITE_URL}/blog</link>`,
    `    <description>${escapeXml(BLOG_DESCRIPTION)}</description>`,
    '    <language>es-ES</language>',
    ...(lastBuild ? [lastBuild] : []),
    `    <atom:link href="${SITE_URL}/blog/rss.xml" rel="self" type="application/rss+xml"/>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}

const mdLinkText = (s: string) => s.replace(/([[\]\\])/g, '\\$1')

/** Sección `## Blog` del llms.txt (vacía sin artículos publicados). */
export function llmsBlogSection(posts: BlogPostMeta[]): string {
  const live = published(posts)
  if (!live.length) return ''
  const lines = [
    `- [${BLOG_TITLE}](${SITE_URL}/blog): artículos sobre logística de giras para tour managers.`,
    ...live.map((p) => `- [${mdLinkText(p.title)}](${postUrl(p.slug)}): ${p.description}`),
  ]
  return `## Blog\n\n${lines.join('\n')}\n\n`
}

/** El llms.txt base con la sección del blog antes de `## Optional` (o al final). */
export function buildLlmsTxt(base: string, posts: BlogPostMeta[]): string {
  const section = llmsBlogSection(posts)
  if (!section) return base
  const optional = base.search(/^## Optional\b/m)
  if (optional >= 0) return base.slice(0, optional) + section + base.slice(optional)
  const sep = base.endsWith('\n\n') ? '' : base.endsWith('\n') ? '\n' : '\n\n'
  return base + sep + section.replace(/\n$/, '')
}
