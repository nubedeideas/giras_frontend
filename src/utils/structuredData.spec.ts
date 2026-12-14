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
