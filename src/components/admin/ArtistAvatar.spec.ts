import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ArtistAvatar from './ArtistAvatar.vue'

describe('ArtistAvatar', () => {
  it('con imagen: <img> con el nombre como alt', () => {
    const w = mount(ArtistAvatar, {
      props: { imageUrl: 'https://i.scdn.co/image/x.jpg', name: 'Shakira' },
    })
    const img = w.get('img')
    expect(img.attributes('src')).toBe('https://i.scdn.co/image/x.jpg')
    expect(img.attributes('alt')).toBe('Shakira')
    expect(w.find('[data-testid="artist-avatar-initial"]').exists()).toBe(false)
  })

  it('sin imagen: inicial en mayúscula y nombre accesible', () => {
    const w = mount(ArtistAvatar, { props: { imageUrl: null, name: '  rosalía' } })
    expect(w.find('img').exists()).toBe(false)
    expect(w.get('[data-testid="artist-avatar-initial"]').text()).toBe('R')
    const root = w.get('[data-testid="artist-avatar"]')
    expect(root.attributes('role')).toBe('img')
    expect(root.attributes('aria-label')).toBe('  rosalía')
  })

  it('si la imagen falla, cae a la inicial; una URL nueva vuelve a intentarlo', async () => {
    const w = mount(ArtistAvatar, { props: { imageUrl: 'https://x/rota.jpg', name: 'Bad Bunny' } })
    await w.get('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
    expect(w.get('[data-testid="artist-avatar-initial"]').text()).toBe('B')
    await w.setProps({ imageUrl: 'https://x/buena.jpg' })
    expect(w.find('img').exists()).toBe(true)
  })

  it('nombre vacío: «?»', () => {
    const w = mount(ArtistAvatar, { props: { name: '' } })
    expect(w.get('[data-testid="artist-avatar-initial"]').text()).toBe('?')
  })

  it('tamaños 36 y 56', () => {
    expect(mount(ArtistAvatar, { props: { name: 'A' } }).classes()).toContain('w-9')
    expect(mount(ArtistAvatar, { props: { name: 'A', size: 56 } }).classes()).toContain('w-14')
  })
})
