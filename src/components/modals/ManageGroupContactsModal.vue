<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { useNotifications, type ContactListItem } from '@/composables/useNotifications'
import { useNotificationGroups } from '@/composables/useNotificationGroups'
import { notificationManageErrorKey, rejectedContactUuids } from '@/utils/notificationErrors'

const props = defineProps<{ show: boolean; groupUuid: string | null }>()
const emit = defineEmits<{ close: []; saved: [contactCount: number] }>()

const { t } = useI18n()
const notifApi = useNotifications()
const groupsApi = useNotificationGroups()

const groupName = ref('')
const originalUuids = ref<Set<string>>(new Set())
const contacts = ref<ContactListItem[]>([])
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const selected = ref<Set<string>>(new Set())
const saving = ref(false)
const saveError = ref('')
/** Contactos que el backend rechazó por no ser de la gira (400 `contact_not_in_tour`). */
const rejected = ref<Set<string>>(new Set())
/**
 * Total del grupo si un guardado se aplicó a medias (el `add` salió y el `remove` no): al cerrar
 * se emite `saved` con él para que el padre no se quede con el recuento viejo.
 */
const partialTotal = ref<number | null>(null)

// ─── Roles ────────────────────────────────────────────────────────────────────

const availableRoles = computed(() => {
  const seen = new Map<string, { uuid: string; name: string; color: string }>()
  for (const c of contacts.value) {
    if (c.role && !seen.has(c.role.uuid)) {
      seen.set(c.role.uuid, { uuid: c.role.uuid, name: c.role.name, color: c.role.color })
    }
  }
  return [...seen.values()]
})

function roleStats(roleUuid: string) {
  const roleContacts = contacts.value.filter((c) => c.role?.uuid === roleUuid)
  const selectedCount = roleContacts.filter((c) => selected.value.has(c.uuid)).length
  return { total: roleContacts.length, selectedCount }
}

function roleSelectionState(roleUuid: string): 'none' | 'partial' | 'all' {
  const { total, selectedCount } = roleStats(roleUuid)
  if (selectedCount === 0) return 'none'
  if (selectedCount === total) return 'all'
  return 'partial'
}

function toggleRoleSelection(roleUuid: string) {
  const roleContacts = contacts.value.filter((c) => c.role?.uuid === roleUuid)
  const state = roleSelectionState(roleUuid)
  if (state === 'all') {
    roleContacts.forEach((c) => selected.value.delete(c.uuid))
  } else {
    roleContacts.forEach((c) => selected.value.add(c.uuid))
  }
  selected.value = new Set(selected.value)
}

// ─── Filtered contact list ────────────────────────────────────────────────────

const filtered = computed(() => {
  const q = search.value.toLowerCase()
  if (!q) return contacts.value
  return contacts.value.filter(
    (c) =>
      c.full_name.toLowerCase().includes(q) ||
      (c.company_name ?? '').toLowerCase().includes(q) ||
      (c.primary_email ?? '').toLowerCase().includes(q) ||
      (c.primary_phone ?? '').includes(q),
  )
})

// ─── Init ─────────────────────────────────────────────────────────────────────

watch(
  () => [props.show, props.groupUuid] as const,
  async ([show, uuid]) => {
    if (show && uuid) {
      search.value = ''
      saveError.value = ''
      rejected.value = new Set()
      partialTotal.value = null
      await load(uuid)
    }
  },
)

async function load(uuid: string) {
  loading.value = true
  loadError.value = ''
  try {
    const [group, allContacts] = await Promise.all([
      groupsApi.getGroup(uuid),
      notifApi.listGlobalContacts(),
    ])
    groupName.value = group.name
    originalUuids.value = new Set(group.contacts.map((c) => c.uuid))
    selected.value = new Set(originalUuids.value)
    contacts.value = allContacts
  } catch (e) {
    loadError.value = t(notificationManageErrorKey(e) ?? 'notif.groupContacts.loadError')
  } finally {
    loading.value = false
  }
}

// ─── Individual toggle ────────────────────────────────────────────────────────

function toggle(uuid: string) {
  if (selected.value.has(uuid)) selected.value.delete(uuid)
  else selected.value.add(uuid)
  selected.value = new Set(selected.value)
}

// ─── Save (diff against original membership) ─────────────────────────────────

function close() {
  if (partialTotal.value !== null) emit('saved', partialTotal.value)
  else emit('close')
}

function errorText(e: unknown, fallbackKey: string): string {
  return t(notificationManageErrorKey(e) ?? fallbackKey)
}

/**
 * Se aplica en serie: primero `add`, luego `remove`. Un 400 en `add` no añade ninguno (el
 * backend valida antes de tocar el grupo), así que no se llega a quitar nada; si falla el
 * `remove`, las altas ya están hechas y se dice así.
 */
async function save() {
  if (!props.groupUuid) return
  saving.value = true
  saveError.value = ''
  rejected.value = new Set()
  const toAdd = [...selected.value].filter((uuid) => !originalUuids.value.has(uuid))
  const toRemove = [...originalUuids.value].filter((uuid) => !selected.value.has(uuid))
  let total = originalUuids.value.size
  if (toAdd.length > 0) {
    try {
      const res = await groupsApi.addContacts(props.groupUuid, toAdd)
      total = res.total_contacts
    } catch (e) {
      rejected.value = new Set(rejectedContactUuids(e))
      saveError.value = `${errorText(e, 'notif.groupContacts.saveError')} ${t('notif.groupContacts.nothingSaved')}`
      saving.value = false
      return
    }
    // Las altas ya están en el grupo: un reintento solo debe repetir las bajas.
    originalUuids.value = new Set([...originalUuids.value, ...toAdd])
    partialTotal.value = total
  }
  if (toRemove.length > 0) {
    try {
      const res = await groupsApi.removeContacts(props.groupUuid, toRemove)
      total = res.total_contacts
    } catch (e) {
      const base = errorText(e, 'notif.groupContacts.saveError')
      saveError.value =
        toAdd.length > 0 ? `${base} ${t('notif.groupContacts.addedNotRemoved', toAdd.length)}` : base
      saving.value = false
      return
    }
  }
  saving.value = false
  partialTotal.value = null
  emit('saved', total)
}
</script>

<template>
  <AppModal
    :show="show"
    @close="close"
  >
    <!-- Header -->
    <div class="flex items-start justify-between mb-4">
      <div>
        <p class="text-base font-bold text-ink tracking-[-0.2px]">
          {{ t('notif.groupContacts.title') }}
        </p>
        <p class="text-[12px] text-ink-3 mt-0.5">
          {{ groupName }} · {{ t('notif.groupContacts.selected', selected.size) }}
        </p>
      </div>
      <button
        type="button"
        class="w-7 h-7 flex items-center justify-center rounded-lg border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover flex-shrink-0"
        :aria-label="t('notif.groupContacts.close')"
        @click="close"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line
            x1="18"
            y1="6"
            x2="6"
            y2="18"
          /><line
            x1="6"
            y1="6"
            x2="18"
            y2="18"
          />
        </svg>
      </button>
    </div>

    <!-- Role group-select chips -->
    <div
      v-if="!loading && availableRoles.length > 0"
      class="mb-3"
    >
      <p class="text-[11px] font-semibold text-ink-2 uppercase tracking-[0.5px] mb-1.5">
        {{ t('notif.groupContacts.byRole') }}
      </p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="role in availableRoles"
          :key="role.uuid"
          class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-semibold border transition-all cursor-pointer select-none"
          :style="roleSelectionState(role.uuid) === 'all'
            ? { background: role.color + '22', borderColor: role.color, color: role.color }
            : roleSelectionState(role.uuid) === 'partial'
              ? { background: 'var(--pending-bg)', borderColor: 'var(--pending-fg)', color: 'var(--pending-fg)' }
              : { background: 'transparent', borderColor: 'var(--line)', color: 'var(--ink-3)' }"
          @click="toggleRoleSelection(role.uuid)"
        >
          <span
            class="w-2 h-2 rounded-full flex-shrink-0 transition-opacity"
            :style="{ background: role.color, opacity: roleSelectionState(role.uuid) === 'none' ? '0.45' : '1' }"
          />
          <span>{{ role.name }}</span>
          <span
            class="text-[12px] font-bold px-1 py-0.5 rounded min-w-[18px] text-center leading-none transition-colors"
            :style="roleSelectionState(role.uuid) === 'all'
              ? { background: role.color + '33', color: role.color }
              : roleSelectionState(role.uuid) === 'partial'
                ? { background: 'var(--pending-bg)', color: 'var(--pending-fg)' }
                : { background: 'var(--glass-2)', color: 'var(--ink-4)' }"
          >
            {{ roleStats(role.uuid).selectedCount }}/{{ roleStats(role.uuid).total }}
          </span>
          <svg
            v-if="roleSelectionState(role.uuid) === 'all'"
            width="9"
            height="9"
            viewBox="0 0 24 24"
            fill="none"
            :stroke="role.color"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </button>
      </div>
    </div>

    <!-- Search -->
    <div class="relative mb-3">
      <svg
        class="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-4"
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle
          cx="11"
          cy="11"
          r="8"
        /><line
          x1="21"
          y1="21"
          x2="16.65"
          y2="16.65"
        />
      </svg>
      <input
        v-model="search"
        class="w-full bg-glass border border-line rounded-lg pl-8 pr-3 py-[7px] text-[14px] text-ink placeholder:text-ink-4 outline-none focus:border-line-2 transition-colors"
        :placeholder="t('notif.groupContacts.search')"
      >
    </div>

    <!-- Contact list -->
    <div class="max-h-[42vh] overflow-y-auto -mx-1 px-1">
      <div
        v-if="loading"
        class="flex justify-center py-8"
      >
        <svg
          class="animate-spin text-ink-4"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            stroke-width="3"
            stroke-dasharray="40 22"
            stroke-linecap="round"
          />
        </svg>
      </div>

      <p
        v-else-if="loadError"
        class="text-[13px] text-failed-fg py-4 text-center"
      >
        {{ loadError }}
      </p>

      <p
        v-else-if="filtered.length === 0"
        class="text-[13px] text-ink-4 py-4 text-center"
      >
        {{ t('notif.groupContacts.noResults') }}
      </p>

      <template v-else>
        <button
          v-for="c in filtered"
          :key="c.uuid"
          class="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer"
          :class="[
            selected.has(c.uuid) ? 'bg-acid-dim' : 'bg-transparent hover:bg-glass',
            rejected.has(c.uuid) ? 'border-failed-fg' : 'border-transparent',
          ]"
          :data-rejected="rejected.has(c.uuid) ? 'true' : undefined"
          @click="toggle(c.uuid)"
        >
          <span
            class="w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center transition-colors"
            :class="selected.has(c.uuid) ? 'bg-acid border-acid' : 'border-line bg-glass'"
          >
            <svg
              v-if="selected.has(c.uuid)"
              width="9"
              height="9"
              viewBox="0 0 24 24"
              fill="none"
              stroke="black"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>

          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-1.5">
              <p class="text-[14px] font-medium text-ink truncate">
                {{ c.full_name || c.company_name || '—' }}
              </p>
              <span
                v-if="c.role"
                class="text-[12px] font-semibold px-1 py-0.5 rounded flex-shrink-0"
                :style="{ background: c.role.color + '22', color: c.role.color }"
              >{{ c.role.name }}</span>
              <StatusBadge
                v-if="rejected.has(c.uuid)"
                status="failed"
                size="sm"
                class="flex-shrink-0"
                :label="t('notif.groupContacts.notInTour')"
              />
            </div>
            <p class="text-[12px] text-ink-3 truncate">
              <span v-if="c.primary_email">{{ c.primary_email }}</span>
              <span v-if="c.primary_email && c.primary_phone"> · </span>
              <span v-if="c.primary_phone">{{ c.primary_phone }}</span>
              <span
                v-if="!c.primary_email && !c.primary_phone"
                class="text-ink-4"
              >{{ t('notif.groupContacts.noContactInfo') }}</span>
            </p>
          </div>
        </button>
      </template>
    </div>

    <!-- Error -->
    <p
      v-if="saveError"
      class="text-[13px] text-failed-fg mt-2"
      role="alert"
      data-test="save-error"
    >
      {{ saveError }}
    </p>

    <!-- Actions -->
    <div class="flex gap-2 mt-4">
      <button
        class="flex-1 py-2.5 rounded-lg font-semibold text-[14px] border-none cursor-pointer transition-all"
        :class="saving ? 'bg-glass text-ink-4 cursor-not-allowed' : 'bg-acid text-ink'"
        :disabled="saving"
        data-test="save"
        @click="save"
      >
        {{ saving ? t('notif.groupContacts.saving') : t('notif.groupContacts.save') }}
      </button>
      <button
        type="button"
        class="px-4 py-2.5 rounded-lg font-semibold text-[14px] bg-glass border border-line text-ink-2 cursor-pointer hover:bg-glass-hover transition-colors"
        @click="close"
      >
        {{ partialTotal !== null ? t('notif.groupContacts.close') : t('notif.groupContacts.cancel') }}
      </button>
    </div>
  </AppModal>
</template>
