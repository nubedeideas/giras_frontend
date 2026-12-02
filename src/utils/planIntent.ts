/**
 * Intención de plan elegida en la landing (`/login?plan=…`, F7). Vive en `localStorage` y no en
 * `sessionStorage` porque el enlace mágico se abre desde el correo en otra pestaña. Caduca a las
 * 24 h; se consume al abrir el modal de planes y se borra al cerrar sesión o al descartar el
 * asistente sin crear gira.
 */
import { ref } from 'vue'

export const PLAN_INTENT_KEY = 'giras.planIntent'
export const PLAN_INTENT_MAX_AGE_MS = 24 * 60 * 60 * 1000

export type PlanIntentCode = 'starter' | 'premium' | 'custom'

const CODES: readonly PlanIntentCode[] = ['starter', 'premium', 'custom']

/** Nombres propios de los planes (no se traducen). */
export const PLAN_INTENT_NAMES: Record<PlanIntentCode, string> = {
  starter: 'Starter',
  premium: 'Premium',
  custom: 'Custom',
}

/** Solo los tres códigos contratables, en minúsculas exactas; cualquier otra cosa → `null`. */
export function parsePlanIntent(value: unknown): PlanIntentCode | null {
  return typeof value === 'string' && (CODES as readonly string[]).includes(value)
    ? (value as PlanIntentCode)
    : null
}

/** `localStorage` o `null` (prerender de vite-ssg, almacenamiento bloqueado). */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * Se incrementa en cada `savePlanIntent`. `/login?plan=…` estando ya en `/home` es una navegación
 * duplicada (la ruta no cambia): `PlanIntentHost` observa esta señal para abrir el modal igual.
 */
export const planIntentVersion = ref(0)

export function savePlanIntent(code: PlanIntentCode, now = Date.now()): void {
  try {
    storage()?.setItem(PLAN_INTENT_KEY, JSON.stringify({ plan: code, savedAt: now }))
  } catch {
    // Almacenamiento lleno o bloqueado: sin intención, el usuario elige el plan en Ajustes.
  }
  planIntentVersion.value++
}

export function clearPlanIntent(): void {
  try {
    storage()?.removeItem(PLAN_INTENT_KEY)
  } catch {
    // nada que limpiar
  }
}

/** Lee la intención sin consumirla. Si está caducada o corrupta, la borra y devuelve `null`. */
export function peekPlanIntent(now = Date.now()): PlanIntentCode | null {
  let raw: string | null = null
  try {
    raw = storage()?.getItem(PLAN_INTENT_KEY) ?? null
  } catch {
    return null
  }
  if (raw === null) return null
  try {
    const data = JSON.parse(raw) as { plan?: unknown; savedAt?: unknown } | null
    const code = parsePlanIntent(data?.plan)
    const savedAt = typeof data?.savedAt === 'number' ? data.savedAt : NaN
    const age = now - savedAt
    if (code && Number.isFinite(age) && age >= 0 && age <= PLAN_INTENT_MAX_AGE_MS) return code
  } catch {
    // JSON corrupto: se trata como sin intención.
  }
  clearPlanIntent()
  return null
}
