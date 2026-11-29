import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToursStore } from '@/stores/tours'

/** Parámetros del OAuth que se conservan para `GoogleConnectNotice`; el resto de la vuelta se quita. */
const OAUTH_NOTICE_KEYS = ['google_connect', 'purpose', 'reason']

/**
 * Ruta a la que vuelve "Conectar Google Sheets" desde el modal Importar (F4 §4.5): la actual con
 * `?import=sheets&tour=<uuid>` (la gira activa vive solo en memoria y se pierde con la redirección)
 * y sin restos de una vuelta anterior.
 */
export function sheetsReturnTo(fullPath: string, tourUuid: string): string {
  return importReturnTo(fullPath, tourUuid, 'sheets')
}

/**
 * F5b-1 (§4.2): ruta a la que vuelve "Conectar Google Calendar" desde el alta de la vinculación:
 * la indicada con `?import=google&tour=<uuid>`, que reabre el modal Importar en Google Calendar.
 */
export function googleCalendarReturnTo(fullPath: string, tourUuid: string): string {
  return importReturnTo(fullPath, tourUuid, 'google')
}

function importReturnTo(fullPath: string, tourUuid: string, value: 'sheets' | 'google'): string {
  const url = new URL(fullPath, 'http://giras.local')
  for (const key of OAUTH_NOTICE_KEYS) url.searchParams.delete(key)
  url.searchParams.set('import', value)
  url.searchParams.set('tour', tourUuid)
  return `${url.pathname}${url.search}`
}

export interface ImportReturnOptions {
  /** El modal Importar ya se puede abrir (gira activa cargada, admin, fuera de la demo). */
  ready: () => boolean
  /** Abre el modal Importar en el formulario de la hoja. */
  onSheets: () => void
  /**
   * F5b-1: abre el modal Importar en "Google Calendar" (`?import=google`). Sin él, la vista no
   * gestiona esa vuelta y el parámetro no se toca.
   */
  onGoogle?: () => void
}

/**
 * Vuelta del OAuth de "Conectar Google Sheets" (o, F5b-1, "Conectar Google Calendar") a una vista
 * que monta `ImportDropModal` (`?import=sheets|google&tour=<uuid>`): quita esos dos parámetros de
 * la URL al montar, activa la gira de la vuelta en cuanto la lista de giras está cargada y, cuando
 * `ready()`, abre el formulario una sola vez. Cualquier otro valor de `import` no se toca (lo
 * gestiona la vista).
 */
export function useImportReturn(opts: ImportReturnOptions) {
  const route = useRoute()
  const router = useRouter()
  const toursStore = useToursStore()

  const kind = route.query.import
  const onOpen =
    kind === 'sheets' ? opts.onSheets : kind === 'google' ? opts.onGoogle : undefined
  if (!onOpen) return
  const tourUuid = typeof route.query.tour === 'string' && route.query.tour ? route.query.tour : null
  let pending = true
  void router.replace({ query: { ...route.query, import: undefined, tour: undefined } })

  const stop = watch(
    () => [toursStore.tours.length, toursStore.activeTour?.uuid, opts.ready()] as const,
    () => {
      if (!pending) return
      if (tourUuid && toursStore.activeTour?.uuid !== tourUuid) {
        // Hasta que la lista de giras llegue no se puede activar: se espera a la siguiente vuelta.
        if (!toursStore.setActiveTourByUuid(tourUuid)) return
      }
      if (!opts.ready()) return
      pending = false
      onOpen()
      queueMicrotask(() => stop())
    },
    { immediate: true }
  )
}
