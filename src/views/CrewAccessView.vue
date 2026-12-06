<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import { useCrewAccess } from '@/composables/useCrewAccess'
import { useAuthStore } from '@/stores/auth'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'
import { crewAccessBadge } from '@/utils/statusBadge'
import { dateRange } from '@/utils/crewPortal'

// Pantalla de las cuentas solo de crew (`app_access: 'crew_only'`). Regla de Oscar: solo el TM
// entra en la app y gestiona; el resto del equipo consulta la gira con su enlace, en solo
// lectura. Fuera de AppLayout (sin sidebar ni MobileNav): aquí no hay nada que gestionar.
const { t, locale } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const { items, loading, error, loaded, load } = useCrewAccess()

useNoIndex()
useHead({ title: computed(() => t('crewAccess.title')) })

function refresh() {
  if (!loading.value) void load()
}

async function signOut() {
  await auth.logout()
  router.push('/login')
}

onMounted(refresh)
</script>

<template>
  <!-- Contenedor de scroll propio: main.css pone overflow:hidden en html/body. -->
  <div
    data-testid="crew-access-scroll"
    class="h-viewport overflow-y-auto overscroll-contain bg-bg text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
  >
    <main
      class="max-w-md mx-auto px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]"
    >
      <p class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 mb-2">
        {{ t('crewAccess.brand') }}
      </p>
      <h1 class="text-[24px] font-bold text-ink tracking-[-0.3px] leading-tight">
        {{ t('crewAccess.title') }}
      </h1>
      <p class="mt-3 text-[15px] text-ink-2 leading-relaxed">
        {{ t('crewAccess.body') }}
      </p>

      <section class="mt-6">
        <!-- Carga inicial (también antes del primer `load`, sin parpadeo del vacío): esqueleto -->
        <div
          v-if="!loaded && !error"
          data-testid="crew-access-loading"
          class="space-y-3"
          aria-busy="true"
        >
          <div class="h-24 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
          <div class="h-24 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        </div>

        <!-- Error -->
        <div
          v-else-if="error"
          data-testid="crew-access-error"
          role="alert"
          class="bg-bg-3 border border-line rounded-lg p-5 text-center"
        >
          <p class="text-[15px] text-ink-2 leading-relaxed">
            {{ t('crewAccess.error') }}
          </p>
          <BtnSecondary
            type="button"
            data-testid="crew-access-retry"
            class="mt-4"
            :disabled="loading"
            @click="refresh"
          >
            {{ t('crewAccess.retry') }}
          </BtnSecondary>
        </div>

        <!-- Vacío -->
        <p
          v-else-if="!items.length"
          data-testid="crew-access-empty"
          class="bg-bg-3 border border-line rounded-lg p-5 text-center text-[15px] text-ink-2 leading-relaxed"
        >
          {{ t('crewAccess.empty') }}
        </p>

        <ul
          v-else
          data-testid="crew-access-list"
          class="space-y-3"
        >
          <li
            v-for="(item, i) in items"
            :key="`${i}-${item.tour_name}`"
            data-testid="crew-access-item"
            :data-state="item.state"
            class="bg-bg-3 border border-line rounded-lg p-4"
          >
            <p class="text-[16px] font-semibold text-ink leading-snug">
              {{ item.tour_name }}
            </p>
            <p
              v-if="item.artist_name"
              class="text-[14px] text-ink-2"
            >
              {{ item.artist_name }}
            </p>
            <p
              data-testid="crew-access-dates"
              class="mt-1 text-[13px] text-ink-2 font-time tnum"
            >
              {{ dateRange(item.start_date, item.end_date, locale) }}
            </p>
            <a
              v-if="item.state === 'active' && item.crew_url"
              data-testid="crew-access-open"
              :href="item.crew_url"
              :class="[BTN_PRIMARY_CLASS, 'mt-3 w-full justify-center no-underline']"
            >
              {{ t('crewAccess.open') }}
            </a>
            <div
              v-else
              class="mt-3"
            >
              <StatusBadge
                data-testid="crew-access-no-link"
                :status="crewAccessBadge(item.state)"
                :label="t('crewAccess.noLink')"
              />
            </div>
          </li>
        </ul>
      </section>

      <div class="mt-8 flex justify-center">
        <BtnSecondary
          type="button"
          data-testid="crew-access-logout"
          @click="signOut"
        >
          {{ t('crewAccess.logout') }}
        </BtnSecondary>
      </div>
    </main>
  </div>
</template>
