// Markdown → HTML en build (spec 2026-12-14-blog §4.5). `html: false` es la garantía de seguridad:
// el HTML crudo del .md sale escapado, así que el cliente puede pintar el resultado con v-html sin
// sanitizador. Solo lo importan vite-plugins/blog.ts y los tests (nunca el cliente).
import MarkdownIt, { type Token } from 'markdown-it'
import type { BlogFaqItem } from '../types'

export interface RenderResult {
  html: string
  readingMinutes: number
  /** Palabras del texto visible (sin sintaxis Markdown ni URLs de enlaces). */
  wordCount: number
  /** Preguntas de la sección `## Preguntas frecuentes` (vacío si no hay al menos 2). */
  faq: BlogFaqItem[]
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

/** Palabras de un texto: solo cuentan las que tienen letras o cifras. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
}

/** Minutos de lectura: ceil(palabras / 200), mínimo 1. Solo cuentan palabras con letras o cifras. */
export function readingMinutes(body: string): number {
  return Math.max(1, Math.ceil(countWords(body) / WORDS_PER_MINUTE))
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

/** Espacios seguidos (incluidos saltos de línea) → uno; sin espacios en los extremos. */
const normalizeSpaces = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Texto plano de un token `inline`: el texto de enlaces, negritas y código se conserva; la
 * sintaxis, las URLs y las imágenes no. Los saltos de línea cuentan como espacio.
 */
export function plainInlineText(token: Token | undefined): string {
  if (!token?.children) return normalizeSpaces(token?.content ?? '')
  const text = token.children
    .map((c) => {
      if (c.type === 'text' || c.type === 'code_inline') return c.content
      if (c.type === 'softbreak' || c.type === 'hardbreak') return ' '
      return ''
    })
    .join('')
  return normalizeSpaces(text)
}

/** Texto visible del documento entero (para `wordCount`): inlines y bloques de código. */
function plainDocumentText(tokens: Token[]): string {
  return tokens
    .map((t) => {
      if (t.type === 'inline') return plainInlineText(t)
      if (t.type === 'fence' || t.type === 'code_block') return t.content
      return ''
    })
    .join(' ')
}

export const FAQ_HEADING = 'preguntas frecuentes'
export const FAQ_MIN_QUESTIONS = 2

const ENDS_WITH_PUNCTUATION = /[.!?:;…]$/

const isFaqHeading = (tokens: Token[], i: number) =>
  tokens[i].type === 'heading_open' &&
  tokens[i].tag === 'h2' &&
  plainInlineText(tokens[i + 1]).toLowerCase().replace(/[.:]$/, '') === FAQ_HEADING

/**
 * Preguntas frecuentes del artículo para el FAQPage: cada `###` de la sección
 * `## Preguntas frecuentes` es una pregunta y su respuesta es todo el texto hasta el siguiente
 * encabezado, en texto plano. Los párrafos se unen con un espacio; los elementos de una lista, con
 * «; » y un punto final si no lo llevan. Con menos de 2 preguntas devuelve [].
 */
export function extractFaq(tokens: Token[]): BlogFaqItem[] {
  const start = tokens.findIndex((_, i) => isFaqHeading(tokens, i))
  if (start === -1) return []

  const items: BlogFaqItem[] = []
  let question: string | null = null
  let parts: string[] = []
  // Elementos de la lista abierta (las listas anidadas se aplanan en la de fuera).
  let listItems: string[] | null = null
  let listDepth = 0

  const flush = () => {
    const answer = normalizeSpaces(parts.join(' '))
    if (question && answer) items.push({ q: question, a: answer })
    question = null
    parts = []
  }

  for (let i = start + 3; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.type === 'heading_open') {
      if (token.tag === 'h1' || token.tag === 'h2') break
      if (token.tag === 'h3') {
        flush()
        question = plainInlineText(tokens[i + 1]) || null
        i += 2
        continue
      }
      // h4-h6 dentro de una respuesta: su texto se queda en la respuesta (lo añade la rama `inline`)
    }
    if (!question) continue
    if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
      if (listDepth === 0) listItems = []
      listDepth++
    } else if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') {
      listDepth--
      if (listDepth === 0 && listItems) {
        const joined = listItems.filter(Boolean).join('; ')
        if (joined) parts.push(ENDS_WITH_PUNCTUATION.test(joined) ? joined : `${joined}.`)
        listItems = null
      }
    } else if (token.type === 'inline') {
      const text = plainInlineText(token)
      if (listItems) listItems.push(text.replace(/[.;]$/, ''))
      else parts.push(text)
    } else if (token.type === 'fence' || token.type === 'code_block') {
      parts.push(normalizeSpaces(token.content))
    }
  }
  flush()

  return items.length >= FAQ_MIN_QUESTIONS ? items : []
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
    wordCount: countWords(plainDocumentText(tokens)),
    faq: extractFaq(tokens),
    errors,
  }
}
