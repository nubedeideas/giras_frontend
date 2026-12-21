// Limpieza del dispositivo al cerrar sesión (spec 2026-12-21-pwa-spec §4.3, puntos 4 y 5).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, mockFetch } from '@/test/http'
import { beforeLogout, isKeptCache, onSessionCleared, PUSH_USER_KEY } from './session'

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

function stubDevice(opts: { subscribed?: boolean; unsubscribeFails?: boolean } = {}) {
  const unsubscribe = vi.fn(async () => {
    if (opts.unsubscribeFails) throw new Error('nope')
    return true
  })
  const subscription = opts.subscribed === false ? null : { endpoint: ENDPOINT, unsubscribe }
  const getRegistration = vi.fn(async () => ({
    pushManager: { getSubscription: vi.fn(async () => subscription) },
  }))
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { getRegistration },
    configurable: true,
  })
  const clearAppBadge = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clearAppBadge', { value: clearAppBadge, configurable: true })
  const names = [
    'workbox-precache-v2-http://localhost:3000/',
    'giras-assets',
    'giras-fonts',
    'giras-fonts-css',
    'giras-api-data',
    'otra',
  ]
  const cachesMock = {
    keys: vi.fn(async () => names),
    delete: vi.fn(async (_name: string) => true),
  }
  vi.stubGlobal('caches', cachesMock)
  return { unsubscribe, clearAppBadge, caches: cachesMock }
}

beforeEach(() => {
  // apiClient usa la store de sesión (fetchWithAuth): en la app la pinia ya está activa.
  setActivePinia(createPinia())
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'a')
  localStorage.setItem(PUSH_USER_KEY, 'u1')
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
  delete (navigator as { clearAppBadge?: unknown }).clearAppBadge
})

describe('isKeptCache', () => {
  it('conserva precache, assets y fuentes; el resto no', () => {
    expect(isKeptCache('workbox-precache-v2-https://giras.pro/')).toBe(true)
    expect(isKeptCache('giras-assets')).toBe(true)
    expect(isKeptCache('giras-fonts')).toBe(true)
    expect(isKeptCache('giras-fonts-css')).toBe(true)
    expect(isKeptCache('giras-api-data')).toBe(false)
  })
})

describe('beforeLogout', () => {
  it('da de baja el push en la API y en el navegador, borra cachés y limpia el badge', async () => {
    const device = stubDevice()
    const fetchMock = mockFetch(new Response(null, { status: 204 }))
    await beforeLogout()
    const { url, init } = callAt(fetchMock, 0)
    expect(url).toMatch(/\/notifications\/push\/unsubscribe\/$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ endpoint: ENDPOINT })
    expect(device.unsubscribe).toHaveBeenCalledTimes(1)
    expect(device.caches.delete.mock.calls.map((c) => c[0]).sort()).toEqual([
      'giras-api-data',
      'otra',
    ])
    expect(device.clearAppBadge).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
  })

  it('si la API falla, se da de baja igual en el navegador y no lanza', async () => {
    const device = stubDevice()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    await expect(beforeLogout()).resolves.toBeUndefined()
    expect(device.unsubscribe).toHaveBeenCalledTimes(1)
    expect(device.clearAppBadge).toHaveBeenCalledTimes(1)
  })

  it('sin suscripción no llama a la API', async () => {
    stubDevice({ subscribed: false })
    const fetchMock = mockFetch()
    await beforeLogout()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sin service worker, Cache Storage ni Badging API no falla', async () => {
    const fetchMock = mockFetch()
    await expect(beforeLogout()).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
  })
})

describe('onSessionCleared', () => {
  it('baja local del push y badge, sin llamar a la API', async () => {
    const device = stubDevice({ unsubscribeFails: true })
    const fetchMock = mockFetch()
    await expect(onSessionCleared()).resolves.toBeUndefined()
    expect(device.unsubscribe).toHaveBeenCalledTimes(1)
    expect(device.clearAppBadge).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(localStorage.getItem(PUSH_USER_KEY)).toBeNull()
  })
})
