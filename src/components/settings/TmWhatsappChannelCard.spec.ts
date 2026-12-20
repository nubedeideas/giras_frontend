import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Settings } from 'luxon'
import i18n from '@/i18n'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import { jsonResponse } from '@/test/http'
import type { TmChannel } from '@/composables/useTmChannel'
import TmWhatsappChannelCard from './TmWhatsappChannelCard.vue'

const NOW = '2026-12-20T10:00:00Z'
const CLEAR_PHONE = '+34600111222'
const MASKED = '+34 6•• ••• •22'

function channel(overrides: Partial<TmChannel> = {}): TmChannel {
  return {
    status: 'none',
    phone_masked: null,
    consent_at: null,
    verified_at: null,
    activation_expires_at: null,
    revoked_reason: null,
    ...overrides,
  }
}

const pending = (overrides: Partial<TmChannel> = {}) =>
  channel({
    status: 'pending',
    phone_masked: MASKED,
    consent_at: NOW,
    activation_expires_at: '2026-12-20T11:00:00Z',
    ...overrides,
  })
const active = () =>
  channel({ status: 'active', phone_masked: MASKED, consent_at: NOW, verified_at: NOW })

/** Error envuelto como `apps.core.exceptions` (`details.code` en lista). */
function wrapped(status: number, details: Record<string, unknown>) {
  return jsonResponse(
    { success: false, error: { message: 'Error en la solicitud', status_code: status, details } },
    status
  )
}

type Handler = (method: string, body: unknown) => Response

/**
 * `fetch` mockeado por URL y método: GET `channel/` responde con la cola `gets` (repite la última),
 * los POST con su handler.
 */
function mockApi(gets: Response[] | (() => Response), posts: Record<string, Handler> = {}) {
  const queue = Array.isArray(gets) ? [...gets] : null
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (method === 'GET' && url.endsWith('/tm-actions/channel/')) {
      if (!queue) return (gets as () => Response)()
      const next = queue.length > 1 ? queue.shift()! : queue[0]
      return next.clone()
    }
    for (const [suffix, handler] of Object.entries(posts)) {
      if (method === 'POST' && url.endsWith(suffix)) return handler(method, body)
    }
    throw new Error(`fetch no esperado: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const getCalls = (fn: ReturnType<typeof mockApi>) =>
  fn.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === 'GET').length

function setUser(overrides: Partial<AuthUser> = {}) {
  useAuthStore().user = {
    uuid: 'u1',
    email: 'tm@giras.pro',
    first_name: 'Tour',
    last_name: 'Manager',
    full_name: 'Tour Manager',
    phone_number: CLEAR_PHONE,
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
    app_access: 'full',
    ...overrides,
  }
}

function mountCard() {
  return mount(TmWhatsappChannelCard, { global: { plugins: [i18n] }, attachTo: document.body })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  setUser()
  i18n.global.locale.value = 'es'
  Settings.defaultZone = 'Europe/Madrid'
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Settings.defaultZone = 'system'
  document.body.innerHTML = ''
})

describe('TmWhatsappChannelCard › estados', () => {
  it('esqueleto y después el formulario (none) con el teléfono del perfil', async () => {
    const fn = mockApi([jsonResponse(channel())])
    const w = mountCard()
    expect(w.find('[data-test="tm-channel-loading"]').exists()).toBe(true)
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toMatch(/\/tm-actions\/channel\/$/)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect(w.text()).toContain('Mensajes de acción por WhatsApp')
    expect(w.text()).toContain('Cada mensaje gasta 1 WhatsApp del cupo de la gira.')
    expect(w.text()).not.toMatch(/USD|\$|€/)
    expect(
      (w.get('[data-test="tm-channel-phone-input"]').element as HTMLInputElement).value
    ).toBe(CLEAR_PHONE)
    w.unmount()
  })

  it('revoked también enseña el formulario', async () => {
    mockApi([jsonResponse(channel({ status: 'revoked', revoked_reason: 'user' }))])
    const w = mountCard()
    await flushPromises()
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect(w.text()).toContain('Enviar mensaje de activación')
    w.unmount()
  })

  it('revoked por delivery_failed: aviso sobre el formulario (ES y EN); otro motivo, sin aviso', async () => {
    mockApi([jsonResponse(channel({ status: 'revoked', revoked_reason: 'delivery_failed' }))])
    const w = mountCard()
    await flushPromises()
    expect(w.get('[data-test="tm-channel-delivery-failed"]').text()).toBe(
      'No hemos podido enviar el WhatsApp. Revisa el número e inténtalo de nuevo.'
    )
    w.unmount()

    i18n.global.locale.value = 'en'
    const en = mountCard()
    await flushPromises()
    expect(en.get('[data-test="tm-channel-delivery-failed"]').text()).toBe(
      "We couldn't send the WhatsApp. Check the number and try again."
    )
    en.unmount()

    i18n.global.locale.value = 'es'
    vi.unstubAllGlobals()
    mockApi([jsonResponse(channel({ status: 'revoked', revoked_reason: 'user' }))])
    const other = mountCard()
    await flushPromises()
    expect(other.find('[data-test="tm-channel-delivery-failed"]').exists()).toBe(false)
    other.unmount()
  })

  it('pending: texto con el número enmascarado, Reenviar y Cambiar número; nunca el número en claro', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    mockApi([jsonResponse(pending())])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    const box = w.get('[data-test="tm-channel-pending"]')
    expect(box.text()).toContain(
      `Te hemos enviado un WhatsApp al ${MASKED}. Pulsa «Activar» en el mensaje.`
    )
    expect(box.text()).toContain('Pendiente de activar')
    expect(w.find('[data-test="tm-channel-resend"]').exists()).toBe(true)
    expect(w.find('[data-test="tm-channel-change"]').exists()).toBe(true)
    expect(w.html()).not.toContain(CLEAR_PHONE)
    w.unmount()
  })

  it('active: badge «Activo», número enmascarado y nunca el número en claro (ES y EN)', async () => {
    mockApi([jsonResponse(active())])
    const w = mountCard()
    await flushPromises()
    const box = w.get('[data-test="tm-channel-active"]')
    expect(box.find('[data-status="sent"]').text()).toBe('Activo')
    expect(w.get('[data-test="tm-channel-phone"]').text()).toBe(MASKED)
    expect(w.html()).not.toContain(CLEAR_PHONE)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(false)
    w.unmount()

    i18n.global.locale.value = 'en'
    const en = mountCard()
    await flushPromises()
    expect(en.text()).toContain('Active')
    expect(en.text()).toContain('Turn off')
    en.unmount()
  })

  it('error al cargar con reintento', async () => {
    let fail = true
    mockApi(() => (fail ? jsonResponse({ detail: 'boom' }, 500) : jsonResponse(active())))
    const w = mountCard()
    await flushPromises()
    expect(w.get('[data-test="tm-channel-error"]').text()).toContain(
      'No se ha podido cargar el estado de tu WhatsApp.'
    )
    fail = false
    await w.get('[data-test="tm-channel-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="tm-channel-active"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('TmWhatsappChannelCard › activar', () => {
  it('la casilla es obligatoria: sin marcarla no se llama a la API', async () => {
    const activate = vi.fn(() => jsonResponse(pending(), 202))
    const fn = mockApi([jsonResponse(channel())], { '/channel/activate/': activate })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await flushPromises()
    expect(activate).not.toHaveBeenCalled()
    expect(w.get('[data-test="tm-channel-form-error"]').text()).toBe('Marca la casilla para continuar')
    expect(fn).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('teléfono no válido: mensaje propio sin llamar a la API', async () => {
    const activate = vi.fn(() => jsonResponse(pending(), 202))
    mockApi([jsonResponse(channel())], { '/channel/activate/': activate })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-phone-input"]').setValue('abc')
    await w.get('[data-test="tm-channel-consent"]').setValue(true)
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await flushPromises()
    expect(activate).not.toHaveBeenCalled()
    expect(w.get('[data-test="tm-channel-phone-error"]').text()).toContain('prefijo de país')
    w.unmount()
  })

  it('envía {phone sin espacios, consent: true} y pasa a pending', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    let sent: unknown
    mockApi([jsonResponse(channel())], {
      '/channel/activate/': (_m, body) => {
        sent = body
        return jsonResponse(pending(), 202)
      },
    })
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    await w.get('[data-test="tm-channel-phone-input"]').setValue('+34 600 999 888')
    await w.get('[data-test="tm-channel-consent"]').setValue(true)
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)
    expect(sent).toEqual({ phone: '+34600999888', consent: true })
    expect(w.find('[data-test="tm-channel-pending"]').exists()).toBe(true)
    expect(w.html()).not.toContain('+34600999888')
    w.unmount()
  })

  it.each([
    [wrapped(409, { code: ['phone_in_use'] }), 'Este número ya está activado en otra cuenta', 'phone_in_use'],
    [
      wrapped(429, { code: ['activation_limit'] }),
      'Has pedido demasiados mensajes de activación hoy. Vuelve a intentarlo mañana.',
      'activation_limit',
    ],
    [
      wrapped(503, { code: ['whatsapp_unavailable'] }),
      'Los mensajes de WhatsApp no están disponibles ahora mismo',
      'whatsapp_unavailable',
    ],
    [
      wrapped(403, { code: ['tm_only'] }),
      'Solo los tour managers pueden activar estos mensajes',
      'tm_only',
    ],
    [wrapped(400, { consent: ['consent_required'] }), 'Marca la casilla para continuar', 'consent_required'],
    // Throttle de DRF sin código propio: el genérico de demasiadas solicitudes.
    [
      jsonResponse({ detail: 'Request was throttled.' }, 429),
      'Has hecho demasiadas solicitudes. Inténtalo de nuevo en unos minutos.',
      'throttled',
    ],
    // Código plano (sin envolver) también se reconoce.
    [jsonResponse({ code: 'phone_in_use' }, 409), 'Este número ya está activado en otra cuenta', 'phone_in_use'],
    // 400 sin código conocido: texto propio, nunca el inglés de DRF.
    [
      wrapped(400, { non_field_errors: ['Something odd.'] }),
      'No se ha podido enviar el mensaje de activación. Inténtalo de nuevo.',
      'Something odd',
    ],
  ])('error mapeado sin código crudo (%#)', async (response, text, raw) => {
    mockApi([jsonResponse(channel())], { '/channel/activate/': () => response })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-consent"]').setValue(true)
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await flushPromises()
    const err = w.get('[data-test="tm-channel-form-error"]').text()
    expect(err).toBe(text)
    expect(w.text()).not.toContain(raw)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    w.unmount()
  })

  it('400 con details.phone: pinta el error de teléfono en español', async () => {
    mockApi([jsonResponse(channel())], {
      '/channel/activate/': () => wrapped(400, { phone: ['Enter a valid phone number.'] }),
    })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-consent"]').setValue(true)
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="tm-channel-phone-error"]').text()).toContain('prefijo de país')
    expect(w.text()).not.toContain('Enter a valid')
    w.unmount()
  })
})

describe('TmWhatsappChannelCard › sondeo', () => {
  it('sondea cada 5 s y para al pasar a active', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const fn = mockApi([
      jsonResponse(pending()),
      jsonResponse(pending()),
      jsonResponse(active()),
    ])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    expect(getCalls(fn)).toBe(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(getCalls(fn)).toBe(2)
    expect(w.find('[data-test="tm-channel-pending"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(getCalls(fn)).toBe(3)
    expect(w.find('[data-test="tm-channel-active"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(30000)
    expect(getCalls(fn)).toBe(3)
    w.unmount()
  })

  it('para al desmontar', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const fn = mockApi([jsonResponse(pending())])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(5000)
    expect(getCalls(fn)).toBe(2)
    w.unmount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(getCalls(fn)).toBe(2)
  })

  it('para en activation_expires_at (antes de los 10 min) y avisa de que ha caducado', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const fn = mockApi([jsonResponse(pending({ activation_expires_at: '2026-12-20T10:00:12Z' }))])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(15000)
    expect(getCalls(fn)).toBe(4)
    expect(w.find('[data-test="tm-channel-expired"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(60000)
    expect(getCalls(fn)).toBe(4)
    w.unmount()
  })

  it('como mucho 10 min aunque la activación caduque más tarde', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const fn = mockApi([jsonResponse(pending({ activation_expires_at: '2026-12-20T12:00:00Z' }))])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000 + 5000)
    const calls = getCalls(fn)
    expect(calls).toBe(121)
    expect(w.find('[data-test="tm-channel-expired"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(60000)
    expect(getCalls(fn)).toBe(calls)
    w.unmount()
  })

  it('Reenviar repite el número enviado en la sesión con consentimiento', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const sent: unknown[] = []
    mockApi([jsonResponse(channel())], {
      '/channel/activate/': (_m, body) => {
        sent.push(body)
        return jsonResponse(pending(), 202)
      },
    })
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    await w.get('[data-test="tm-channel-phone-input"]').setValue('+34 611 222 333')
    await w.get('[data-test="tm-channel-consent"]').setValue(true)
    await w.get('[data-test="tm-channel-form"]').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)
    await w.get('[data-test="tm-channel-resend"]').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(sent).toEqual([
      { phone: '+34611222333', consent: true },
      { phone: '+34611222333', consent: true },
    ])
    expect(w.find('[data-test="tm-channel-resent"]').exists()).toBe(true)
    w.unmount()
  })

  it('Reenviar tras recargar (sin número de la sesión) abre «Cambiar número» sin POST con el teléfono del perfil', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    const activate = vi.fn(() => jsonResponse(pending(), 202))
    mockApi([jsonResponse(pending())], { '/channel/activate/': activate })
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    await w.get('[data-test="tm-channel-resend"]').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(activate).not.toHaveBeenCalled()
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect(w.find('[data-test="tm-channel-phone-input"]').isVisible()).toBe(true)
    expect((w.get('[data-test="tm-channel-consent"]').element as HTMLInputElement).checked).toBe(
      false
    )
    w.unmount()
  })

  it('revocado por delivery_failed detectado por el sondeo: aviso sobre el formulario', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    mockApi([
      jsonResponse(pending()),
      jsonResponse(channel({ status: 'revoked', revoked_reason: 'delivery_failed' })),
    ])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    expect(w.find('[data-test="tm-channel-delivery-failed"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect(w.get('[data-test="tm-channel-delivery-failed"]').text()).toBe(
      'No hemos podido enviar el WhatsApp. Revisa el número e inténtalo de nuevo.'
    )
    w.unmount()
  })

  it('Cambiar número abre el formulario con la casilla sin marcar y Cancelar vuelve', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    mockApi([jsonResponse(pending())])
    const w = mountCard()
    await vi.advanceTimersByTimeAsync(0)
    await w.get('[data-test="tm-channel-change"]').trigger('click')
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect((w.get('[data-test="tm-channel-consent"]').element as HTMLInputElement).checked).toBe(
      false
    )
    await w.get('[data-test="tm-channel-cancel-change"]').trigger('click')
    expect(w.find('[data-test="tm-channel-pending"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('TmWhatsappChannelCard › desactivar', () => {
  it('confirma en el modal, llama a deactivate/ y vuelve al formulario', async () => {
    const deactivate = vi.fn(() => jsonResponse(channel({ status: 'revoked', revoked_reason: 'user' })))
    mockApi([jsonResponse(active())], { '/channel/deactivate/': deactivate })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-deactivate"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="tm-channel-confirm-body"]').text()).toContain(
      'Las giras en aprobación por WhatsApp te escribirán por email.'
    )
    expect(document.activeElement?.getAttribute('data-test')).toBe('tm-channel-confirm-cancel')
    await w.get('[data-test="tm-channel-confirm"]').trigger('click')
    await flushPromises()
    expect(deactivate).toHaveBeenCalledTimes(1)
    expect(w.find('[data-test="tm-channel-confirm-body"]').exists()).toBe(false)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    w.unmount()
  })

  it('Escape cierra el modal sin desactivar y devuelve el foco al botón', async () => {
    const deactivate = vi.fn(() => jsonResponse(channel({ status: 'revoked' })))
    mockApi([jsonResponse(active())], { '/channel/deactivate/': deactivate })
    const w = mountCard()
    await flushPromises()
    const trigger = w.get('[data-test="tm-channel-deactivate"]')
    ;(trigger.element as HTMLElement).focus()
    await trigger.trigger('click')
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(w.find('[data-test="tm-channel-confirm-body"]').exists()).toBe(false)
    expect(deactivate).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger.element)
    w.unmount()
  })

  it('409 channel_not_active recarga el estado real', async () => {
    const fn = mockApi([jsonResponse(active()), jsonResponse(channel({ status: 'revoked' }))], {
      '/channel/deactivate/': () => wrapped(409, { code: ['channel_not_active'] }),
    })
    const w = mountCard()
    await flushPromises()
    await w.get('[data-test="tm-channel-deactivate"]').trigger('click')
    await w.get('[data-test="tm-channel-confirm"]').trigger('click')
    await flushPromises()
    expect(getCalls(fn)).toBe(2)
    expect(w.find('[data-test="tm-channel-form"]').exists()).toBe(true)
    expect(w.text()).not.toContain('channel_not_active')
    w.unmount()
  })
})
