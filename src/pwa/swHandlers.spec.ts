import { describe, expect, it, vi } from 'vitest'
import {
  FALLBACK_PUSH,
  PUSH_BADGE_ICON,
  PUSH_ICON,
  notificationOptions,
  openFromNotification,
  parsePushData,
  pickClient,
  safeClickUrl,
} from './swHandlers'
import type { ClickWindow } from './swHandlers'

describe('safeClickUrl', () => {
  it.each(['/home?inbox=abc', '/settings?tab=general', '/'])('deja pasar la ruta interna %s', (u) => {
    expect(safeClickUrl(u)).toBe(u)
  })

  it.each([
    '//evil.com',
    '//evil.com/home',
    '/\\evil.com',
    'https://evil.com/home',
    'javascript:alert(1)',
    'home',
    '',
    null,
    undefined,
    42,
  ])('%s → /home', (u) => {
    expect(safeClickUrl(u)).toBe('/home')
  })
})

describe('parsePushData', () => {
  it('payload del backend: lo conserva', () => {
    const p = parsePushData(() => ({
      title: 'Giras',
      body: 'Hay un conflicto en la agenda',
      url: '/home?inbox=u-1',
      tag: 'inbox-schedule_conflict-T1',
      badge: 3,
      kind: 'schedule_conflict',
      severity: 'warning',
    }))
    expect(p).toEqual({
      title: 'Giras',
      body: 'Hay un conflicto en la agenda',
      url: '/home?inbox=u-1',
      tag: 'inbox-schedule_conflict-T1',
      badge: 3,
    })
  })

  it('payload vacío → respaldo', () => {
    expect(parsePushData(() => undefined)).toEqual(FALLBACK_PUSH)
    expect(parsePushData(() => null)).toEqual(FALLBACK_PUSH)
  })

  it('JSON inválido (read lanza) → respaldo, sin lanzar', () => {
    expect(
      parsePushData(() => {
        throw new SyntaxError('Unexpected token')
      })
    ).toEqual(FALLBACK_PUSH)
  })

  it('URL externa o protocolo-relativa → /home; campos vacíos → respaldo', () => {
    expect(parsePushData(() => ({ url: '//evil.com', title: '', body: 7 }))).toEqual({
      ...FALLBACK_PUSH,
      url: '/home',
      tag: undefined,
      badge: undefined,
    })
    expect(parsePushData(() => ({ url: 'https://evil.com' })).url).toBe('/home')
  })

  it('badge no numérico o negativo se ignora', () => {
    expect(parsePushData(() => ({ badge: '3' })).badge).toBeUndefined()
    expect(parsePushData(() => ({ badge: -1 })).badge).toBeUndefined()
    expect(parsePushData(() => ({ badge: 0 })).badge).toBe(0)
  })
})

describe('notificationOptions', () => {
  it('icono, badge, url en data y tag sin renotify', () => {
    expect(
      notificationOptions({ title: 'Giras', body: 'b', url: '/home?inbox=x', tag: 't', badge: 1 })
    ).toEqual({
      body: 'b',
      data: { url: '/home?inbox=x' },
      icon: PUSH_ICON,
      badge: PUSH_BADGE_ICON,
      tag: 't',
      renotify: false,
    })
  })

  it('sin tag no pone renotify (el navegador lanzaría)', () => {
    const o = notificationOptions({ title: 'Giras', body: 'b', url: '/home' })
    expect(o).not.toHaveProperty('tag')
    expect(o).not.toHaveProperty('renotify')
  })
})

describe('pickClient', () => {
  const origin = 'https://giras.pro'

  it('prefiere la ventana de la app con foco', () => {
    const clients = [
      { url: 'https://giras.pro/home', focused: false, id: 'a' },
      { url: 'https://giras.pro/tour', focused: true, id: 'b' },
    ]
    expect(pickClient(clients, origin)).toEqual({ client: clients[1], mode: 'message' })
  })

  it('una ventana de la app gana a otra del mismo origen con foco (landing, blog…)', () => {
    const clients = [
      { url: 'https://giras.pro/', focused: true, id: 'landing' },
      { url: 'https://giras.pro/blog/x', focused: true, id: 'blog' },
      { url: 'https://giras.pro/settings?tab=general', focused: false, id: 'app' },
    ]
    expect(pickClient(clients, origin)).toEqual({ client: clients[2], mode: 'message' })
  })

  it.each([
    'https://giras.pro/',
    'https://giras.pro/?utm_source=x',
    'https://giras.pro/tour-managers',
    'https://giras.pro/blog/mi-articulo',
    'https://giras.pro/login',
    'https://giras.pro/auth/magic-link',
    'https://giras.pro/admin',
  ])('%s no escucha NAVIGATE: se navega', (url) => {
    const clients = [{ url, focused: false, id: 'x' }]
    expect(pickClient(clients, origin)).toEqual({ client: clients[0], mode: 'navigate' })
  })

  it.each([
    'https://giras.pro/crew/abc',
    'https://giras.pro/w/abc',
    'https://giras.pro/tours/acciones/tok',
  ])('%s (enlace firmado) no se pisa: se abre otra ventana', (url) => {
    expect(pickClient([{ url, focused: true, id: 'x' }], origin)).toBeNull()
    const clients = [
      { url, focused: true, id: 'firmado' },
      { url: 'https://giras.pro/blog', focused: false, id: 'blog' },
    ]
    expect(pickClient(clients, origin)).toEqual({ client: clients[1], mode: 'navigate' })
  })

  it('sin ventana de la app, la del mismo origen con foco; nunca otra de otro origen', () => {
    const clients = [
      { url: 'https://otro.com/home', focused: true, id: 'x' },
      { url: 'https://giras.pro/blog', focused: false, id: 'a' },
      { url: 'https://giras.pro/', focused: true, id: 'b' },
    ]
    expect(pickClient(clients, origin)).toEqual({ client: clients[2], mode: 'navigate' })
    expect(pickClient([{ url: 'https://otro.com/home', id: 'x' }], origin)).toBeNull()
    expect(pickClient([{ url: 'no es url', id: 'x' }], origin)).toBeNull()
    expect(pickClient([], origin)).toBeNull()
  })
})

describe('openFromNotification', () => {
  const origin = 'https://giras.pro'
  const URL_ = '/home?inbox=abc'

  function win(url: string, extra: Partial<ClickWindow> = {}): ClickWindow & { id: string } {
    return {
      id: url,
      url,
      focus: vi.fn().mockResolvedValue(undefined),
      postMessage: vi.fn(),
      navigate: vi.fn().mockResolvedValue({}),
      ...extra,
    }
  }

  function clientsWith(windows: ClickWindow[]) {
    return {
      matchAll: vi.fn().mockResolvedValue(windows),
      openWindow: vi.fn().mockResolvedValue(null),
    }
  }

  it('ventana de la app: foco + NAVIGATE, sin navegar ni abrir otra', async () => {
    const app = win('https://giras.pro/events')
    const clients = clientsWith([win('https://giras.pro/'), app])
    await openFromNotification(URL_, clients, origin)
    expect(clients.matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true })
    expect(app.focus).toHaveBeenCalled()
    expect(app.postMessage).toHaveBeenCalledWith({ type: 'NAVIGATE', url: URL_ })
    expect(app.navigate).not.toHaveBeenCalled()
    expect(clients.openWindow).not.toHaveBeenCalled()
  })

  it('solo la landing abierta: foco + client.navigate a la URL absoluta', async () => {
    const landing = win('https://giras.pro/')
    const clients = clientsWith([landing])
    await openFromNotification(URL_, clients, origin)
    expect(landing.focus).toHaveBeenCalled()
    expect(landing.postMessage).not.toHaveBeenCalled()
    expect(landing.navigate).toHaveBeenCalledWith('https://giras.pro/home?inbox=abc')
    expect(clients.openWindow).not.toHaveBeenCalled()
  })

  it('navigate falla (ventana no controlada): abre una ventana nueva', async () => {
    const blog = win('https://giras.pro/blog/x', {
      navigate: vi.fn().mockRejectedValue(new TypeError('not controlled')),
    })
    const clients = clientsWith([blog])
    await openFromNotification(URL_, clients, origin)
    expect(clients.openWindow).toHaveBeenCalledWith(URL_)
  })

  it('navigate devuelve null: abre una ventana nueva', async () => {
    const crew = win('https://giras.pro/crew/tok', { navigate: vi.fn().mockResolvedValue(null) })
    const clients = clientsWith([crew])
    await openFromNotification(URL_, clients, origin)
    expect(clients.openWindow).toHaveBeenCalledWith(URL_)
  })

  it('sin client.navigate (navegador antiguo): abre una ventana nueva', async () => {
    const login = win('https://giras.pro/login', { navigate: undefined })
    const clients = clientsWith([login])
    await openFromNotification(URL_, clients, origin)
    expect(login.focus).toHaveBeenCalled()
    expect(clients.openWindow).toHaveBeenCalledWith(URL_)
  })

  it('el foco falla: se sigue adelante', async () => {
    const app = win('https://giras.pro/home', { focus: vi.fn().mockRejectedValue(new Error('x')) })
    const clients = clientsWith([app])
    await openFromNotification(URL_, clients, origin)
    expect(app.postMessage).toHaveBeenCalledWith({ type: 'NAVIGATE', url: URL_ })
  })

  it('ninguna ventana (o solo de otro origen): abre una nueva', async () => {
    const clients = clientsWith([win('https://otro.com/home')])
    await openFromNotification(URL_, clients, origin)
    expect(clients.openWindow).toHaveBeenCalledWith(URL_)
  })
})
