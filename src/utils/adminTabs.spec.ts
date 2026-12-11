import { describe, expect, it } from 'vitest'
import { ADMIN_TAB_GROUPS, ADMIN_TAB_ICONS, ADMIN_TABS, resolveAdminTab } from './adminTabs'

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

  it('users va en Negocio justo después de tours y tiene icono', () => {
    const business = ADMIN_TAB_GROUPS.find((g) => g.key === 'business')!
    expect(business.tabs).toEqual(['tours', 'users', 'payments', 'costs', 'usage'])
    expect(resolveAdminTab('users')).toEqual({ tab: 'users', redirect: false })
    expect(ADMIN_TAB_ICONS.users).toContain('circle')
  })

  it('features (Enlace de Wallet) va al final de Ajustes y tiene icono', () => {
    const settings = ADMIN_TAB_GROUPS.find((g) => g.key === 'settings')!
    expect(settings.tabs[settings.tabs.length - 1]).toBe('features')
    expect(resolveAdminTab('features')).toEqual({ tab: 'features', redirect: false })
    expect(ADMIN_TAB_ICONS.features).toContain('line')
  })
})
