// Plugin de Vite del blog (spec specs/2026-12-14-blog-markdown.md §4.4). Pegamento fino: lee
// `content/blog/*.md` y las portadas del disco, llama a src/blog/build/* (lógica pura, tipada y con
// tests) y expone el resultado como módulos virtuales y, en el build de cliente, como assets
// (`sitemap.xml`, `llms.txt`, `blog/rss.xml`). Fuera de vue-tsc, como vite.config.ts.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { blogAuthorPages } from '../src/blog/authors'
import type { Collection } from '../src/blog/build/collection'
import { buildCollection } from '../src/blog/build/collection'
import { buildLlmsTxt, buildRss, buildSitemap } from '../src/blog/build/feeds'
import {
  POST_ID_PREFIX,
  POSTS_ID,
  ROUTES_ID,
  postModuleCode,
  postsModuleCode,
  routesModuleCode,
} from '../src/blog/build/virtualModules'
import { SITEMAP_PAGES } from '../src/seo/sitemapPages'

const RESOLVED_PREFIX = '\0virtual:blog/'
const LLMS_BASE = 'src/seo/llms.base.txt'

export interface BlogPluginOptions {
  /** Carpeta de los .md (por defecto `content/blog`). */
  contentDir?: string
  /** Carpeta pública donde se comprueban las portadas (por defecto `public`). */
  publicDir?: string
  /** Borradores incluidos (solo `pnpm dev`). */
  includeDrafts?: boolean
  /** Comprueba que las portadas existen (false en Vitest). */
  checkCovers?: boolean
  /** Emite sitemap.xml, llms.txt y blog/rss.xml en el build de cliente (false en Vitest). */
  emitFeeds?: boolean
}

export function blogPlugin(options: BlogPluginOptions = {}): Plugin {
  const {
    contentDir = 'content/blog',
    publicDir = 'public',
    includeDrafts = false,
    checkCovers = true,
    emitFeeds = true,
  } = options
  let root = process.cwd()
  let isSsrBuild = false
  let collection: Collection | null = null

  const contentPath = () => resolve(root, contentDir)
  const publicPath = (p: string) => join(resolve(root, publicDir), p)

  function readCollection() {
    if (collection) return collection
    const dir = contentPath()
    const files = existsSync(dir)
      ? readdirSync(dir)
          .filter((name) => name.endsWith('.md'))
          .map((name) => ({ name, raw: readFileSync(join(dir, name), 'utf8') }))
      : []
    collection = buildCollection(files, {
      includeDrafts,
      today: new Date().toISOString().slice(0, 10),
      coverExists: checkCovers ? (cover: string) => existsSync(publicPath(cover)) : undefined,
      coverBytes: checkCovers
        ? (cover: string) =>
            existsSync(publicPath(cover)) ? statSync(publicPath(cover)).size : null
        : undefined,
    })
    for (const warning of collection.warnings) console.warn(`[blog] aviso: ${warning}`)
    return collection
  }

  function conflicts() {
    return ['blog/index.html', 'blog/rss.xml']
      .filter((p) => existsSync(publicPath(p)))
      .map((p) => `${publicDir}/${p} choca con lo que genera el blog: bórralo`)
  }

  return {
    name: 'giras-blog',

    configResolved(config) {
      root = config.root
      isSsrBuild = Boolean(config.build.ssr)
    },

    buildStart() {
      const clash = conflicts()
      if (clash.length) this.error(clash.join('\n'))
      try {
        readCollection()
      } catch (e) {
        this.error(e instanceof Error ? e.message : String(e))
      }
    },

    resolveId(id) {
      if (id === ROUTES_ID || id === POSTS_ID || id.startsWith(POST_ID_PREFIX)) return `\0${id}`
      return null
    },

    load(id) {
      if (!id.startsWith(RESOLVED_PREFIX)) return null
      const { posts } = readCollection()
      const virtualId = id.slice(1)
      if (virtualId === ROUTES_ID)
        return routesModuleCode(
          posts.map((p) => p.meta.slug),
          blogAuthorPages()
        )
      if (virtualId === POSTS_ID) return postsModuleCode(posts.map((p) => p.meta))
      const slug = virtualId.slice(POST_ID_PREFIX.length)
      const post = posts.find((p) => p.meta.slug === slug)
      if (!post) return this.error(`virtual:blog: no hay ningún artículo «${slug}»`)
      return postModuleCode(post)
    },

    generateBundle() {
      if (isSsrBuild || !emitFeeds) return
      const metas = readCollection().posts.map((p) => p.meta)
      const llmsBase = readFileSync(resolve(root, LLMS_BASE), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: buildSitemap(SITEMAP_PAGES, metas),
      })
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: buildLlmsTxt(llmsBase, metas) })
      if (metas.some((m) => !m.draft)) {
        this.emitFile({ type: 'asset', fileName: 'blog/rss.xml', source: buildRss(metas) })
      }
    },

    configureServer(server) {
      // authors.ts también: `virtual:blog/routes` lleva los slugs de las páginas de autor y no
      // depende del módulo en el grafo de Vite; sin esto, cambiar un slug exigiría reiniciar dev.
      const watched = [contentPath(), publicPath('blog'), resolve(root, 'src/blog/authors.ts')]
      server.watcher.add(watched)
      const onChange = (file: string) => {
        if (!watched.some((dir) => !relative(dir, file).startsWith('..'))) return
        collection = null
        for (const [id, mod] of server.moduleGraph.idToModuleMap) {
          if (id.startsWith(RESOLVED_PREFIX)) server.moduleGraph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, onChange)
    },
  }
}
