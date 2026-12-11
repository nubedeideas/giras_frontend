import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { changeNotice, groupedNotice, notice, noticeDetail } from '@/test/notices'
import type { Notice } from '@/composables/useNotices'
import ActivityChangeNotices from './ActivityChangeNotices.vue'

// Banner de la ficha de actividad con borradores de cambio o cancelación (plantillas v2, §4.4).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

function page(results: Notice[]) {
  return jsonResponse({ count: results.length, next: null, previous: null, results })
}

async function mountFor(activityUuid: string, initial: Notice[]) {
  let list = [...initial]
  const fn = stubFetch((url, init) => {
    if (url.pathname === '/api/notifications/notices/') return page(list)
    if (url.pathname.endsWith('/discard/') && init?.method === 'POST') {
      const parts = url.pathname.split('/')
      const uuid = parts[parts.length - 3] ?? ''
      const base = list.find((n) => n.uuid === uuid) ?? changeNotice()
      const closed = { ...base, status: 'discarded' as const }
      list = list.map((n) => (n.uuid === uuid ? closed : n))
      return jsonResponse(noticeDetail({ ...closed, preview: null }))
    }
    return jsonResponse(noticeDetail())
  })
  const w = mount(ActivityChangeNotices, {
    props: { activityUuid, tourUuid: 'T1' },
    global: { plugins: [i18n], stubs: { NoticeSheet: true } },
  })
  await flushPromises()
  return { w, fn }
}

describe('ActivityChangeNotices', () => {
  it('cambio pendiente de esta actividad: banner con su texto y «Antes/Ahora»', async () => {
    const { w } = await mountFor('A1', [changeNotice()])
    const banner = w.get('[data-test="activity-change-banner"]')
    expect(banner.text()).toContain('Has cambiado la hora o el lugar. ¿Avisas al equipo?')
    expect(banner.text()).toContain('Antes: sáb 12 dic · 21:00H · Sala Apolo')
    expect(banner.classes()).toEqual(expect.arrayContaining(['bg-pending-bg', 'text-pending-fg']))
  })

  it('cancelación: su texto propio', async () => {
    const { w } = await mountFor('A1', [
      changeNotice({ origin: 'activity_cancelled', params: { before_line: '21:00H' } }),
    ])
    expect(w.get('[data-test="activity-change-banner"]').text()).toContain(
      'Has cancelado esta actividad. ¿Avisas al equipo?'
    )
  })

  it('ignora otros orígenes, otras actividades y los no pendientes', async () => {
    const { w } = await mountFor('A1', [
      notice(),
      changeNotice({ uuid: 'X', activity: { ...changeNotice().activity!, uuid: 'A9' } }),
      changeNotice({ uuid: 'Y', status: 'sent' }),
    ])
    expect(w.find('[data-test="activity-change-banner"]').exists()).toBe(false)
  })

  it('agrupado: aparece en cada actividad incluida (no solo en el ancla), sin «Ahora no»', async () => {
    const { w } = await mountFor('A2', [groupedNotice()])
    const banner = w.get('[data-test="activity-change-banner"]')
    expect(banner.text()).toContain('Hay cambios en la agenda de este día')
    expect(banner.findAll('[data-test="notice-grouped-item"]')).toHaveLength(2)
    expect(banner.find('[data-test="activity-change-dismiss"]').exists()).toBe(false)
  })

  it('«Ahora no» descarta el borrador y el banner desaparece', async () => {
    const { w, fn } = await mountFor('A1', [changeNotice()])
    await w.get('[data-test="activity-change-dismiss"]').trigger('click')
    await flushPromises()
    const discard = fn.mock.calls.find(([u]) => String(u).includes('/NC1/discard/'))
    expect(discard?.[1]?.method).toBe('POST')
    expect(w.find('[data-test="activity-change-banner"]').exists()).toBe(false)
  })

  it('«Revisar y enviar» abre la hoja del aviso', async () => {
    const { w } = await mountFor('A1', [changeNotice()])
    await w.get('[data-test="activity-change-review"]').trigger('click')
    const sheet = w.findComponent({ name: 'NoticeSheet' })
    expect(sheet.props('show')).toBe(true)
    expect(sheet.props('noticeUuid')).toBe('NC1')
  })

  it('sin permiso (403) no pinta nada ni rompe la ficha', async () => {
    stubFetch(() => jsonResponse({ detail: 'x' }, 403))
    const w = mount(ActivityChangeNotices, {
      props: { activityUuid: 'A1', tourUuid: 'T1' },
      global: { plugins: [i18n], stubs: { NoticeSheet: true } },
    })
    await flushPromises()
    expect(w.find('[data-test="activity-change-notices"]').exists()).toBe(false)
  })
})
