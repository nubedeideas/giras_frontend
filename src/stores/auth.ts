import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import i18n from '@/i18n'
import { redirectTo } from '@/utils/navigation'
import { oauthRedirectUri, randomLoginState, savePending } from '@/utils/googleOAuth'
import { useGoogleStore } from '@/stores/google'
import { useInboxStore } from '@/stores/inbox'
import { useToursStore } from '@/stores/tours'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import { clearPlanIntent } from '@/utils/planIntent'
import { clearAnalyticsUser, trackLogin } from '@/utils/analytics'
import { TOKEN_KEY } from '@/utils/sessionKeys'
import { registerAuthStore } from '@/utils/authStoreRef'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  uuid: string
  email: string
  first_name: string
  last_name: string
  full_name: string
  phone_number: string | null
  avatar: string | null
  bio: string
  timezone: string
  language: string
  google_id: string | null
  telegram_id: number | null
  is_verified: boolean
  is_active: boolean
  is_staff: boolean
  is_superuser: boolean
  /**
   * Acceso a la app (spec 2026-12-06-acceso-solo-tm): `full` para quien gestiona alguna gira (o
   * no es crew de ninguna), `crew_only` para quien solo es crew. Opcional: un backend sin el campo
   * equivale a `full`.
   */
  app_access?: AppAccess
}

/** Solo el TM entra en la app; el crew consulta la gira con su enlace personal. */
export type AppAccess = 'full' | 'crew_only'

interface LoginResponse {
  access_token: string
  refresh_token: string
  user: AuthUser
  expires_in: number
}

// ─── Errores de login (texto traducido, nunca el código crudo del backend) ─────

/** Código de error de login que la UI necesita distinguir (además del texto traducido). */
export type AuthErrorCode = 'access_pending'

/** Error ya traducido; el resto (red, JSON roto) cae al genérico de cada acción. */
class AuthMessageError extends Error {
  constructor(
    message: string,
    readonly code: AuthErrorCode | null = null
  ) {
    super(message)
  }
}

/**
 * Mensaje del fallo de un endpoint de login. `access_pending` (gate de acceso, 403) tiene texto
 * propio; los `error` libres del backend vienen en español, así que se usa el texto i18n de la
 * acción para que la pantalla salga entera en el idioma elegido.
 */
/** Códigos de error del login con Google con mensaje propio (no el genérico). */
const GOOGLE_ERROR_KEYS: Record<string, string> = {
  email_not_verified: 'googleAuth.callback.emailNotVerified',
  account_conflict: 'googleAuth.callback.accountConflict',
}

function authFailure(data: { error?: unknown } | null, fallbackKey: string): AuthMessageError {
  const pending = data?.error === 'access_pending'
  const code = typeof data?.error === 'string' ? data.error : ''
  const key = pending ? 'auth.errors.accessPending' : (GOOGLE_ERROR_KEYS[code] ?? fallbackKey)
  return new AuthMessageError(i18n.global.t(key), pending ? 'access_pending' : null)
}

function authErrorCode(e: unknown): AuthErrorCode | null {
  return e instanceof AuthMessageError ? e.code : null
}

function authErrorMessage(e: unknown, fallbackKey: string): string {
  return e instanceof AuthMessageError ? e.message : i18n.global.t(fallbackKey)
}

// ─── Constants ────────────────────────────────────────────────────────────────

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000/api'
const REFRESH_KEY = 'gs_refresh_token'
/** Nombre del Web Lock que serializa la rotación del refresh entre pestañas (spec PWA §4.3). */
const REFRESH_LOCK = 'gs_refresh'
/** Tope de la limpieza PWA del logout (push, cachés, badge): el logout nunca se bloquea. */
const LOGOUT_CLEANUP_TIMEOUT_MS = 3000

/** Cómo acabó un intento de refresco. */
type RefreshOutcome = 'ok' | 'rejected' | 'transient' | 'none'

/** Lo que pide la app instalada: el email trae solo el código (spec PWA §3.3). */
export type MagicLinkDelivery = 'link' | 'code'

export interface MagicLinkRequestOptions {
  language?: string
  delivery?: MagicLinkDelivery
}

/** Lee localStorage; `undefined` si no se puede (modo privado estricto). */
function readStored(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key)
  } catch {
    return undefined
  }
}

/** Ejecuta `fn` dentro del Web Lock de refresco si el navegador lo tiene; si no, sin lock. */
async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks?.request) return fn()
  let ran = false
  try {
    return await locks.request(REFRESH_LOCK, () => {
      ran = true
      return fn()
    })
  } catch (e) {
    // El lock en sí falló (contexto sin permiso): se refresca sin él, nunca dos veces.
    if (ran) throw e
    return fn()
  }
}

/** Hooks de la PWA (`pwa/session.ts`, chunk diferido) con tope de tiempo y sin propagar errores. */
async function runSessionHook(hook: 'beforeLogout' | 'onSessionCleared'): Promise<void> {
  if (typeof window === 'undefined') return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      import('@/pwa/session').then((m) => m[hook]()),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, LOGOUT_CLEANUP_TIMEOUT_MS)
      }),
    ])
  } catch {
    // La limpieza es de cortesía: un fallo no puede dejar la sesión abierta.
  } finally {
    clearTimeout(timer)
  }
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const accessToken = ref<string | null>(localStorage.getItem(TOKEN_KEY))
  const refreshToken = ref<string | null>(localStorage.getItem(REFRESH_KEY))
  const isLoggedIn = ref(!!localStorage.getItem(TOKEN_KEY))
  const loading = ref(false)
  const error = ref<string | null>(null)
  /** Código del último fallo de login (`access_pending` → la pantalla ofrece el formulario). */
  const errorCode = ref<AuthErrorCode | null>(null)
  const isDemoMode = ref(false)
  /** Cuenta solo de crew: la guarda del router la manda a `/crew-access`. Sin campo = `full`. */
  const isCrewOnly = computed(() => user.value?.app_access === 'crew_only')

  // ─── Helpers ────────────────────────────────────────────────────────────────

  function authHeaders(opts: { json?: boolean } = {}): Record<string, string> {
    const h: Record<string, string> = {}
    if (opts.json !== false) h['Content-Type'] = 'application/json'
    if (accessToken.value) h['Authorization'] = `Bearer ${accessToken.value}`
    return h
  }

  function saveTokens(access: string, refresh: string) {
    accessToken.value = access
    refreshToken.value = refresh
    localStorage.setItem(TOKEN_KEY, access)
    localStorage.setItem(REFRESH_KEY, refresh)
    isLoggedIn.value = true
  }

  function clearSession() {
    // Quien sale no deja su user_id en el dataLayer para los eventos siguientes.
    if (user.value || isDemoMode.value) clearAnalyticsUser()
    // El estado de Google es del usuario que sale: no puede verlo el siguiente.
    useGoogleStore().reset()
    useInboxStore().reset()
    // Giras y gira activa también: la de soporte (F5-f) no puede pasar a la siguiente sesión.
    useToursStore().reset()
    // Avisos de cambios (listados, detalles con nombres y sondeo) del usuario que sale.
    useChangeNoticesStore().reset(null)
    user.value = null
    accessToken.value = null
    refreshToken.value = null
    isLoggedIn.value = false
    isDemoMode.value = false
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REFRESH_KEY)
    // La intención de plan (F7) es de quien la eligió: no puede heredarla otra sesión.
    clearPlanIntent()
  }

  /**
   * Cierre forzado (refresh caducado o revocado, o logout en otra pestaña): además de la sesión,
   * suelta la suscripción push del navegador y el badge (spec PWA §4.3, punto 5).
   */
  function expireSession() {
    const wasLoggedIn = isLoggedIn.value || accessToken.value !== null
    clearSession()
    if (wasLoggedIn) void runSessionHook('onSessionCleared')
  }

  /** Toma los tokens que otra pestaña acaba de guardar. */
  function adoptStoredTokens(refresh: string) {
    const access = readStored(TOKEN_KEY)
    accessToken.value = access ?? null
    refreshToken.value = refresh
    isLoggedIn.value = Boolean(access)
  }

  function applyLoginResponse(data: LoginResponse) {
    saveTokens(data.access_token, data.refresh_token)
    user.value = data.user
  }

  // ─── Token refresh ───────────────────────────────────────────────────────────

  let refreshPromise: Promise<RefreshOutcome> | null = null

  /**
   * Refresco con rotación (spec PWA §4.3, G3). El backend devuelve un refresh nuevo y manda el
   * viejo a la blacklist, así que dos pestañas no pueden refrescar con el mismo: se serializa con
   * un Web Lock y, dentro, se relee localStorage por si otra pestaña ya rotó. Solo un 401/400
   * cierra la sesión; un 5xx, un 429 o un fallo de red la conservan (un deploy no echa al TM).
   */
  async function refreshWithOutcome(): Promise<RefreshOutcome> {
    if (refreshPromise) return refreshPromise
    const startedWith = refreshToken.value
    refreshPromise = withRefreshLock(() => doRefresh(startedWith)).finally(() => {
      refreshPromise = null
    })
    return refreshPromise
  }

  async function doRefresh(startedWith: string | null): Promise<RefreshOutcome> {
    const stored = readStored(REFRESH_KEY)
    if (stored !== undefined && stored !== startedWith) {
      if (stored) {
        // Otra pestaña rotó mientras esperábamos el lock: su par de tokens vale.
        adoptStoredTokens(stored)
        return 'ok'
      }
      // Otra pestaña cerró la sesión.
      if (startedWith) expireSession()
      return 'rejected'
    }
    if (!startedWith) return 'none'

    let res: Response
    try {
      res = await fetch(`${API_BASE}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: startedWith }),
      })
    } catch {
      return 'transient'
    }
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        access_token?: string
        refresh_token?: string
      } | null
      if (!data?.access_token || !data.refresh_token) return 'transient'
      saveTokens(data.access_token, data.refresh_token)
      return 'ok'
    }
    if (res.status === 401 || res.status === 400) {
      // Sin Web Locks, otra pestaña pudo rotar justo antes: su token nuevo sigue valiendo.
      const again = readStored(REFRESH_KEY)
      if (again && again !== startedWith) {
        adoptStoredTokens(again)
        return 'ok'
      }
      expireSession()
      return 'rejected'
    }
    return 'transient'
  }

  async function refreshAccessToken(): Promise<boolean> {
    return (await refreshWithOutcome()) === 'ok'
  }

  // Fetch wrapper that auto-retries once after refreshing on 401.
  // Skips the JSON Content-Type header for FormData bodies (multipart uploads) —
  // the browser must set its own boundary, so we can't fix the header ourselves.
  async function fetchWithAuthOutcome(
    input: string,
    init: RequestInit = {}
  ): Promise<{ res: Response; refresh: RefreshOutcome | null }> {
    const isMultipart = init.body instanceof FormData
    const h = authHeaders({ json: !isMultipart })
    let res = await fetch(input, { ...init, headers: { ...h, ...(init.headers as Record<string, string> ?? {}) } })
    let refresh: RefreshOutcome | null = null
    if (res.status === 401 && refreshToken.value && !isDemoMode.value) {
      refresh = await refreshWithOutcome()
      if (refresh === 'ok') {
        const h2 = authHeaders({ json: !isMultipart })
        res = await fetch(input, { ...init, headers: { ...h2, ...(init.headers as Record<string, string> ?? {}) } })
      }
    }
    return { res, refresh }
  }

  async function fetchWithAuth(input: string, init: RequestInit = {}): Promise<Response> {
    return (await fetchWithAuthOutcome(input, init)).res
  }

  // ─── Sincronización entre pestañas ───────────────────────────────────────────

  /** Otra pestaña rotó o borró los tokens: los refs siguen a localStorage (spec PWA §4.3). */
  function onStorage(e: StorageEvent) {
    if (e.key !== null && e.key !== TOKEN_KEY && e.key !== REFRESH_KEY) return
    if (isDemoMode.value) return
    const access = readStored(TOKEN_KEY)
    if (access === undefined) return
    if (!access) {
      if (isLoggedIn.value || accessToken.value) expireSession()
      return
    }
    accessToken.value = access
    refreshToken.value = readStored(REFRESH_KEY) ?? null
    isLoggedIn.value = true
  }

  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)

  // ─── Google OAuth ────────────────────────────────────────────────────────────

  /**
   * Login con Google: solo identidad (`openid email profile`), sin `access_type=offline` y con
   * `prompt=select_account`. Calendar y Contactos se piden aparte, cuando el usuario conecta esa
   * función (`useGoogleIntegration().startConnect`). El `state` se genera aquí y se guarda en
   * `sessionStorage` para que el callback rechace vueltas que no empezaron en esta pestaña.
   */
  function startGoogleLogin() {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
    if (!clientId) {
      error.value = i18n.global.t('auth.errors.googleNotConfigured')
      errorCode.value = null
      return
    }
    const state = randomLoginState()
    savePending({ kind: 'login', state, createdAt: Date.now() })
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: oauthRedirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    })
    redirectTo(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
  }

  async function loginWithGoogle(code: string, redirectUri: string): Promise<void> {
    loading.value = true
    error.value = null
    errorCode.value = null
    try {
      const res = await fetch(`${API_BASE}/auth/google/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, redirect_uri: redirectUri }),
      })
      const data = await res.json()
      if (!res.ok) throw authFailure(data, 'googleAuth.callback.loginError')
      applyLoginResponse(data as LoginResponse)
      trackLogin('google', (data as LoginResponse).user.uuid)
    } catch (e) {
      error.value = authErrorMessage(e, 'auth.errors.unknown')
      errorCode.value = authErrorCode(e)
      throw e
    } finally {
      loading.value = false
    }
  }

  // ─── Magic Link ──────────────────────────────────────────────────────────────

  /**
   * Pide el acceso por email. `language` elige el idioma del email; `delivery: 'code'` (app
   * instalada) manda solo el código, sin enlace (spec PWA §3.3).
   */
  async function requestMagicLink(
    email: string,
    options: MagicLinkRequestOptions = {}
  ): Promise<void> {
    loading.value = true
    error.value = null
    errorCode.value = null
    try {
      const res = await fetch(`${API_BASE}/auth/magic-link/request/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, ...options }),
      })
      const data = await res.json()
      if (!res.ok) {
        // 400 del serializer: el handler global lo envuelve (`error.details.email`); se acepta
        // también la forma plana de DRF (`{ email: [...] }`). 429: throttle de 5 enlaces/hora.
        const invalidEmail = Boolean(data?.error?.details?.email ?? (!data?.error && data?.email))
        const key =
          res.status === 429
            ? 'auth.errors.rateLimited'
            : invalidEmail
              ? 'auth.errors.invalidEmail'
              : 'auth.errors.magicLinkSend'
        throw authFailure(data, key)
      }
    } catch (e) {
      error.value = authErrorMessage(e, 'auth.errors.unknown')
      errorCode.value = authErrorCode(e)
      throw e
    } finally {
      loading.value = false
    }
  }

  async function verifyMagicLink(token: string): Promise<void> {
    loading.value = true
    error.value = null
    errorCode.value = null
    try {
      const res = await fetch(`${API_BASE}/auth/magic-link/verify/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = await res.json()
      if (!res.ok) throw authFailure(data, 'auth.magicLink.invalidOrExpired')
      applyLoginResponse(data as LoginResponse)
      trackLogin('magic_link', (data as LoginResponse).user.uuid)
    } catch (e) {
      error.value = authErrorMessage(e, 'auth.errors.unknown')
      errorCode.value = authErrorCode(e)
      throw e
    } finally {
      loading.value = false
    }
  }

  /**
   * Entra con el código de 6 dígitos del email (spec PWA §3.3). El backend responde lo mismo que
   * `verify`. Su 400 `invalid_code` no distingue caducado, agotado o usado: un único texto.
   */
  async function verifyMagicCode(email: string, code: string): Promise<void> {
    loading.value = true
    error.value = null
    errorCode.value = null
    try {
      const res = await fetch(`${API_BASE}/auth/magic-link/verify-code/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        // 400 del serializer (envuelto por el handler global): formato del código.
        const badFormat = Boolean(data?.error?.details?.code)
        const key =
          res.status === 429
            ? 'auth.errors.rateLimited'
            : badFormat
              ? 'auth.code.format'
              : res.status === 400
                ? 'auth.code.invalid'
                : 'auth.errors.unknown'
        throw authFailure(data, key)
      }
      applyLoginResponse(data as LoginResponse)
      trackLogin('magic_code', (data as LoginResponse).user.uuid)
    } catch (e) {
      error.value = authErrorMessage(e, 'auth.errors.unknown')
      errorCode.value = authErrorCode(e)
      throw e
    } finally {
      loading.value = false
    }
  }

  // ─── Session ─────────────────────────────────────────────────────────────────

  /**
   * Valida la sesión guardada al arrancar. Con el access caducado refresca (fetchWithAuth) en vez
   * de cerrar la sesión. Solo un 401 definitivo la cierra; un fallo de red, un 5xx o un refresco
   * fallido por algo transitorio devuelven `false` y conservan los tokens (spec PWA §4.3).
   */
  async function fetchMe(): Promise<boolean> {
    if (!accessToken.value || isDemoMode.value) return isDemoMode.value
    try {
      const { res, refresh } = await fetchWithAuthOutcome(`${API_BASE}/auth/me/`)
      if (res.status === 401) {
        if (refresh !== 'transient') expireSession()
        return false
      }
      if (!res.ok) return false
      user.value = await res.json() as AuthUser
      return true
    } catch {
      return false
    }
  }

  /** Sustituye el usuario con la respuesta de la API (`useAuthProfile().updateMe`). */
  function setUser(data: AuthUser) {
    user.value = data
  }

  async function logout(): Promise<void> {
    if (!isDemoMode.value && accessToken.value) {
      // Push, cachés y badge del dispositivo, con la sesión aún válida (baja en la API). Con tope.
      await runSessionHook('beforeLogout')
      try {
        // El backend pone el refresh token en la blacklist si se lo enviamos;
        // sin él el logout solo limpia la sesión local.
        await fetch(`${API_BASE}/auth/logout/`, {
          method: 'POST',
          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken.value }),
        })
      } catch { /* ignore network errors */ }
    }
    clearSession()
  }

  // ─── Demo mode ───────────────────────────────────────────────────────────────

  function loginDemo() {
    useGoogleStore().reset()
    useInboxStore().reset()
    useChangeNoticesStore().reset(null)
    isDemoMode.value = true
    isLoggedIn.value = true
    user.value = {
      uuid: 'demo-user',
      email: 'demo@giras.pro',
      first_name: 'Demo',
      last_name: 'User',
      full_name: 'Demo User',
      phone_number: null,
      avatar: 'https://i.pravatar.cc/80?img=33',
      bio: '',
      timezone: 'UTC',
      language: 'es',
      google_id: null,
      telegram_id: null,
      is_verified: true,
      is_active: true,
      is_staff: false,
      is_superuser: false,
      app_access: 'full',
    }
    trackLogin('demo', 'demo-user')
    // Demo session is not persisted — resets on page reload
  }

  return {
    user,
    isLoggedIn,
    loading,
    error,
    errorCode,
    accessToken,
    isDemoMode,
    isCrewOnly,
    startGoogleLogin,
    loginWithGoogle,
    requestMagicLink,
    verifyMagicLink,
    verifyMagicCode,
    setUser,
    fetchMe,
    logout,
    loginDemo,
    refreshAccessToken,
    fetchWithAuth,
  }
})

// apiClient la usa sin import() en cuanto está cargada (utils/authStoreRef.ts).
registerAuthStore(useAuthStore)
