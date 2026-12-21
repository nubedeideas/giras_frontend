import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  UPDATE_INTERVAL_MS,
  UPDATE_ON_VISIBLE_MIN_MS,
  createChunkReloadNavigator,
  isSafeAppPath,
  watchForUpdates,
} from './register'
import { resetPwaUpdateForTests, setPwaRegistration } from '@/composables/usePwaUpdate'

const original = window.location

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T10:00:00Z'))
  resetPwaUpdateForTests()
})

afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(window, 'location', { configurable: true, value: original })
  // @ts-expect-error limpieza del stub
  delete navigator.serviceWorker
})

function setVisibility(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('isSafeAppPath', () => {
  it('solo rutas internas', () => {
    expect(isSafeAppPath('/home?inbox=x')).toBe(true)
    expect(isSafeAppPath('//evil.com')).toBe(false)
    expect(isSafeAppPath('/\\evil.com')).toBe(false)
    expect(isSafeAppPath('https://evil.com')).toBe(false)
    expect(isSafeAppPath(undefined)).toBe(false)
  })
})

describe('watchForUpdates', () => {
  it('al volver a primer plano busca versión como mucho cada 10 min', () => {
    const update = vi.fn().mockResolvedValue(undefined)
    const stop = watchForUpdates({ update } as unknown as ServiceWorkerRegistration)
    setVisibility('visible')
    expect(update).not.toHaveBeenCalled()
    vi.advanceTimersByTime(UPDATE_ON_VISIBLE_MIN_MS)
    setVisibility('visible')
    expect(update).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    expect(update).toHaveBeenCalledTimes(1)
    stop()
  })

  it('cada 60 min con la app visible, y no con la app oculta', () => {
    const update = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const stop = watchForUpdates({ update } as unknown as ServiceWorkerRegistration)
    vi.advanceTimersByTime(UPDATE_INTERVAL_MS)
    expect(update).not.toHaveBeenCalled()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    vi.advanceTimersByTime(UPDATE_INTERVAL_MS)
    expect(update).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('navegador de chunkReload con SW', () => {
  it('busca versión, activa el SW en espera y luego navega', async () => {
    const container = new EventTarget()
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
    const assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    const postMessage = vi.fn(() => container.dispatchEvent(new Event('controllerchange')))
    const registration = {
      update: vi.fn().mockResolvedValue(undefined),
      waiting: { postMessage },
    } as unknown as ServiceWorkerRegistration
    setPwaRegistration(registration)

    await createChunkReloadNavigator(registration)('/events')
    expect(registration.update).toHaveBeenCalled()
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(assign).toHaveBeenCalledWith('/events')
  })

  it('sin red al buscar versión navega igual', async () => {
    const assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    const registration = {
      update: vi.fn().mockRejectedValue(new TypeError('offline')),
      waiting: null,
    } as unknown as ServiceWorkerRegistration
    await createChunkReloadNavigator(registration)('/home')
    expect(assign).toHaveBeenCalledWith('/home')
  })
})
