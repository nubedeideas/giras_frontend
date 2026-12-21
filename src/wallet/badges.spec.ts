import { describe, expect, it } from 'vitest'
import { WALLET_BADGES, WALLET_BADGES_SOURCE, walletBadge } from './badges'

// Los distintivos de public/wallet-badges/ son los archivos oficiales sin modificar: su sha256 tiene
// que coincidir con el manifiesto (spec W5 §4.2). Se leen con ?raw (el proyecto no tiene
// @types/node) y se resumen con Web Crypto; los SVG son ASCII sin BOM, así que los bytes coinciden.
const files = import.meta.glob('../../public/wallet-badges/**/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const entries = Object.entries(WALLET_BADGES).flatMap(([platform, byLocale]) =>
  Object.entries(byLocale).map(([locale, badge]) => ({ platform, locale, badge }))
)

describe('distintivos oficiales de Wallet', () => {
  it('hay exactamente los 4 archivos del manifiesto', () => {
    const onDisk = Object.keys(files)
      .map((k) => k.replace('../../public', ''))
      .sort()
    expect(onDisk).toEqual(entries.map((e) => e.badge.src).sort())
  })

  it.each(entries)('$platform/$locale: el sha256 coincide con el archivo', async ({ badge }) => {
    const text = files[`../../public${badge.src}`]
    expect(text).toBeTruthy()
    expect(await sha256(text)).toBe(badge.sha256)
  })

  it.each(entries)('$platform/$locale: width/height son los del viewBox', ({ badge }) => {
    const text = files[`../../public${badge.src}`]
    const m = text.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
    expect(m).not.toBeNull()
    expect(Number(m?.[1])).toBe(badge.width)
    expect(Number(m?.[2])).toBe(badge.height)
  })

  it('ningún distintivo trae scripts', () => {
    for (const text of Object.values(files)) expect(text).not.toMatch(/<script/i)
  })

  it('la procedencia es la página oficial y la fecha es YYYY-MM-DD', () => {
    expect(WALLET_BADGES_SOURCE.apple.url.startsWith('https://developer.apple.com/')).toBe(true)
    expect(WALLET_BADGES_SOURCE.google.url.startsWith('https://developers.google.com/')).toBe(true)
    for (const src of Object.values(WALLET_BADGES_SOURCE)) {
      expect(src.downloadedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(src.rules.length).toBeGreaterThan(0)
    }
  })

  it('walletBadge: en → inglés; es y cualquier otro → español', () => {
    expect(walletBadge('apple', 'en')).toBe(WALLET_BADGES.apple.en)
    expect(walletBadge('apple', 'es')).toBe(WALLET_BADGES.apple.es)
    expect(walletBadge('apple', 'fr')).toBe(WALLET_BADGES.apple.es)
    expect(walletBadge('google', 'en').src).toMatch(/-en\.svg$/)
    expect(walletBadge('google', 'es').src).toMatch(/-es\.svg$/)
  })
})
