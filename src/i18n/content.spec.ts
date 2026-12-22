import { describe, expect, it } from 'vitest'
import llmsBase from '@/seo/llms.base.txt?raw'
import esMarketing from './es.marketing'
import enMarketing from './en.marketing'
import esContent from './es.content'
import enContent from './en.content'
import esPages from './es.pages'
import enPages from './en.pages'

// Textos de los bloques `marketing` y `content` (spec 2026-12-22-contenidos-web §4.0, §4.6 y §6).

type Faq = { q: string; a: string }[]

function strings(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.flatMap(strings)
  if (v && typeof v === 'object') return Object.values(v).flatMap(strings)
  return []
}

/**
 * Términos prohibidos en los textos públicos nuevos (§4.0). Los productos de Google (§4.0.2) van
 * con mayúscula y palabra completa: «calendario», «the calendar» o «contacts» en minúscula son
 * vocabulario normal.
 */
const FORBIDDEN: RegExp[] = [
  /google/i,
  /gemini/i,
  /\bCalendar\b/,
  /\bSheets\b/,
  /\bMaps\b/,
  /\bContacts\b/,
  /\bpush\b/i,
  /wallet/i,
  /\bUSD\b/,
  /móvil/i,
  /celular/i,
  /furgoneta/i,
  /23:55/,
  /100\s?%/,
  /\.docx/i,
  /\bWord\b/,
]

const offenders = (texts: string[]) =>
  texts.flatMap((s) => FORBIDDEN.filter((re) => re.test(s)).map((re) => `${re} → ${s}`))

describe('lista negra de términos', () => {
  it.each([
    ['es.marketing', esMarketing],
    ['en.marketing', enMarketing],
    ['es.content', esContent],
    ['en.content', enContent],
  ] as const)('%s no contiene términos prohibidos', (_name, messages) => {
    expect(offenders(strings(messages))).toEqual([])
  })

  it('llms.base.txt no contiene términos prohibidos', () => {
    expect(offenders([llmsBase])).toEqual([])
  })

  it('control positivo: el detector caza cada término', () => {
    const samples = [
      'Google Calendar',
      'IA de Gemini',
      'importa desde Calendar',
      'una hoja de Sheets',
      'abre Maps',
      'tus Contacts',
      'notificaciones push',
      'pases de Wallet',
      '10 USD',
      'en tu móvil',
      'el celular',
      'la furgoneta',
      'a las 23:55',
      'fiable al 100 %',
      'un .docx',
      'documentos de Word',
    ]
    expect(samples.filter((s) => offenders([s]).length === 0)).toEqual([])
    expect(
      offenders([
        'Sube el PDF desde tu teléfono',
        'words',
        'pushed',
        'vincula un calendario o una hoja de cálculo',
        'link a calendar, a spreadsheet and your contacts',
        'abre el mapa',
      ])
    ).toEqual([])
  })
})

describe('FAQ de la portada y de /tour-managers', () => {
  it('la portada tiene 8 preguntas y /tour-managers 6, en ES y en EN', () => {
    expect(esMarketing.landingFaq.items).toHaveLength(8)
    expect(enMarketing.landingFaq.items).toHaveLength(8)
    expect(esMarketing.tmExtra.faq.items).toHaveLength(6)
    expect(enMarketing.tmExtra.faq.items).toHaveLength(6)
  })

  it('cada item tiene pregunta y respuesta no vacías', () => {
    const all = [
      ...esMarketing.landingFaq.items,
      ...enMarketing.landingFaq.items,
      ...esMarketing.tmExtra.faq.items,
      ...enMarketing.tmExtra.faq.items,
    ]
    for (const item of all) {
      expect(item.q.trim()).not.toBe('')
      expect(item.a.trim()).not.toBe('')
    }
  })

  it('la FAQ de zonas horarias usa la versión literal (respuesta 5 de Oscar)', () => {
    const tz = esMarketing.landingFaq.items[7].a
    expect(tz).toContain('con la antelación que configures respecto a la hora local')
    expect(tz).not.toContain('para quien los recibe')
  })

  // Matriz de §4.6: ninguna pregunta se repite literal entre páginas (soporte incluido).
  const normalize = (q: string) =>
    q
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()

  it.each([
    ['es', esMarketing, esPages],
    ['en', enMarketing, enPages],
  ] as const)('%s: ninguna pregunta repetida entre portada, TM y soporte', (_l, mk, pages) => {
    const pagesFaq: Record<string, Faq> = {
      home: mk.landingFaq.items,
      tourManagers: mk.tmExtra.faq.items,
      support: (pages.support.faq as unknown as { items: Faq }).items,
    }
    const seen = new Map<string, string>()
    const dups: string[] = []
    for (const [page, items] of Object.entries(pagesFaq)) {
      for (const { q } of items) {
        const key = normalize(q)
        const prev = seen.get(key)
        if (prev) dups.push(`${prev} / ${page}: ${q}`)
        else seen.set(key, page)
      }
    }
    expect(dups).toEqual([])
    // Control: el soporte sí aporta preguntas a la comparación.
    expect(pagesFaq.support.length).toBeGreaterThan(0)
  })
})
