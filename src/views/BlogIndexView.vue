<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { posts } from 'virtual:blog/posts'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useJsonLd, useNoIndex, usePageMeta } from '@/composables/usePageMeta'
import { blogSchema, breadcrumbSchema } from '@/utils/structuredData'
import { formatBlogDate } from '@/blog/format'
import { useBlogRssLink } from '@/blog/head'

// Índice del blog (spec 2026-12-14-blog-markdown §4.8). Los metadatos vienen del módulo virtual,
// generado en build: sin estados de carga ni de error. En `pnpm dev` incluye los borradores.
const { t, locale } = useI18n()
const lang = computed<'es' | 'en'>(() => (locale.value === 'en' ? 'en' : 'es'))
const hasPublished = posts.some((p) => !p.draft)

usePageMeta({
  title: t('blog.meta.title'),
  description: t('blog.meta.description'),
  path: '/blog',
  ogType: 'website',
})
// Nombres del breadcrumb fijos en español, como el contenido.
useJsonLd(blogSchema(posts, t('blog.meta.description')))
useJsonLd(
  breadcrumbSchema([
    { name: 'Inicio', path: '/' },
    { name: 'Blog', path: '/blog' },
  ])
)
if (hasPublished) useBlogRssLink()
else useNoIndex()
</script>

<template>
  <PublicLayout>
    <div class="max-w-6xl mx-auto space-y-16">
      <header class="reveal-up active space-y-6">
        <p class="text-[10px] uppercase tracking-[0.5em] text-acid-green">
          {{ t('blog.eyebrow') }}
        </p>
        <h1 class="font-header text-6xl md:text-8xl leading-none uppercase">
          {{ t('blog.title') }} <br>
          <span class="acid-green italic">{{ t('blog.titleHighlight') }}</span>
        </h1>
        <p class="max-w-2xl font-sans text-base md:text-lg text-white/70">
          {{ t('blog.intro') }}
        </p>
        <p
          v-if="lang === 'en'"
          class="font-sans text-sm text-white/50"
          data-testid="blog-language-note"
        >
          {{ t('blog.languageNote') }}
        </p>
      </header>

      <ul
        v-if="posts.length"
        :aria-label="t('blog.listLabel')"
        class="grid grid-cols-1 md:grid-cols-2 gap-8"
      >
        <li
          v-for="(post, i) in posts"
          :key="post.slug"
          :class="i === 0 ? 'md:col-span-2' : ''"
        >
          <RouterLink
            :to="`/blog/${post.slug}`"
            class="group flex h-full flex-col glass border-white/10 hover:border-acid-green transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid-green"
            data-testid="blog-card"
          >
            <img
              v-if="post.cover"
              :src="post.cover"
              :alt="post.coverAlt ?? ''"
              width="1200"
              height="630"
              loading="lazy"
              decoding="async"
              class="w-full aspect-[1200/630] object-cover"
            >
            <div
              v-else
              class="flex w-full aspect-[1200/630] items-end bg-white/5 p-6"
            >
              <span class="font-header text-3xl uppercase leading-none text-white/60">
                {{ post.title }}
              </span>
            </div>
            <div class="flex flex-1 flex-col gap-3 p-6 md:p-8">
              <p
                class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] uppercase tracking-[0.3em] text-white/40"
              >
                <time :datetime="post.date">{{ formatBlogDate(post.date, lang) }}</time>
                <span aria-hidden="true">·</span>
                <span>{{ t('blog.readingTime', { n: post.readingMinutes }) }}</span>
                <span
                  v-if="post.draft"
                  class="ml-2 border border-acid-green px-2 py-0.5 text-acid-green"
                >
                  {{ t('blog.draftBadge') }}
                </span>
              </p>
              <h2
                class="font-header text-3xl md:text-4xl leading-none uppercase group-hover:text-acid-green transition-colors"
              >
                {{ post.title }}
              </h2>
              <p class="font-sans text-base text-white/70">
                {{ post.description }}
              </p>
              <p
                v-if="post.tags.length"
                class="mt-auto text-[10px] uppercase tracking-[0.3em] text-white/50"
              >
                {{ post.tags.join(' · ') }}
              </p>
            </div>
          </RouterLink>
        </li>
      </ul>

      <div
        v-else
        class="glass border-white/10 p-8 md:p-10 space-y-4"
        data-testid="blog-empty"
      >
        <p class="font-sans text-lg text-white/80">
          {{ t('blog.empty') }}
        </p>
        <RouterLink
          to="/tour-managers"
          class="inline-flex min-h-[44px] items-center acid-green underline underline-offset-4 hover:opacity-80 transition-opacity"
        >
          {{ t('blog.emptyCta') }}
        </RouterLink>
      </div>

      <p v-if="hasPublished">
        <a
          href="/blog/rss.xml"
          class="inline-flex min-h-[44px] items-center text-[10px] uppercase tracking-[0.3em] text-white/50 hover:text-acid-green transition-colors"
          data-testid="blog-rss"
        >
          {{ t('blog.rssLabel') }}
        </a>
      </p>
    </div>
  </PublicLayout>
</template>
