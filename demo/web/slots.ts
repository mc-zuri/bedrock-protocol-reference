// An item in its slot: the picture, how many, and how worn it is.
import type { Icon, Slot } from '../shared/messages.ts'

export function element<K extends keyof HTMLElementTagNameMap> (tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag)
  made.className = className
  made.textContent = text
  return made
}

/** Each picture in its colour, one over the other; the first frame of one that moves. */
export function picture (icon: Icon): HTMLElement {
  const all = element('span', 'icon')
  for (const { url, tint } of icon) {
    const layer = element('span'), image = `url("${url}")`
    layer.style.backgroundImage = image
    if (tint) Object.assign(layer.style, { backgroundColor: tint, backgroundBlendMode: 'multiply', maskImage: image })
    all.append(layer)
  }
  return all
}

export function slot<K extends 'div' | 'button'> (tag: K, item: Slot): HTMLElementTagNameMap[K] {
  const made = element(tag, 'slot')
  if (!item) return made
  const { label, count, icon, left, enchanted, enchantments = [] } = item, text = count > 1 ? `${count} ${label}` : label, name = left === undefined ? text : `${text}, ${Math.round(left * 100)}% left`
  made.dataset['tip'] = [name, ...enchantments].join('\n')
  made.setAttribute('aria-label', [name, ...enchantments].join(', '))
  made.classList.toggle('enchanted', !!enchanted)
  made.append(icon.length ? picture(icon) : element('span', 'name', label))
  if (count > 1) made.append(element('span', 'count', String(count)))
  if (left !== undefined) {
    const bar = element('span', 'worn'), fill = element('span')
    Object.assign(fill.style, { width: `${left * 100}%`, background: `hsl(${left * 120} 100% 45%)` })
    bar.append(fill)
    made.append(bar)
  }
  return made
}
