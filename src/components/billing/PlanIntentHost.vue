<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ChoosePlanModal from '@/components/modals/ChoosePlanModal.vue'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { usePlanUsageStore } from '@/stores/planUsage'
import {
  clearPlanIntent,
  peekPlanIntent,
  planIntentVersion,
  type PlanIntentCode,
} from '@/utils/planIntent'
import type { Tour } from '@/types'

/**
 * F7: abre «Elegir plan» con el plan que el visitante eligió en la landing (`giras.planIntent`).
 * Se intenta al cargar las giras y al llegar a `/home`; el asistente de onboarding lo abre para
 * la gira creada con `openForTour`. La intención se consume al abrir el modal (una sola vez).
 */
const props = defineProps<{ toursLoaded: boolean; wizardVisible: boolean }>()

const route = useRoute()
const auth = useAuthStore()
const toursStore = useToursStore()
const planUsage = usePlanUsageStore()

const show = ref(false)
const tourUuid = ref('')
const options = ref<Array<{ uuid: string; name: string }>>([])
const preselected = ref<PlanIntentCode | null>(null)

/** Selector solo con más de una gira elegible. */
const tourOptions = computed(() => (options.value.length > 1 ? options.value : undefined))

/**
 * Starter/Premium: giras que el usuario administra (`change-plan` exige IsTourAdmin). Custom:
 * solo giras propias (el pool y el pago son del propietario; el retorno del pago daría 404 a un
 * admin que no lo es).
 */
function eligibleTours(code: PlanIntentCode, candidates: Tour[]): Tour[] {
  if (code === 'custom') {
    const email = auth.user?.email?.toLowerCase()
    return email ? candidates.filter((t) => t.owner_email?.toLowerCase() === email) : []
  }
  return candidates.filter((t) => t.current_user_is_admin)
}

function openWith(code: PlanIntentCode, candidates: Tour[], trusted = false): boolean {
  const eligible = trusted ? candidates : eligibleTours(code, candidates)
  if (eligible.length === 0) {
    clearPlanIntent()
    console.info('[PlanIntent] sin giras elegibles')
    return false
  }
  clearPlanIntent()
  const active = toursStore.activeTour
  const initial = active && eligible.some((t) => t.uuid === active.uuid) ? active : eligible[0]
  tourUuid.value = initial.uuid
  options.value = eligible.map((t) => ({ uuid: t.uuid, name: t.name }))
  preselected.value = code
  show.value = true
  return true
}

function tryOpen() {
  if (show.value || auth.isDemoMode) return
  if (!props.toursLoaded || props.wizardVisible) return
  const code = peekPlanIntent()
  if (!code) return
  // Fuera de /home se espera: se reintenta al llegar.
  if (route.name !== 'home') return
  // Sin giras lo resuelve el asistente (openForTour al terminar).
  if (toursStore.tours.length === 0) return
  openWith(code, toursStore.tours)
}

/** Tras el asistente: el modal para la gira recién creada (siempre del usuario). */
function openForTour(uuid: string): boolean {
  if (auth.isDemoMode || show.value) return false
  const code = peekPlanIntent()
  if (!code) return false
  const tour = toursStore.tours.find((t) => t.uuid === uuid)
  if (!tour) return false
  // La gira la acaba de crear el usuario en el asistente: es suya y la administra (también
  // vale para Custom), aunque la respuesta de creación no traiga `owner_email`.
  return openWith(code, [tour], true)
}

function onClose() {
  show.value = false
  planUsage.invalidate()
}

watch(
  // `planIntentVersion`: intención guardada con `/login?plan=…` estando ya en `/home`.
  () => [props.toursLoaded, props.wizardVisible, route.name, planIntentVersion.value] as const,
  () => tryOpen(),
  { immediate: true }
)

defineExpose({ openForTour })
</script>

<template>
  <ChoosePlanModal
    v-if="show"
    :show="show"
    :tour-uuid="tourUuid"
    :tour-options="tourOptions"
    :preselected-plan-code="preselected"
    @close="onClose"
    @changed="planUsage.invalidate()"
  />
</template>
