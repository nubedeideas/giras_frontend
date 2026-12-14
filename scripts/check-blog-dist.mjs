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
