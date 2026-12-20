<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import ConsentBanner from '@/components/ConsentBanner.vue'

const route = useRoute()

// El script inline de index.html oculta #app en las rutas no prerenderizadas (la landing es
// también el fallback SPA). vite-ssg monta tras router.isReady(): aquí ya está la vista real.
onMounted(() => {
  document.documentElement.classList.remove('spa-boot', 'spa-boot-dark')
})
</script>

<template>
  <RouterView />
  <!-- El portal del crew y los enlaces con token no cargan GTM: no hay nada que consentir -->
  <ClientOnly v-if="!route.meta.crew && !route.meta.tokenLink">
    <ConsentBanner />
  </ClientOnly>
</template>
