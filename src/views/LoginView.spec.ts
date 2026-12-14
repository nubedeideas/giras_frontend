import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse, mockFetch } from '@/test/http'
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

function mountLogin() {
  return mount(LoginView, { global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } } })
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
      jsonResponse({ error: 'access_pending', message: 'Tu acceso está pendiente', email: 'x@y.z' }, 403)
    )
    const w = mountLogin()
    await w.get('input[type="email"]').setValue('x@y.z')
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
    await w.get('input[type="email"]').setValue('no-es-email')
    await w.get('input[type="email"]').trigger('keydown.enter')
    await flushPromises()
    expect(w.text()).toContain('Enter a valid email')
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
    { error: 'access_pending', message: 'Tu acceso está pendiente', email: 'x@y.z' },
    403
  )

  async function requestLink(w: ReturnType<typeof mountLogin>) {
    await w.get('input[type="email"]').setValue('x@y.z')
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
