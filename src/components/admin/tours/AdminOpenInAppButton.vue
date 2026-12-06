<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { useToursStore } from '@/stores/tours'
import { ApiError } from '@/utils/apiClient'

/**
 * F5-f del panel admin: «Abrir en la app». Activa la gira en la sesión del staff (solo en memoria,
 * `useToursStore().openTourAsStaff`) y lleva a `/home`. Con 403 o 404 pinta el aviso y la gira
 * activa no cambia. El padre lo monta solo para staff o superusuario.
 */
const props = defineProps<{ uuid: string }>()

const { t } = useI18n()
const router = useRouter()
const toursStore = useToursStore()

const opening = ref(false)
const error = ref('')

watch(
  () => props.uuid,
  () => {
    error.value = ''
  }
)

function errorKey(e: unknown): string {
  if (e instanceof ApiError && e.status === 404) return 'admin.tours.openInApp.notFound'
  if (e instanceof ApiError && e.status === 403) return 'admin.tours.openInApp.forbidden'
  return 'admin.tours.openInApp.error'
}

async function open() {
  if (opening.value) return
  opening.value = true
  error.value = ''
  try {
    await toursStore.openTourAsStaff(props.uuid)
    await router.push('/home')
  } catch (e) {
    error.value = t(errorKey(e))
  } finally {
    opening.value = false
  }
}
</script>

<template>
  <div>
    <BtnSecondary
      small
      type="button"
      class="disabled:opacity-50 disabled:cursor-not-allowed"
      :disabled="opening"
      data-testid="admin-tour-open-in-app"
      @click="open"
    >
      {{ opening ? t('admin.tours.openInApp.opening') : t('admin.tours.openInApp.button') }}
    </BtnSecondary>
    <p
      v-if="error"
      role="alert"
      class="mt-1.5 text-[13px] text-failed-fg"
      data-testid="admin-tour-open-in-app-error"
    >
      {{ error }}
    </p>
  </div>
</template>
