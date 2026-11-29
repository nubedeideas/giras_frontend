import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch } from '@/test/reminders'
import { page, proposal } from '@/test/activityProposals'
import TourProposalsPanel from './TourProposalsPanel.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function mountPanel(isAdmin = true) {
  const w = mount(TourProposalsPanel, {
    props: { tourUuid: 'T1', isAdmin, timezone: 'Europe/Madrid' },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
}

describe('TourProposalsPanel', () => {
  it('admin con propuestas: tarjeta con la lista', async () => {
    stubFetch(() => jsonResponse(page([proposal()])))
    const w = await mountPanel()
    expect(w.get('[data-testid="tour-proposals"]').text()).toContain('Propuestas de Giras')
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(1)
  })

  it('sin propuestas no se pinta', async () => {
    stubFetch(() => jsonResponse(page([])))
    const w = await mountPanel()
    expect(w.find('[data-testid="tour-proposals"]').exists()).toBe(false)
  })

  it('un no admin ni pide ni pinta', async () => {
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    const w = await mountPanel(false)
    expect(fn).not.toHaveBeenCalled()
    expect(w.find('[data-testid="tour-proposals"]').exists()).toBe(false)
  })

  it('error de carga con «Reintentar»', async () => {
    let fail = true
    stubFetch(() => (fail ? jsonResponse({}, 500) : jsonResponse(page([proposal()]))))
    const w = await mountPanel()
    expect(w.get('[data-testid="tour-proposals-error"]').text()).toContain(
      'No hemos podido cargar las propuestas.'
    )
    fail = false
    await w.get('[data-testid="tour-proposals-retry"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(1)
  })
})
