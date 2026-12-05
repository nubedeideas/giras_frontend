/**
 * Formato de WhatsApp (`*negrita*`, `_cursiva_`, `~tachado~`, saltos de línea) a tokens planos
 * para pintarlos por nodos, sin HTML ni `v-html` (fase C, E16). Lo usa la simulación del
 * recordatorio (`WhatsAppPreviewModal`).
 *
 * Reglas, como las aplica WhatsApp:
 * - El marcador de apertura va al principio o tras un carácter que no es letra ni número, y lo
 *   sigue un carácter que no es espacio.
 * - El de cierre va tras un carácter que no es espacio y al final o antes de algo que no es letra
 *   ni número. Un marcador sin pareja se queda como texto.
 * - El formato no cruza saltos de línea. Se admiten anidados simples (`*hola _tú_*`).
 */

export interface TextToken {
  kind: 'text'
  text: string
  bold: boolean
  italic: boolean
  strike: boolean
}

export interface BreakToken {
  kind: 'br'
}

export type Token = TextToken | BreakToken

type Style = Pick<TextToken, 'bold' | 'italic' | 'strike'>

const MARKERS: Record<string, keyof Style> = { '*': 'bold', _: 'italic', '~': 'strike' }

const WORD_CHAR = /[\p{L}\p{N}]/u
const SPACE = /\s/

function isWordChar(ch: string | undefined): boolean {
  return !!ch && WORD_CHAR.test(ch)
}

function closingIndex(s: string, open: number): number {
  const marker = s[open]
  for (let j = open + 2; j < s.length; j++) {
    if (s[j] !== marker) continue
    if (SPACE.test(s[j - 1])) continue
    if (isWordChar(s[j + 1])) continue
    return j
  }
  return -1
}

function parseLine(s: string, style: Style, out: TextToken[]) {
  let buffer = ''
  const flush = () => {
    if (buffer) out.push({ kind: 'text', text: buffer, ...style })
    buffer = ''
  }
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    const prop = MARKERS[ch]
    const canOpen =
      !!prop && !style[prop] && !isWordChar(s[i - 1]) && i + 1 < s.length && !SPACE.test(s[i + 1])
    if (canOpen) {
      const j = closingIndex(s, i)
      if (j > i + 1) {
        flush()
        parseLine(s.slice(i + 1, j), { ...style, [prop]: true }, out)
        i = j + 1
        continue
      }
    }
    buffer += ch
    i++
  }
  flush()
}

function sameStyle(a: TextToken, b: TextToken): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.strike === b.strike
}

/** Tokens de un texto con formato de WhatsApp. Un salto de línea es un `BreakToken`. */
export function parseWhatsApp(text: string): Token[] {
  const tokens: Token[] = []
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n')
  lines.forEach((line, idx) => {
    if (idx > 0) tokens.push({ kind: 'br' })
    const parts: TextToken[] = []
    parseLine(line, { bold: false, italic: false, strike: false }, parts)
    for (const part of parts) {
      const prev = tokens[tokens.length - 1]
      if (prev && prev.kind === 'text' && sameStyle(prev, part)) prev.text += part.text
      else tokens.push(part)
    }
  })
  return tokens
}

/**
 * Claves canónicas de las variables de las plantillas con etiqueta propia en «Datos usados»
 * (`waPreview.vars.<clave>` en `es.ts` y `en.ts`). Una clave que no esté aquí se pinta tal cual.
 */
export const WA_VARIABLE_KEYS = [
  'recipient_name',
  'activity_title',
  'activity_datetime',
  'activity_location',
  'activity_maps_link',
  'activity_flight_number',
  'activity_airline',
  'activity_route',
  'activity_terminal_info',
  'activity_hotel_name',
  'activity_hotel_distance_summary',
  'activity_distance_summary',
  'activity_driver_info',
  'activity_vehicle_info',
  'artist_name',
  'tour_name',
  'tour_start_summary',
  'tour_end_summary',
  'tour_contacts_summary',
  'flight_status',
  'delay_minutes',
  'show_day_artist',
  'show_day_venue',
  'show_day_show_time',
  'show_day_soundcheck_time',
  'day_sheet_date',
  'day_sheet_teaser',
] as const

const KNOWN_KEYS = new Set<string>(WA_VARIABLE_KEYS)

/** Clave i18n de la etiqueta de una variable, o `null` si no tiene (se pinta la clave cruda). */
export function variableLabelKey(key: string): string | null {
  return KNOWN_KEYS.has(key) ? `waPreview.vars.${key}` : null
}

/** Variables cuyo valor es una fecha u hora: se pintan en `font-time tnum`. */
const TIME_KEYS = new Set([
  'activity_datetime',
  'show_day_show_time',
  'show_day_soundcheck_time',
  'day_sheet_date',
])

export function isTimeVariable(key: string): boolean {
  return TIME_KEYS.has(key)
}
