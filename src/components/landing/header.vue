<script setup lang="ts">
// import { ref } from 'vue'
// import NavItem from './nav-item.vue'
// import MobileMenu from './mobile-menu.vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import LanguageSwitcher from './language-switcher.vue'

const { t } = useI18n()

// const mobileMenuOpen = ref(false)
</script>

<template>
  <div
    class="fixed top-[calc(1.5rem+env(safe-area-inset-top))] left-0 w-full z-50 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pointer-events-none"
  >
    <header
      class="max-w-5xl mx-auto glass rounded-full border border-white/10 px-4 sm:px-6 py-2 flex justify-between items-center pointer-events-auto shadow-2xl"
    >
      <RouterLink
        to="/"
        class="flex shrink-0 items-center gap-2 group cursor-pointer"
      >
        <img
          src="/assets/giras_logo.svg"
          alt="Giras Logo"
          class="h-8 group-hover:scale-105 transition-transform"
        >
      </RouterLink>

      <!--
      <nav class="hidden md:flex items-center gap-6">
        <NavItem label="Funcionalidades" :has-dropdown="true" />
        <NavItem label="Soluciones" :has-dropdown="true" />
        <NavItem label="Precio" />
      </nav>
      -->

      <div class="flex items-center gap-2 sm:gap-4">
        <!--
        <RouterLink
          to="/login"
          class="bg-acid-green text-black px-6 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest hover:scale-105 transition-all shadow-lg active:scale-95 hidden sm:block"
        >
          Log in
        </RouterLink>
        -->
        <LanguageSwitcher />

        <!-- A 375 px el logo, el idioma, «Planes» y «Entrar» ya llenan la cápsula: «Funcionalidades»
             sale desde sm y «Tour managers» desde md (entre 640 y 767 px no cabían los dos sin
             partir líneas ni pegar el logo al idioma). El pie enlaza a las dos en todas las
             páginas públicas. Objetivos de 44 px por debajo de lg. -->
        <RouterLink
          to="/funcionalidades"
          class="hidden sm:inline-flex min-h-[44px] items-center lg:min-h-0 whitespace-nowrap py-2 px-2 text-[10px] font-bold uppercase tracking-widest text-white/70 hover:text-acid-green transition-colors"
        >
          {{ t('landing.header.features') }}
        </RouterLink>

        <RouterLink
          to="/tour-managers"
          class="hidden md:inline-flex min-h-[44px] items-center lg:min-h-0 whitespace-nowrap py-2 px-2 text-[10px] font-bold uppercase tracking-widest text-white/70 hover:text-acid-green transition-colors"
        >
          {{ t('landing.header.tourManagers') }}
        </RouterLink>

        <!-- `custom`: en la portada el RouterLink sería exact-active (el router no compara el hash)
             y pondría aria-current="page" en «Planes». -->
        <RouterLink
          v-slot="{ href, navigate }"
          :to="{ path: '/', hash: '#precios' }"
          custom
        >
          <a
            :href="href"
            class="inline-flex min-h-[44px] items-center lg:min-h-0 whitespace-nowrap py-2 px-2 text-[10px] font-bold uppercase tracking-widest text-white/70 hover:text-acid-green transition-colors"
            @click="navigate"
          >
            {{ t('landing.header.plans') }}
          </a>
        </RouterLink>

        <RouterLink
          to="/login"
          class="inline-flex min-h-[44px] items-center lg:min-h-0 border-2 border-acid-green text-acid-green bg-transparent px-4 sm:px-6 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest hover:scale-105 hover:bg-acid-green hover:text-black transition-all shadow-lg active:scale-95"
        >
          {{ t('landing.header.cta') }}
        </RouterLink>

        <!--
        <button
          class="md:hidden flex flex-col justify-center items-center w-8 h-8 gap-1.5 focus:outline-none bg-transparent border-none cursor-pointer"
          aria-label="Abrir menú"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          <span
            class="block w-5 h-0.5 bg-current transition-all duration-300"
            :class="mobileMenuOpen ? 'rotate-45 translate-y-2' : ''"
          />
          <span
            class="block w-5 h-0.5 bg-current transition-all duration-300"
            :class="mobileMenuOpen ? 'opacity-0' : ''"
          />
          <span
            class="block w-5 h-0.5 bg-current transition-all duration-300"
            :class="mobileMenuOpen ? '-rotate-45 -translate-y-2' : ''"
          />
        </button>
        -->
      </div>
    </header>

    <!-- <MobileMenu :is-open="mobileMenuOpen" /> -->
  </div>
</template>
