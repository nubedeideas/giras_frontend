import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_TYPE_ICONS,
  CATEGORY_ICONS,
  activityTypeIconPaths,
  resolveActivityTypeIcon,
} from './activityTypeIcons'

// Los 24 nombres de Lucide que hay hoy en `ActivityType.icon` (DB de dev, 2026-12-04).
const DB_ICONS = [
  'plane',
  'truck',
  'door-open',
  'door-closed',
  'music-2',
  'volume-2',
  'music',
  'package',
  'package-x',
  'mic',
  'radio',
  'tv',
  'camera',
  'megaphone',
  'shield',
  'clipboard',
  'users',
  'alert-triangle',
  'heart',
  'star',
  'edit',
  'sun',
  'user',
  'more-horizontal',
]

describe('resolveActivityTypeIcon', () => {
  it('los 24 nombres de la DB resuelven a sí mismos, salvo truck → bus', () => {
    expect(DB_ICONS).toHaveLength(24)
    for (const name of DB_ICONS) {
      expect(resolveActivityTypeIcon(name, 'other')).toBe(name === 'truck' ? 'bus' : name)
    }
  })

  it('el registro tiene los 24 nombres más calendar y bus, todos con contenido', () => {
    for (const name of [...DB_ICONS, 'calendar', 'bus']) {
      expect(ACTIVITY_TYPE_ICONS[name]).toMatch(/^<(path|circle|rect|polyline|polygon|line) /)
    }
    for (const key of Object.values(CATEGORY_ICONS)) {
      expect(ACTIVITY_TYPE_ICONS[key]).toBeTruthy()
    }
  })

  it('desconocido, vacío o calendar → icono de su categoría', () => {
    expect(resolveActivityTypeIcon('rocket', 'logistics')).toBe('bus')
    expect(resolveActivityTypeIcon('calendar', 'production')).toBe('music')
    expect(resolveActivityTypeIcon('', 'media')).toBe('mic')
    expect(resolveActivityTypeIcon(null, 'meetings')).toBe('users')
    expect(resolveActivityTypeIcon(undefined, 'fan')).toBe('heart')
    expect(resolveActivityTypeIcon('calendar', 'personal')).toBe('user')
    expect(resolveActivityTypeIcon('rocket', 'other')).toBe('calendar')
  })

  it('sin categoría (o desconocida) → calendar', () => {
    expect(resolveActivityTypeIcon('rocket')).toBe('calendar')
    expect(resolveActivityTypeIcon(null, null)).toBe('calendar')
    expect(resolveActivityTypeIcon('rocket', 'otra')).toBe('calendar')
  })

  it('no resuelve claves heredadas del prototipo', () => {
    expect(resolveActivityTypeIcon('constructor', 'toString')).toBe('calendar')
  })

  it('activityTypeIconPaths devuelve el SVG del registro', () => {
    expect(activityTypeIconPaths('truck')).toBe(ACTIVITY_TYPE_ICONS.bus)
  })
})
