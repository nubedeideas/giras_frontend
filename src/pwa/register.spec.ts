import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHUNK_RELOAD_INSTALL_MAX_MS,
  CHUNK_RELOAD_SW_TIMEOUT_MS,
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

  // Fakes del ciclo real: tras `update()` el worker nuevo está en `installing`, no en `waiting`.
  function fakeWorker(state: ServiceWorkerState = 'installing') {
    const worker = Object.assign(new EventTarget(), {
      state,
      postMessage: vi.fn(),
    })
    return worker
  }

  function setup() {
    const container = new EventTarget()
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
    const assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    const registration = {
      update: vi.fn().mockResolvedValue(undefined),
      installing: null as ReturnType<typeof fakeWorker> | null,
      waiting: null as ReturnType<typeof fakeWorker> | null,
    }
    return { container, assign, registration }
  }

  function finishInstall(
    registration: ReturnType<typeof setup>['registration'],
    state: ServiceWorkerState
  ) {
    const worker = registration.installing!
    worker.state = state
    registration.installing = null
    if (state === 'installed') registration.waiting = worker
    worker.dispatchEvent(new Event('statechange'))
  }

  it('installing → installed: SKIP_WAITING y navega tras controllerchange', async () => {
    const { container, assign, registration } = setup()
    const worker = fakeWorker()
    worker.postMessage.mockImplementation(() =>
      setTimeout(() => container.dispatchEvent(new Event('controllerchange')), 200)
    )
    registration.update.mockImplementation(async () => {
      registration.installing = worker
    })
    const done = createChunkReloadNavigator(
      registration as unknown as ServiceWorkerRegistration
    )('/events')

    await vi.advanceTimersByTimeAsync(500)
    expect(worker.postMessage).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()

    finishInstall(registration, 'installed')
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(assign).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(200)
    await done
    expect(assign).toHaveBeenCalledWith('/events')
  })

  it('el worker se descarta (redundant): navega sin SKIP_WAITING', async () => {
    const { assign, registration } = setup()
    const worker = fakeWorker()
    registration.update.mockImplementation(async () => {
      registration.installing = worker
    })
    const done = createChunkReloadNavigator(
      registration as unknown as ServiceWorkerRegistration
    )('/home')
    await vi.advanceTimersByTimeAsync(100)
    finishInstall(registration, 'redundant')
    await done
    expect(worker.postMessage).not.toHaveBeenCalled()
    expect(assign).toHaveBeenCalledWith('/home')
  })

  it('la instalación no acaba: navega al tope de instalación como mucho', async () => {
    const { assign, registration } = setup()
    const worker = fakeWorker()
    registration.update.mockImplementation(async () => {
      registration.installing = worker
    })
    void createChunkReloadNavigator(registration as unknown as ServiceWorkerRegistration)('/home')
    await vi.advanceTimersByTimeAsync(CHUNK_RELOAD_INSTALL_MAX_MS - 1)
    expect(assign).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(assign).toHaveBeenCalledWith('/home')
    expect(worker.postMessage).not.toHaveBeenCalled()
  })

  it('red lenta: instalación de 8 s, SKIP_WAITING y navega tras controllerchange', async () => {
    const { container, assign, registration } = setup()
    const worker = fakeWorker()
    worker.postMessage.mockImplementation(() =>
      setTimeout(() => container.dispatchEvent(new Event('controllerchange')), 100)
    )
    registration.update.mockImplementation(async () => {
      registration.installing = worker
    })
    void createChunkReloadNavigator(registration as unknown as ServiceWorkerRegistration)('/events')
    await vi.advanceTimersByTimeAsync(8000)
    expect(assign).not.toHaveBeenCalled()
    finishInstall(registration, 'installed')
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    await vi.advanceTimersByTimeAsync(100)
    expect(assign).toHaveBeenCalledWith('/events')
  })

  it('controllerchange que no llega: navega a los 3 s de SKIP_WAITING', async () => {
    const { assign, registration } = setup()
    const worker = fakeWorker()
    registration.update.mockImplementation(async () => {
      registration.installing = worker
    })
    void createChunkReloadNavigator(registration as unknown as ServiceWorkerRegistration)('/tour')
    await vi.advanceTimersByTimeAsync(2000)
    finishInstall(registration, 'installed')
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    await vi.advanceTimersByTimeAsync(CHUNK_RELOAD_SW_TIMEOUT_MS - 1)
    expect(assign).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(assign).toHaveBeenCalledWith('/tour')
  })

  it('update() colgado (red lenta): navega a los 3 s', async () => {
    const { assign, registration } = setup()
    registration.update.mockReturnValue(new Promise(() => {}))
    void createChunkReloadNavigator(registration as unknown as ServiceWorkerRegistration)('/home')
    await vi.advanceTimersByTimeAsync(CHUNK_RELOAD_SW_TIMEOUT_MS)
    expect(assign).toHaveBeenCalledWith('/home')
  })

  it('sin versión nueva (ni installing ni waiting): navega ya', async () => {
    const { assign, registration } = setup()
    await createChunkReloadNavigator(registration as unknown as ServiceWorkerRegistration)('/home')
    expect(assign).toHaveBeenCalledWith('/home')
  })
})
