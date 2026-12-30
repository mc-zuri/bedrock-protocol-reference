// Items as the page shows them. The pictures are those of the viewer.
import { readFileSync } from 'node:fs'
import { customName } from '../../src/actions/result.ts'
import type { Client, Item } from '../../src/index.ts'
import type { Icon, ItemView, Slot } from '../shared/messages.ts'
import { enchantmentsOf } from './enchantments.ts'
import type { PictureOf } from './forms.ts'
import { assetFile } from './viewer.ts'

interface Picture { texture?: string, overlay?: string, tint?: { base?: string, overlay?: string } }
interface Entry extends Picture { variants?: Record<string, string>, auxIcons?: Record<string, Picture> }
interface Assets { items: Record<string, Entry>, textureFiles: Record<string, string> }

export type IconOf = (name: string, metadata?: number) => Icon

function readAssets (version: string): Assets | undefined {
  const index = assetFile('/entities/index.json'), files = index ? JSON.parse(readFileSync(index, 'utf8')) as Record<string, string> : {}
  const file = assetFile(`/entities/${files[`bedrock_${version}`] ?? `bedrock_${version}`}.json`)
  return file ? JSON.parse(readFileSync(file, 'utf8')) as Assets : undefined
}

/** The pictures of a version; of none when the viewer has not got them. */
export function readIcons (version: string): IconOf {
  const assets = readAssets(version)
  return assets ? iconsOf(assets.items, assets.textureFiles) : () => []
}

/** The pictures that a form names: a texture of the game, or one of the web. */
export const readPictures = (version: string): PictureOf => picturesOf(readAssets(version)?.textureFiles ?? {})
export const picturesOf = (files: Assets['textureFiles']): PictureOf => ({ type, data }) => {
  if (type === 'url') return /^https?:\/\//.test(data) ? data : undefined
  const name = data.replace(/\.png$/, ''), file = files[name] ?? files[name.replace(/^textures\//, '')]
  return file && `/textures/${file}`
}

export function iconsOf (items: Assets['items'], files: Assets['textureFiles']): IconOf {
  const layer = (texture: string | undefined, tint: string | undefined) => {
    const file = texture && files[texture]
    return file ? [{ url: `/textures/${file}`, ...(tint && { tint }) }] : []
  }
  return (name, metadata = 0) => {
    const entry = items[name], variant = entry?.variants?.[metadata]
    const { texture, overlay, tint }: Picture = entry?.auxIcons?.[metadata] ?? (variant ? { texture: variant } : entry) ?? {}
    return [...layer(texture, tint?.base), ...layer(overlay, tint?.overlay)]
  }
}

/** diamond_sword: Diamond Sword */
export const title = (name: string): string => name.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')

export function itemView ({ state: { globals: { items } } }: Client, icons: IconOf, item: Item | undefined): Slot {
  if (!item) return null
  const { name, count, metadata, variant, nbt } = item, most = items.durability(name), tags = nbt?.value ?? {}, damage = Number((tags['Damage'] as { value?: number } | undefined)?.value ?? 0)
  const known = items.displayName(name), label = customName(item) ?? (known === name ? title(name) : known)
  return {
    name,
    label,
    count,
    icon: icons(name, metadata || variant),
    ...(most && damage && { left: Math.max(0, 1 - damage / most) }),
    ...(tags['ench'] && { enchanted: true, enchantments: enchantmentsOf(tags) })
  } satisfies ItemView
}
