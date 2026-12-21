// Lógica pura de los handlers `push` y `notificationclick` del service worker (spec
// 2026-12-21-pwa-spec §4.5). Sin imports ni acceso a `self`: `sw.ts` la usa y los tests la
// prueban sin un entorno de service worker.
//
// Payload del backend (`services/web_push.build_inbox_payload` y `build_test_payload`):
// `{title, body, url: "/home?inbox=<uuid>" | "/settings?tab=general", tag, badge, kind, severity}`.
// Es genérico por tipo de aviso: no lleva nombres, vuelos ni importes.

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

/** Ventana a la que llevar el clic: una del mismo origen, preferiblemente la que tiene el foco. */
export function pickClient<T extends { url: string; focused?: boolean }>(
  clients: readonly T[],
  origin: string
): T | null {
  const same = clients.filter((c) => {
    try {
      return new URL(c.url).origin === origin
    } catch {
      return false
    }
  })
  return same.find((c) => c.focused) ?? same[0] ?? null
}
