import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import {
  IPHONE_UA,
  VAPID_KEY,
  fakeSubscription,
  stubPushApi,
  stubPushEnv,
  unstubPushEnv,
  vapidDisabled,
  vapidEnabled,
} from '@/test/push'
import { useAuthStore } from '@/stores/auth'
import { resetPwaUpdateForTests } from '@/composables/usePwaUpdate'
import { PUSH_USER_KEY } from '@/pwa/session'
import {
  resetPushSubscriptionForTests,
  syncPushSubscription,
  urlBase64ToUint8Array,
  usePushSubscription,
} from './usePushSubscription'

const calls = (fn: ReturnType<typeof stubPushApi>, suffix: string) =>
  fn.mock.calls.filter(([u]) => String(u).endsWith(suffix))

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  useAuthStore().user = { uuid: 'U1', email: 'tm@x.es' } as never
  resetPushSubscriptionForTests()
  resetPwaUpdateForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
  unstubPushEnv()
})

describe('urlBase64ToUint8Array', () => {
  it('decodifica la clave VAPID pública (65 bytes, punto sin comprimir)', () => {
    const bytes = urlBase64ToUint8Array(VAPID_KEY)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(4)
  })
})

describe('usePushSubscription: estado', () => {
  it('enabled:false → disabled-server, también en iPhone sin instalar', async () => {
    stubPushEnv({ ua: IPHONE_UA, noPushApi: true })
    stubPushApi({ 'vapid-public-key/': vapidDisabled })
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('disabled-server')
  })

  it('iPhone sin standalone → needs-install', async () => {
    stubPushEnv({ ua: IPHONE_UA, noPushApi: true })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('needs-install')
  })

  it('sin API de push (y no es iPhone) → unsupported sin llamar a la API', async () => {
    stubPushEnv({ noPushApi: true })
    const fn = stubPushApi({})
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('unsupported')
    expect(fn).not.toHaveBeenCalled()
  })

  it('permiso denegado → denied', async () => {
    stubPushEnv({ permission: 'denied' })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('denied')
  })

  it('suscrito por este usuario → on; por otro → off', async () => {
    stubPushEnv({ permission: 'granted', existing: fakeSubscription() })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('on')

    localStorage.setItem(PUSH_USER_KEY, 'OTRO')
    await push.refresh()
    expect(push.status.value).toBe('off')
  })

  it('fallo al consultar la clave → error (el bloque no se pinta)', async () => {
    stubPushEnv()
    stubPushApi({ 'vapid-public-key/': () => jsonResponse({ detail: 'boom' }, 500) })
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('error')
  })
})

describe('usePushSubscription: enable', () => {
  it('pide permiso, se suscribe con la clave VAPID, hace POST y guarda gs_push_user', async () => {
    const env = stubPushEnv()
    const fn = stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'subscribe/': () => jsonResponse({ uuid: 'S1', created_at: '2026-12-21T10:00:00Z' }, 201),
    })
    const push = usePushSubscription()
    await push.refresh()
    expect(push.status.value).toBe('off')

    await push.enable()
    expect(env.notification.requestPermission).toHaveBeenCalledTimes(1)
    expect(env.pushManager.subscribe).toHaveBeenCalledTimes(1)
    const opts = env.pushManager.subscribe.mock.calls[0] as unknown as [PushSubscriptionOptionsInit]
    expect(opts[0].userVisibleOnly).toBe(true)
    expect(opts[0].applicationServerKey).toEqual(urlBase64ToUint8Array(VAPID_KEY))

    const [post] = calls(fn, '/notifications/push/subscribe/')
    expect(post[1]?.method).toBe('POST')
    expect(JSON.parse(String(post[1]?.body))).toEqual({
      endpoint: 'https://push.example.com/send/new',
      keys: { p256dh: 'BP256', auth: 'AUTH' },
    })
    expect(localStorage.getItem(PUSH_USER_KEY)).toBe('U1')
    expect(push.status.value).toBe('on')
  })

  it('el TM deniega el permiso → denied, sin suscribirse ni POST', async () => {
    const env = stubPushEnv({ grant: 'denied' })
    const fn = stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const push = usePushSubscription()
    await push.refresh()
    await push.enable()
    expect(push.status.value).toBe('denied')
    expect(env.pushManager.subscribe).not.toHaveBeenCalled()
    expect(calls(fn, 'subscribe/')).toHaveLength(0)
  })

  it('cierra el diálogo sin elegir → sigue en off', async () => {
    stubPushEnv({ grant: 'default' })
    stubPushApi({ 'vapid-public-key/': vapidEnabled })
    const push = usePushSubscription()
    await push.refresh()
    await push.enable()
    expect(push.status.value).toBe('off')
    expect(push.errorKey.value).toBeNull()
  })

  it('la API falla → baja local, off y texto i18n (nunca el código crudo)', async () => {
    const env = stubPushEnv()
    stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'subscribe/': () =>
        jsonResponse(
          { success: false, error: { message: 'Bad', status_code: 400, details: { code: ['x'] } } },
          400
        ),
    })
    const push = usePushSubscription()
    await push.refresh()
    await push.enable()
    expect(env.created.unsubscribe).toHaveBeenCalledTimes(1)
    expect(push.status.value).toBe('off')
    expect(push.errorKey.value).toBe('pwa.push.errors.generic')
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
  })

  it('409 push_disabled → disabled-server', async () => {
    stubPushEnv()
    stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'subscribe/': () => jsonResponse({ error: 'push_disabled' }, 409),
    })
    const push = usePushSubscription()
    await push.refresh()
    await push.enable()
    expect(push.status.value).toBe('disabled-server')
  })
})

describe('usePushSubscription: disable y prueba', () => {
  it('disable: POST unsubscribe con el endpoint, baja en el navegador y borra gs_push_user', async () => {
    const sub = fakeSubscription()
    stubPushEnv({ permission: 'granted', existing: sub })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    const fn = stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'unsubscribe/': () => new Response(null, { status: 204 }),
    })
    const push = usePushSubscription()
    await push.refresh()
    await push.disable()
    const [post] = calls(fn, '/notifications/push/unsubscribe/')
    expect(JSON.parse(String(post[1]?.body))).toEqual({ endpoint: sub.endpoint })
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
    expect(push.status.value).toBe('off')
  })

  it('disable con la API caída: se da de baja igual en el navegador', async () => {
    const sub = fakeSubscription()
    stubPushEnv({ permission: 'granted', existing: sub })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    stubPushApi({
      'vapid-public-key/': vapidEnabled,
      'unsubscribe/': () => jsonResponse({ detail: 'x' }, 502),
    })
    const push = usePushSubscription()
    await push.refresh()
    await push.disable()
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    expect(push.status.value).toBe('off')
  })

  it('sendTest: 202 → testSent; 409 no_subscriptions → texto i18n y off; 429 → límite', async () => {
    stubPushEnv({ permission: 'granted', existing: fakeSubscription() })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    let reply = () => jsonResponse({ subscriptions: 1 }, 202)
    stubPushApi({ 'vapid-public-key/': vapidEnabled, 'test/': () => reply() })
    const push = usePushSubscription()
    await push.refresh()

    await push.sendTest()
    expect(push.noticeKey.value).toBe('pwa.push.testSent')

    reply = () => jsonResponse({ error: 'too_many' }, 429)
    await push.sendTest()
    expect(push.errorKey.value).toBe('common.tooManyRequests')
    expect(push.status.value).toBe('on')

    reply = () => jsonResponse({ error: 'no_subscriptions' }, 409)
    await push.sendTest()
    expect(push.noticeKey.value).toBeNull()
    expect(push.errorKey.value).toBe('pwa.push.errors.noSubscriptions')
    expect(push.status.value).toBe('off')
  })
})

describe('syncPushSubscription', () => {
  it('mismo usuario y permiso concedido → vuelve a hacer POST subscribe', async () => {
    stubPushEnv({ permission: 'granted', existing: fakeSubscription() })
    localStorage.setItem(PUSH_USER_KEY, 'U1')
    const fn = stubPushApi({
      'subscribe/': () => jsonResponse({ uuid: 'S1', created_at: '2026-12-21T10:00:00Z' }),
    })
    await syncPushSubscription('U1')
    expect(calls(fn, '/notifications/push/subscribe/')).toHaveLength(1)
  })

  it('gs_push_user de otro usuario → baja local, sin POST y estado off', async () => {
    const sub = fakeSubscription()
    stubPushEnv({ permission: 'granted', existing: sub })
    localStorage.setItem(PUSH_USER_KEY, 'OTRO')
    const fn = stubPushApi({})
    await syncPushSubscription('U1')
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    expect(fn).not.toHaveBeenCalled()
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
    expect(usePushSubscription().status.value).not.toBe('on')
  })

  it('sin permiso concedido no toca nada (y nunca lo pide)', async () => {
    const sub = fakeSubscription()
    const env = stubPushEnv({ permission: 'default', existing: sub })
    const fn = stubPushApi({})
    await syncPushSubscription('U1')
    expect(env.notification.requestPermission).not.toHaveBeenCalled()
    expect(sub.unsubscribe).not.toHaveBeenCalled()
    expect(fn).not.toHaveBeenCalled()
  })
})
