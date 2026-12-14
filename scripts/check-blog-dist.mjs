#!/usr/bin/env node
// Comprobación post-build del blog (spec 2026-12-14-blog-markdown §6.2). Node puro, sin
// dependencias: lee los slugs de content/blog/*.md con un parseo mínimo del frontmatter y
// verifica en dist/ lo que generan el plugin y vite-ssg. Uso: `pnpm check:blog` tras `pnpm build`.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(ROOT, 'dist')
const CONTENT = join(ROOT, 'content/blog')
const SITE = 'https://giras.pro'
const FIXED_PAGES = ['/', '/tour-managers', '/soporte', '/terms', '/privacy']

const errors = []
const fail = (msg) => errors.push(msg)
const read = (p) => readFileSync(p, 'utf8')

function frontmatterField(raw, key) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return undefined
  const line = m[1].split(/\r?\n/).find((l) => l.startsWith(`${key}:`))
  // Sin comentario YAML final (`draft: true # pendiente`) ni comillas.
  return line
    ?.slice(key.length + 1)
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
}

// Autores con página (`slug` en src/blog/authors.ts): parseo mínimo de BLOG_AUTHORS, entradas
// `clave: { ... }` sin llaves anidadas. Red contra una regex que deje de casar: eddy tiene página.
function authorPages() {
  const src = read(join(ROOT, 'src/blog/authors.ts'))
  const block = src.match(/BLOG_AUTHORS[^=]*=\s*\{([\s\S]*?)\n\}/)
  if (!block) throw new Error('No encuentro BLOG_AUTHORS en src/blog/authors.ts')
  const pages = new Map()
  for (const m of block[1].matchAll(/^\s*(\w+):\s*\{([^{}]*)\}/gm)) {
    const slug = m[2].match(/\bslug:\s*'([^']+)'/)
    if (slug) pages.set(m[1], slug[1])
  }
  if (pages.get('eddy') !== 'eddy')
    throw new Error('BLOG_AUTHORS leída sin la página de eddy: revisa la regex')
  return pages
}
const AUTHOR_PAGES = authorPages()

const published = []
const drafts = []
// Slugs de autor con al menos un artículo publicado: su página va en el sitemap.
const authorsWithPosts = new Set()
for (const f of existsSync(CONTENT) ? readdirSync(CONTENT).filter((n) => n.endsWith('.md')) : []) {
  const raw = read(join(CONTENT, f))
  const slug = frontmatterField(raw, 'slug') ?? f.replace(/\.md$/, '')
  const isDraft = frontmatterField(raw, 'draft') === 'true'
  ;(isDraft ? drafts : published).push(slug)
  const authorSlug = AUTHOR_PAGES.get(frontmatterField(raw, 'author') ?? 'giras')
  if (!isDraft && authorSlug) authorsWithPosts.add(authorSlug)
}

const metaTags = (html, attrName, value) =>
  [...html.matchAll(/<meta\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes(`${attrName}="${value}"`))

if (!existsSync(join(DIST, 'blog/index.html'))) fail('falta dist/blog/index.html')

for (const slug of published) {
  const file = join(DIST, 'blog', slug, 'index.html')
  if (!existsSync(file)) {
    fail(`falta dist/blog/${slug}/index.html`)
    continue
  }
  const html = read(file)
  if (!html.includes(`rel="canonical" href="${SITE}/blog/${slug}"`))
    fail(`/blog/${slug}: canonical ausente o incorrecto`)
  if (!html.includes('"@type":"BlogPosting"')) fail(`/blog/${slug}: falta JSON-LD BlogPosting`)
  if (!html.includes('og:type" content="article"')) fail(`/blog/${slug}: falta og:type article`)
  // Una sola meta author (la del artículo sustituye a la «Giras» de index.html) y una robots.
  const authors = metaTags(html, 'name', 'author')
  if (authors.length !== 1) fail(`/blog/${slug}: ${authors.length} metas author (debe haber 1)`)
  else if (authors[0].includes('content="Giras"'))
    fail(`/blog/${slug}: la meta author es la genérica de index.html`)
  const robots = metaTags(html, 'name', 'robots')
  if (robots.length !== 1 || !robots[0].includes('max-image-preview:large'))
    fail(`/blog/${slug}: robots debe ser una sola meta con max-image-preview:large`)
  const MADRID_TIME = /property="article:published_time" content="[\d-]{10}T00:00:00\+0[12]:00"/
  if (!MADRID_TIME.test(html))
    fail(`/blog/${slug}: article:published_time sin hora y zona de Madrid`)
}

for (const slug of new Set(AUTHOR_PAGES.values())) {
  const file = join(DIST, 'blog/autor', slug, 'index.html')
  if (!existsSync(file)) {
    fail(`falta dist/blog/autor/${slug}/index.html`)
    continue
  }
  const html = read(file)
  if (!html.includes(`rel="canonical" href="${SITE}/blog/autor/${slug}"`))
    fail(`/blog/autor/${slug}: canonical ausente o incorrecto`)
  if (!html.includes('"@type":"ProfilePage"'))
    fail(`/blog/autor/${slug}: falta JSON-LD ProfilePage`)
  if (!html.includes('og:type" content="profile"'))
    fail(`/blog/autor/${slug}: falta og:type profile`)
  const noindex = metaTags(html, 'name', 'robots').some((t) => t.includes('noindex'))
  if (authorsWithPosts.has(slug) === noindex)
    fail(`/blog/autor/${slug}: noindex debe ir solo si no tiene artículos publicados`)
}

for (const slug of drafts)
  if (existsSync(join(DIST, 'blog', slug))) fail(`el borrador ${slug} tiene carpeta en dist/blog/`)

const sitemapFile = join(DIST, 'sitemap.xml')
if (!existsSync(sitemapFile)) fail('falta dist/sitemap.xml')
else {
  const sitemap = read(sitemapFile)
  for (const p of FIXED_PAGES)
    if (!sitemap.includes(`<loc>${SITE}${p}</loc>`)) fail(`sitemap.xml sin ${p}`)
  for (const slug of published)
    if (!sitemap.includes(`<loc>${SITE}/blog/${slug}</loc>`)) fail(`sitemap.xml sin /blog/${slug}`)
  for (const slug of drafts)
    if (sitemap.includes(`/blog/${slug}<`)) fail(`sitemap.xml incluye el borrador ${slug}`)
  for (const slug of new Set(AUTHOR_PAGES.values())) {
    const listed = sitemap.includes(`<loc>${SITE}/blog/autor/${slug}</loc>`)
    if (authorsWithPosts.has(slug) && !listed) fail(`sitemap.xml sin /blog/autor/${slug}`)
    if (!authorsWithPosts.has(slug) && listed)
      fail(`sitemap.xml incluye /blog/autor/${slug} sin artículos publicados`)
  }
}

const llmsFile = join(DIST, 'llms.txt')
if (!existsSync(llmsFile)) fail('falta dist/llms.txt')
else {
  const llms = read(llmsFile)
  if (!llms.startsWith('# Giras')) fail('llms.txt no empieza por «# Giras»')
  if (!llms.includes('## Legal')) fail('llms.txt sin «## Legal»')
}

const rss = existsSync(join(DIST, 'blog/rss.xml'))
if (published.length && !rss) fail('hay artículos publicados y falta dist/blog/rss.xml')
if (!published.length && rss) fail('dist/blog/rss.xml existe sin artículos publicados')

for (const f of readdirSync(join(DIST, 'assets')).filter((n) => n.endsWith('.js'))) {
  const js = read(join(DIST, 'assets', f))
  if (js.includes('markdown-it') || js.includes('linkify-it')) fail(`${f} contiene markdown-it/linkify-it`)
}

if (errors.length) {
  console.error(`check-blog-dist: ${errors.length} problema(s):\n- ` + errors.join('\n- '))
  process.exit(1)
}
console.log(`check-blog-dist OK (${published.length} publicado(s), ${drafts.length} borrador(es))`)
