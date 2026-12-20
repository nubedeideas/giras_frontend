import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { jsonResponse } from '@/test/http'
import { useTmActionPresence } from './useTmActionPresence'

const UUID = 'act-1'
let visibility: DocumentVisibilityState = 'visible'
let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>
let nextStatus = 'pending'
let nextHeartbeat = 60

function presenceCalls() {
  return fetchFn.mock.calls
    .filter(([url]) => String(url).includes(`/tm-actions/${UUID}/presence/`))
    .map(([, init]) => ({
      state: JSON.parse(String(init?.body)).state as string,
      keepalive: init?.keepalive === true,
    }))
}

function states() {
  return presenceCalls().map((c) => c.state)
}

function setVisibility(v: DocumentVisibilityState) {
  visibility = v
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  visibility = 'visible'
  nextStatus = 'pending'
  nextHeartbeat = 60
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
  fetchFn = vi.fn<typeof fetch>(async () =>
    jsonResponse({
      status: nextStatus,
      deadline_at: '2026-12-20T18:40:00Z',
      hard_deadline_at: '2026-12-21T12:45:00Z',
      paused: true,
      heartbeat_seconds: nextHeartbeat,
    })
  )
  vi.stubGlobal('fetch', fetchFn)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function startInScope() {
  const scope = effectScope()
  const presence = scope.run(() => useTmActionPresence())!
  presence.start(UUID)
  return { scope, presence }
}

describe('useTmActionPresence', () => {
  it('open al empezar y heartbeat cada 60 s con la pestaña visible', async () => {
    const { scope, presence } = startInScope()
    await flushPromises()
    expect(states()).toEqual(['open'])
    expect(presence.state.value?.paused).toBe(true)

    await vi.advanceTimersByTimeAsync(59_000)
    expect(states()).toEqual(['open'])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(states()).toEqual(['open', 'heartbeat'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(states()).toEqual(['open', 'heartbeat', 'heartbeat'])
    scope.stop()
  })

  it('sin latido con la pestaña oculta: closed con keepalive y open al volver', async () => {
    const { scope } = startInScope()
    await flushPromises()
    setVisibility('hidden')
    await flushPromises()
    expect(presenceCalls().slice(-1)[0]).toEqual({ state: 'closed', keepalive: true })

    await vi.advanceTimersByTimeAsync(180_000)
    expect(states()).toEqual(['open', 'closed'])

    setVisibility('visible')
    await flushPromises()
    expect(states()).toEqual(['open', 'closed', 'open'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(states()).toEqual(['open', 'closed', 'open', 'heartbeat'])
    scope.stop()
  })

  it('closed con keepalive al desmontar (fin del scope) y nada más después', async () => {
    const { scope, presence } = startInScope()
    await flushPromises()
    scope.stop()
    await flushPromises()
    expect(presenceCalls().slice(-1)[0]).toEqual({ state: 'closed', keepalive: true })
    expect(presence.active.value).toBe(false)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(states()).toEqual(['open', 'closed'])
  })

  it('closed en pagehide', async () => {
    const { scope } = startInScope()
    await flushPromises()
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(presenceCalls().slice(-1)[0]).toEqual({ state: 'closed', keepalive: true })
    await vi.advanceTimersByTimeAsync(120_000)
    expect(states()).toEqual(['open', 'closed'])
    scope.stop()
  })

  it('usa el heartbeat_seconds de la API', async () => {
    nextHeartbeat = 30
    const { scope } = startInScope()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(states()).toEqual(['open', 'heartbeat'])
    scope.stop()
  })

  it('se para sin mandar closed si la acción ya no está pendiente', async () => {
    nextStatus = 'executed'
    const { scope, presence } = startInScope()
    await flushPromises()
    expect(presence.active.value).toBe(false)
    expect(presence.state.value?.status).toBe('executed')
    await vi.advanceTimersByTimeAsync(120_000)
    scope.stop()
    await flushPromises()
    expect(states()).toEqual(['open'])
  })

  it('con la pestaña oculta al empezar no manda open hasta que se ve', async () => {
    visibility = 'hidden'
    const { scope } = startInScope()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(states()).toEqual([])
    setVisibility('visible')
    await flushPromises()
    expect(states()).toEqual(['open'])
    scope.stop()
  })

  it('un fallo de red no rompe el latido', async () => {
    fetchFn.mockRejectedValueOnce(new TypeError('offline'))
    const { scope } = startInScope()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(states()).toEqual(['open', 'heartbeat'])
    scope.stop()
  })
})
