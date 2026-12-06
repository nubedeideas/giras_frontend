import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { ApiError } from '@/utils/apiClient'
import {
  periodKey,
  periodQuery,
  responsePeriod,
  type AdminPeriod,
  type CostsPeriod,
  type CostsPeriodQuery,
} from '@/utils/adminPeriod'

/** Periodo que devolvió una sección (lo adopta `CostsTab`). */
export interface ServerPeriodInfo {
  period: CostsPeriod
  /** Día UTC del servidor (`period.today`); `null` con un backend sin bloque `period`. */
  today: string | null
  /** La petición fue sin periodo: es el periodo por defecto del servidor (mes en curso). */
  isDefault: boolean
}

interface Options<T> {
  /** Periodo que manda `CostsTab`; `null` hasta conocer el del servidor (petición sin periodo). */
  period: () => CostsPeriod | null
  /** Periodo por defecto del servidor ya adoptado por `CostsTab`. */
  serverPeriod: () => CostsPeriod | null | undefined
  fetch: (query?: CostsPeriodQuery) => Promise<T>
  fallbackError: () => string
  onServerPeriod: (info: ServerPeriodInfo) => void
  /** 400 del backend con un periodo explícito (p. ej. un enlace con fechas futuras). */
  onInvalidPeriod: (key: string) => void
}

/**
 * Carga de una sección de Costes (spec 2026-12-06 panel admin ajustes, §4.1): cada sección pide
 * por su cuenta, con guardia de respuesta obsoleta, y avisa a `CostsTab` del periodo que devolvió
 * el servidor. Cuando `CostsTab` adopta el periodo por defecto del servidor, la petición sin
 * periodo ya es (o será) de ese periodo y no se repite; «Reintentar» repite la última petición
 * (o la del periodo adoptado).
 */
export function useCostsPeriodSection<
  T extends { month: string | null; period?: AdminPeriod | null },
>(opts: Options<T>) {
  const data = ref(null) as Ref<T | null>
  const loading = ref(false)
  const loadError = ref('')
  let request = 0
  let lastKey = periodKey(opts.period())
  let lastPeriod = opts.period()

  async function load(target: CostsPeriod | null = opts.period()) {
    const id = ++request
    lastKey = periodKey(target)
    lastPeriod = target
    loading.value = true
    loadError.value = ''
    try {
      const res = await opts.fetch(target ? periodQuery(target) : undefined)
      if (id !== request) return
      data.value = res
      const period = responsePeriod(res)
      if (period) {
        opts.onServerPeriod({ period, today: res.period?.today ?? null, isDefault: !target })
      }
    } catch (e) {
      if (id !== request) return
      data.value = null
      loadError.value = e instanceof Error && e.message ? e.message : opts.fallbackError()
      if (target && e instanceof ApiError && e.status === 400) {
        opts.onInvalidPeriod(periodKey(target))
      }
    } finally {
      if (id === request) loading.value = false
    }
  }

  watch(
    () => periodKey(opts.period()),
    (key) => {
      if (key === lastKey) return
      if (lastKey === '' && key === periodKey(opts.serverPeriod())) {
        lastKey = key
        lastPeriod = opts.period()
        return
      }
      void load(opts.period())
    }
  )

  onMounted(() => load())
  onBeforeUnmount(() => {
    request++
  })

  function retry() {
    void load(lastPeriod)
  }

  return { data, loading, loadError, load, retry }
}
