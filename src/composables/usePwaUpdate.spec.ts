import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  markNeedRefresh,
  reloadForUpdate,
  resetPwaUpdateForTests,
  setNavigatingForUpdate,
  setPwaRegistration,
  usePwaUpdate,
} from './usePwaUpdate'

let reload: ReturnType<typeof vi.fn>
const original = window.location

function stubServiceWorker() {
  const container = new EventTarget()
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
  return container
}

function registrationWithWaiting() {
  const postMessage = vi.fn()
  setPwaRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration)
  return postMessage
}

beforeEach(() => {
  vi.useFakeTimers()
  resetPwaUpdateForTests()
  reload = vi.fn()
  Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
})

afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(window, 'location', { configurable: true, value: original })
  // @ts-expect-error limpieza del stub
  delete navigator.serviceWorker
})

describe('usePwaUpdate', () => {
  it('needRefresh refleja que hay un SW nuevo esperando', () => {
    const { needRefresh } = usePwaUpdate()
    expect(needRefresh.value).toBe(false)
    markNeedRefresh()
    expect(needRefresh.value).toBe(true)
  })

  it('applyUpdate manda SKIP_WAITING y recarga en controllerchange', async () => {
    const container = stubServiceWorker()
    const postMessage = registrationWithWaiting()
    usePwaUpdate().applyUpdate()
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).not.toHaveBeenCalled()
    container.dispatchEvent(new Event('controllerchange'))
    await vi.runAllTimersAsync()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sin controllerchange recarga igualmente a los 3 s', async () => {
    stubServiceWorker()
    registrationWithWaiting()
    usePwaUpdate().applyUpdate()
    await vi.advanceTimersByTimeAsync(2999)
    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('una sola recarga aunque workbox-window también la pida', async () => {
    const container = stubServiceWorker()
    registrationWithWaiting()
    usePwaUpdate().applyUpdate()
    container.dispatchEvent(new Event('controllerchange'))
    await vi.runAllTimersAsync()
    reloadForUpdate()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('con una navegación propia en curso no recarga', () => {
    setNavigatingForUpdate(true)
    reloadForUpdate()
    expect(reload).not.toHaveBeenCalled()
  })
})
