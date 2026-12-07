<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()

// 5 pestañas: Inicio · Actividades · Calendario · Contactos · Ajustes.
// El selector de gira está en el header; Informes se abre desde el dashboard y el sidebar; el
// Panel Admin (solo superusuarios) tiene su botón en el header móvil.
const navItems = [
  {
    to: '/home',
    label: 'nav.home',
    icon: `<path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>`,
  },
  {
    to: '/events',
    label: 'nav.events',
    icon: `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/>`,
  },
  {
    to: '/calendar',
    label: 'nav.cal',
    icon: `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/>`,
  },
  {
    to: '/contacts',
    label: 'nav.contacts',
    icon: `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>`,
  },
  {
    to: '/settings',
    label: 'header.settings',
    icon: `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06-.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  },
]

function isActive(to: string) {
  // Inicio exacto por nombre de ruta (no startsWith) frente a futuras rutas /home/*.
  if (to === '/home') return route.name === 'home'
  return route.path.startsWith(to)
}

// Clases completas (Tailwind no ve las generadas) y las dos ramas condicionales: una clase fija
// ganaría a la condicional de la misma propiedad.
const LINK_ACTIVE = 'text-ink font-semibold'
const LINK_INACTIVE = 'text-ink-3 font-medium hover:text-ink-2'
// Icono activo dentro de una forma clara: dentro de .sidebar-dark, `bg-ink` es el claro on-night.
const ICON_ACTIVE = 'bg-ink text-night'
const ICON_INACTIVE = 'bg-transparent'
</script>

<template>
  <!-- Pastilla flotante (< 1024 px): night, separada de los bordes y por encima de la barra de
       inicio del iPhone. Su alto y su margen están en --mobile-nav-h / --mobile-nav-offset
       (main.css); AppLayout reserva --mobile-nav-clearance para no tapar el contenido. -->
  <nav
    class="sidebar-dark lg:hidden fixed z-[100] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] bottom-[var(--mobile-nav-offset)] h-[var(--mobile-nav-h)] p-1 flex rounded-full bg-bg-3 border border-line shadow-[0_12px_32px_var(--shadow-md)]"
    :aria-label="t('nav.mainMenu')"
    data-test="mobile-nav"
  >
    <RouterLink
      v-for="item in navItems"
      :key="item.to"
      :to="item.to"
      class="relative flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-0.5 rounded-[26px] no-underline transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acid"
      :class="isActive(item.to) ? LINK_ACTIVE : LINK_INACTIVE"
      :aria-current="isActive(item.to) ? 'page' : undefined"
      data-test="mobile-nav-link"
    >
      <!-- Halo verde suave que sale de abajo: el token lima como relleno (nunca texto) -->
      <span
        v-if="isActive(item.to)"
        class="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(ellipse_100%_80%_at_50%_100%,color-mix(in_srgb,var(--acid)_32%,transparent),transparent)]"
        aria-hidden="true"
        data-test="mobile-nav-halo"
      />
      <span
        class="relative flex items-center justify-center w-10 h-7 rounded-full transition-colors duration-200"
        :class="isActive(item.to) ? ICON_ACTIVE : ICON_INACTIVE"
        data-test="mobile-nav-icon"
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
          v-html="item.icon"
        />
      </span>
      <span class="relative text-[12px] leading-tight truncate max-w-full px-0.5">{{
        t(item.label)
      }}</span>
    </RouterLink>
  </nav>
</template>
