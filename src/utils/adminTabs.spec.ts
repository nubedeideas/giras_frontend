import { describe, expect, it } from 'vitest'
import { ADMIN_TABS, resolveAdminTab } from './adminTabs'

describe('resolveAdminTab', () => {
  it('acepta las claves actuales sin redirigir', () => {
    for (const tab of ADMIN_TABS) expect(resolveAdminTab(tab)).toEqual({ tab, redirect: false })
  })

  it('mantiene payments y costs (enlaces del email F7, inbox e Informes)', () => {
    expect(resolveAdminTab('payments').tab).toBe('payments')
    expect(resolveAdminTab('costs').tab).toBe('costs')
  })

  it('redirige el alias subscriptions a tours', () => {
    expect(resolveAdminTab('subscriptions')).toEqual({ tab: 'tours', redirect: true })
  })

  it('redirige el alias billing a payments (Facturación)', () => {
    expect(resolveAdminTab('billing')).toEqual({ tab: 'payments', redirect: true })
  })

  it('cae en tours sin redirigir con una clave desconocida, ausente o repetida', () => {
    expect(resolveAdminTab('nope')).toEqual({ tab: 'tours', redirect: false })
    expect(resolveAdminTab(undefined)).toEqual({ tab: 'tours', redirect: false })
    expect(resolveAdminTab(['costs', 'plans'])).toEqual({ tab: 'tours', redirect: false })
    expect(resolveAdminTab('constructor')).toEqual({ tab: 'tours', redirect: false })
  })
})
