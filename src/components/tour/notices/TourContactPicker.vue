<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotifications, type ContactListItem } from '@/composables/useNotifications'
import { changeNoticeErrorMessage } from '@/utils/changeNotices'

/**
 * Buscador de contactos **de la gira** (spec 2026-12-19, §5.15 y §5.16, decisión Q1): `GET
 * /api/contacts/?tour=&search=` ya filtra por relación con la gira y contacto confirmado. Mínimo
 * 2 letras, espera de 300 ms y guardia de respuesta obsoleta. No enseña teléfonos ni emails.
 */
const props = defineProps<{
  tourUuid: string
  /** Contactos que ya están (no se ofrecen). */
  excludeUuids?: string[]
  disabled?: boolean
  inputId?: string
  /** Filtro adicional (p. ej. por nombre cuando no se conoce el uuid). */
  filter?: (contact: ContactListItem) => boolean
}>()
const emit = defineEmits<{ pick: [contact: ContactListItem] }>()

const { t } = useI18n()
const notifApi = useNotifications()

const MIN_CHARS = 2
const query = ref('')
const results = ref<ContactListItem[]>([])
const loading = ref(false)
const error = ref('')
const searched = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null
let request = 0

const available = computed(() => {
  const present = new Set(props.excludeUuids ?? [])
  return results.value.filter(
    (c) => !present.has(c.uuid) && (props.filter ? props.filter(c) : true)
  )
})

const tooShort = computed(() => query.value.trim().length < MIN_CHARS)

watch(query, (q) => {
  if (timer) clearTimeout(timer)
  const text = q.trim()
  request++
  error.value = ''
  if (text.length < MIN_CHARS) {
    results.value = []
    loading.value = false
    searched.value = false
    return
  }
  loading.value = true
  const req = request
  timer = setTimeout(async () => {
    try {
      const res = await notifApi.listGlobalContacts(text, props.tourUuid)
      if (req !== request) return
      results.value = res
      searched.value = true
    } catch (e) {
      if (req !== request) return
      results.value = []
      error.value = changeNoticeErrorMessage(e, t, 'recipients.loadError')
    } finally {
      if (req === request) loading.value = false
    }
  }, 300)
})

function pick(c: ContactListItem) {
  emit('pick', c)
}

onBeforeUnmount(() => {
  request++
  if (timer) clearTimeout(timer)
})
</script>

<template>
  <div data-test="tour-contact-picker">
    <input
      :id="inputId"
      v-model="query"
      type="search"
      autocomplete="off"
      :disabled="disabled"
      :placeholder="t('notices.changes.recipients.searchPlaceholder')"
      :aria-label="t('notices.changes.recipients.searchPlaceholder')"
      class="w-full min-h-[44px] lg:min-h-0 bg-bg-3 border border-line rounded-sm px-2.5 py-2 text-[15px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50"
      data-test="tour-contact-search"
    >
    <p
      v-if="tooShort && query.trim().length > 0"
      class="text-[13px] text-ink-2 mt-1"
      data-test="tour-contact-min-chars"
    >
      {{ t('notices.changes.recipients.minChars') }}
    </p>
    <div
      v-else-if="loading"
      class="space-y-1 mt-1.5"
      data-test="tour-contact-loading"
    >
      <div class="h-9 bg-bg-4 rounded-sm animate-pulse" />
      <div class="h-9 bg-bg-4 rounded-sm animate-pulse" />
    </div>
    <p
      v-else-if="error"
      class="text-[13px] text-failed-fg mt-1"
      role="alert"
      data-test="tour-contact-error"
    >
      {{ error }}
    </p>
    <p
      v-else-if="searched && available.length === 0"
      class="text-[13px] text-ink-2 mt-1"
      data-test="tour-contact-empty"
    >
      {{ t('notices.changes.recipients.noResults') }}
    </p>
    <ul
      v-else-if="available.length"
      class="mt-1.5 space-y-1 max-h-56 overflow-y-auto"
    >
      <li
        v-for="c in available"
        :key="c.uuid"
      >
        <button
          type="button"
          class="w-full text-left min-h-[44px] lg:min-h-0 bg-bg-2 hover:bg-bg-4 border border-line rounded-sm px-2.5 py-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :disabled="disabled"
          data-test="tour-contact-option"
          @click="pick(c)"
        >
          <span class="block text-[14px] text-ink truncate">{{ c.full_name || `${c.first_name} ${c.last_name}`.trim() }}</span>
          <span
            v-if="c.role?.name"
            class="block text-[12px] text-ink-2 truncate"
          >{{ c.role.name }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
