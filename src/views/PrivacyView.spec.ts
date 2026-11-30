import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import es from '@/i18n/es'
import en from '@/i18n/en'
import PrivacyView from './PrivacyView.vue'

vi.mock('@/composables/usePageMeta', () => ({ usePageMeta: vi.fn() }))

type Section = {
  id: string
  title: string
  paragraphs?: string[]
  items?: string[]
  paragraphsAfter?: string[]
  statement?: string
  links?: { label: string; href: string }[]
}

const esSections = es.privacy.sections as Section[]
const enSections = en.privacy.sections as Section[]

// El test genérico de i18n trata los arrays como hojas: no compara su contenido.
describe('privacy i18n', () => {
  it('es y en tienen las mismas secciones, en el mismo orden y con la misma forma', () => {
    expect(enSections.map((s) => s.id)).toEqual(esSections.map((s) => s.id))
    esSections.forEach((s, i) => {
      const e = enSections[i]
      expect(Object.keys(e).sort()).toEqual(Object.keys(s).sort())
      expect(e.paragraphs?.length).toBe(s.paragraphs?.length)
      expect(e.items?.length).toBe(s.items?.length)
      expect(e.paragraphsAfter?.length).toBe(s.paragraphsAfter?.length)
      expect(e.links?.map((l) => l.href)).toEqual(s.links?.map((l) => l.href))
    })
  })

  it('incluye la sección de Google con la declaración de uso limitado y sus enlaces', () => {
    const google = esSections.find((s) => s.id === 'datos-de-google')
    const googleEn = enSections.find((s) => s.id === 'datos-de-google')
    expect(google?.statement).toBe(
      'El uso que Giras hace de la información recibida de las APIs de Google, y su transferencia a cualquier otra aplicación, se ajusta a la Política de datos de usuario de los servicios de API de Google, incluidos los requisitos de uso limitado.'
    )
    expect(googleEn?.statement).toBe(
      "Giras' use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements."
    )
    const hrefs = google?.links?.map((l) => l.href)
    expect(hrefs).toContain('https://developers.google.com/terms/api-services-user-data-policy')
    expect(hrefs).toContain('https://myaccount.google.com/permissions')
  })

  it('la sección de Google no menciona calendar.events (solo pedimos lectura)', () => {
    for (const sections of [esSections, enSections]) {
      const google = sections.find((s) => s.id === 'datos-de-google')
      expect(google?.items?.length).toBeGreaterThan(0)
      for (const item of google?.items ?? []) expect(item).not.toContain('calendar.events')
    }
  })

  it('las claves leídas con t() no usan sintaxis especial de vue-i18n', () => {
    // t() compila el mensaje: @ (linked), { } (interpolación) y | (plural) romperían el texto.
    const flat = Object.entries(es.privacy).filter(([, v]) => typeof v === 'string')
    const flatEn = Object.entries(en.privacy).filter(([, v]) => typeof v === 'string')
    for (const [, v] of [...flat, ...flatEn]) expect(v).not.toMatch(/[@{}|]/)
  })

  it('la sección de Google refleja la minimización de Google Contacts (2026-11-30)', () => {
    const text = (sections: Section[]) => {
      const g = sections.find((s) => s.id === 'datos-de-google')!
      return [...(g.paragraphs ?? []), ...(g.items ?? []), ...(g.paragraphsAfter ?? [])].join(' ')
    }
    const esText = text(esSections)
    const enText = text(enSections)
    expect(esText).toContain('Calendarios y hojas → Desconectar Google')
    expect(enText).toContain('Calendars and sheets → Disconnect Google')
    expect(esText).toContain('Esa lista se lee en el momento y no se guarda')
    expect(enText).toContain('That list is read on the spot and not stored')
    // Foto: solo dentro de la app, para ti y los miembros con cuenta; nunca portal del crew ni day sheet.
    expect(esText).toContain('a ti y a los miembros de la gira con cuenta en Giras; nunca en el portal del crew ni en el day sheet')
    expect(enText).toContain('to you and to the tour members who have a Giras account; never on the crew portal or the day sheet')
    for (const t of [esText, enText]) expect(t).not.toMatch(/administradores de la gira|tour's admins/)
    // Desconexión: la purga conserva los que ya están en el historial de avisos.
    expect(esText).toContain('salvo los que ya figuren en el historial de avisos de una gira')
    expect(enText).toContain("except those that already appear in a tour's notification history")
    // Nombres de menú tal y como salen en la UI.
    expect(esText).toContain('Mi Gira → Crew → Contactos del day sheet')
    expect(enText).toContain('My Tour → Crew → Day sheet contacts')
    expect(esText).toContain('«Sugerir con IA»')
    expect(enText).toContain('"Suggest with AI"')
    for (const t of [esText, enText]) {
      expect(t.toLowerCase()).not.toContain('importación inteligente')
      expect(t.toLowerCase()).not.toContain('smart import')
    }
  })

  it('los nombres de menú citados coinciden con las claves de la UI', () => {
    expect(es.nav.tourHub).toBe('Mi Gira')
    expect(en.nav.tourHub).toBe('My Tour')
    expect(es.tourHub.tabs.crew).toBe('Crew')
    expect(en.tourHub.tabs.crew).toBe('Crew')
    expect(es.tourHub.crew.daySheetContacts.title).toBe('Contactos del day sheet')
    expect(en.tourHub.crew.daySheetContacts.title).toBe('Day sheet contacts')
    expect(es.settings.calendars.title).toBe('Calendarios y hojas')
    expect(en.settings.calendars.title).toBe('Calendars and sheets')
  })
})

describe('PrivacyView', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  function mountView() {
    return mount(PrivacyView, {
      global: {
        plugins: [i18n],
        stubs: { PublicLayout: { template: '<div><slot /></div>' } },
      },
    })
  }

  it.each([
    ['es', '30 de noviembre de 2026', '4. Datos de Google', 'Esa lista se lee en el momento y no se guarda'],
    ['en', 'November 30, 2026', '4. Google data', 'That list is read on the spot and not stored'],
  ])('renderiza la fecha y la sección 4 nueva en %s', (locale, date, title, contactsText) => {
    i18n.global.locale.value = locale as 'es' | 'en'
    const w = mountView()
    expect(w.text()).toContain(date)
    const section = w.get('#datos-de-google')
    expect(section.text()).toContain(title)
    expect(section.text()).toContain(contactsText)
  })
})
