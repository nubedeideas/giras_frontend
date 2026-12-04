<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  ADMIN_NAV_ACTIVE,
  ADMIN_NAV_INACTIVE,
  ADMIN_TABS,
  type AdminTab,
} from '@/utils/adminTabs'

/** Barra superior night del Panel Admin en móvil (< 1024 px): volver, título y pestañas. */
defineProps<{ active: AdminTab }>()
const emit = defineEmits<{ select: [tab: AdminTab]; signOut: [] }>()

const { t } = useI18n()

const ICON_BTN =
  'w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl border-none bg-transparent text-ink-2 no-underline cursor-pointer hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid'
</script>

<template>
  <div
    class="sidebar-dark lg:hidden flex-shrink-0 bg-bg-3 border-b border-line"
    data-testid="admin-mobile-bar"
  >
    <div class="flex items-center gap-1 px-2 pt-1">
      <RouterLink
        to="/home"
        :class="ICON_BTN"
        :aria-label="t('admin.backToApp')"
        :title="t('admin.backToApp')"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </RouterLink>
      <p class="flex-1 min-w-0 text-[15px] font-bold text-ink truncate">
        {{ t('admin.title') }}
      </p>
      <button
        type="button"
        :class="ICON_BTN"
        :aria-label="t('admin.signOut')"
        :title="t('admin.signOut')"
        @click="emit('signOut')"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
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
      </button>
    </div>
    <nav
      class="flex gap-1 overflow-x-auto px-2 pb-2 pt-1"
      :aria-label="t('admin.title')"
    >
      <button
        v-for="tab in ADMIN_TABS"
        :key="tab"
        type="button"
        class="flex-shrink-0 min-h-[44px] px-3 rounded-xl border-none whitespace-nowrap text-[14px] cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid"
        :class="active === tab ? ADMIN_NAV_ACTIVE : ADMIN_NAV_INACTIVE"
        :aria-current="active === tab ? 'page' : undefined"
        :data-testid="`admin-mobile-nav-${tab}`"
        @click="emit('select', tab)"
      >
        {{ t(`admin.tabs.${tab}`) }}
      </button>
    </nav>
  </div>
</template>
