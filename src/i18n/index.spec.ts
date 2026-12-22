import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// Carga de textos por bloques (spec 2026-12-14-landing-ligera, §6.6). Cada test usa una instancia
// limpia de `@/i18n` (`vi.resetModules()` + import dinámico), sin la precarga de setupI18n: recién
// creada solo tiene el bloque `public` en español, como en el navegador.

type I18nModule = typeof import('@/i18n')

const loads = vi.hoisted(() => ({ esApp: 0, enPublic: 0, failEnPublic: false }))

async function fresh(): Promise<I18nModule> {
  vi.resetModules()
  return import('@/i18n')
}

/** Promesa que el test resuelve a mano, para mirar el estado mientras se descarga un bloque. */
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}

beforeEach(() => {
  localStorage.clear()
  loads.esApp = 0
  loads.enPublic = 0
  loads.failEnPublic = false
  // `vi.doMock` (no `vi.mock`): con resetModules la factoría corre en cada import limpio.
  vi.doMock('@/i18n/es.app', async (importOriginal) => {
    loads.esApp++
    return importOriginal()
  })
  vi.doMock('@/i18n/en.public', async (importOriginal) => {
    loads.enPublic++
    if (loads.failEnPublic) throw new Error('chunk no disponible')
    return importOriginal()
  })
})

afterEach(() => {
  vi.doUnmock('@/i18n/es.app')
  vi.doUnmock('@/i18n/en.public')
  localStorage.clear()
})

describe('i18n por bloques: instancia recién creada', () => {
  it('solo tiene public en español', async () => {
    const { i18n } = await fresh()
    const { te, t, availableLocales } = i18n.global
    expect(te('landing.hero.headlinePart1', 'es')).toBe(true)
    expect(t('landing.hero.headlinePart1')).toBe('La logística de tu gira, ')
    expect(te('nav.home', 'es')).toBe(false)
    expect(te('privacy.metaTitle', 'es')).toBe(false)
    expect(availableLocales).toEqual(['es'])
  })

  it('ensureMessages carga un bloque y comparte la descarga entre llamadas simultáneas', async () => {
    const { i18n, ensureMessages } = await fresh()
    const a = ensureMessages('es', 'app')
    const b = ensureMessages('es', 'app')
    expect(a).toBe(b)
    await Promise.all([a, b])
    expect(i18n.global.t('nav.home')).toBe('Inicio')
    expect(loads.esApp).toBe(1)
    // Ya cargado: no vuelve a importarlo.
    await ensureMessages('es', 'app')
    expect(loads.esApp).toBe(1)
  })

  it('ensureRouteMessages carga public + meta.messages; sin declarar, app', async () => {
    const { i18n, ensureRouteMessages } = await fresh()
    await ensureRouteMessages({ meta: { messages: [] } })
    expect(i18n.global.te('privacy.metaTitle', 'es')).toBe(false)
    expect(i18n.global.te('nav.home', 'es')).toBe(false)

    await ensureRouteMessages({ meta: { messages: ['pages'] } })
    expect(i18n.global.te('privacy.metaTitle', 'es')).toBe(true)
    expect(i18n.global.te('nav.home', 'es')).toBe(false)

    await ensureRouteMessages({ meta: {} })
    expect(i18n.global.te('nav.home', 'es')).toBe(true)
  })

  it('la portada y /tour-managers cargan marketing (FAQ) y nada de app ni pages', async () => {
    const { i18n, ensureRouteMessages } = await fresh()
    expect(i18n.global.te('landingFaq.heading', 'es')).toBe(false)
    await ensureRouteMessages({ meta: { messages: ['marketing'] } })
    expect(i18n.global.t('landingFaq.heading')).toBe('Preguntas frecuentes sobre Giras')
    expect(i18n.global.te('tmExtra.faq.heading', 'es')).toBe(true)
    expect(i18n.global.te('nav.home', 'es')).toBe(false)
    expect(i18n.global.te('privacy.metaTitle', 'es')).toBe(false)
  })
})

describe('setLocale', () => {
  it('carga antes de cambiar: mientras descarga sigue en el idioma anterior', async () => {
    const { i18n, setLocale } = await fresh()
    const pending = setLocale('en')
    expect(i18n.global.locale.value).toBe('es')
    expect(i18n.global.t('landing.hero.headlinePart1')).toBe('La logística de tu gira, ')
    await pending
    expect(i18n.global.locale.value).toBe('en')
    expect(i18n.global.t('landing.hero.headlinePart1')).toBe('Your tour logistics, ')
  })

  it('lleva al idioma nuevo los bloques ya cargados en el actual', async () => {
    const { i18n, ensureMessages, setLocale } = await fresh()
    await ensureMessages('es', 'app')
    await setLocale('en')
    expect(i18n.global.te('nav.home', 'en')).toBe(true)
    expect(i18n.global.t('nav.home')).toBe('Home')
    // `pages` no se había pedido en español: tampoco en inglés.
    expect(i18n.global.te('privacy.metaTitle', 'en')).toBe(false)
  })

  it('lleva al inglés el bloque marketing si la página lo había cargado', async () => {
    const { i18n, ensureRouteMessages, setLocale } = await fresh()
    await ensureRouteMessages({ meta: { messages: ['marketing'] } })
    await setLocale('en')
    expect(i18n.global.t('landingFaq.heading')).toBe('Frequently asked questions about Giras')
    expect(i18n.global.te('nav.home', 'en')).toBe(false)
  })

  it('un bloque pedido por una navegación durante el cambio también se carga en el nuevo', async () => {
    const { i18n, ensureRouteMessages, setLocale } = await fresh()
    const gate = deferred()
    vi.doMock('@/i18n/en.public', async (importOriginal) => {
      await gate.promise
      return importOriginal()
    })
    const pending = setLocale('en')
    const route = ensureRouteMessages({ meta: { messages: ['pages'] } }) // en español
    gate.resolve()
    await Promise.all([pending, route])
    expect(i18n.global.locale.value).toBe('en')
    expect(i18n.global.te('privacy.metaTitle', 'en')).toBe(true)
  })

  it('cambios seguidos sin esperar: gana el último', async () => {
    const { i18n, setLocale } = await fresh()
    const toEn = setLocale('en')
    const toEs = setLocale('es')
    await Promise.all([toEn, toEs])
    expect(i18n.global.locale.value).toBe('es')
  })

  it('si la carga falla, el idioma no cambia, sin error; la siguiente llamada reintenta', async () => {
    const { i18n, setLocale } = await fresh()
    loads.failEnPublic = true
    await expect(setLocale('en')).resolves.toBeUndefined()
    expect(i18n.global.locale.value).toBe('es')
    expect(loads.enPublic).toBe(1)

    loads.failEnPublic = false
    await setLocale('en')
    expect(loads.enPublic).toBe(2)
    expect(i18n.global.locale.value).toBe('en')
    expect(i18n.global.t('landing.hero.headlinePart1')).toBe('Your tour logistics, ')
  })

  it('ensureMessages propaga el fallo y olvida la promesa para reintentar', async () => {
    const { ensureMessages } = await fresh()
    loads.failEnPublic = true
    // Vitest envuelve el error de la factoría del mock: basta con que rechace.
    await expect(ensureMessages('en', 'public')).rejects.toThrow()
    loads.failEnPublic = false
    await expect(ensureMessages('en', 'public')).resolves.toBeUndefined()
    expect(loads.enPublic).toBe(2)
  })

  it('tm() devuelve arrays del idioma activo, nunca la clave', async () => {
    const { i18n, ensureMessages, setLocale } = await fresh()
    await ensureMessages('es', 'pages')
    const sections = i18n.global.tm('privacy.sections') as unknown
    expect(Array.isArray(sections)).toBe(true)
    expect(typeof (sections as unknown[])[0]).toBe('object')

    await setLocale('en')
    const sources = i18n.global.tm('landing.showcase.calendarCard.sources') as unknown
    expect(Array.isArray(sources)).toBe(true)
    expect((sources as unknown[]).map((s) => i18n.global.rt(s as string))).toContain('Photo')
  })

  it('persiste el idioma en localStorage y en <html lang>', async () => {
    const { setLocale } = await fresh()
    await setLocale('en')
    await nextTick()
    expect(localStorage.getItem('locale')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    await setLocale('es')
    await nextTick()
    expect(localStorage.getItem('locale')).toBe('es')
    expect(document.documentElement.lang).toBe('es')
  })
})

describe('idioma inicial en inglés', () => {
  it('ensureRouteMessages de / carga en.public y la portada sale en inglés', async () => {
    localStorage.setItem('locale', 'en')
    const { i18n, ensureRouteMessages } = await fresh()
    expect(i18n.global.locale.value).toBe('en')
    // Sin cargar, la clave cruda: por eso la guarda espera a los textos antes de pintar.
    expect(i18n.global.te('landing.hero.headlinePart1', 'en')).toBe(false)
    await ensureRouteMessages({ meta: { messages: [] } })
    expect(i18n.global.t('landing.hero.headlinePart1')).toBe('Your tour logistics, ')
    expect(loads.enPublic).toBe(1)
  })
})
