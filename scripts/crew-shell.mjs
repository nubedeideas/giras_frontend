#!/usr/bin/env node
// Página base ligera del portal del crew (`dist/crew.html`), para `/crew/<token>` y `/w/<token>`.
//
// Se genera tras `vite-ssg build` a partir de `dist/index.html`: mismo arranque de la SPA (app.js,
// app.css, fuentes, scripts inline de spa-boot y consentimiento), pero sin el cuerpo prerenderizado
// de la home, sin sus chunks precargados y con metas propias: noindex y vista previa con el icono
// cuadrado de Giras de 256 px (WhatsApp lo muestra como miniatura a la izquierda, no como banner). El vhost sirve este
// archivo en los bloques `/crew/` y `/w/` (deploy/cloudpanel-vhost.conf). No entra en el precache
// del service worker: el SW no navega a /crew ni /w.
//
// Uso: node scripts/crew-shell.mjs [dist]
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIST = process.argv[2] || 'dist'
const SITE = 'https://giras.pro'

export const CREW_META = {
  title: 'Tu gira en Giras',
  description: 'Agenda, avisos y day sheet de tu gira, siempre al día.',
  image: `${SITE}/og-thumb.png`,
  imageAlt: 'Logotipo de Giras',
  // < 300 px de ancho: WhatsApp usa la vista previa pequeña (miniatura a la izquierda del
  // texto). Con 300 px o más pinta la imagen grande encima.
  imageSize: 256,
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function crewHead() {
  const m = CREW_META
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    '<meta name="robots" content="noindex, nofollow, noarchive">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Giras">',
    '<meta property="og:locale" content="es_ES">',
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:image" content="${m.image}">`,
    '<meta property="og:image:type" content="image/png">',
    `<meta property="og:image:width" content="${m.imageSize}">`,
    `<meta property="og:image:height" content="${m.imageSize}">`,
    `<meta property="og:image:alt" content="${esc(m.imageAlt)}">`,
    '<meta name="twitter:card" content="summary">',
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${m.image}">`,
  ].join('\n    ')
}

/**
 * Transforma el HTML de la home en la página base del crew.
 * @param {string} html dist/index.html
 * @returns {string}
 */
export function buildCrewShell(html) {
  let out = html
  // Metas de SEO y de vista previa de la home (se sustituyen por las del crew).
  out = out.replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/g, '')
  out = out.replace(/<meta\s+(?:name|property)="(?:description|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/g, '')
  out = out.replace(/<link\s+rel="canonical"[^>]*>\s*/g, '')
  out = out.replace(/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\s*/g, '')
  // Chunks y estilos de la home precargados por el prerender: solo se queda la entrada (app-*).
  out = out.replace(/<link\b[^>]*>\s*/g, (tag) => {
    const rel = /\brel="([^"]+)"/.exec(tag)?.[1]
    const href = /\bhref="([^"]+)"/.exec(tag)?.[1] || ''
    // Sin manifest: la app instalable es del TM; el crew no debe ver «Instalar app» en el navegador.
    if (rel === 'manifest') return ''
    if ((rel === 'modulepreload' || rel === 'stylesheet') && href.startsWith('/assets/')) {
      return /^\/assets\/app-[^/]+\.(?:js|css)$/.test(href) ? tag : ''
    }
    return tag
  })
  // Cuerpo prerenderizado de la home: la SPA monta la vista del crew en un #app vacío.
  const start = out.search(/<div id="app"[^>]*>/)
  const end = out.lastIndexOf('</body>')
  if (start < 0 || end < start) throw new Error('crew-shell: dist/index.html sin <div id="app">')
  out = `${out.slice(0, start)}<div id="app"></div>\n  ${out.slice(end)}`
  // Metas del crew, al final del <head>.
  const headEnd = out.indexOf('</head>')
  if (headEnd < 0) throw new Error('crew-shell: dist/index.html sin </head>')
  out = `${out.slice(0, headEnd)}  ${crewHead()}\n  ${out.slice(headEnd)}`
  if (!/<script type="module"[^>]*src="\/assets\/app-[^"]+\.js"/.test(out)) {
    throw new Error('crew-shell: sin el <script type="module"> de la entrada')
  }
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = readFileSync(join(DIST, 'index.html'), 'utf8')
  const shell = buildCrewShell(html)
  writeFileSync(join(DIST, 'crew.html'), shell)
  console.log(`crew-shell: dist/crew.html (${shell.length} B, home ${html.length} B)`)
}
