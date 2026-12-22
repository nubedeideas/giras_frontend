<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useHead } from '@unhead/vue'
import ConsentBanner from '@/components/ConsentBanner.vue'
import { isPrerendered } from '@/prerenderRoutes'

const route = useRoute()

// noindex en un solo sitio para todo lo que no es página pública prerenderizada (login, auth,
// app, crew...): nginx les sirve el HTML de la portada y, sin esto, quedaban indexables con su
// canonical. Las vistas públicas no se tocan; las que ya llaman a useNoIndex ganan igual (su
// entrada de unhead es posterior y el valor coincide). `/tour-managers/` cuenta como pública.
const isPublicPage = computed(() => isPrerendered(route.path.replace(/\/+$/, '') || '/'))
useHead({
  meta: computed(() =>
    isPublicPage.value ? [] : [{ name: 'robots', content: 'noindex, nofollow' }]
  ),
})

// El script inline de index.html oculta #app en las rutas no prerenderizadas (la landing es
// también el fallback SPA). vite-ssg monta tras router.isReady(): aquí ya está la vista real.
// Las páginas de funcionalidad comparten vista (FeaturePageView, una ruta por página): sin key,
// Vue reutiliza la instancia al navegar de una a otra y se quedan el contenido, las metas, el
// JSON-LD y el `cta_source` de la anterior. Con key por ruta se recrea; el resto, sin key.
const viewKey = (name: unknown) =>
  typeof name === 'string' && name.startsWith('feature-') ? name : undefined

onMounted(() => {
  document.documentElement.classList.remove('spa-boot', 'spa-boot-dark')
})
</script>

<template>
  <RouterView v-slot="{ Component, route: current }">
    <component
      :is="Component"
      :key="viewKey(current.name)"
    />
  </RouterView>
  <!-- El portal del crew y los enlaces con token no cargan GTM: no hay nada que consentir -->
  <ClientOnly v-if="!route.meta.crew && !route.meta.tokenLink">
    <ConsentBanner />
  </ClientOnly>
</template>
