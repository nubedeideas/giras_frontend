<script setup lang="ts">
import PublicLayout from '@/layouts/PublicLayout.vue'
import type { BlogPost } from '@/blog/types'

defineProps<{ post: BlogPost }>()
</script>

<template>
  <PublicLayout>
    <article lang="es">
      <h1>{{ post.meta.title }}</h1>
      <div
        class="blog-prose"
        v-html="post.html"
      />
    </article>
  </PublicLayout>
</template>
