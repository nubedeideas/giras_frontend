import { vi } from 'vitest'
import { jsonResponse } from '@/test/http'

// Entorno de Web Push simulado para los specs de G4 (spec 2026-12-21-pwa-spec §6): jsdom no trae
// `Notification`, `PushManager` ni `navigator.serviceWorker`.

export const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15'
export const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
/** Clave VAPID pública de ejemplo (65 bytes en base64url). */
export const VAPID_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'

export interface FakeSubscription {
  endpoint: string
  toJSON: () => PushSubscriptionJSON
  unsubscribe: ReturnType<typeof vi.fn>
}

export function fakeSubscription(endpoint = 'https://push.example.com/send/abc'): FakeSubscription {
  return {
    endpoint,
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'BP256', auth: 'AUTH' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  }
}

export interface PushEnvOptions {
  ua?: string
  standalone?: boolean
  permission?: NotificationPermission
  /** Lo que devuelve `requestPermission()`. */
  grant?: NotificationPermission
  /** Suscripción que ya tiene el navegador. */
  existing?: FakeSubscription | null
  /** Sin `PushManager` ni `Notification` (Safari de iPhone sin instalar, Firefox antiguo...). */
  noPushApi?: boolean
}

export function stubPushEnv(opts: PushEnvOptions = {}) {
  const ua = opts.ua ?? CHROME_UA
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: !!opts.standalone && q === '(display-mode: standalone)' }))
  )

  let current: FakeSubscription | null = opts.existing ?? null
  const created = fakeSubscription('https://push.example.com/send/new')
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => {
      current = created
      return created
    }),
  }
  const registration = { active: {}, pushManager }
  const serviceWorker = {
    ready: Promise.resolve(registration),
    getRegistration: vi.fn(async () => registration),
  }

  const notification = {
    permission: opts.permission ?? 'default',
    requestPermission: vi.fn(async () => {
      notification.permission = opts.grant ?? 'granted'
      return notification.permission
    }),
  }
  if (!opts.noPushApi) {
    vi.stubGlobal('Notification', notification)
    vi.stubGlobal('PushManager', class {})
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker })
  }
  return { pushManager, registration, serviceWorker, notification, created }
}

/** Deshace lo que `vi.unstubAllGlobals` no toca. */
export function unstubPushEnv() {
  // `delete` sobre la propiedad propia: vuelve a no existir en jsdom.
  delete (navigator as unknown as Record<string, unknown>).serviceWorker
  vi.restoreAllMocks()
}

type Route = (init: RequestInit) => Response
/**
 * `fetch` por URL (las llamadas pueden ir en paralelo). La clave es el sufijo de la ruta
 * (`vapid-public-key/`, `subscribe/`...). Una URL sin ruta lanza.
 */
export function stubPushApi(routes: Record<string, Route | Response>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => url.endsWith(k))
    if (!key) throw new Error(`fetch inesperado: ${url}`)
    const r = routes[key]
    return typeof r === 'function' ? r(init ?? {}) : r.clone()
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

export const vapidEnabled = () => jsonResponse({ enabled: true, public_key: VAPID_KEY })
export const vapidDisabled = () => jsonResponse({ enabled: false, public_key: null })
