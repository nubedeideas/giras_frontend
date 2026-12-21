import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearChunkReloadFlag,
  isChunkLoadError,
  reloadOnceForChunkError,
  setChunkReloadNavigator,
} from './chunkReload'

beforeEach(() => {
  sessionStorage.clear()
  setChunkReloadNavigator(null)
})

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://giras.pro/assets/es.app-abc.js',
    'error loading dynamically imported module: https://giras.pro/assets/x.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/HomeView-abc.css',
  ])('reconoce «%s»', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true)
  })

  it('no confunde otros errores', () => {
    expect(isChunkLoadError(new Error('Request failed with status 500'))).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })
})

describe('reloadOnceForChunkError', () => {
  it('recarga el destino una sola vez', () => {
    const navigate = vi.fn()
    expect(reloadOnceForChunkError('/home', navigate)).toBe(true)
    expect(reloadOnceForChunkError('/home', navigate)).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith('/home')
  })

  it('otro destino tiene su propia recarga', () => {
    const navigate = vi.fn()
    reloadOnceForChunkError('/home', navigate)
    expect(reloadOnceForChunkError('/events', navigate)).toBe(true)
    expect(navigate).toHaveBeenCalledTimes(2)
  })

  it('tras una navegación completada se puede volver a recargar el mismo destino', () => {
    const navigate = vi.fn()
    reloadOnceForChunkError('/home', navigate)
    clearChunkReloadFlag()
    expect(reloadOnceForChunkError('/home', navigate)).toBe(true)
  })

  it('sin sessionStorage no recarga (evita bucles)', () => {
    const navigate = vi.fn()
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(reloadOnceForChunkError('/home', navigate)).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('navegador registrado (PWA)', () => {
  function stubAssign() {
    const original = window.location
    const assign = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign },
    })
    return {
      assign,
      restore: () =>
        Object.defineProperty(window, 'location', { configurable: true, value: original }),
    }
  }

  it('con un navegador registrado se usa ese y no location.assign', () => {
    const { assign, restore } = stubAssign()
    try {
      const registered = vi.fn()
      setChunkReloadNavigator(registered)
      expect(reloadOnceForChunkError('/home')).toBe(true)
      expect(registered).toHaveBeenCalledWith('/home')
      expect(assign).not.toHaveBeenCalled()
    } finally {
      restore()
    }
  })

  it('sin navegador registrado, location.assign', () => {
    const { assign, restore } = stubAssign()
    try {
      expect(reloadOnceForChunkError('/events')).toBe(true)
      expect(assign).toHaveBeenCalledWith('/events')
    } finally {
      restore()
    }
  })

  it('la bandera de una sola recarga por destino se mantiene con el navegador registrado', () => {
    const registered = vi.fn()
    setChunkReloadNavigator(registered)
    expect(reloadOnceForChunkError('/home')).toBe(true)
    expect(reloadOnceForChunkError('/home')).toBe(false)
    expect(registered).toHaveBeenCalledTimes(1)
  })
})
