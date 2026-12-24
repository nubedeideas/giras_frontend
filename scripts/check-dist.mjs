// Comprobación post-build de `dist/` (spec specs/2026-12-14-landing-ligera-separar-app.md §6.1 y §6.3).
//
// 1. Presupuesto de JS inicial por página prerenderizada (brotli q6) y del chunk de entrada.
// 2. Marcadores prohibidos: literales que solo existen en código de la app y no deben llegar al
//    JS inicial de las páginas públicas (con autocomprobación de que existen en dist/assets).
// 3. HTML esencial de cada ruta prerenderizada contra `scripts/prerender-golden.json`
//    (title, metas, canonical, JSON-LD, h1, h2 y hash del texto visible) y ninguna clave i18n cruda.
// 4. Páginas bajo `dist/blog/` a cualquier profundidad (artículos `/blog/<slug>` y páginas de
//    autor `/blog/autor/<slug>`, spec 2026-12-14-blog-markdown): el mismo presupuesto de página,
//    marcadores y claves crudas, pero fuera de la golden (es contenido que cambia cada semana).
//    El índice `/blog` tampoco está en la golden por lo mismo. En `forbiddenMarkers.routes`,
//    `/blog/*` cubre todas esas páginas.
//
// 5. Service worker de la PWA (spec 2026-12-21-pwa-spec §4.7): `dist/sw.js` existe, su precache
//    incluye `index.html` con la revisión (md5) del HTML final (vite-ssg regenera el SW tras
//    prerenderizar), no precachea blog, crew, 404, tour-managers ni vídeos, pesa como mucho
//    `swPrecacheMaxBytes` y no lleva el marcador de la sesión (`gs_refresh_token`).
// 6. Página base del crew `dist/crew.html` (scripts/crew-shell.mjs, la sirve el vhost en /crew/ y
//    /w/): noindex, vista previa con el icono cuadrado (`og-thumb.png` existe, < 300 px), `#app` vacío, la
//    misma entrada que index.html, sin JSON-LD, sin canonical y fuera del precache del SW.
//
// Uso: `pnpm check:dist` tras `pnpm build`. `node scripts/check-dist.mjs --update-golden`
// regenera la golden: solo cuando un cambio de texto es intencionado y revisado en el diff.
// Node puro, sin dependencias.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const BUDGET_FILE = join(ROOT, 'scripts/bundle-budget.json')
const GOLDEN_FILE = join(ROOT, 'scripts/prerender-golden.json')
const UPDATE_GOLDEN = process.argv.includes('--update-golden')

const errors = []
const fail = (msg) => errors.push(msg)

// --- Rutas: se leen de src/prerenderRoutes.ts para no duplicar la lista ---------------------
function readPrerenderedRoutes() {
  const src = readFileSync(join(ROOT, 'src/prerenderRoutes.ts'), 'utf8')
  const block = src.match(/PRERENDERED_ROUTES\s*=\s*\[([\s\S]*?)\]/)
  if (!block) throw new Error('No encuentro PRERENDERED_ROUTES en src/prerenderRoutes.ts')
  const body = block[1].replace(/\/\/.*$/gm, '')
  const routes = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1])
  // Red contra una regex que corte la lista (p. ej. un `]` en un comentario del array).
  if (routes.length < 9 || !routes.includes('/'))
    throw new Error(`PRERENDERED_ROUTES leída con ${routes.length} rutas: revisa la regex`)
  return routes
}

const htmlFile = (route) => join(DIST, route === '/' ? 'index.html' : `${route.slice(1)}/index.html`)

// --- Tamaño -------------------------------------------------------------------------------
// Brotli q6: producción (nginx) sirve el entry con 204.520 B y q6 en local da 208.701 B, el
// valor más cercano de los probados; q11 subestimaría lo que descarga el usuario.
const brotli = (buf) =>
  brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }).length

const sizeCache = new Map()
function assetSize(file) {
  if (!sizeCache.has(file)) {
    const buf = readFileSync(join(DIST, 'assets', file))
    sizeCache.set(file, { raw: buf.length, br: brotli(buf), text: buf.toString('utf8') })
  }
  return sizeCache.get(file)
}

// Imports estáticos de un chunk minificado: `import"./x.js"`, `from"./x.js"`. Los `import(...)`
// dinámicos no cuentan (llevan paréntesis).
function staticImports(text) {
  const out = new Set()
  for (const m of text.matchAll(/(?:\bimport|\bfrom)\s*["']\.\/([\w.-]+\.js)["']/g)) out.add(m[1])
  return out
}

function initialChunks(html) {
  const roots = new Set()
  for (const m of html.matchAll(/<script\b[^>]*type="module"[^>]*\bsrc="\/assets\/([^"]+\.js)"/g))
    roots.add(m[1])
  for (const m of html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*\bhref="\/assets\/([^"]+\.js)"/g))
    roots.add(m[1])
  const seen = new Set()
  const stack = [...roots]
  while (stack.length) {
    const f = stack.pop()
    if (seen.has(f)) continue
    if (!existsSync(join(DIST, 'assets', f))) {
      fail(`chunk inexistente referenciado: ${f}`)
      continue
    }
    seen.add(f)
    for (const dep of staticImports(assetSize(f).text)) stack.push(dep)
  }
  return seen
}

function entryChunk(html) {
  const m = html.match(/<script\b[^>]*type="module"[^>]*\bsrc="\/assets\/([^"]+\.js)"/)
  if (!m) throw new Error('dist/index.html no tiene <script type="module">')
  return m[1]
}

// --- HTML esencial ------------------------------------------------------------------------
const normalize = (s) =>
  s
    .replace(/©\s*\d{4}/g, '© <AÑO>') // año del pie
    .replace(/\s+/g, ' ')
    .trim()

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`))
  return m ? m[1] : null
}
function metaContent(html, key, value) {
  for (const m of html.matchAll(/<meta\b[^>]*>/g)) if (attr(m[0], key) === value) return attr(m[0], 'content')
  return null
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]))
  return v
}

const stripTags = (s) => s.replace(/<[^>]+>/g, ' ')

function essentials(route, html) {
  const head = {}
  head.lang = (html.match(/<html\b[^>]*\blang="([^"]*)"/) || [])[1] ?? null
  const titles = [...html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/g)].map((m) => m[1].trim())
  head.titleCount = titles.length
  head.title = titles[0] ?? null
  head.description = metaContent(html, 'name', 'description')
  head.robots = metaContent(html, 'name', 'robots')
  const canon = [...html.matchAll(/<link\b[^>]*>/g)].find((m) => attr(m[0], 'rel') === 'canonical')
  head.canonical = canon ? attr(canon[0], 'href') : null
  for (const p of ['og:title', 'og:description', 'og:url']) head[p] = metaContent(html, 'property', p)
  head['twitter:title'] = metaContent(html, 'name', 'twitter:title')
  head.jsonLd = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => {
      try {
        return JSON.stringify(sortKeys(JSON.parse(m[1])))
      } catch {
        fail(`${route}: JSON-LD no válido`)
        return null
      }
    }
  )
  const body = (html.match(/<body\b[^>]*>([\s\S]*)<\/body>/) || [])[1] ?? ''
  const h1s = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => normalize(stripTags(m[1])))
  head.h1Count = h1s.length
  head.h1 = h1s[0] ?? null
  head.h2 = [...body.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => normalize(stripTags(m[1])))
  const visible = normalize(
    stripTags(body.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' '))
  )
  head.bodyTextSha256 = createHash('sha256').update(visible).digest('hex')
  return { head, body }
}

const RAW_KEY =
  /^(loginTagline|continueGoogle|loginNote|auth|consent|landing|tmLanding|notFound|termsPage|privacy|support|blog|landingFaq|tmExtra|featurePages|nav|common)(\.[\w]+)+$/
function rawKeys(html) {
  const found = new Set()
  const noCode = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
  for (const m of noCode.matchAll(/>([^<]+)</g)) {
    const t = m[1].trim()
    if (RAW_KEY.test(t)) found.add(t)
  }
  for (const m of noCode.matchAll(/\b(?:content|aria-label|alt|title|placeholder)="([^"]*)"/g))
    if (RAW_KEY.test(m[1].trim())) found.add(m[1].trim())
  return [...found]
}

// --- Main ---------------------------------------------------------------------------------
if (!existsSync(join(DIST, 'index.html'))) {
  console.error('No existe dist/index.html: ejecuta antes `pnpm build`.')
  process.exit(1)
}
const budget = JSON.parse(readFileSync(BUDGET_FILE, 'utf8'))
const routes = readPrerenderedRoutes()
const allAssets = readdirSync(join(DIST, 'assets')).filter((f) => f.endsWith('.js'))

const entry = entryChunk(readFileSync(htmlFile('/'), 'utf8'))
const entryBr = assetSize(entry).br
const rows = [['entry ' + entry, assetSize(entry).raw, entryBr, budget.entryMaxBrotli]]
if (entryBr > budget.entryMaxBrotli) fail(`entry ${entry}: ${entryBr} B br > ${budget.entryMaxBrotli}`)

const markers = budget.forbiddenMarkers ?? { enabled: [], routes: [] }
for (const mk of markers.enabled ?? []) {
  if (!allAssets.some((f) => assetSize(f).text.includes(mk)))
    fail(`marcador obsoleto: «${mk}» no aparece en ningún archivo de dist/assets`)
}

const golden = existsSync(GOLDEN_FILE) ? JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) : {}
const newGolden = {}

// Páginas del blog de este build bajo /blog/ a cualquier profundidad (artículos y páginas de
// autor): cada carpeta de dist/blog con index.html. `/blog` mismo ya está en PRERENDERED_ROUTES.
function blogArticleRoutes() {
  const root = join(DIST, 'blog')
  const out = []
  const walk = (dir, prefix) => {
    if (!existsSync(dir)) return
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue
      const route = `${prefix}/${d.name}`
      if (existsSync(join(dir, d.name, 'index.html'))) out.push(route)
      walk(join(dir, d.name), route)
    }
  }
  walk(root, '/blog')
  return out.sort()
}

const markerRoute = (route) =>
  (markers.routes ?? []).some((r) => r === route || (r.endsWith('/*') && route.startsWith(r.slice(0, -1))))

function checkPage(route, { inGolden }) {
  const file = htmlFile(route)
  if (!existsSync(file)) {
    fail(`${route}: falta ${file.replace(ROOT + '/', '')}`)
    return
  }
  const html = readFileSync(file, 'utf8')
  const chunks = initialChunks(html)
  let raw = 0
  let br = 0
  for (const c of chunks) {
    raw += assetSize(c).raw
    br += assetSize(c).br
  }
  const max = budget.pageMaxBrotli[route] ?? budget.pageMaxBrotli.default
  rows.push([route, raw, br, max])
  if (br > max) fail(`${route}: JS inicial ${br} B br > ${max}`)

  if (markerRoute(route)) {
    for (const mk of markers.enabled ?? []) {
      const where = [...chunks].find((c) => assetSize(c).text.includes(mk))
      if (where) fail(`${route}: marcador prohibido «${mk}» en el JS inicial (${where})`)
    }
  }

  for (const k of rawKeys(html)) fail(`${route}: clave i18n cruda «${k}»`)

  if (!inGolden) return
  const { head, body } = essentials(route, html)
  // El reloj del panel «Avisos de hoy» se pinta al montar: el HTML estático no lleva horas con
  // segundos (antes salía la hora del build y cambiaba el hash del texto en cada build).
  const clock = body.match(/\b\d{1,2}:\d{2}:\d{2}\b/)
  if (clock) fail(`${route}: hora con segundos en el HTML prerenderizado («${clock[0]}»)`)
  newGolden[route] = head
  if (!UPDATE_GOLDEN) {
    const exp = golden[route]
    if (!exp) fail(`${route}: no está en la golden (¿ruta nueva? --update-golden)`)
    else
      for (const k of Object.keys({ ...exp, ...head }))
        if (JSON.stringify(exp[k]) !== JSON.stringify(head[k]))
          fail(`${route}: ${k} cambió\n    antes: ${JSON.stringify(exp[k])}\n    ahora: ${JSON.stringify(head[k])}`)
  }
}

// `/blog` cambia con cada artículo publicado: mismo trato que los artículos (fuera de la golden).
const OUT_OF_GOLDEN = new Set(['/blog'])
for (const route of routes) checkPage(route, { inGolden: !OUT_OF_GOLDEN.has(route) })
for (const route of blogArticleRoutes()) checkPage(route, { inGolden: false })

// --- Service worker (PWA) --------------------------------------------------------------------
const SW_FILE = join(DIST, 'sw.js')
const SW_FORBIDDEN_PREFIXES = ['blog/', 'crew/', 'crew.html', '404/', 'tour-managers/', 'funcionalidades/', 'video/']
let precacheBytes = null
if (!existsSync(SW_FILE)) {
  fail('falta dist/sw.js (service worker de la PWA)')
} else {
  const sw = readFileSync(SW_FILE, 'utf8')
  const entries = [...sw.matchAll(/\{"revision":(null|"[0-9a-f]+"),"url":"([^"]+)"\}/g)].map((m) => ({
    revision: m[1] === 'null' ? null : m[1].slice(1, -1),
    url: m[2],
  }))
  if (!entries.length) fail('sw.js: no encuentro la lista de precache (¿cambió el formato de workbox?)')
  const index = entries.find((e) => e.url === 'index.html')
  if (!index) fail('sw.js: el precache no incluye index.html')
  else {
    const md5 = createHash('md5').update(readFileSync(join(DIST, 'index.html'))).digest('hex')
    if (index.revision !== md5)
      fail(`sw.js: la revisión de index.html (${index.revision}) no es la del HTML final (${md5})`)
  }
  for (const e of entries) {
    if (SW_FORBIDDEN_PREFIXES.some((p) => e.url.startsWith(p)))
      fail(`sw.js: el precache no puede incluir ${e.url}`)
    if (!existsSync(join(DIST, e.url))) fail(`sw.js: el precache apunta a un archivo que no existe: ${e.url}`)
  }
  precacheBytes = entries
    .filter((e) => existsSync(join(DIST, e.url)))
    .reduce((sum, e) => sum + readFileSync(join(DIST, e.url)).length, 0)
  if (budget.swPrecacheMaxBytes === undefined) fail('bundle-budget.json sin swPrecacheMaxBytes')
  else if (precacheBytes > budget.swPrecacheMaxBytes)
    fail(`sw.js: precache de ${precacheBytes} B > ${budget.swPrecacheMaxBytes}`)
  if (sw.includes('gs_refresh_token')) fail('sw.js contiene «gs_refresh_token»')
}

// 6. Página base del crew.
const CREW_FILE = join(DIST, 'crew.html')
if (!existsSync(CREW_FILE)) {
  fail('falta dist/crew.html (página base del crew: scripts/crew-shell.mjs)')
} else {
  const crew = readFileSync(CREW_FILE, 'utf8')
  const meta = (key) =>
    [...crew.matchAll(/<meta\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'name') === key || attr(t, 'property') === key)
  if (!/noindex/.test(attr(meta('robots') ?? '', 'content') ?? '')) fail('crew.html sin meta robots noindex')
  const image = attr(meta('og:image') ?? '', 'content') ?? ''
  if (image !== 'https://giras.pro/og-thumb.png') fail(`crew.html: og:image inesperada (${image})`)
  if (!existsSync(join(DIST, 'og-thumb.png'))) fail('falta dist/og-thumb.png (vista previa del crew)')
  const width = Number(attr(meta('og:image:width') ?? '', 'content'))
  if (!(width > 0 && width < 300)) fail(`crew.html: og:image:width ${width}: debe ser < 300 para la miniatura de WhatsApp`)
  if (attr(meta('twitter:card') ?? '', 'content') !== 'summary') fail('crew.html: twitter:card debe ser summary')
  if (!/<div id="app"><\/div>/.test(crew)) fail('crew.html: #app debe ir vacío')
  if (/application\/ld\+json/.test(crew)) fail('crew.html no debe llevar JSON-LD')
  if (/rel="canonical"/.test(crew)) fail('crew.html no debe llevar canonical')
  if (/rel="manifest"/.test(crew)) fail('crew.html no debe enlazar el manifest (la PWA es solo del TM)')
  if (entryChunk(crew) !== entry) fail('crew.html no carga la misma entrada que index.html')
  if ([...crew.matchAll(/<title\b/g)].length !== 1) fail('crew.html debe tener un solo <title>')
  rows.push(['crew.html (página base del crew)', crew.length, '', ''])
}

const pad = (s, n) => String(s).padStart(n)
console.log(`${'ruta'.padEnd(48)}${pad('sin comprimir', 14)}${pad('br6', 10)}${pad('máximo', 10)}`)
for (const [r, raw, br, max] of rows) console.log(`${r.padEnd(48)}${pad(raw, 14)}${pad(br, 10)}${pad(max, 10)}`)

if (precacheBytes !== null)
  console.log(`${'precache sw.js (sin comprimir)'.padEnd(48)}${pad(precacheBytes, 14)}${pad('', 10)}${pad(budget.swPrecacheMaxBytes, 10)}`)

if (UPDATE_GOLDEN) {
  writeFileSync(GOLDEN_FILE, JSON.stringify(newGolden, null, 2) + '\n')
  console.log(`\nGolden regenerada: ${Object.keys(newGolden).length} rutas.`)
}
if (errors.length) {
  console.error(`\n${errors.length} problema(s):\n- ` + errors.join('\n- '))
  process.exit(1)
}
console.log('\ncheck-dist OK')
