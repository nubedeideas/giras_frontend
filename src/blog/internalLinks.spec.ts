import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleInternalLinkClick } from './internalLinks'

const push = vi.fn()
const router = { push }

function clickOn(html: string, selector: string, init: MouseEventInit = {}) {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.appendChild(root)
  let handled = false
  let prevented = false
  root.addEventListener('click', (e) => {
    handled = handleInternalLinkClick(e, router)
    prevented = e.defaultPrevented
    // jsdom no navega: sin esto, cada clic no interceptado ensucia la salida con un error.
    e.preventDefault()
  })
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
  root.querySelector(selector)!.dispatchEvent(event)
  root.remove()
  return { handled, prevented }
}

beforeEach(() => push.mockReset())

describe('handleInternalLinkClick', () => {
  it('enlace interno: preventDefault y router.push (también desde un hijo del <a>)', () => {
    expect(clickOn('<a href="/soporte#day-sheet">x</a>', 'a')).toEqual({
      handled: true,
      prevented: true,
    })
    expect(push).toHaveBeenCalledWith('/soporte#day-sheet')
    expect(clickOn('<a href="/tour-managers"><strong>x</strong></a>', 'strong').handled).toBe(true)
    expect(push).toHaveBeenLastCalledWith('/tour-managers')
  })

  it.each([
    ['//evil.com', '<a href="//evil.com">x</a>', {}],
    ['https externo', '<a href="https://example.com">x</a>', {}],
    ['target _blank', '<a href="/soporte" target="_blank">x</a>', {}],
    ['metaKey', '<a href="/soporte">x</a>', { metaKey: true }],
    ['ctrlKey', '<a href="/soporte">x</a>', { ctrlKey: true }],
    ['shiftKey', '<a href="/soporte">x</a>', { shiftKey: true }],
    ['botón central', '<a href="/soporte">x</a>', { button: 1 }],
    ['ancla #', '<a href="#seccion">x</a>', {}],
  ])('no intercepta: %s', (_name, html, init) => {
    expect(clickOn(html, 'a', init)).toEqual({ handled: false, prevented: false })
    expect(push).not.toHaveBeenCalled()
  })

  it('no intercepta un clic fuera de un <a>', () => {
    expect(clickOn('<p>texto</p>', 'p').handled).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })
})
