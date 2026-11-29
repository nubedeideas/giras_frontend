import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import i18n from '@/i18n'
import {
  useActivityProposals,
  type ActivityProposal,
  type ActivityProposalAcceptBody,
  type ActivityProposalEdits,
  type ActivityProposalAcceptResult,
} from '@/composables/useActivityProposals'
import { toActivityListItem } from '@/composables/useActivities'
import { useActivitiesStore } from '@/stores/activities'
import { isForbidden } from '@/utils/reminders'
import {
  isProposalConflict,
  proposalErrorCode,
  sortProposals,
} from '@/utils/activityProposals'

/**
 * Propuestas de actividades de la gira activa (fase 2b, spec 2026-11-29 §4.2.3): las comparten el
 * bloque de «Hoy» y el panel de Mi Gira › Datos. Las llamadas las hace `useActivityProposals`.
 *
 * - `load` lleva guard de petición: al cambiar de gira solo cuenta la última respuesta.
 * - 403/404 = «no aplica» (no admin, gira no visible): sin propuestas y sin error visible.
 * - `accept`/`reject` quitan la propuesta al terminar bien. Un 409 (`not_suggested`,
 *   `proposal_stale`) deja `actionError = activityProposals.stale` y recarga la lista.
 */
export const useActivityProposalsStore = defineStore('activityProposals', () => {
  const api = useActivityProposals()

  const tourUuid = ref<string | null>(null)
  const items = ref<ActivityProposal[]>([])
  const loaded = ref(false)
  const loading = ref(false)
  /** Último error de carga (no 403/404); `null` tras un éxito. */
  const error = ref<unknown>(null)
  /** uuids con una acción en curso. */
  const busy = ref(new Set<string>())
  /** Error de la última acción (ya traducido). */
  const actionError = ref('')
  /** Título de la última actividad creada al aceptar (aviso de éxito). */
  const lastCreated = ref('')

  let request = 0

  const count = computed(() => items.value.length)

  function reset(uuid: string | null) {
    request++
    tourUuid.value = uuid
    items.value = []
    loaded.value = false
    loading.value = false
    error.value = null
    busy.value = new Set()
    actionError.value = ''
    lastCreated.value = ''
  }

  /** La gira `uuid` está cargada (o cargándose) en el store. */
  function isLoadingOrLoaded(uuid: string): boolean {
    return tourUuid.value === uuid && (loaded.value || loading.value)
  }

  /** Carga las propuestas de la gira. Nunca lanza: el error queda en `error`. */
  async function load(uuid: string, { force = false }: { force?: boolean } = {}): Promise<void> {
    if (tourUuid.value !== uuid) reset(uuid)
    else if (!force && (loaded.value || loading.value)) return
    const req = ++request
    loading.value = true
    error.value = null
    try {
      const list = await api.list(uuid)
      if (req !== request) return
      items.value = sortProposals(list.filter((p) => p.status === 'suggested'))
      loaded.value = true
    } catch (e) {
      if (req !== request) return
      items.value = []
      if (isForbidden(e)) {
        loaded.value = true
      } else {
        error.value = e
      }
    } finally {
      if (req === request) loading.value = false
    }
  }

  /** Olvida lo cargado: la próxima `load` vuelve a pedir. */
  function invalidate() {
    reset(null)
  }

  function setBusy(uuid: string, on: boolean) {
    const next = new Set(busy.value)
    if (on) next.add(uuid)
    else next.delete(uuid)
    busy.value = next
  }

  function remove(uuid: string) {
    items.value = items.value.filter((p) => p.uuid !== uuid)
  }

  function actionErrorText(e: unknown): string {
    const code = proposalErrorCode(e)
    return code
      ? i18n.global.t(`activityProposals.errors.${code}`)
      : i18n.global.t('activityProposals.actionError')
  }

  /**
   * 409: la propuesta ya no estaba pendiente o cambió al revalidarla (p. ej. sus horas). Aviso y
   * recarga de la gira en la que se pidió.
   */
  function onConflict(tour: string | null) {
    actionError.value = i18n.global.t('activityProposals.stale')
    if (tour && tourUuid.value === tour) void load(tour, { force: true })
  }

  /**
   * Crea la actividad de la propuesta. La añade al store de actividades (si tiene cargada esta
   * gira, o todas) y devuelve el resultado. Lanza el error para que quien llama decida; con
   * `inlineErrors` (modal de edición), solo el 409 llega a `actionError`: el resto lo pinta el
   * modal, que sigue abierto, y no se repite en el bloque de detrás.
   *
   * `proposal` es la propuesta tal como la mostró la lista: sus `scheduled_at`/`end_at` van como
   * `expected_*` para que el backend responda 409 `proposal_stale` si las horas se movieron.
   */
  async function accept(
    proposal: ActivityProposal,
    edits: ActivityProposalEdits = {},
    { inlineErrors = false }: { inlineErrors?: boolean } = {}
  ): Promise<ActivityProposalAcceptResult> {
    const uuid = proposal.uuid
    const body: ActivityProposalAcceptBody = {
      ...edits,
      expected_scheduled_at: proposal.scheduled_at,
      expected_end_at: proposal.end_at ?? null,
    }
    const tour = tourUuid.value
    setBusy(uuid, true)
    actionError.value = ''
    lastCreated.value = ''
    try {
      const result = await api.accept(uuid, body)
      if (tourUuid.value === tour) {
        remove(uuid)
        lastCreated.value = result.activity.title
      }
      const activities = useActivitiesStore()
      if (activities.loadedTourUuid === tour || activities.loadedTourUuid === null) {
        // `addActivity` recarga además estas propuestas: el backend ya ha recalculado.
        activities.addActivity(toActivityListItem(result.activity))
      }
      return result
    } catch (e) {
      if (tourUuid.value === tour) {
        if (isProposalConflict(e)) onConflict(tour)
        else if (!inlineErrors) actionError.value = actionErrorText(e)
      }
      throw e
    } finally {
      setBusy(uuid, false)
    }
  }

  /** Descarta la propuesta. `true` si se descartó. No lanza: el error queda en `actionError`. */
  async function reject(uuid: string): Promise<boolean> {
    const tour = tourUuid.value
    setBusy(uuid, true)
    actionError.value = ''
    lastCreated.value = ''
    try {
      await api.reject(uuid)
      if (tourUuid.value === tour) remove(uuid)
      return true
    } catch (e) {
      if (tourUuid.value === tour) {
        if (isProposalConflict(e)) onConflict(tour)
        else actionError.value = actionErrorText(e)
      }
      return false
    } finally {
      setBusy(uuid, false)
    }
  }

  function clearMessages() {
    actionError.value = ''
    lastCreated.value = ''
  }

  return {
    tourUuid,
    items,
    count,
    loaded,
    loading,
    error,
    busy,
    actionError,
    lastCreated,
    reset,
    isLoadingOrLoaded,
    load,
    invalidate,
    accept,
    reject,
    clearMessages,
  }
})

