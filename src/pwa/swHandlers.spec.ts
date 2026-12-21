import { describe, expect, it } from 'vitest'
import {
  FALLBACK_PUSH,
  PUSH_BADGE_ICON,
  PUSH_ICON,
  notificationOptions,
  parsePushData,
  pickClient,
  safeClickUrl,
} from './swHandlers'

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

  it('prefiere la ventana con foco del mismo origen', () => {
    const clients = [
      { url: 'https://giras.pro/home', focused: false, id: 'a' },
      { url: 'https://giras.pro/tour', focused: true, id: 'b' },
    ]
    expect(pickClient(clients, origin)?.id).toBe('b')
  })

  it('sin foco, la primera del mismo origen; nunca otra de otro origen', () => {
    const clients = [
      { url: 'https://otro.com/', focused: true, id: 'x' },
      { url: 'https://giras.pro/home', focused: false, id: 'a' },
    ]
    expect(pickClient(clients, origin)?.id).toBe('a')
    expect(pickClient([{ url: 'https://otro.com/', id: 'x' }], origin)).toBeNull()
    expect(pickClient([], origin)).toBeNull()
  })
})
