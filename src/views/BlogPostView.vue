<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useJsonLd, useNoIndex, usePageMeta, useRobots } from '@/composables/usePageMeta'
import { blogFaqSchema, blogPostingSchema, breadcrumbSchema } from '@/blog/structuredData'
import { blogAuthor, blogAuthorPath } from '@/blog/authors'
import { formatBlogDate } from '@/blog/format'
import { blogPostTitle, useBlogRssLink } from '@/blog/head'
import { handleInternalLinkClick } from '@/blog/internalLinks'
import type { BlogPost } from '@/blog/types'
import '@/assets/blog.css'

// Artículo del blog (spec 2026-12-14-blog-markdown §4.8). El HTML se genera en build desde el
// Markdown del repo (`html: false`, sin HTML crudo): se pinta con v-html. Sin estados de carga ni
// de error: la ruta resuelve el artículo antes de montar y un slug inexistente es la 404.
const props = defineProps<{ post: BlogPost }>()

const { t, locale } = useI18n()
const router = useRouter()
const lang = computed<'es' | 'en'>(() => (locale.value === 'en' ? 'en' : 'es'))

const meta = props.post.meta
const path = `/blog/${meta.slug}`
const author = blogAuthor(meta.author)
const authorPath = blogAuthorPath(author)

usePageMeta({
  title: blogPostTitle(meta.title),
  description: meta.description,
  path,
  ogType: 'article',
  ogImage: meta.cover ? `https://giras.pro${meta.cover}` : undefined,
  ogImageAlt: meta.coverAlt ?? undefined,
  extraMeta: [
    // `name="author"` sustituye a la de index.html («Giras»): unhead deduplica por name.
    { name: 'author', content: author.name },
    { property: 'article:published_time', content: meta.publishedTime },
    { property: 'article:modified_time', content: meta.modifiedTime },
    ...meta.tags.map((tag) => ({ property: 'article:tag', content: tag })),
  ],
})
useJsonLd(blogPostingSchema(meta, author))
useJsonLd(
  breadcrumbSchema([
    { name: 'Inicio', path: '/' },
    { name: 'Blog', path: '/blog' },
    { name: meta.title, path },
  ])
)
// FAQPage desde la sección «Preguntas frecuentes» del Markdown (extraída en build).
const faqSchema = blogFaqSchema(meta.slug, props.post.faq)
if (faqSchema) useJsonLd(faqSchema)
useBlogRssLink()
// Una sola meta robots: noindex en borrador (solo dev) o vista previa grande en Discover/buscador.
if (meta.draft) useNoIndex()
else useRobots('index, follow, max-image-preview:large')

function onArticleClick(event: MouseEvent) {
  handleInternalLinkClick(event, router)
}
</script>

<template>
  <PublicLayout>
    <div class="max-w-3xl mx-auto space-y-12">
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
        </ol>
      </nav>

      <article
        lang="es"
        class="space-y-8"
      >
        <header class="space-y-6">
          <p
            v-if="meta.tags.length || meta.draft"
            class="flex flex-wrap items-center gap-3 text-[10px] uppercase tracking-[0.5em] text-acid-green"
          >
            <span v-if="meta.tags.length">{{ meta.tags.join(' · ') }}</span>
            <span
              v-if="meta.draft"
              class="border border-acid-green px-2 py-0.5 tracking-[0.3em]"
              data-testid="blog-draft-badge"
            >
              {{ t('blog.draftBadge') }}
            </span>
          </p>
          <h1 class="font-header text-5xl md:text-7xl leading-none uppercase">
            {{ meta.title }}
          </h1>
          <p class="font-sans text-lg md:text-xl text-white/80">
            {{ meta.description }}
          </p>
          <p
            class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] uppercase tracking-[0.3em] text-white/50"
          >
            <i18n-t
              keypath="blog.by"
              tag="span"
              data-testid="blog-byline"
            >
              <template #author>
                <RouterLink
                  v-if="authorPath"
                  :to="authorPath"
                  rel="author"
                  class="underline underline-offset-4 hover:text-acid-green transition-colors"
                >
                  {{ author.name }}
                </RouterLink>
                <template v-else>
                  {{ author.name }}
                </template>
              </template>
            </i18n-t>
            <span aria-hidden="true">·</span>
            <time :datetime="meta.date">{{ formatBlogDate(meta.date, lang) }}</time>
            <template v-if="meta.updated">
              <span aria-hidden="true">·</span>
              <span>
                {{ t('blog.updatedOn', { date: formatBlogDate(meta.updated, lang) }) }}
              </span>
            </template>
            <span aria-hidden="true">·</span>
            <span>{{ t('blog.readingTime', { n: meta.readingMinutes }) }}</span>
          </p>
          <img
            v-if="meta.cover"
            :src="meta.cover"
            :alt="meta.coverAlt ?? ''"
            width="1200"
            height="630"
            fetchpriority="high"
            class="w-full h-auto border border-white/10"
          >
        </header>

        <p
          v-if="lang === 'en'"
          lang="en"
          class="font-sans text-sm text-white/50"
          data-testid="blog-language-note"
        >
          {{ t('blog.languageNote') }}
        </p>

        <div
          class="blog-prose"
          @click="onArticleClick"
          v-html="post.html"
        />
      </article>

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
        >
          {{ t('blog.cta.button') }}
        </RouterLink>
      </aside>

      <RouterLink
        to="/blog"
        class="inline-flex min-h-[44px] items-center text-[10px] uppercase tracking-[0.3em] text-white/50 hover:text-acid-green transition-colors"
      >
        ← {{ t('blog.backToBlog') }}
      </RouterLink>
    </div>
  </PublicLayout>
</template>
