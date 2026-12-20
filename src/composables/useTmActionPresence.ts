import { getCurrentScope, onScopeDispose, readonly, ref } from 'vue'
import { useTmActions, type TmPresence, type TmPresenceState } from '@/composables/useTmActions'

/**
 * Presencia en una acción del TM (spec 2026-12-19-conector-acciones-tm-whatsapp §5.4 y §7.3).
 * Mientras el TM tiene la acción abierta y la pestaña visible, la cuenta atrás de la ejecución
 * automática queda en pausa (como mucho hasta `hard_deadline_at`):
 *
 * - `start(uuid)` manda `open` y un `heartbeat` cada `heartbeat_seconds` (60 por defecto; manda
 *   el valor de la API) solo con `document.visibilityState === 'visible'`.
 * - Al ocultarse la pestaña o en `pagehide`, `closed` con `fetch` `keepalive`; al volver a verse,
 *   otra vez `open`.
 * - `stop()` (y el desmontaje del componente que lo usa) manda `closed` con `keepalive`.
 * - Si la API responde con la acción ya no `pending`, se para sin mandar nada más: quien lo usa
 *   lee `state.status` y refresca la vista.
 *
 * Un fallo de red no se enseña: si no hay latido, el backend reanuda solo a los 180 s.
 * Temporizadores inyectables para los tests (`vi.useFakeTimers`).
 */

export const DEFAULT_HEARTBEAT_SECONDS = 60

export interface PresenceTimers {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}

const defaultTimers: PresenceTimers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
}

export function useTmActionPresence(options: { timers?: PresenceTimers } = {}) {
  const timers = options.timers ?? defaultTimers
  const { presence } = useTmActions()

  const state = ref<TmPresence | null>(null)
  const active = ref(false)

  let uuid: string | null = null
  let seconds = DEFAULT_HEARTBEAT_SECONDS
  let timer: unknown = null

  const visible = () =>
    typeof document === 'undefined' || document.visibilityState === 'visible'

  function clearTimer() {
    if (timer !== null) timers.clearInterval(timer)
    timer = null
  }

  function schedule() {
    clearTimer()
    timer = timers.setInterval(tick, seconds * 1000)
  }

  function apply(res: TmPresence) {
    state.value = res
    if (res.status !== 'pending') {
      halt()
      return
    }
    const next = res.heartbeat_seconds
    if (Number.isFinite(next) && next > 0 && next !== seconds) {
      seconds = next
      if (timer !== null) schedule()
    }
  }

  async function send(s: TmPresenceState, keepalive = false) {
    const id = uuid
    if (!id) return
    try {
      const res = await presence(id, s, { keepalive })
      // Otra acción (o ninguna) desde que salió la petición: la respuesta ya no aplica.
      if (id !== uuid || !res) return
      // Un `closed` no reabre nada: solo se guarda el último estado conocido.
      if (s === 'closed') state.value = res
      else if (active.value) apply(res)
    } catch {
      // Sin latido, el backend reanuda solo (TM_ACTION_PAUSE_IDLE_SECONDS).
    }
  }

  function tick() {
    if (!active.value || !visible()) return
    void send('heartbeat')
  }

  function onVisibility() {
    if (!active.value) return
    if (visible()) {
      void send('open')
      schedule()
    } else {
      clearTimer()
      void send('closed', true)
    }
  }

  function onPageHide() {
    if (!active.value) return
    clearTimer()
    void send('closed', true)
  }

  function listen(on: boolean) {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    const method = on ? 'addEventListener' : 'removeEventListener'
    document[method]('visibilitychange', onVisibility)
    window[method]('pagehide', onPageHide)
  }

  /** Para temporizadores y escuchas sin mandar nada. */
  function halt() {
    if (!active.value) return
    active.value = false
    clearTimer()
    listen(false)
  }

  /** Empieza la presencia en una acción (para la anterior, si la había). */
  function start(actionUuid: string, heartbeatSeconds?: number) {
    if (active.value) stop()
    uuid = actionUuid
    seconds =
      heartbeatSeconds && heartbeatSeconds > 0 ? heartbeatSeconds : DEFAULT_HEARTBEAT_SECONDS
    active.value = true
    listen(true)
    if (visible()) {
      void send('open')
      schedule()
    }
  }

  /** Sale de la acción: `closed` con `keepalive` si seguía activa. */
  function stop() {
    if (!active.value) return
    halt()
    void send('closed', true)
  }

  if (getCurrentScope()) onScopeDispose(stop)

  return { state: readonly(state), active: readonly(active), start, stop }
}
