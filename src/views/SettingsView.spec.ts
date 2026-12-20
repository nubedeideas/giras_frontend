import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { adminTour } from '@/test/icalSubscriptions'
import SettingsView from './SettingsView.vue'

// El cambio de idioma pasa por setLocale (carga los textos antes de cambiar; spec
// 2026-12-14-landing-ligera, §4.2). Espía que delega en la real.
const setLocaleSpy = vi.hoisted(() => vi.fn())
vi.mock('@/i18n', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/i18n')>()
  return {
    ...real,
    setLocale: (l: 'es' | 'en') => {
      setLocaleSpy(l)
      return real.setLocale(l)
    },
  }
})

/** Usuario en el store antes de montar (en la app lo carga el guard con `fetchMe()`). */
function setUser(overrides: Partial<AuthUser> = {}) {
  useAuthStore().user = {
    uuid: 'u1',
    email: 'tm@giras.pro',
    first_name: 'Tour',
    last_name: 'Manager',
    full_name: 'Tour Manager',
    phone_number: null,
    avatar: null,
    bio: '',
    timezone: 'Europe/Madrid',
    language: 'es',
    google_id: null,
    telegram_id: null,
    is_verified: true,
    is_active: true,
    is_staff: false,
    is_superuser: false,
    ...overrides,
  }
}

async function mountTab(tab: string, extra: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/settings', name: 'settings', component: SettingsView }],
  })
  await router.push({ path: '/settings', query: { tab, ...extra } })
  await router.isReady()
  const w = shallowMount(SettingsView, { global: { plugins: [i18n, router] } })
  await flushPromises()
  return Object.assign(w, { router })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => jsonResponse({ count: 0, next: null, previous: null, results: [] }))
  )
})

afterEach(() => {
  i18n.global.locale.value = 'es'
  vi.unstubAllGlobals()
})

describe('SettingsView › Calendarios (A11, F3)', () => {
  it('F4: "Calendarios y hojas", monta Google, iCal y las hojas de Google', async () => {
    i18n.global.locale.value = 'es'
    const w = await mountTab('calendars')
    expect(w.text()).toContain('Calendarios y hojas')
    expect(w.text()).toContain(
      'Vincula Google Calendar a tus giras, suscríbete a un calendario iCal o vincula una hoja de Google.'
    )
    expect(w.findComponent({ name: 'CalendarsManager' }).exists()).toBe(true)
    expect(w.findComponent({ name: 'IcalSubscriptionsManager' }).exists()).toBe(true)
    const sheets = w.findComponent({ name: 'SheetSubscriptionsManager' })
    expect(sheets.exists()).toBe(true)
    expect(sheets.props('openNew')).toBe(false)

    i18n.global.locale.value = 'en'
    const en = await mountTab('calendars')
    expect(en.text()).toContain('Calendars and sheets')
    expect(en.text()).toContain('Link Google Calendar to your tours, subscribe to an iCal calendar')
  })

  it('F4: ?sheets=new (vuelta del OAuth) abre el alta de la hoja y limpia el parámetro', async () => {
    const w = await mountTab('calendars', { sheets: 'new', google_connect: 'ok', purpose: 'sheets' })
    expect(w.findComponent({ name: 'SheetSubscriptionsManager' }).props('openNew')).toBe(true)
    const q = w.router.currentRoute.value.query
    expect(q.sheets).toBeUndefined()
    expect(q.tab).toBe('calendars')
    expect(q.google_connect).toBe('ok')
  })

  it('otra pestaña no monta el gestor iCal', async () => {
    const w = await mountTab('general')
    expect(w.findComponent({ name: 'IcalSubscriptionsManager' }).exists()).toBe(false)
    expect(w.findComponent({ name: 'SheetSubscriptionsManager' }).exists()).toBe(false)
  })
})

describe('SettingsView › General', () => {
  it('ayuda del teléfono nueva en ES y EN', async () => {
    setUser()
    const w = await mountTab('general')
    expect(w.text()).toContain('Lo usamos para avisarte de cambios en tus Giras.')

    i18n.global.locale.value = 'en'
    const en = await mountTab('general')
    expect(en.text()).toContain('We use it to let you know about changes to your tours.')
  })

  it('integraciones sin proveedores (Twilio, Mailgun, Apple) en ES y EN', async () => {
    setUser()
    const w = await mountTab('general')
    for (const name of ['Google Calendar', 'WhatsApp', 'Email', 'Pases de Wallet']) {
      expect(w.text()).toContain(name)
    }
    for (const provider of ['Twilio', 'Mailgun', 'Apple']) expect(w.text()).not.toContain(provider)

    i18n.global.locale.value = 'en'
    const en = await mountTab('general')
    expect(en.text()).toContain('Wallet passes')
    for (const provider of ['Twilio', 'Mailgun', 'Apple']) expect(en.text()).not.toContain(provider)
  })
})

describe('SettingsView › WhatsApp del TM (conector C1)', () => {
  const card = (w: Awaited<ReturnType<typeof mountTab>>) =>
    w.findComponent({ name: 'TmWhatsappChannelCard' })

  it('se monta en General si la cuenta gestiona alguna gira', async () => {
    setUser({ app_access: 'full' })
    useToursStore().tours = [adminTour()]
    const w = await mountTab('general')
    expect(card(w).exists()).toBe(true)
  })

  it('no se monta sin giras gestionadas, para crew_only ni en la demo', async () => {
    setUser({ app_access: 'full' })
    useToursStore().tours = [adminTour({ current_user_is_admin: false })]
    expect(card(await mountTab('general')).exists()).toBe(false)

    setUser({ app_access: 'crew_only' })
    useToursStore().tours = [adminTour()]
    expect(card(await mountTab('general')).exists()).toBe(false)

    setUser({ app_access: 'full' })
    useAuthStore().isDemoMode = true
    expect(card(await mountTab('general')).exists()).toBe(false)
  })

  it('staff: solo con giras propias o como TM del listado, no con giras abiertas como soporte', async () => {
    // El backend da `current_user_is_admin: true` al staff en cualquier gira; el listado solo trae
    // las suyas de verdad y las de soporte llegan marcadas `viaStaff`.
    setUser({ app_access: 'full', is_staff: true })
    useToursStore().tours = [adminTour({ viaStaff: true })]
    expect(card(await mountTab('general')).exists()).toBe(false)

    setUser({ app_access: 'full', is_staff: true })
    useToursStore().tours = [adminTour({ viaStaff: true }), adminTour({ id: 2, uuid: 'T2' })]
    expect(card(await mountTab('general')).exists()).toBe(true)
  })
})

describe('SettingsView › Actividades', () => {
  it('título y subtítulo que explican los tipos del sistema y los propios (ES y EN)', async () => {
    setUser()
    const w = await mountTab('activities')
    expect(w.text()).toContain('Tipos de actividad')
    expect(w.text()).toContain('no se pueden editar')
    expect(w.text()).toContain('crea tus propios tipos personalizados')

    i18n.global.locale.value = 'en'
    const en = await mountTab('activities')
    expect(en.text()).toContain('Activity types')
    expect(en.text()).toContain('create your own custom types')
  })
})

describe('SettingsView › Recordatorios', () => {
  it('card "¿Cómo funcionan?" con límites, destinatarios y cupo', async () => {
    setUser()
    const w = await mountTab('reminders')
    const card = w.get('[data-test="reminders-how"]').text()
    expect(card).toContain('¿Cómo funcionan?')
    expect(card).toContain('hasta 5 recordatorios')
    expect(card).toContain('desde 5 minutos hasta 14 días')
    expect(card).toContain('grupo por defecto de la gira (el Equipo de la gira, salvo que lo cambies)')
    expect(card).toContain('no se envía a nadie')
    expect(card).toContain('cupo de WhatsApp')
    expect(card).toContain('por la app a quien tiene cuenta en la gira y por email al resto')

    i18n.global.locale.value = 'en'
    const en = await mountTab('reminders')
    expect(en.get('[data-test="reminders-how"]').text()).toContain('from 5 minutes to 14 days')
  })
})

describe('SettingsView › Templates solo para superusers', () => {
  const navLabels = (w: Awaited<ReturnType<typeof mountTab>>) =>
    w.findAll('nav button').map((b) => b.text())

  it('usuario normal: la navegación no tiene "Plantillas"', async () => {
    setUser({ is_superuser: false })
    const w = await mountTab('general')
    expect(navLabels(w)).not.toContain('Plantillas')
    expect(navLabels(w)).toContain('General')
  })

  it('?tab=templates sin superuser → redirige a general y no monta las plantillas', async () => {
    setUser({ is_superuser: false })
    const w = await mountTab('templates')
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('general')
    expect(w.findComponent({ name: 'NotificationTemplatesView' }).exists()).toBe(false)
    expect(w.text()).toContain('Lo usamos para avisarte de cambios en tus Giras.')
  })

  it('superuser: ve la pestaña y ?tab=templates monta las plantillas sin redirigir', async () => {
    setUser({ is_superuser: true })
    const w = await mountTab('templates')
    await flushPromises()
    expect(navLabels(w)).toContain('Plantillas')
    expect(w.router.currentRoute.value.query.tab).toBe('templates')
    expect(w.findComponent({ name: 'NotificationTemplatesView' }).exists()).toBe(true)
  })

  it('?tab=templates con auth.user aún null no redirige; al cargar el superuser monta las plantillas', async () => {
    const w = await mountTab('templates')
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('templates')
    expect(w.findComponent({ name: 'NotificationTemplatesView' }).exists()).toBe(false)

    setUser({ is_superuser: true })
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('templates')
    expect(w.findComponent({ name: 'NotificationTemplatesView' }).exists()).toBe(true)
  })

  it('?tab=templates con auth.user null y luego usuario normal → redirige a general', async () => {
    const w = await mountTab('templates')
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('templates')
    setUser({ is_superuser: false })
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('general')
    expect(w.findComponent({ name: 'NotificationTemplatesView' }).exists()).toBe(false)
  })

  it('?tab=foo → redirige a general', async () => {
    setUser()
    const w = await mountTab('foo')
    await flushPromises()
    expect(w.router.currentRoute.value.query.tab).toBe('general')
    expect(w.text()).toContain('Lo usamos para avisarte de cambios en tus Giras.')
  })
})

describe('SettingsView › i18n de pestañas e idioma', () => {
  const navLabels = (w: Awaited<ReturnType<typeof mountTab>>) =>
    w.findAll('nav button').map((b) => b.text())

  it('los botones de idioma cambian el idioma con setLocale', async () => {
    setUser()
    i18n.global.locale.value = 'es'
    setLocaleSpy.mockClear()
    const w = await mountTab('general')
    const english = w.findAll('button').find((b) => b.text() === 'English')!
    await english.trigger('click')
    await flushPromises()
    expect(setLocaleSpy).toHaveBeenCalledWith('en')
    expect(i18n.global.locale.value).toBe('en')
    expect(w.text()).toContain('App language')
  })

  it('en inglés: pestañas, sección de idioma y cerrar sesión en inglés', async () => {
    setUser({ is_superuser: true })
    i18n.global.locale.value = 'en'
    const w = await mountTab('general')
    const labels = navLabels(w)
    for (const l of ['General', 'Activities', 'Roles', 'Groups', 'Templates', 'Subscription', 'Billing']) {
      expect(labels).toContain(l)
    }
    for (const es of ['Actividades', 'Grupos', 'Plantillas', 'Suscripción', 'Facturación']) {
      expect(labels).not.toContain(es)
    }
    expect(w.text()).toContain('App language')
    expect(w.text()).toContain('Switch the interface language instantly, no reload needed.')
    expect(w.text()).toContain('Settings')
    expect(w.text()).toContain('Sign out')
    expect(w.text()).not.toContain('Idioma de la aplicación')
    expect(w.text()).not.toContain('Cerrar sesión')
  })

  it('en español: pestañas y secciones de roles y grupos', async () => {
    setUser()
    const w = await mountTab('roles')
    expect(navLabels(w)).toEqual(expect.arrayContaining(['Actividades', 'Grupos', 'Suscripción']))
    expect(w.text()).toContain('Roles de contactos')
    const g = await mountTab('groups')
    expect(g.text()).toContain('Agrupa contactos para aplicarlos con un clic al notificar una actividad.')
    i18n.global.locale.value = 'en'
    const ge = await mountTab('groups')
    expect(ge.text()).toContain('Notification groups')
  })
})
