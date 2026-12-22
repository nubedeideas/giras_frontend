import { describe, expect, it } from 'vitest'
import llmsBase from '@/seo/llms.base.txt?raw'
import esMarketing from './es.marketing'
import enMarketing from './en.marketing'
import esContent from './es.content'
import enContent from './en.content'
import esPages from './es.pages'
import enPages from './en.pages'
import i18n from '@/i18n'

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
    ['es', esMarketing, esPages, esContent],
    ['en', enMarketing, enPages, enContent],
  ] as const)('%s: ninguna pregunta repetida entre portada, TM, funcionalidades y soporte', (
    _l,
    mk,
    pages,
    content
  ) => {
    const pagesFaq: Record<string, Faq> = {
      home: mk.landingFaq.items,
      tourManagers: mk.tmExtra.faq.items,
      support: (pages.support.faq as unknown as { items: Faq }).items,
      featureImport: content.featurePages.import.faq,
      featureWhatsapp: content.featurePages.whatsapp.faq,
      featureDaySheet: content.featurePages.daySheet.faq,
      featurePortal: content.featurePages.portal.faq,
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

// Metas de las páginas de funcionalidad (§4.4.1 y §6): title ≤ 60 y description ≤ 155 (ES y EN), tal
// como salen en el HTML (t() compila `{'|'}` a «|»).
describe('metas de las páginas de funcionalidad', () => {
  const pages = ['hub', 'import', 'whatsapp', 'daySheet', 'portal'] as const

  it.each(pages.flatMap((p) => [['es', p] as const, ['en', p] as const]))(
    '%s %s: title ≤ 60 y description ≤ 155',
    (locale, page) => {
      i18n.global.locale.value = locale
      const title = i18n.global.t(`featurePages.${page}.meta.title`)
      const description = i18n.global.t(`featurePages.${page}.meta.description`)
      i18n.global.locale.value = 'es'
      expect(title.length).toBeLessThanOrEqual(60)
      expect(description.length).toBeLessThanOrEqual(155)
      expect(description.length).toBeGreaterThan(100)
    }
  )

  it('los title son los aprobados y no comparten la frase principal', () => {
    i18n.global.locale.value = 'es'
    const titles = pages.map((p) => i18n.global.t(`featurePages.${p}.meta.title`))
    expect(titles).toEqual([
      'Funcionalidades de Giras: IA, WhatsApp y day sheet',
      'Itinerario de gira con IA desde PDF, Excel o foto | Giras',
      'Avisos por WhatsApp personalizados para tu equipo | Giras',
      'Day sheet diario para tu gira, por WhatsApp y email | Giras',
      'Portal del equipo: la agenda de tu gira, sin app | Giras',
    ])
  })

  it('cada página tiene 4 preguntas en ES y en EN', () => {
    for (const c of [esContent, enContent]) {
      expect(c.featurePages.import.faq).toHaveLength(4)
      expect(c.featurePages.whatsapp.faq).toHaveLength(4)
      expect(c.featurePages.daySheet.faq).toHaveLength(4)
      expect(c.featurePages.portal.faq).toHaveLength(4)
    }
  })

  // Hechos del motor (F4): el day sheet es el mismo para todos, sin hora fija ni hora elegible,
  // días libres solo por email; el portal caduca tras la gira y no menciona el pase.
  it('day sheet y portal: sin hora, sin «su day sheet» y con los matices del motor', () => {
    const ds = esContent.featurePages.daySheet
    const portal = esContent.featurePages.portal
    const all = [...strings(ds), ...strings(portal)].join(' ')
    expect(all).not.toMatch(/\d{1,2}:\d{2}(?!H)/)
    expect(all).not.toMatch(/\b(su|tu) day sheet\b/i)
    expect(all).not.toMatch(/configura|eliges la hora|a la hora que/i)
    expect(ds.sections.delivery.items.recipients.body).toContain(
      'Los días sin actividades sale solo por email'
    )
    expect(all).not.toMatch(/días libres/)
    expect(ds.sections.contents.items.agenda.body).toContain('igual para todo el equipo')
    expect(portal.sections.sees.items.agenda.body).toContain('igual para todo el equipo')
    expect(portal.sections.access.items.expires.body).toContain('Unos días después')
  })

  it('los textos de avisos no prometen email con el cupo agotado ni Word', () => {
    const official = esContent.featurePages.whatsapp.sections.official.body
    expect(official).toContain('Giras deja de enviar WhatsApp')
    expect(official).toContain('no hay cargos sorpresa')
    expect(official).not.toMatch(/email|app/)
    // Aviso urgente: un canal; la app solo para los tour managers (revisión de gnotif).
    expect(esContent.featurePages.whatsapp.sections.changes.items.urgent.body).toContain(
      'por WhatsApp o email (o en la app, para los tour managers)'
    )
  })
})
