import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { routerKey, type Router } from 'vue-router'
import i18n from '@/i18n'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { LOGIN_PENDING_KEY } from '@/utils/loginPending'
import { savePostLoginRedirect } from '@/utils/postLoginRedirect'
import { useCtaSource } from '@/composables/useCtaSource'
import { savePlanIntent } from '@/utils/planIntent'
import LoginView from './LoginView.vue'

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

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  setActivePinia(createPinia())
})

afterEach(() => {
  i18n.global.locale.value = 'es'
  vi.unstubAllGlobals()
})

const routerReplace = vi.fn(async () => undefined)

function mountLogin() {
  return mount(LoginView, {
    global: {
      plugins: [i18n],
      stubs: { RouterLink: RouterLinkStub },
      provide: { [routerKey as symbol]: { replace: routerReplace } as unknown as Router },
    },
  })
}

describe('LoginView', () => {
  it('en inglés la pantalla sale entera en inglés', () => {
    i18n.global.locale.value = 'en'
    const w = mountLogin()
    const text = w.text()
    expect(text).toContain('Continue with Google')
    expect(text).toContain('Sign-in link by email')
    expect(text).toContain('Send')
    expect(text).toContain('Home')
    expect(w.get('input[type="email"]').attributes('placeholder')).toBe('you@email.com')
    expect(text).not.toMatch(/Enviar|Inicio|Link de acceso|Continuar/)
  })

  it('en español usa tuteo peninsular', () => {
    i18n.global.locale.value = 'es'
    const w = mountLogin()
    expect(w.text()).toContain('Enlace de acceso por email')
    expect(w.get('input[type="email"]').attributes('placeholder')).toBe('tu@email.com')
  })

  it('tras enviar el enlace, la confirmación sale traducida (EN)', async () => {
    i18n.global.locale.value = 'en'
    mockFetch(jsonResponse({ message: 'Magic link enviado a tu email', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await w.get('input[type="email"]').setValue('tm@giras.pro')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
    expect(w.text()).toContain('Check your email')
    expect(w.text()).toContain('We sent a sign-in link to')
    expect(w.text()).toContain('Use a different email')
  })

  it('access_pending del backend se traduce, nunca el código crudo (EN)', async () => {
    i18n.global.locale.value = 'en'
    mockFetch(
      jsonResponse({ error: 'access_pending', message: 'Tu acceso está pendiente', email: 'x@y.es' }, 403)
    )
    const w = mountLogin()
    await w.get('input[type="email"]').setValue('x@y.es')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
    expect(w.text()).toContain('Your access is pending approval')
    expect(w.text()).not.toContain('access_pending')
  })

  it('email no válido con la respuesta envuelta del handler global (EN)', async () => {
    i18n.global.locale.value = 'en'
    mockFetch(
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Error en la solicitud',
            status_code: 400,
            details: { email: ['Introduzca una dirección de correo electrónico válida.'] },
          },
        },
        400
      )
    )
    const w = mountLogin()
    // Pasa la validación del cliente; el 400 del backend se sigue mapeando.
    await w.get('input[type="email"]').setValue('tm@giras.pro')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
    expect(w.text()).toContain('Enter a valid email')
  })

  it.each([
    ['es', 'josé@giras.pro', 'Revisa el email: no puede llevar tildes, eñes ni otros caracteres especiales.'],
    ['en', 'tm@españa.es', "Check your email: it can't contain accents or special characters."],
    ['es', 'no-es-email', 'Revisa el email: no puede llevar tildes, eñes ni otros caracteres especiales.'],
  ] as const)('%s: «%s» no se envía y el error va asociado al campo', async (lang, email, msg) => {
    i18n.global.locale.value = lang
    const fetchMock = mockFetch(jsonResponse({ message: 'ok' }))
    const w = mountLogin()
    const input = w.get('[data-test="email-input"]')
    await input.setValue(email)
    await input.trigger('keydown.enter')
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()
    const error = w.get('[data-test="email-error"]')
    expect(error.text()).toBe(msg)
    expect(error.attributes('role')).toBe('alert')
    expect(input.attributes('aria-describedby')).toBe(error.attributes('id'))
    expect(input.attributes('aria-invalid')).toBe('true')
  })

  it('los espacios de los extremos no cuentan: se envía el email recortado', async () => {
    const fetchMock = mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await w.get('[data-test="email-input"]').setValue('  tm@giras.pro ')
    await w.get('[data-test="email-input"]').trigger('keydown.enter')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const { init } = callAt(fetchMock, 0)
    expect(JSON.parse(init.body as string).email).toBe('tm@giras.pro')
    expect(w.find('[data-test="email-error"]').exists()).toBe(false)
  })

  it('429 del throttle muestra el aviso de demasiados intentos (EN)', async () => {
    i18n.global.locale.value = 'en'
    mockFetch(
      jsonResponse(
        { success: false, error: { message: 'Request was throttled.', status_code: 429 } },
        429
      )
    )
    const w = mountLogin()
    await w.get('input[type="email"]').setValue('tm@giras.pro')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
    expect(w.text()).toContain('Too many attempts')
  })
})

describe('LoginView: idioma', () => {
  it('los botones ES/EN cambian el idioma con setLocale', async () => {
    i18n.global.locale.value = 'es'
    setLocaleSpy.mockClear()
    const w = mountLogin()
    const button = (label: string) => w.findAll('button').find((b) => b.text() === label)!
    await button('EN').trigger('click')
    await flushPromises()
    expect(setLocaleSpy).toHaveBeenCalledWith('en')
    expect(i18n.global.locale.value).toBe('en')
    expect(w.text()).toContain('Continue with Google')
    await button('ES').trigger('click')
    await flushPromises()
    expect(setLocaleSpy).toHaveBeenLastCalledWith('es')
    expect(w.text()).toContain('Continuar con Google')
  })
})

describe('LoginView: logo', () => {
  it('el logo y el título enlazan a la home con aria-label', () => {
    i18n.global.locale.value = 'es'
    const w = mountLogin()
    const logo = w.getComponent<typeof RouterLinkStub>('[data-test="logo-home"]')
    expect(logo.props('to')).toBe('/')
    expect(logo.attributes('aria-label')).toBe('Giras Pro, ir a la página de inicio')
    expect(logo.find('img').exists()).toBe(true)
    expect(logo.find('h1').text()).toBe('Giras Pro')
  })

  it('aria-label traducido en inglés', () => {
    i18n.global.locale.value = 'en'
    const w = mountLogin()
    expect(w.get('[data-test="logo-home"]').attributes('aria-label')).toBe('Giras Pro, go to the home page')
  })
})

describe('LoginView: intención de plan (F7)', () => {
  const PENDING = () => jsonResponse(
    { error: 'access_pending', message: 'Tu acceso está pendiente', email: 'x@y.es' },
    403
  )

  async function requestLink(w: ReturnType<typeof mountLogin>) {
    await w.get('input[type="email"]').setValue('x@y.es')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
  }

  it('con intención: aviso del plan y, con access_pending, «Déjanos tus datos» al formulario', async () => {
    i18n.global.locale.value = 'es'
    useCtaSource().lastSource.value = null
    savePlanIntent('premium')
    mockFetch(PENDING())
    const w = mountLogin()
    await flushPromises()
    expect(w.get('[data-test="plan-intent-notice"]').text()).toBe(
      'Inicia sesión o crea tu cuenta para contratar Premium. Después eliges la gira.'
    )
    expect(w.find('[data-test="request-access"]').exists()).toBe(false)
    await requestLink(w)
    const link = w.getComponent<typeof RouterLinkStub>('[data-test="request-access"]')
    expect(link.props('to')).toEqual({ path: '/', hash: '#cta' })
    expect(link.text()).toBe('¿Aún no tienes acceso? Déjanos tus datos y te lo damos')
    await link.trigger('click')
    expect(useCtaSource().lastSource.value).toBe('pricing_premium')
  })

  it('sin intención: ni aviso ni enlace, aunque el acceso esté pendiente', async () => {
    mockFetch(PENDING())
    const w = mountLogin()
    await flushPromises()
    expect(w.find('[data-test="plan-intent-notice"]').exists()).toBe(false)
    await requestLink(w)
    expect(w.text()).toContain('pendiente de aprobación')
    expect(w.find('[data-test="request-access"]').exists()).toBe(false)
  })

  it('con intención y otro error (no access_pending): sin enlace', async () => {
    savePlanIntent('starter')
    mockFetch(jsonResponse({ error: 'boom' }, 500))
    const w = mountLogin()
    await flushPromises()
    await requestLink(w)
    expect(w.find('[data-test="request-access"]').exists()).toBe(false)
  })
})

// ─── Código de 6 dígitos y app instalada (spec 2026-12-21-pwa-spec §4.3, G3) ──────────────────

/** `display-mode: standalone` simulado (jsdom no tiene matchMedia). */
function stubStandalone(standalone: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: standalone && query === '(display-mode: standalone)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  )
}

const LOGIN = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_in: 3600,
  user: { uuid: 'u-1', email: 'tm@giras.pro', full_name: 'TM', app_access: 'full' },
}

async function requestCode(w: ReturnType<typeof mountLogin>, email = 'tm@giras.pro') {
  await w.get('input[type="email"]').setValue(email)
  await w.get('input[type="email"]').trigger('keydown.enter')
  await flushPromises()
}

async function typeCode(w: ReturnType<typeof mountLogin>, code: string) {
  await w.get('[data-test="code-input"]').setValue(code)
  await w.get('[data-test="code-form"]').trigger('submit')
  await flushPromises()
}

describe('LoginView: código de 6 dígitos', () => {
  beforeEach(() => {
    routerReplace.mockClear()
    i18n.global.locale.value = 'es'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('en la app instalada pide delivery code, con el idioma, y el título es el del código', async () => {
    stubStandalone(true)
    i18n.global.locale.value = 'en'
    const fetchMock = mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await flushPromises()
    await requestCode(w)
    const { url, init } = callAt(fetchMock, 0)
    expect(url).toMatch(/\/auth\/magic-link\/request\/$/)
    expect(JSON.parse(init.body as string)).toEqual({
      email: 'tm@giras.pro',
      language: 'en',
      delivery: 'code',
    })
    expect(w.get('[data-test="sent-title"]').text()).toBe("We've sent you a code")
    expect(w.text()).toContain('We sent it to')
    expect(w.text()).not.toContain('sign-in link to')
    // El campo del código va antes que la línea del email.
    const html = w.get('[data-test="magic-sent"]').html()
    expect(html.indexOf('data-test="code-input"')).toBeLessThan(html.indexOf('tm@giras.pro'))
  })

  it('en el navegador pide delivery link y ofrece el código como alternativa', async () => {
    stubStandalone(false)
    const fetchMock = mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await flushPromises()
    await requestCode(w)
    expect(JSON.parse(callAt(fetchMock, 0).init.body as string)).toEqual({
      email: 'tm@giras.pro',
      language: 'es',
      delivery: 'link',
    })
    expect(w.get('[data-test="sent-title"]').text()).toBe('Revisa tu email')
    expect(w.text()).toContain('¿Usas la app instalada? Escribe aquí el código del email.')
    const input = w.get('[data-test="code-input"]')
    expect(input.attributes('inputmode')).toBe('numeric')
    expect(input.attributes('autocomplete')).toBe('one-time-code')
    expect(input.attributes('maxlength')).toBe('7')
  })

  it('valida 6 dígitos sin llamar a la API', async () => {
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    const fetchMock = mockFetch()
    await typeCode(w, '12345')
    expect(w.get('[data-test="code-error"]').text()).toBe('Escribe los 6 dígitos.')
    await typeCode(w, '12a456')
    expect(w.get('[data-test="code-error"]').text()).toBe('Escribe los 6 dígitos.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('acepta «123 456», entra, limpia el pendiente y va a la vuelta guardada', async () => {
    window.dataLayer = []
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).not.toBeNull()
    savePostLoginRedirect(`/tours/acciones/${'m'.repeat(32)}`)
    const fetchMock = mockFetch(jsonResponse(LOGIN))
    await typeCode(w, '123 456')
    const { url, init } = callAt(fetchMock, 0)
    expect(url).toMatch(/\/auth\/magic-link\/verify-code\/$/)
    expect(JSON.parse(init.body as string)).toEqual({ email: 'tm@giras.pro', code: '123456' })
    expect(localStorage.getItem('gs_access_token')).toBe('access-1')
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).toBeNull()
    expect(routerReplace).toHaveBeenCalledWith(`/tours/acciones/${'m'.repeat(32)}`)
    expect(window.dataLayer).toContainEqual({ event: 'login', method: 'magic_code', user_id: 'u-1' })
  })

  it('sin vuelta guardada entra en /home', async () => {
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    mockFetch(jsonResponse(LOGIN))
    await typeCode(w, '123456')
    expect(routerReplace).toHaveBeenCalledWith('/home')
  })

  it('invalid_code se traduce, nunca el código crudo ni el texto del backend (EN)', async () => {
    i18n.global.locale.value = 'en'
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    mockFetch(
      jsonResponse({ error: 'invalid_code', message: 'El código no es válido o ha caducado' }, 400)
    )
    await typeCode(w, '000000')
    expect(w.get('[data-test="code-error"]').text()).toBe(
      "The code isn't valid or has expired. Ask for a new one."
    )
    expect(w.text()).not.toContain('invalid_code')
    expect(w.text()).not.toContain('El código no es válido')
    expect(routerReplace).not.toHaveBeenCalled()
  })

  it('429 del throttle del código: demasiados intentos', async () => {
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    mockFetch(jsonResponse({ detail: 'Request was throttled.' }, 429))
    await typeCode(w, '123456')
    expect(w.get('[data-test="code-error"]').text()).toContain('Demasiados intentos')
  })

  it('access_pending del código: texto del gate, como el enlace', async () => {
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    mockFetch(jsonResponse({ error: 'access_pending', message: 'x', email: 'tm@giras.pro' }, 403))
    await typeCode(w, '123456')
    expect(w.get('[data-test="code-error"]').text()).toContain('pendiente de aprobación')
  })

  it('Reenviar vuelve a pedir con el mismo email y lo confirma', async () => {
    stubStandalone(true)
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await flushPromises()
    await requestCode(w)
    const fetchMock = mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    await w.get('[data-test="code-resend"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(callAt(fetchMock, 0).init.body as string)).toMatchObject({
      email: 'tm@giras.pro',
      delivery: 'code',
    })
    expect(w.get('[data-test="code-resent"]').text()).toBe('Te hemos enviado otro email.')
  })

  it('con gs_login_pending vigente se abre directo en el paso del código', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'))
    localStorage.setItem(
      LOGIN_PENDING_KEY,
      JSON.stringify({ email: 'tm@giras.pro', at: Date.parse('2026-12-21T09:52:00Z') })
    )
    const w = mountLogin()
    await flushPromises()
    expect(w.find('[data-test="code-input"]').exists()).toBe(true)
    expect(w.text()).toContain('tm@giras.pro')
  })

  it('con gs_login_pending caducado (más de 10 min) no, y se borra', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'))
    localStorage.setItem(
      LOGIN_PENDING_KEY,
      JSON.stringify({ email: 'tm@giras.pro', at: Date.parse('2026-12-21T09:49:00Z') })
    )
    const w = mountLogin()
    await flushPromises()
    expect(w.find('[data-test="code-input"]').exists()).toBe(false)
    expect(w.find('input[type="email"]').exists()).toBe(true)
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).toBeNull()
  })

  it('con gs_login_pending de un email no ASCII no se retoma, y se borra', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'))
    localStorage.setItem(
      LOGIN_PENDING_KEY,
      JSON.stringify({ email: 'josé@giras.pro', at: Date.parse('2026-12-21T09:58:00Z') })
    )
    const w = mountLogin()
    await flushPromises()
    expect(w.find('[data-test="code-input"]').exists()).toBe(false)
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).toBeNull()
  })

  it('«Usar otro email» borra el pendiente', async () => {
    mockFetch(jsonResponse({ message: 'ok', email: 'tm@giras.pro' }))
    const w = mountLogin()
    await requestCode(w)
    const other = w.findAll('button').find((b) => b.text().includes('Usar otro email'))!
    await other.trigger('click')
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).toBeNull()
    expect(w.find('input[type="email"]').exists()).toBe(true)
  })
})
