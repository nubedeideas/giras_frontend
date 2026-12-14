<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { posts } from 'virtual:blog/posts'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useJsonLd, useNoIndex, usePageMeta } from '@/composables/usePageMeta'
import { breadcrumbSchema, profilePageSchema } from '@/utils/structuredData'
import { blogAuthor, blogAuthorPath } from '@/blog/authors'
import { formatBlogDate, truncateText } from '@/blog/format'
import { useBlogRssLink } from '@/blog/head'

// Página de un autor del blog (/blog/autor/<slug>). Como el índice, lee los metadatos del módulo
// virtual generado en build: sin estados de carga ni de error. La bio es contenido en español.
const props = defineProps<{ authorKey: string }>()

const { t, locale } = useI18n()
const lang = computed<'es' | 'en'>(() => (locale.value === 'en' ? 'en' : 'es'))

const author = blogAuthor(props.authorKey)
const path = blogAuthorPath(author) ?? '/blog'
// En `pnpm dev` el módulo incluye los borradores (con su insignia); en build, solo publicados.
const authorPosts = posts.filter((p) => p.author === props.authorKey)
const hasPublished = authorPosts.some((p) => !p.draft)

usePageMeta({
  title: t('blog.author.metaTitle', { name: author.name }),
  description: truncateText(author.bio ?? t('blog.meta.description'), 155),
  path,
  ogType: 'profile',
})
const profile = profilePageSchema(author)
if (profile) useJsonLd(profile)
// Nombres del breadcrumb fijos en español, como el contenido.
useJsonLd(
  breadcrumbSchema([
    { name: 'Inicio', path: '/' },
    { name: 'Blog', path: '/blog' },
    { name: author.name, path },
  ])
)
if (hasPublished) useBlogRssLink()
else useNoIndex()
</script>

<template>
  <PublicLayout>
    <div class="max-w-4xl mx-auto space-y-16">
      <nav :aria-label="t('blog.breadcrumbLabel')">
        <ol class="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-white/50">
          <li>
            <RouterLink
              to="/"
              class="inline-flex min-h-[44px] items-center hover:text-acid-green transition-colors"
            >
              {{ t('blog.breadcrumbHome') }}
            </RouterLink>
          </li>
          <li aria-hidden="true">
            ›
          </li>
          <li>
            <RouterLink
              to="/blog"
              class="inline-flex min-h-[44px] items-center hover:text-acid-green transition-colors"
            >
              {{ t('blog.eyebrow') }}
            </RouterLink>
          </li>
          <li aria-hidden="true">
            ›
          </li>
          <li
            aria-current="page"
            class="inline-flex min-h-[44px] items-center text-white/80"
          >
            {{ author.name }}
          </li>
        </ol>
      </nav>

      <header class="reveal-up active space-y-6">
        <p class="text-[10px] uppercase tracking-[0.5em] text-acid-green">
          {{ t('blog.author.eyebrow') }}
        </p>
        <h1 class="font-header text-6xl md:text-8xl leading-none uppercase">
          {{ author.name }}
        </h1>
        <p
          v-if="author.bio"
          lang="es"
          class="max-w-2xl font-sans text-base md:text-lg text-white/70"
          data-testid="blog-author-bio"
        >
          {{ author.bio }}
        </p>
        <p
          v-if="lang === 'en'"
          class="font-sans text-sm text-white/50"
          data-testid="blog-language-note"
        >
          {{ t('blog.languageNote') }}
        </p>
      </header>

      <section
        aria-labelledby="blog-author-posts"
        class="space-y-8"
      >
        <h2
          id="blog-author-posts"
          class="font-header text-3xl md:text-4xl leading-none uppercase"
        >
          {{ t('blog.author.postsTitle', { name: author.name }) }}
        </h2>

        <ul
          v-if="authorPosts.length"
          class="space-y-6"
        >
          <li
            v-for="post in authorPosts"
            :key="post.slug"
          >
            <RouterLink
              :to="`/blog/${post.slug}`"
              class="group flex flex-col sm:flex-row glass border-white/10 hover:border-acid-green transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid-green"
              data-testid="blog-author-card"
            >
              <img
                v-if="post.cover"
                :src="post.cover"
                :alt="post.coverAlt ?? ''"
                width="1200"
                height="630"
                loading="lazy"
                decoding="async"
                class="w-full sm:w-64 shrink-0 aspect-[1200/630] object-cover"
              >
              <div class="flex flex-1 flex-col gap-3 p-6">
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
                <h3
                  class="font-header text-2xl md:text-3xl leading-none uppercase group-hover:text-acid-green transition-colors"
                >
                  {{ post.title }}
                </h3>
                <p class="font-sans text-base text-white/70">
                  {{ post.description }}
                </p>
              </div>
            </RouterLink>
          </li>
        </ul>

        <div
          v-else
          class="glass border-white/10 p-8 md:p-10 space-y-4"
          data-testid="blog-author-empty"
        >
          <p class="font-sans text-lg text-white/80">
            {{ t('blog.author.empty', { name: author.name }) }}
          </p>
          <RouterLink
            to="/blog"
            class="inline-flex min-h-[44px] items-center acid-green underline underline-offset-4 hover:opacity-80 transition-opacity"
          >
            {{ t('blog.author.emptyCta') }}
          </RouterLink>
        </div>
      </section>

      <aside class="glass shadow-hard border-white/10 p-8 md:p-10 space-y-4">
        <h2 class="font-header text-4xl md:text-5xl leading-none uppercase">
          {{ t('blog.cta.title') }}
        </h2>
        <p class="font-sans text-base md:text-lg text-white/70">
          {{ t('blog.cta.body') }}
        </p>
        <RouterLink
          to="/tour-managers"
          class="inline-flex min-h-[44px] items-center bg-acid-green px-6 text-xs font-bold uppercase tracking-widest text-black hover:opacity-90 transition-opacity"
          data-testid="blog-author-cta"
        >
          {{ t('blog.cta.button') }}
        </RouterLink>
      </aside>
    </div>
  </PublicLayout>
</template>
