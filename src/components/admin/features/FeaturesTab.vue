<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import WalletLinkCard from './WalletLinkCard.vue'

/** Pestaña «Funciones» del Panel Super Admin: interruptores de producto sin desplegar. */
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.features')"
      :subtitle="t('admin.features.subtitle')"
    />
    <div class="flex-1 overflow-y-auto px-3 lg:px-6 py-3 space-y-3 max-w-3xl">
      <WalletLinkCard />
    </div>
  </div>
</template>
