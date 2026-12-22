import { describe, expect, it } from 'vitest'
import { TITLE_MAX_LENGTH, blogPostTitle } from './head'

describe('blogPostTitle', () => {
  it('añade « | Giras» si cabe en 60 caracteres', () => {
    expect(blogPostTitle('Qué es un day sheet')).toBe('Qué es un day sheet | Giras')
  })

  it('justo en el límite lleva sufijo; un carácter más, solo el título', () => {
    const fits = 'a'.repeat(TITLE_MAX_LENGTH - ' | Giras'.length)
    expect(blogPostTitle(fits)).toBe(`${fits} | Giras`)
    expect(blogPostTitle(fits).length).toBe(60)
    const tooLong = `${fits}b`
    expect(blogPostTitle(tooLong)).toBe(tooLong)
  })
})
