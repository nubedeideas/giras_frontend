// Iconos de la PWA (spec specs/2026-12-21-pwa-spec.md §4.1). No corre en el build: se lanza a
// mano (`node scripts/pwa-icons.mjs`) y los PNG resultantes se commitean en public/pwa/.
//
// Fuente: src/assets/logo-icon.svg sin el <path> del cuadrado redondeado (solo la G y las dos
// flechas). Salidas:
// - maskable-512.png y maskable-192.png: fondo #0c0c0f a sangre y la G centrada ocupando el 60 %
//   del lado (dentro de la zona segura, el círculo del 80 %).
// - shortcut-96.png: el mismo diseño a 96 px (icono de los atajos del manifest).
// - badge-96.png: la G monocroma blanca sobre transparente (icono pequeño de la barra de Android).
//
// Comprueba el resultado en https://maskable.app antes de commitear.
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public/pwa')
const BACKGROUND = '#0c0c0f'
const FILL_RATIO = 0.6

const source = readFileSync(join(ROOT, 'src/assets/logo-icon.svg'), 'utf8')

// El primer <path> (sin `fill`, sale negro) es el cuadrado redondeado: fuera, con su <g>.
const squareGroup = /<g transform="[^"]*">\s*<path d="M0,334[^"]*"[^>]*\/>\s*<\/g>/
if (!squareGroup.test(source)) throw new Error('No encuentro el cuadrado redondeado en logo-icon.svg')
const glyphSvg = source.replace(squareGroup, '')

const inner = (svg) => {
  const m = svg.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/)
  if (!m) throw new Error('SVG sin <svg>')
  return m[1]
}

// Caja de la G y las flechas en unidades del viewBox (24×24), medida por resvg.
const VIEWBOX = 24
const measured = new Resvg(glyphSvg, { fitTo: { mode: 'width', value: VIEWBOX } }).getBBox()
if (!measured) throw new Error('No se pudo medir la G')
const bbox = { x: measured.x, y: measured.y, width: measured.width, height: measured.height }

function compose({ size, background, monochrome }) {
  const target = size * FILL_RATIO
  const scale = target / Math.max(bbox.width, bbox.height)
  const tx = (size - bbox.width * scale) / 2 - bbox.x * scale
  const ty = (size - bbox.height * scale) / 2 - bbox.y * scale
  let body = inner(glyphSvg)
  if (monochrome) body = body.replace(/fill:[^;"]+/g, 'fill:white')
  const bg = background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${size} ${size}">${bg}` +
    `<g transform="translate(${tx} ${ty}) scale(${scale})">${body}</g></svg>`
  )
}

function render(name, opts) {
  const png = new Resvg(compose(opts), { fitTo: { mode: 'original' } }).render().asPng()
  writeFileSync(join(OUT, name), png)
  console.log(`public/pwa/${name}  ${opts.size}×${opts.size}  ${png.length} B`)
}

mkdirSync(OUT, { recursive: true })
render('maskable-512.png', { size: 512, background: BACKGROUND })
render('maskable-192.png', { size: 192, background: BACKGROUND })
render('shortcut-96.png', { size: 96, background: BACKGROUND })
render('badge-96.png', { size: 96, background: null, monochrome: true })
