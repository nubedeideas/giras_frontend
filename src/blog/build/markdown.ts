// Markdown → HTML en build (spec 2026-12-14-blog §4.5). `html: false` es la garantía de seguridad:
// el HTML crudo del .md sale escapado, así que el cliente puede pintar el resultado con v-html sin
// sanitizador. Solo lo importan vite-plugins/blog.ts y los tests (nunca el cliente).
import MarkdownIt, { type Token } from 'markdown-it'

export interface RenderResult {
  html: string
  readingMinutes: number
  errors: string[]
}

const WORDS_PER_MINUTE = 200
const DANGEROUS_PROTOCOL = /^(?:javascript|vbscript|file|data):/i
const ABSOLUTE_HTTP = /^https?:\/\//i
const OWN_SITE = /^https?:\/\/(?:www\.)?giras\.pro(?=[/?#]|$)/i

/** Id de ancla: minúsculas, sin diacríticos, lo no alfanumérico → `-`. */
export function headingId(text: string): string {
  const id = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return id || 'seccion'
}

/** Minutos de lectura: ceil(palabras / 200), mínimo 1. Solo cuentan palabras con letras o cifras. */
export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE))
}

/** `https://giras.pro/soporte#x` → `/soporte#x`; el resto, igual. */
function normalizeOwnLink(href: string): string {
  if (!OWN_SITE.test(href)) return href
  const rest = href.replace(OWN_SITE, '')
  // `https://giras.pro//otro.com` → `//otro.com` sería otro dominio: se deja como externo.
  if (rest.startsWith('//')) return href
  return rest.startsWith('/') ? rest : `/${rest}`
}

function createRenderer() {
  const md = new MarkdownIt({
    html: false,
    linkify: false,
    typographer: true,
    quotes: '«»“”',
  })

  // Por defecto markdown-it deja pasar algunas imágenes `data:`; aquí ningún `data:`.
  md.validateLink = (url: string) => !DANGEROUS_PROTOCOL.test(url.trim())

  md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
    const token = tokens[idx]
    const href = String(token.attrGet('href') ?? '')
    const normalized = normalizeOwnLink(href)
    if (normalized !== href) token.attrSet('href', normalized)
    else if (ABSOLUTE_HTTP.test(href)) {
      token.attrSet('target', '_blank')
      token.attrSet('rel', 'noopener noreferrer')
    }
    return self.renderToken(tokens, idx, options)
  }

  const defaultImage = md.renderer.rules.image!
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    token.attrSet('loading', 'lazy')
    token.attrSet('decoding', 'async')
    return defaultImage(tokens, idx, options, env, self)
  }

  return md
}

const md = createRenderer()

function inlineText(token: Token | undefined): string {
  if (!token?.children) return token?.content ?? ''
  return token.children
    .filter((c) => c.type === 'text' || c.type === 'code_inline')
    .map((c) => c.content)
    .join('')
}

/** Convierte el cuerpo de un artículo. Los errores (h1, imagen sin alt) se devuelven, no se lanzan. */
export function renderMarkdown(body: string): RenderResult {
  const errors: string[] = []
  const tokens = md.parse(body, {})
  const usedIds = new Map<string, number>()

  tokens.forEach((token: Token, i: number) => {
    if (token.type === 'heading_open') {
      if (token.tag === 'h1') {
        const text = inlineText(tokens[i + 1])
        errors.push(`h1 en el cuerpo («${text}»): el título ya es el h1 de la página; usa ##`)
      } else if (token.tag === 'h2' || token.tag === 'h3') {
        const base = headingId(inlineText(tokens[i + 1]))
        const n = (usedIds.get(base) ?? 0) + 1
        usedIds.set(base, n)
        token.attrSet('id', n === 1 ? base : `${base}-${n}`)
      }
    }
    if (token.type === 'inline') {
      for (const child of token.children ?? []) {
        if (child.type === 'image' && !child.content.trim()) {
          errors.push(`imagen sin texto alternativo: ${String(child.attrGet('src') ?? '')}`)
        }
      }
    }
  })

  return {
    html: md.renderer.render(tokens, md.options, {}),
    readingMinutes: readingMinutes(body),
    errors,
  }
}
