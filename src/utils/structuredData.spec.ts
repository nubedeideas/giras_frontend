/* eslint-disable vue/one-component-per-file */
import { describe, expect, it } from 'vitest'
import { createApp, defineComponent, h } from 'vue'
import { createHead, renderSSRHead } from '@unhead/vue/server'
import { useJsonLd } from '@/composables/usePageMeta'

describe('useJsonLd', () => {
  it('escapa < para que un </script> del contenido no cierre el bloque', async () => {
    const head = createHead({ disableDefaults: true })
    const app = createApp(
      defineComponent({
        setup() {
          useJsonLd({ headline: 'Hola </script><script>alert(1)</script>' })
          return () => h('div')
        },
      })
    )
    app.use(head)
    app.mount(document.createElement('div'))
    const { headTags } = await renderSSRHead(head)
    expect(headTags).not.toContain('</script><script>alert(1)')
    const json = headTags.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]
    expect(json).toContain('\\u003c/script>')
    expect(JSON.parse(json).headline).toBe('Hola </script><script>alert(1)</script>')
  })
})

describe('useJsonLd con getter', () => {
  it('en el cliente, el bloque se recalcula cuando cambia lo que lee el getter', async () => {
    const { ref, nextTick } = await import('vue')
    const client = await import('@unhead/vue/client')
    const name = ref('Hola')
    const head = client.createHead()
    const app = createApp(
      defineComponent({
        setup() {
          useJsonLd(() => ({ name: name.value }))
          return () => h('div')
        },
      })
    )
    app.use(head)
    app.mount(document.createElement('div'))
    const jsonOf = async () => {
      await nextTick()
      await client.renderDOMHead(head, { document })
      const el = document.head.querySelector('script[type="application/ld+json"]')
      return JSON.parse(el!.textContent!)
    }
    expect((await jsonOf()).name).toBe('Hola')
    name.value = 'Hello'
    expect((await jsonOf()).name).toBe('Hello')
    app.unmount()
  })
})

describe('faqNode', () => {
  it('FAQPage con @id #faq, parte del #webpage de la misma URL y solo el texto', async () => {
    const { faqNode, pageUrl } = await import('@/utils/structuredData')
    const node = faqNode(pageUrl('/tour-managers'), [{ q: '¿Uno?', a: 'Sí.' }])
    expect(node).toEqual({
      '@type': 'FAQPage',
      '@id': 'https://giras.pro/tour-managers#faq',
      isPartOf: { '@id': 'https://giras.pro/tour-managers#webpage' },
      mainEntity: [
        { '@type': 'Question', name: '¿Uno?', acceptedAnswer: { '@type': 'Answer', text: 'Sí.' } },
      ],
    })
  })

  it('homeSchema y landingPageSchema añaden el FAQPage al @graph solo si hay preguntas', async () => {
    const { homeSchema, landingPageSchema } = await import('@/utils/structuredData')
    const types = (s: { '@graph': Record<string, unknown>[] }) => s['@graph'].map((n) => n['@type'])
    const faq = [{ q: '¿Uno?', a: 'Sí.' }]
    expect(types(homeSchema({ name: 'n', description: 'd', offers: [], faq }))).toContain('FAQPage')
    expect(types(homeSchema({ name: 'n', description: 'd', offers: [] }))).not.toContain('FAQPage')
    const tm = landingPageSchema({
      path: '/tour-managers',
      name: 'n',
      description: 'd',
      audience: 'a',
      videos: [],
      faq,
    })
    expect(types(tm)).toEqual(['WebPage', 'FAQPage'])
    // `faq` no se cuela en el WebPage.
    expect(tm['@graph'][0].faq).toBeUndefined()
  })
})
