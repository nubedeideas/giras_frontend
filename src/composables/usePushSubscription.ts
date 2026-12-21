import { readonly, ref } from 'vue'
import { ApiError, apiClient } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import { useAuthStore } from '@/stores/auth'
import { getPwaRegistration } from '@/composables/usePwaUpdate'
import { PUSH_USER_KEY } from '@/pwa/session'
import { isIos, isStandalone, pushSupported } from '@/pwa/platform'

/**
 * Avisos push en este dispositivo (spec 2026-12-21-pwa-spec §4.5, pieza G4). Fuera del entry:
 * lo cargan `DeviceAppCard` (Ajustes, vista perezosa) y `AppLayout` con `import()`
 * (`test/entryGraph.spec.ts`).
 *
 * Estado único para toda la app: la sincronización de `AppLayout` y la tarjeta de Ajustes ven lo
 * mismo. El permiso del navegador solo se pide desde `enable()`, que se llama en el clic del TM.
 */

// ─── Tipos (apps/notifications/push_views.py, B2) ─────────────────────────────

/** GET /api/notifications/push/vapid-public-key/ */
export interface VapidPublicKeyResponse {
  enabled: boolean
  public_key: string | null
}

/** POST /api/notifications/push/subscribe/ (201 o 200) */
export interface PushSubscribeResponse {
  uuid: string
  created_at: string
}

/** POST /api/notifications/push/test/ (202) */
export interface PushTestResponse {
  subscriptions: number
}

/** Body de `subscribe`: `PushSubscription.toJSON()` del navegador. */
export interface PushSubscribeBody {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export type PushStatus =
  | 'unsupported'
  | 'needs-install'
  | 'disabled-server'
  | 'denied'
  | 'off'
  | 'on'
  | 'loading'
  | 'error'

const BASE = '/notifications/push'
/** Espera máxima a que el SW esté activo (la primera visita lo registra a la vez que se monta). */
export const SW_READY_TIMEOUT_MS = 5000

// ─── Utilidades ───────────────────────────────────────────────────────────────

/** Clave VAPID pública (base64url, 65 bytes) → `applicationServerKey`. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Código de error de las vistas de push. Los 409 llegan en plano (`{"error": "push_disabled"}`);
 * los 400 de validación, envueltos (`details.code`).
 */
export function pushErrorCode(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null
  const data = e.data
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const err = (data as Record<string, unknown>).error
    if (typeof err === 'string') return err
  }
  return apiErrorCodes(e)[0] ?? null
}

function readPushUser(): string | null {
  try {
    return localStorage.getItem(PUSH_USER_KEY)
  } catch {
    return null
  }
}

function writePushUser(uuid: string) {
  try {
    localStorage.setItem(PUSH_USER_KEY, uuid)
  } catch {
    // Modo privado estricto: la sincronización tratará la suscripción como ajena y la quitará.
  }
}

function forgetPushUser() {
  try {
    localStorage.removeItem(PUSH_USER_KEY)
  } catch {
    // Sin localStorage.
  }
}

function subscriptionBody(sub: PushSubscription): PushSubscribeBody {
  const json = sub.toJSON()
  return {
    endpoint: json.endpoint ?? sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  }
}

/** Registro con un SW activo (lo que exige `pushManager.subscribe`), o `null` si no llega. */
async function activeRegistration(
  timeoutMs = SW_READY_TIMEOUT_MS
): Promise<ServiceWorkerRegistration | null> {
  const known = getPwaRegistration()
  if (known?.active) return known
  const sw = navigator.serviceWorker
  if (!sw) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs)
  })
  try {
    return await Promise.race([sw.ready, timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Suscripción del navegador sin esperar al SW (para sincronizar y dar de baja). */
async function currentSubscription(): Promise<PushSubscription | null> {
  const registration =
    getPwaRegistration() ?? (await navigator.serviceWorker?.getRegistration().catch(() => null))
  return (await registration?.pushManager?.getSubscription().catch(() => null)) ?? null
}

// ─── Estado de módulo ─────────────────────────────────────────────────────────

const status = ref<PushStatus>('loading')
const busy = ref(false)
/** Clave i18n del último error de una acción (nunca un código crudo del backend). */
const errorKey = ref<string | null>(null)
/** Clave i18n de confirmación (aviso de prueba enviado). */
const noticeKey = ref<string | null>(null)
let publicKey: string | null = null
// Descarta comprobaciones de estado que ya no corresponden (otra más reciente o una acción).
let request = 0

function permission(): NotificationPermission {
  try {
    return Notification.permission
  } catch {
    return 'default'
  }
}

// ─── API ──────────────────────────────────────────────────────────────────────

export const pushApi = {
  getVapidPublicKey: () => apiClient.get<VapidPublicKeyResponse>(`${BASE}/vapid-public-key/`),
  subscribe: (body: PushSubscribeBody) =>
    apiClient.post<PushSubscribeResponse>(`${BASE}/subscribe/`, body),
  unsubscribe: (endpoint: string) => apiClient.post<void>(`${BASE}/unsubscribe/`, { endpoint }),
  sendTest: () => apiClient.post<PushTestResponse>(`${BASE}/test/`),
}

/**
 * Sincronización al montar `AppLayout` (§4.5), solo con el permiso ya concedido:
 * - suscripción del navegador del mismo usuario → `subscribe` otra vez (idempotente; cubre la
 *   rotación del endpoint);
 * - suscripción de otro usuario (o sin dueño conocido) → baja local, sin POST. Nunca se suscribe
 *   solo a un usuario distinto en un dispositivo compartido.
 * Nunca lanza.
 */
export async function syncPushSubscription(userUuid: string | null | undefined): Promise<void> {
  try {
    if (!userUuid || typeof window === 'undefined' || !pushSupported()) return
    if (permission() !== 'granted') return
    const sub = await currentSubscription()
    if (!sub) return
    if (readPushUser() === userUuid) {
      await pushApi.subscribe(subscriptionBody(sub)).catch(() => {})
      return
    }
    await sub.unsubscribe().catch(() => false)
    forgetPushUser()
    if (status.value === 'on') status.value = 'off'
  } catch {
    // La sincronización nunca rompe el arranque de la app.
  }
}

export function usePushSubscription() {
  const auth = useAuthStore()

  /** Calcula el estado. Solo en el cliente (onMounted). */
  async function refresh(): Promise<void> {
    const req = ++request
    errorKey.value = null
    noticeKey.value = null
    if (typeof window === 'undefined') {
      status.value = 'unsupported'
      return
    }
    const needsInstall = isIos() && !isStandalone()
    if (!needsInstall && !pushSupported()) {
      status.value = 'unsupported'
      return
    }
    status.value = 'loading'
    try {
      // Primero el servidor: con el push apagado (producción sin claves) el bloque no se pinta,
      // tampoco el aviso de instalar en iPhone.
      const res = await pushApi.getVapidPublicKey()
      if (req !== request) return
      if (!res.enabled || !res.public_key) {
        publicKey = null
        status.value = 'disabled-server'
        return
      }
      publicKey = res.public_key
      if (needsInstall) {
        status.value = 'needs-install'
        return
      }
      if (permission() === 'denied') {
        status.value = 'denied'
        return
      }
      const registration = await activeRegistration()
      if (req !== request) return
      if (!registration?.pushManager) {
        status.value = 'unsupported'
        return
      }
      const sub = await registration.pushManager.getSubscription()
      if (req !== request) return
      const mine = !!sub && !!auth.user?.uuid && readPushUser() === auth.user.uuid
      status.value = mine && permission() === 'granted' ? 'on' : 'off'
    } catch {
      if (req === request) status.value = 'error'
    }
  }

  /**
   * Activa los avisos. Llamar **directamente desde el clic**: el permiso se pide antes de
   * cualquier `await` de red (Safari exige el gesto del usuario).
   */
  async function enable(): Promise<void> {
    if (busy.value || !publicKey) return
    const key = publicKey
    const userUuid = auth.user?.uuid
    if (!userUuid) return
    request++
    busy.value = true
    errorKey.value = null
    noticeKey.value = null
    let created: PushSubscription | null = null
    try {
      const result = await Notification.requestPermission()
      if (result === 'denied') {
        status.value = 'denied'
        return
      }
      if (result !== 'granted') return // Cerró el diálogo sin elegir: sigue en «off».

      const registration = await activeRegistration()
      if (!registration?.pushManager) throw new Error('no_service_worker')
      const options = { userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }
      try {
        created = await registration.pushManager.subscribe(options)
      } catch (e) {
        // Una suscripción anterior con otra clave VAPID impide suscribirse: se quita y se repite.
        const old = await registration.pushManager.getSubscription()
        if (!old) throw e
        await old.unsubscribe()
        created = await registration.pushManager.subscribe(options)
      }
      await pushApi.subscribe(subscriptionBody(created))
      writePushUser(userUuid)
      status.value = 'on'
    } catch (e) {
      // El servidor no la tiene: el navegador tampoco debe recibir nada.
      await created?.unsubscribe().catch(() => false)
      const code = pushErrorCode(e)
      if (code === 'push_disabled') {
        status.value = 'disabled-server'
        return
      }
      status.value = permission() === 'denied' ? 'denied' : 'off'
      errorKey.value =
        e instanceof ApiError && e.status === 429
          ? 'common.tooManyRequests'
          : 'pwa.push.errors.generic'
    } finally {
      busy.value = false
    }
  }

  /** Baja en la API y en el navegador. La baja local se hace aunque la API falle. */
  async function disable(): Promise<void> {
    if (busy.value) return
    request++
    busy.value = true
    errorKey.value = null
    noticeKey.value = null
    try {
      const sub = await currentSubscription()
      if (sub) {
        try {
          await pushApi.unsubscribe(sub.endpoint)
        } finally {
          // Si la API falla, el siguiente envío a este endpoint dará 410 y el backend lo borra.
          await sub.unsubscribe().catch(() => false)
        }
      }
    } catch {
      // Ya no está suscrito en este navegador: el resultado es el que pedía el TM.
    } finally {
      forgetPushUser()
      status.value = 'off'
      busy.value = false
    }
  }

  async function sendTest(): Promise<void> {
    if (busy.value) return
    busy.value = true
    errorKey.value = null
    noticeKey.value = null
    try {
      await pushApi.sendTest()
      noticeKey.value = 'pwa.push.testSent'
    } catch (e) {
      const code = pushErrorCode(e)
      if (code === 'push_disabled') {
        status.value = 'disabled-server'
      } else if (code === 'no_subscriptions') {
        // El servidor ya no conoce este dispositivo (p. ej. borrado tras fallos): se reactiva.
        status.value = 'off'
        errorKey.value = 'pwa.push.errors.noSubscriptions'
      } else if (e instanceof ApiError && e.status === 429) {
        errorKey.value = 'common.tooManyRequests'
      } else {
        errorKey.value = 'pwa.push.errors.test'
      }
    } finally {
      busy.value = false
    }
  }

  return {
    status: readonly(status),
    busy: readonly(busy),
    errorKey: readonly(errorKey),
    noticeKey: readonly(noticeKey),
    refresh,
    enable,
    disable,
    sendTest,
  }
}

/** Solo para tests: estado de módulo limpio. */
export function resetPushSubscriptionForTests() {
  status.value = 'loading'
  busy.value = false
  errorKey.value = null
  noticeKey.value = null
  publicKey = null
  request = 0
}
