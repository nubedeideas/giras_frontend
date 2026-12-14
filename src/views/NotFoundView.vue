<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useNoIndex } from '@/composables/usePageMeta'

// Ruta comodín. Se prerenderiza como /404 y nginx la sirve con código 404 en cualquier URL
// pública que no exista (deploy/cloudpanel-vhost.conf): sin esto devolvía la landing con 200.
const { t } = useI18n()

useHead({ title: t('notFound.metaTitle') })
useNoIndex()
</script>

<template>
  <PublicLayout>
    <div class="max-w-3xl mx-auto space-y-10 py-12">
      <div class="space-y-4">
        <p class="text-xs uppercase tracking-[0.5em] text-acid-green">
          404
        </p>
        <h1 class="font-header text-5xl md:text-7xl leading-none uppercase">
          {{ t('notFound.title') }}
        </h1>
        <p class="text-base leading-relaxed text-white/70 font-mono">
          {{ t('notFound.body') }}
        </p>
      </div>
      <nav
        :aria-label="t('notFound.navLabel')"
        class="flex flex-col sm:flex-row gap-4"
      >
        <RouterLink
          to="/"
          class="inline-flex min-h-[44px] items-center justify-center bg-acid-green px-6 py-3 font-bold uppercase text-black"
        >
          {{ t('notFound.home') }}
        </RouterLink>
        <RouterLink
          to="/tour-managers"
          class="inline-flex min-h-[44px] items-center justify-center border border-white/20 px-6 py-3 font-bold uppercase hover:border-acid-green"
        >
          {{ t('notFound.tourManagers') }}
        </RouterLink>
        <RouterLink
          to="/soporte"
          class="inline-flex min-h-[44px] items-center justify-center border border-white/20 px-6 py-3 font-bold uppercase hover:border-acid-green"
        >
          {{ t('notFound.support') }}
        </RouterLink>
      </nav>
    </div>
  </PublicLayout>
</template>
