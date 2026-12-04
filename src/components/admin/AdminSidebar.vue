<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import logoIcon from '@/assets/logo-icon.svg'
import { useAuthStore } from '@/stores/auth'
import {
  ADMIN_NAV_ACTIVE,
  ADMIN_NAV_INACTIVE,
  ADMIN_TAB_GROUPS,
  ADMIN_TAB_ICONS,
  type AdminTab,
} from '@/utils/adminTabs'

/** Sidebar night del Panel Admin (≥ 1024 px), con el mismo aspecto que `AppSidebar`. */
defineProps<{ active: AdminTab }>()
const emit = defineEmits<{ select: [tab: AdminTab]; signOut: [] }>()

const { t } = useI18n()
const auth = useAuthStore()

const ITEM =
  'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border-none text-left no-underline cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid'
</script>

<template>
  <aside
    class="sidebar-dark hidden lg:flex w-60 flex-shrink-0 bg-bg-3 border-r border-line flex-col py-4 px-3 gap-0.5 overflow-y-auto"
    data-testid="admin-sidebar"
  >
    <RouterLink
      to="/home"
      class="flex items-center gap-2 px-2 mb-1 no-underline rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid"
    >
      <img
        :src="logoIcon"
        class="w-8 h-8 flex-shrink-0"
        alt=""
      >
      <span class="min-w-0">
        <span class="block text-[15px] font-bold text-ink tracking-[-0.2px] truncate">Giras</span>
        <span class="block text-[12px] text-ink-2 truncate">{{ t('admin.title') }}</span>
      </span>
    </RouterLink>

    <nav
      class="flex flex-col gap-0.5"
      :aria-label="t('admin.title')"
    >
      <template
        v-for="group in ADMIN_TAB_GROUPS"
        :key="group.key"
      >
        <p
          class="px-3 pt-4 pb-1 text-[11px] font-bold text-ink-2 tracking-[1px] uppercase"
          :data-testid="`admin-nav-group-${group.key}`"
        >
          {{ t(`admin.nav.${group.key}`) }}
        </p>
        <button
          v-for="tab in group.tabs"
          :key="tab"
          type="button"
          :class="[ITEM, active === tab ? ADMIN_NAV_ACTIVE : ADMIN_NAV_INACTIVE]"
          :aria-current="active === tab ? 'page' : undefined"
          :data-testid="`admin-nav-${tab}`"
          @click="emit('select', tab)"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="flex-shrink-0"
            aria-hidden="true"
            v-html="ADMIN_TAB_ICONS[tab]"
          />
          <span class="text-[15px] truncate">{{ t(`admin.tabs.${tab}`) }}</span>
        </button>
      </template>
    </nav>

    <div class="flex-1" />

    <RouterLink
      to="/home"
      :class="[ITEM, ADMIN_NAV_INACTIVE]"
      data-testid="admin-back"
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="flex-shrink-0"
        aria-hidden="true"
      >
        <polyline points="15 18 9 12 15 6" />
      </svg>
      <span class="text-[15px] truncate">{{ t('admin.backToApp') }}</span>
    </RouterLink>
    <button
      type="button"
      :class="[ITEM, ADMIN_NAV_INACTIVE]"
      data-testid="admin-sign-out"
      @click="emit('signOut')"
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="flex-shrink-0"
        aria-hidden="true"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line
          x1="21"
          y1="12"
          x2="9"
          y2="12"
        />
      </svg>
      <span class="text-[15px] truncate">{{ t('admin.signOut') }}</span>
    </button>
    <p
      v-if="auth.user?.email"
      class="px-3 pt-1 text-[12px] text-ink-3 truncate"
    >
      {{ auth.user.email }}
    </p>
  </aside>
</template>
