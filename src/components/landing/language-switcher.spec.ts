import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useI18n } from 'vue-i18n'

// Selector de idioma de la landing con i18n en frío (spec 2026-12-14-landing-ligera, §6.6): como
// en el navegador, el inglés no está cargado. Al elegir English se descarga `en.public` y solo
// entonces cambian la bandera y los textos; mientras tanto, ni claves crudas ni medio cambio.

const gate = vi.hoisted(() => ({ open: () => {}, closed: Promise.resolve() }))

function closeGate() {
  gate.closed = new Promise<void>((resolve) => (gate.open = resolve))
}

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  closeGate()
  vi.doMock('@/i18n/en.public', async (importOriginal) => {
    await gate.closed
    return importOriginal()
  })
})

afterEach(() => {
  vi.doUnmock('@/i18n/en.public')
  localStorage.clear()
})

async function mountSwitcher() {
  const { default: i18n } = await import('@/i18n')
  const { default: LanguageSwitcher } = await import('./language-switcher.vue')
  // Un texto de la portada junto al selector, para ver cuándo cambia el idioma de la página.
  const Page = defineComponent({
    setup() {
      const { t } = useI18n()
      return () =>
        h('div', [
          h(LanguageSwitcher),
          h('p', { 'data-test': 'hero' }, t('landing.hero.headlinePart1')),
        ])
    },
  })
  const wrapper = mount(Page, { global: { plugins: [i18n] }, attachTo: document.body })
  return { wrapper, i18n }
}

const RAW = /landing\.|\.label/

describe('language-switcher', () => {
  it('English carga los textos antes de cambiar la bandera y la portada', async () => {
    const { wrapper, i18n } = await mountSwitcher()
    await wrapper.get('button[aria-haspopup="listbox"]').trigger('click')
    const english = wrapper.findAll('li[role="option"]').find((li) => li.text().includes('English'))!
    await english.trigger('click')
    await flushPromises()

    // Descargando: todo sigue en español y sin claves crudas.
    expect(i18n.global.locale.value).toBe('es')
    expect(wrapper.find('.fi.fi-es').exists()).toBe(true)
    expect(wrapper.get('[data-test="hero"]').text()).toBe('La logística de tu gira,')
    expect(wrapper.get('button[aria-haspopup="listbox"]').attributes('aria-label')).not.toMatch(RAW)

    gate.open()
    // La descarga real del módulo tarda más que una vuelta de microtareas.
    await vi.waitFor(() => expect(i18n.global.locale.value).toBe('en'))
    await flushPromises()
    expect(wrapper.find('.fi.fi-gb').exists()).toBe(true)
    expect(wrapper.get('[data-test="hero"]').text()).toBe('Your tour logistics,')
    expect(wrapper.get('button[aria-haspopup="listbox"]').attributes('aria-label')).toBe(
      'Idioma / Language'
    )
    expect(localStorage.getItem('locale')).toBe('en')
    wrapper.unmount()
  })

  it('si el inglés no se puede descargar, se queda en español sin avisar', async () => {
    let attempts = 0
    vi.doMock('@/i18n/en.public', () => {
      attempts++
      throw new Error('chunk no disponible')
    })
    const { wrapper, i18n } = await mountSwitcher()
    await wrapper.get('button[aria-haspopup="listbox"]').trigger('click')
    const english = wrapper.findAll('li[role="option"]').find((li) => li.text().includes('English'))!
    await english.trigger('click')
    await vi.waitFor(() => expect(attempts).toBe(1))
    await flushPromises()

    expect(i18n.global.locale.value).toBe('es')
    expect(wrapper.find('.fi.fi-es').exists()).toBe(true)
    expect(wrapper.get('[data-test="hero"]').text()).toBe('La logística de tu gira,')
    expect(document.body.textContent).not.toMatch(/error|chunk/i)
    wrapper.unmount()
  })
})
