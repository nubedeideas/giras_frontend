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

const published = []
const drafts = []
for (const f of existsSync(CONTENT) ? readdirSync(CONTENT).filter((n) => n.endsWith('.md')) : []) {
  const raw = read(join(CONTENT, f))
  const slug = frontmatterField(raw, 'slug') ?? f.replace(/\.md$/, '')
  ;(frontmatterField(raw, 'draft') === 'true' ? drafts : published).push(slug)
}

const metaTags = (html, attrName, value) =>
  [...html.matchAll(/<meta\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes(`${attrName}="${value}"`))

function jsonLdBlocks(html, where) {
  const out = []
  const re = /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
  for (const m of html.matchAll(re)) {
    try {
      out.push(JSON.parse(m[1]))
    } catch {
      fail(`${where}: JSON-LD no válido`)
    }
  }
  return out
}

// Páginas de autor: se descubren en dist (sin leer src/). Las que enlazan los artículos publicados
// (`author.url` del BlogPosting) deben existir e indexarse; cada carpeta dist/blog/autor/<slug>
// que exista sin artículos de ese autor debe llevar noindex y quedarse fuera del sitemap.
const AUTHOR_URL = new RegExp(`^${SITE.replace(/[.]/g, '\\.')}/blog/autor/([a-z0-9-]+)$`)
const linkedAuthors = new Set()
const authorDir = join(DIST, 'blog/autor')
const builtAuthors = existsSync(authorDir)
  ? readdirSync(authorDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(authorDir, d.name, 'index.html')))
      .map((d) => d.name)
  : []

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
  const posting = jsonLdBlocks(html, `/blog/${slug}`).find((b) => b['@type'] === 'BlogPosting')
  if (!posting) fail(`/blog/${slug}: falta JSON-LD BlogPosting`)
  const authorSlug = String(posting?.author?.url ?? '').match(AUTHOR_URL)?.[1]
  if (authorSlug) linkedAuthors.add(authorSlug)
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

for (const slug of linkedAuthors)
  if (!builtAuthors.includes(slug))
    fail(`un artículo enlaza /blog/autor/${slug} y falta dist/blog/autor/${slug}/index.html`)

for (const slug of builtAuthors) {
  const html = read(join(authorDir, slug, 'index.html'))
  if (!html.includes(`rel="canonical" href="${SITE}/blog/autor/${slug}"`))
    fail(`/blog/autor/${slug}: canonical ausente o incorrecto`)
  if (!jsonLdBlocks(html, `/blog/autor/${slug}`).some((b) => b['@type'] === 'ProfilePage'))
    fail(`/blog/autor/${slug}: falta JSON-LD ProfilePage`)
  if (!html.includes('og:type" content="profile"'))
    fail(`/blog/autor/${slug}: falta og:type profile`)
  const noindex = metaTags(html, 'name', 'robots').some((t) => t.includes('noindex'))
  if (linkedAuthors.has(slug) === noindex)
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
  for (const slug of new Set([...linkedAuthors, ...builtAuthors])) {
    const listed = sitemap.includes(`<loc>${SITE}/blog/autor/${slug}</loc>`)
    if (linkedAuthors.has(slug) && !listed) fail(`sitemap.xml sin /blog/autor/${slug}`)
    if (!linkedAuthors.has(slug) && listed)
      fail(`sitemap.xml incluye /blog/autor/${slug} sin artículos publicados`)
  }
}

const llmsFile = join(DIST, 'llms.txt')
if (!existsSync(llmsFile)) fail('falta dist/llms.txt')
else {
  const llms = read(llmsFile)
  if (!llms.startsWith('# Giras')) fail('llms.txt no empieza por «# Giras»')
  if (!llms.includes('## Optional')) fail('llms.txt sin «## Optional»')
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
