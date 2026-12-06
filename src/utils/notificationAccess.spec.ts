import { describe, expect, it } from 'vitest'
import { canCreateNotificationIn, canManageNotification, isTourManagerOf } from './notificationAccess'

describe('canManageNotification', () => {
  it('manda el `can_manage` del backend cuando viene', () => {
    expect(canManageNotification({ can_manage: true }, false)).toBe(true)
    expect(canManageNotification({ can_manage: false }, true)).toBe(false)
  })

  it('sin `can_manage` (backend anterior) cae a si el usuario es TM de la gira', () => {
    expect(canManageNotification({}, true)).toBe(true)
    expect(canManageNotification({}, false)).toBe(false)
    expect(canManageNotification({ can_manage: null }, true)).toBe(true)
  })
})

describe('isTourManagerOf', () => {
  const tours = [
    { uuid: 'T1', current_user_is_admin: true },
    { uuid: 'T2', current_user_is_admin: false },
    { uuid: 'T3' },
  ]

  it('solo con `current_user_is_admin === true` en esa gira', () => {
    expect(isTourManagerOf(tours, 'T1')).toBe(true)
    expect(isTourManagerOf(tours, 'T2')).toBe(false)
    expect(isTourManagerOf(tours, 'T3')).toBe(false)
    expect(isTourManagerOf(tours, 'T9')).toBe(false)
  })

  it('sin gira no hay TM', () => {
    expect(isTourManagerOf(tours, null)).toBe(false)
    expect(isTourManagerOf(tours, undefined)).toBe(false)
  })
})

describe('canCreateNotificationIn', () => {
  const tours = [
    { uuid: 'T1', current_user_is_admin: true },
    { uuid: 'T2', current_user_is_admin: false },
  ]

  it('TM de la gira o staff', () => {
    expect(canCreateNotificationIn(tours, 'T1', false)).toBe(true)
    expect(canCreateNotificationIn(tours, 'T2', false)).toBe(false)
    expect(canCreateNotificationIn(tours, 'T2', true)).toBe(true)
    expect(canCreateNotificationIn(tours, null, true)).toBe(true)
    expect(canCreateNotificationIn(tours, null, undefined)).toBe(false)
  })
})
