import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { preview } from '@/test/notices'
import type { NoticePreview } from '@/composables/useNotices'
import type { ReminderChannel } from '@/utils/reminders'
import NoticeComposer from './NoticeComposer.vue'

function mountComposer(p: NoticePreview, channel: ReminderChannel = 'whatsapp') {
  return mount(NoticeComposer, {
    props: {
      preview: p,
      channel,
      templateSlug: p.template_slug,
      drafts: {},
      selection: { use_activity_audience: true, groups: [], contacts: [], excluded_contacts: [] },
      tourUuid: 'T1',
    },
    global: { plugins: [i18n] },
  })
}

function withDuplicates(): NoticePreview {
  const base = preview()
  return preview({
    counts: { ...base.counts, duplicate_phone: 2 },
    cost: { whatsapp: 1, remaining: 120, over_quota: false },
    people: [
      { ...base.people[0], duplicate_phone_of: null },
      { ...base.people[0], contact_uuid: 'c-3', name: 'Marta Ruiz', duplicate_phone_of: 'Ana Pérez' },
    ],
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => jsonResponse([]))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('NoticeComposer: números repetidos', () => {
  it('con WhatsApp y duplicate_phone > 0 explica que llega una vez por número, sin importes', async () => {
    const w = mountComposer(withDuplicates())
    await flushPromises()
    expect(w.get('[data-test="notice-duplicate-phone"]').text()).toBe(
      '2 personas comparten número: el aviso llega una sola vez a cada número'
    )
    const chips = w.findAll('[data-test="notice-person-same-phone"]')
    expect(chips).toHaveLength(1)
    expect(chips[0].text()).toBe('Mismo número que Ana Pérez')
    expect(w.text()).not.toMatch(/\$|USD|€/)
  })

  it('sin duplicados (o sin el campo, backend anterior) no pinta la línea', async () => {
    const w = mountComposer(preview())
    await flushPromises()
    expect(w.find('[data-test="notice-duplicate-phone"]').exists()).toBe(false)
    expect(w.find('[data-test="notice-person-same-phone"]').exists()).toBe(false)
  })

  it('con email no pinta la línea ni los chips aunque vengan', async () => {
    const w = mountComposer(withDuplicates(), 'email')
    await flushPromises()
    expect(w.find('[data-test="notice-duplicate-phone"]').exists()).toBe(false)
    expect(w.find('[data-test="notice-person-same-phone"]').exists()).toBe(false)
  })
})
