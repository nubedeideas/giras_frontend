import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import es from '@/i18n/es'
import en from '@/i18n/en'
import SupportView from './SupportView.vue'

vi.mock('@/composables/usePageMeta', () => ({ usePageMeta: vi.fn(), useJsonLd: vi.fn() }))

const SECTION_IDS = [
  'primeros-pasos',
  'agenda',
  'notificaciones',
  'day-sheet',
  'integraciones',
  'planes',
  'faq',
  'contacto',
]

async function mountSupport(locale: 'es' | 'en') {
  i18n.global.locale.value = locale
  const Empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Empty },
      { path: '/login', component: Empty },
      { path: '/soporte', component: Empty },
      { path: '/terms', component: Empty },
      { path: '/privacy', component: Empty },
    ],
  })
  await router.push('/soporte')
  await router.isReady()
  return mount(SupportView, { global: { plugins: [i18n, router] } })
}

describe('SupportView', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it.each(['es', 'en'] as const)('pinta las 8 secciones con su índice (%s)', async (locale) => {
    const wrapper = await mountSupport(locale)
    expect(wrapper.findAll('section').map((s) => s.attributes('id'))).toEqual(SECTION_IDS)
    const tocHrefs = wrapper.findAll('main nav a').map((a) => a.attributes('href'))
    expect(tocHrefs).toEqual(SECTION_IDS.map((id) => `#${id}`))
    for (const section of wrapper.findAll('section')) {
      expect(section.classes()).toContain('scroll-mt-32')
    }
  })

  it.each(['es', 'en'] as const)('lista las 7 preguntas frecuentes (%s)', async (locale) => {
    const wrapper = await mountSupport(locale)
    const items = wrapper.findAll('#faq .space-y-6 > div')
    expect(items).toHaveLength(7)
    const messages = locale === 'es' ? es : en
    expect(items[0].text()).toContain(messages.support.faq.items[0].q)
  })

  it.each(['es', 'en'] as const)('pinta las listas con tm(), no la clave (%s)', async (locale) => {
    const wrapper = await mountSupport(locale)
    expect(wrapper.findAll('#agenda li')).toHaveLength(5)
    expect(wrapper.findAll('#notificaciones li')).toHaveLength(5)
    expect(wrapper.findAll('#integraciones li')).toHaveLength(7)
    expect(wrapper.text()).not.toContain('support.')
  })

  it.each(['es', 'en'] as const)('no menciona a Google (%s)', async (locale) => {
    const wrapper = await mountSupport(locale)
    expect(wrapper.text()).not.toMatch(/google|gcal|g-suite/i)
  })

  it('es y en tienen las mismas listas en soporte', () => {
    expect(en.support.schedule.items).toHaveLength(es.support.schedule.items.length)
    expect(en.support.notifications.items).toHaveLength(es.support.notifications.items.length)
    expect(en.support.integrations.items).toHaveLength(es.support.integrations.items.length)
    expect(en.support.faq.items).toHaveLength(es.support.faq.items.length)
  })
})
