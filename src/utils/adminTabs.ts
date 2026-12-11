/**
 * Pestañas del Panel Admin (spec 2026-12-04 panel admin v2, §4.1): claves de `?tab=`, grupos de la
 * sidebar y alias de enlaces antiguos. Las claves `payments` y `costs` no cambian porque las usan
 * el email de pago al Super Admin (F7), el aviso `billing_discrepancy` del inbox e Informes.
 */
export type AdminTab =
  | 'tours'
  | 'users'
  | 'payments'
  | 'costs'
  | 'usage'
  | 'plans'
  | 'pools'
  | 'providers'
  | 'allowlist'
  | 'features'

export type AdminNavGroup = 'business' | 'settings'

export const ADMIN_DEFAULT_TAB: AdminTab = 'tours'

export const ADMIN_TAB_GROUPS: { key: AdminNavGroup; tabs: AdminTab[] }[] = [
  { key: 'business', tabs: ['tours', 'users', 'payments', 'costs', 'usage'] },
  { key: 'settings', tabs: ['plans', 'pools', 'providers', 'allowlist', 'features'] },
]

export const ADMIN_TABS: AdminTab[] = ADMIN_TAB_GROUPS.flatMap((g) => g.tabs)

/**
 * Claves antiguas o descriptivas que redirigen (con `router.replace`) a su pestaña actual.
 * `billing` → `payments`: la pestaña se llama Facturación pero la clave sigue siendo `payments`.
 */
export const ADMIN_TAB_ALIASES: Record<string, AdminTab> = {
  subscriptions: 'tours',
  billing: 'payments',
}

/** Trazos SVG (24×24, stroke) de cada pestaña. */
export const ADMIN_TAB_ICONS: Record<AdminTab, string> = {
  tours: `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
  users: `<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>`,
  payments: `<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>`,
  costs: `<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2s1.3 1.7 3 2 3 .9 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5"/><line x1="12" y1="6" x2="12" y2="8"/><line x1="12" y1="16" x2="12" y2="18"/>`,
  usage: `<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>`,
  plans: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>`,
  pools: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>`,
  providers: `<rect x="1" y="4" width="15" height="12" rx="2"/><line x1="1" y1="8.5" x2="16" y2="8.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M18.5 13.5v1.5M18.5 20v1.5M22.5 17.5H21M16 17.5h-1.5"/>`,
  allowlist: `<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`,
  features: `<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>`,
}

/**
 * Resuelve `?tab=`: una clave válida tal cual, un alias a su destino (`redirect: true`) y cualquier
 * otra cosa (ausente, desconocida, repetida) a la pestaña por defecto sin redirigir.
 */
export function resolveAdminTab(raw: unknown): { tab: AdminTab; redirect: boolean } {
  const value = typeof raw === 'string' ? raw : ''
  if ((ADMIN_TABS as string[]).includes(value)) return { tab: value as AdminTab, redirect: false }
  if (Object.prototype.hasOwnProperty.call(ADMIN_TAB_ALIASES, value)) {
    return { tab: ADMIN_TAB_ALIASES[value], redirect: true }
  }
  return { tab: ADMIN_DEFAULT_TAB, redirect: false }
}

// Ítem activo de la navegación del admin, igual que `AppSidebar`: relleno lima con texto night
// (dentro de `.sidebar-dark`, `text-ink` sería claro sobre lima). Las dos ramas llevan su fondo
// para que ninguna clase fija pise a la condicional.
export const ADMIN_NAV_ACTIVE = 'bg-acid text-night font-semibold'
export const ADMIN_NAV_INACTIVE =
  'bg-transparent text-ink-2 font-medium hover:bg-glass-hover hover:text-ink'
