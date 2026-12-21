// Lógica pura de los handlers `push` y `notificationclick` del service worker (spec
// 2026-12-21-pwa-spec §4.5). Sin acceso a `self` (solo importa la regla de rutas, también pura):
// `sw.ts` la usa y los tests la prueban sin un entorno de service worker.
//
// Payload del backend (`services/web_push.build_inbox_payload` y `build_test_payload`):
// `{title, body, url: "/home?inbox=<uuid>" | "/settings?tab=general", tag, badge, kind, severity}`.
// Es genérico por tipo de aviso: no lleva nombres, vuelos ni importes.

import { SW_NAV_DENY, appListensForNavigate } from './spaRoutes'

export interface PushPayload {
  title: string
  body: string
  url: string
  tag?: string
  badge?: number
}

/** Texto de respaldo si el push llega sin datos o ilegibles. El SW no carga i18n. */
export const FALLBACK_PUSH: PushPayload = {
  title: 'Giras',
  body: 'Tienes un aviso nuevo en Giras',
  url: '/home',
}

export const PUSH_ICON = '/web-app-manifest-192x192.png'
export const PUSH_BADGE_ICON = '/pwa/badge-96.png'

/** Solo rutas internas: `/algo`, nunca `//host`, `/\host` ni URLs absolutas. Si no, `/home`. */
export function safeClickUrl(url: unknown): string {
  if (typeof url !== 'string' || !url.startsWith('/')) return '/home'
  if (url.startsWith('//') || url.startsWith('/\\')) return '/home'
  return url
}

function nonEmpty(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== ''
}

/**
 * `read` es `() => event.data?.json()`: se le pasa una función para capturar aquí el JSON
 * inválido. Cualquier campo ausente cae en el respaldo; nunca lanza (iOS exige mostrar siempre
 * una notificación por cada push).
 */
export function parsePushData(read: () => unknown): PushPayload {
  let raw: unknown
  try {
    raw = read()
  } catch {
    raw = null
  }
  if (!raw || typeof raw !== 'object') return { ...FALLBACK_PUSH }
  const data = raw as Record<string, unknown>
  const badge =
    typeof data.badge === 'number' && Number.isFinite(data.badge) && data.badge >= 0
      ? Math.floor(data.badge)
      : undefined
  return {
    title: nonEmpty(data.title) ? data.title : FALLBACK_PUSH.title,
    body: nonEmpty(data.body) ? data.body : FALLBACK_PUSH.body,
    url: safeClickUrl(data.url),
    tag: nonEmpty(data.tag) ? data.tag : undefined,
    badge,
  }
}

/** Opciones de `showNotification` para un payload ya saneado. */
export function notificationOptions(payload: PushPayload): NotificationOptions {
  const options: NotificationOptions & { renotify?: boolean } = {
    body: payload.body,
    data: { url: payload.url },
    icon: PUSH_ICON,
    badge: PUSH_BADGE_ICON,
  }
  if (payload.tag) {
    options.tag = payload.tag
    options.renotify = false
  }
  return options
}

export interface ClickTarget<T> {
  client: T
  /**
   * `message`: la ventana está en una ruta de `AppLayout` y atiende `NAVIGATE` (router.push, sin
   * recargar). `navigate`: otra página del mismo origen (landing, blog, `/crew/…`, `/login`…), que
   * no escucha el mensaje; hay que llevarla a la URL con `client.navigate()`.
   */
  mode: 'message' | 'navigate'
}

function pathOf(url: string, origin: string): string | null {
  try {
    const u = new URL(url)
    return u.origin === origin ? u.pathname : null
  } catch {
    return null
  }
}

/**
 * Ventana a la que llevar el clic. Primero una de la app (ruta de `AppLayout`), preferiblemente
 * con el foco; si no hay, otra del mismo origen para navegarla, salvo las de enlaces firmados
 * (`SW_NAV_DENY`: `/crew`, `/w`, `/tours/acciones`), que no se pisan; nunca otra de otro origen.
 */
export function pickClient<T extends { url: string; focused?: boolean }>(
  clients: readonly T[],
  origin: string
): ClickTarget<T> | null {
  const same = clients.filter((c) => pathOf(c.url, origin) !== null)
  const app = same.filter((c) => appListensForNavigate(pathOf(c.url, origin) as string))
  const navigable = same.filter((c) => {
    const path = pathOf(c.url, origin) as string
    return !SW_NAV_DENY.some((re) => re.test(path))
  })
  const prefer = (list: T[]) => list.find((c) => c.focused) ?? list[0]
  if (app.length) return { client: prefer(app), mode: 'message' }
  if (navigable.length) return { client: prefer(navigable), mode: 'navigate' }
  return null
}

/** Lo que usa el clic de `self.clients` y de cada `WindowClient` (para tests con fakes). */
export interface ClickWindow {
  url: string
  focused?: boolean
  focus: () => Promise<unknown>
  postMessage: (message: unknown) => void
  navigate?: (url: string) => Promise<unknown>
}

export interface ClickClients<W extends ClickWindow> {
  matchAll: (options: { type: 'window'; includeUncontrolled: boolean }) => Promise<readonly W[]>
  openWindow: (url: string) => Promise<unknown>
}

/**
 * Flujo de `notificationclick` con la URL ya saneada (`safeClickUrl`):
 * - ventana de la app → foco + `NAVIGATE` (la app hace `router.push`);
 * - otra ventana del mismo origen → foco + `client.navigate(url)`; si no existe, falla o devuelve
 *   `null` (ventana no controlada por el SW), `openWindow(url)`;
 * - ninguna → `openWindow(url)`.
 */
export async function openFromNotification<W extends ClickWindow>(
  url: string,
  clients: ClickClients<W>,
  origin: string
): Promise<void> {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true })
  const target = pickClient(windows, origin)
  if (!target) {
    await clients.openWindow(url)
    return
  }
  const { client, mode } = target
  await client.focus().catch(() => client)
  if (mode === 'message') {
    client.postMessage({ type: 'NAVIGATE', url })
    return
  }
  if (typeof client.navigate === 'function') {
    try {
      const navigated = await client.navigate(new URL(url, origin).href)
      if (navigated) return
    } catch {
      // TypeError si la ventana no la controla este SW: se abre una nueva.
    }
  }
  await clients.openWindow(url)
}
