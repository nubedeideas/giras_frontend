import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import {
  markNeedRefresh,
  resetPwaUpdateForTests,
  setPwaRegistration,
} from '@/composables/usePwaUpdate'
import { resetPushSubscriptionForTests } from '@/composables/usePushSubscription'
import { PUSH_USER_KEY } from '@/pwa/session'
import {
  IPHONE_UA,
  fakeSubscription,
  stubPushApi,
  stubPushEnv,
  unstubPushEnv,
  vapidDisabled,
  vapidEnabled,
} from '@/test/push'
import { jsonResponse } from '@/test/http'
import PwaUpdateBanner from './PwaUpdateBanner.vue'
import DeviceAppCard from './DeviceAppCard.vue'

const FIREFOX_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'

function stubPlatform({ ua = FIREFOX_UA, standalone = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }))
  )
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  useAuthStore().isLoggedIn = true
  useAuthStore().user = { uuid: 'U1', email: 'tm@x.es' } as never
  resetPushSubscriptionForTests()
  // Por defecto, push apagado en el servidor (como en producción sin claves VAPID).
  stubPushApi({ 'vapid-public-key/': vapidDisabled })
  resetPwaUpdateForTests()
  window.__gsInstallPrompt = null
  window.__gsInstalled = false
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  unstubPushEnv()
  window.__gsInstallPrompt = null
})

describe('PwaUpdateBanner', () => {
  it('solo se ve con una versión nueva esperando y «Actualizar» manda SKIP_WAITING', async () => {
    const w = mount(PwaUpdateBanner, { global: { plugins: [i18n] } })
    expect(w.find('[data-test="pwa-update-banner"]').exists()).toBe(false)
    const postMessage = vi.fn()
    setPwaRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration)
    markNeedRefresh()
    await w.vm.$nextTick()
    const banner = w.find('[data-test="pwa-update-banner"]')
    expect(banner.text()).toContain('Hay una versión nueva de Giras.')
    expect(banner.classes()).toContain('sidebar-dark')
    const original = window.location
    const reload = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
    try {
      await w.find('[data-test="pwa-update-action"]').trigger('click')
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
      // Sin navigator.serviceWorker en jsdom no hay controllerchange que esperar: recarga ya.
      await new Promise((r) => setTimeout(r))
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})

describe('DeviceAppCard', () => {
  const mountCard = () =>
    mount(DeviceAppCard, { attachTo: document.body, global: { plugins: [i18n] } })

  it('standalone: «Ya usas Giras como app»', async () => {
    stubPlatform({ standalone: true })
    const w = mountCard()
    await w.vm.$nextTick()
    expect(w.find('[data-test="device-app-installed"]').text()).toBe('Ya usas Giras como app.')
    w.unmount()
  })

  it('con el evento capturado: «Instalar Giras» lanza el diálogo nativo', async () => {
    stubPlatform()
    const prompt = vi.fn().mockResolvedValue(undefined)
    window.__gsInstallPrompt = {
      prompt,
      userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
    } as unknown as BeforeInstallPromptEvent
    const w = mountCard()
    await w.vm.$nextTick()
    await w.find('[data-test="device-app-install"]').trigger('click')
    expect(prompt).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('iPhone en Safari: abre la hoja con los pasos', async () => {
    stubPlatform({ ua: IPHONE_UA })
    const w = mountCard()
    await w.vm.$nextTick()
    await w.find('[data-test="device-app-ios-how"]').trigger('click')
    expect(document.querySelector('[data-test="ios-install-sheet"]')).not.toBeNull()
    w.unmount()
  })

  it('sin ningún caso (Firefox de escritorio) no se pinta', async () => {
    stubPlatform()
    const w = mountCard()
    await w.vm.$nextTick()
    expect(w.find('[data-test="device-app-card"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('DeviceAppCard › Avisos en este dispositivo (G4)', () => {
  const mountCard = async () => {
    const w = mount(DeviceAppCard, { attachTo: document.body, global: { plugins: [i18n] } })
    await flushPromises()
    return w
  }
  const block = (w: ReturnType<typeof mount>) => w.find('[data-test="device-push-block"]')

  it('push apagado en el servidor (enabled:false): el bloque no se pinta', async () => {
    stubPushEnv({ permission: 'granted', existing: fakeSubscription() })
    stubPushApi({ 'vapid-public-key/': vapidDisabled })
    const w = await mountCard()
    expect(block(w).exists()).toBe(false)
    // Chrome de escritorio sin evento de instalación: tampoco hay bloque de app → nada.
    expect(w.find('[data-test="device-app-card"]').exists()).toBe(false)
    w.unmount()
  })

  it('sin soporte de push: el bloque no se pinta', async () => {
    stubPushEnv({ noPushApi: true })
    const w = await mountCard()
    expect(block(w).exists()).toBe(false)
    w.unmount()
  })

  it('iPhone sin instalar: texto y botón a la hoja de instalación', async () => {
    stubPushEnv({ ua: IPHONE_UA, noPushApi: true })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const w = await mountCard()
    expect(block(w).attributes('data-status')).toBe('needs-install')
    expect(w.find('[data-test="device-push-needs-install"]').text()).toBe(
      'En iPhone, los avisos funcionan con Giras instalada en la pantalla de inicio.'
    )
    await w.find('[data-test="device-push-ios-how"]').trigger('click')
    expect(document.querySelector('[data-test="ios-install-sheet"]')).not.toBeNull()
    w.unmount()
  })

  it('bloqueados: explica cómo desbloquearlos, sin botón de activar', async () => {
    stubPushEnv({ permission: 'denied' })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const w = await mountCard()
    expect(w.find('[data-test="device-push-denied"]').text()).toContain(
      'Has bloqueado las notificaciones.'
    )
    expect(w.find('[data-test="device-push-enable"]').exists()).toBe(false)
    w.unmount()
  })

  it('apagados: «Activar avisos» pide permiso desde el clic y pasa a «Activados»', async () => {
    const env = stubPushEnv()
    stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'subscribe/': () => jsonResponse({ uuid: 'S1', created_at: '2026-12-21T10:00:00Z' }, 201),
    })
    const w = await mountCard()
    expect(env.notification.requestPermission).not.toHaveBeenCalled()
    const enable = w.find('[data-test="device-push-enable"]')
    expect(enable.text()).toBe('Activar avisos')
    await enable.trigger('click')
    await flushPromises()
    expect(env.notification.requestPermission).toHaveBeenCalledTimes(1)
    expect(block(w).attributes('data-status')).toBe('on')
    expect(w.find('[data-test="device-push-on"]').text()).toBe('Activados')
    expect(w.find('[data-test="device-push-on"]').attributes('data-status')).toBe('sent')
    w.unmount()
  })

  it('activados: prueba con confirmación, error traducido y desactivar', async () => {
    const sub = fakeSubscription()
    stubPushEnv({ permission: 'granted', existing: sub })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    let testReply = () => jsonResponse({ subscriptions: 1 }, 202)
    stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'test/': () => testReply(),
      'unsubscribe/': () => new Response(null, { status: 204 }),
    })
    const w = await mountCard()
    await w.find('[data-test="device-push-test"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="device-push-notice"]').text()).toBe(
      'Te hemos enviado un aviso de prueba.'
    )

    testReply = () => jsonResponse({ detail: 'Internal' }, 500)
    await w.find('[data-test="device-push-test"]').trigger('click')
    await flushPromises()
    const error = w.find('[data-test="device-push-error"]').text()
    expect(error).toBe('No se ha podido enviar el aviso de prueba. Inténtalo de nuevo.')

    await w.find('[data-test="device-push-disable"]').trigger('click')
    await flushPromises()
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    expect(block(w).attributes('data-status')).toBe('off')
    w.unmount()
  })

  it('falla vapid-public-key: error visible y «Reintentar» vuelve a mirar', async () => {
    stubPushEnv()
    let vapidReply = () => jsonResponse({ detail: 'Internal' }, 500)
    const fetchMock = stubPushApi({ 'vapid-public-key/': () => vapidReply() })
    const w = await mountCard()
    expect(block(w).attributes('data-status')).toBe('error')
    expect(w.find('[data-test="device-push-status-error"]').text()).toBe(
      'No se ha podido comprobar el estado de los avisos. Inténtalo de nuevo.'
    )
    const retry = w.find('[data-test="device-push-retry"]')
    expect(retry.text()).toBe('Reintentar')

    vapidReply = vapidEnabled
    const calls = fetchMock.mock.calls.length
    await retry.trigger('click')
    await flushPromises()
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls)
    expect(block(w).attributes('data-status')).toBe('off')
    expect(w.find('[data-test="device-push-status-error"]').exists()).toBe(false)
    w.unmount()
  })

  it('error en inglés', async () => {
    i18n.global.locale.value = 'en'
    stubPushEnv()
    stubPushApi({ 'vapid-public-key/': () => jsonResponse({ detail: 'Internal' }, 500) })
    const w = await mountCard()
    expect(w.find('[data-test="device-push-status-error"]').text()).toBe(
      "Couldn't check your alerts status. Try again."
    )
    expect(w.find('[data-test="device-push-retry"]').text()).toBe('Try again')
    w.unmount()
  })

  it('en inglés', async () => {
    i18n.global.locale.value = 'en'
    stubPushEnv()
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const w = await mountCard()
    expect(w.find('[data-test="device-push-enable"]').text()).toBe('Turn on alerts')
    w.unmount()
  })
})
