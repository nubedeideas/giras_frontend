import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import type { RouteLocationNormalized } from 'vue-router'
import esPublic from './es.public'
import { MESSAGE_SCOPES, type Locale, type MessageScope } from './scopes'

export type { Locale, MessageScope } from './scopes'
export { LOCALES } from './scopes'

// Textos por bloques (spec 2026-12-14-landing-ligera-separar-app.md §4.2): solo el bloque `public`
// en español va estático en el chunk de entrada; el resto (inglés, `pages` y `app`) se carga bajo
// demanda. Las rutas lo piden con `meta.messages` (guarda `beforeResolve` del router) y el cambio
// de idioma pasa siempre por `setLocale()`, que carga antes de cambiar: nunca se ven claves crudas.

// Module-level init runs during SSR too (vite-ssg prerender pass) — localStorage/document
// don't exist in Node, so guard them here and in the watcher below.
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem('locale')
const initialLocale: Locale = stored === 'es' || stored === 'en' ? stored : 'es'

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: 'en',
  // Tipado con los dos idiomas aunque al crearla solo lleve `es.public`: el resto llega con
  // `ensureMessages`. Sin el cast, `locale` quedaría tipado como 'es'.
  // Copia: `mergeLocaleMessage` escribe en este objeto y el módulo es.public no debe cambiar.
  messages: { es: { ...esPublic } } as Record<Locale, typeof esPublic>,
})

watch(
  () => i18n.global.locale.value,
  (l) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem('locale', l)
    if (typeof document !== 'undefined') document.documentElement.lang = l
  },
  { immediate: true }
)

type Loader = () => Promise<{ default: Record<string, unknown> }>

// Rutas literales: cada bloque sale como su propio chunk (`es.app-<hash>.js`...).
const loaders: Record<Locale, Record<MessageScope, Loader>> = {
  es: {
    public: async () => ({ default: esPublic }),
    pages: () => import('./es.pages'),
    app: () => import('./es.app'),
    marketing: () => import('./es.marketing'),
    content: () => import('./es.content'),
  },
  en: {
    public: () => import('./en.public'),
    pages: () => import('./en.pages'),
    app: () => import('./en.app'),
    marketing: () => import('./en.marketing'),
    content: () => import('./en.content'),
  },
}

/** Bloques pedidos (cargados o en vuelo) por `locale:scope`. `es:public` viene en el entry. */
const requested = new Map<string, Promise<void>>([['es:public', Promise.resolve()]])

/**
 * Carga un bloque de textos y lo fusiona en el idioma. Memoiza la promesa: dos llamadas
 * simultáneas comparten la descarga. Si falla, se olvida (la siguiente llamada reintenta) y el
 * error se propaga: la navegación falla igual que cuando falla el chunk de una vista.
 */
export function ensureMessages(locale: Locale, scope: MessageScope): Promise<void> {
  const key = `${locale}:${scope}`
  const existing = requested.get(key)
  if (existing) return existing
  const promise = loaders[locale][scope]().then((mod) => {
    i18n.global.mergeLocaleMessage(locale, mod.default)
  })
  requested.set(key, promise)
  promise.catch(() => {
    if (requested.get(key) === promise) requested.delete(key)
  })
  return promise
}

/** Bloques que necesita una ruta: `public` siempre, más `meta.messages` (sin declarar ⇒ `app`). */
export function routeScopes(to: Pick<RouteLocationNormalized, 'meta'>): MessageScope[] {
  const scopes = to.meta.messages ?? ['app']
  return ['public', ...scopes.filter((s) => s !== 'public')]
}

/** Textos de una ruta en el idioma activo. */
export function ensureRouteMessages(to: Pick<RouteLocationNormalized, 'meta'>): Promise<void> {
  const locale = i18n.global.locale.value
  return Promise.all(routeScopes(to).map((s) => ensureMessages(locale, s))).then(() => undefined)
}

let localeRequest = 0

/**
 * Cambia el idioma. Primero carga en el idioma nuevo todos los bloques pedidos en el actual y
 * solo después lo asigna, así la pantalla sigue en el idioma anterior mientras descarga. Si llegan
 * varios cambios seguidos, gana el último. Si la carga falla, el idioma no cambia y no se avisa
 * (spec §4.4, decisión P2); la siguiente llamada lo reintenta.
 */
export async function setLocale(locale: Locale): Promise<void> {
  const request = ++localeRequest
  const done = new Set<MessageScope>()
  try {
    // En bucle: si mientras tanto una navegación pide otro bloque en el idioma actual, también
    // se carga en el nuevo antes de cambiar.
    for (;;) {
      const current = i18n.global.locale.value
      const pending = MESSAGE_SCOPES.filter(
        (s) => (s === 'public' || requested.has(`${current}:${s}`)) && !done.has(s)
      )
      if (!pending.length) break
      await Promise.all(pending.map((s) => ensureMessages(locale, s)))
      if (request !== localeRequest) return
      for (const s of pending) done.add(s)
    }
  } catch {
    return
  }
  if (request !== localeRequest) return
  i18n.global.locale.value = locale
}

export default i18n
