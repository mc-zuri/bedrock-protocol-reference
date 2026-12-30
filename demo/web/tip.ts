// What an item is, beside the mouse: at once, and also when its slot is drawn again under the mouse.
import { $ } from './page.ts'

const GAP = 14
let mouse: [number, number] | undefined

function show (): void {
  const over = mouse && document.elementFromPoint(...mouse), text = over?.closest<HTMLElement>('[data-tip]')?.dataset['tip'], tip = $('tip')
  const isShown = tip.matches(':popover-open')
  if (!text || !mouse || document.pointerLockElement) {
    if (isShown) tip.hidePopover()
    return
  }
  if (!isShown) tip.showPopover()
  if (tip.textContent !== text) tip.textContent = text
  const { offsetWidth: width, offsetHeight: height } = tip, [x, y] = mouse
  tip.style.transform = `translate(${Math.max(0, x + GAP + width > innerWidth ? x - GAP - width : x + GAP)}px, ${Math.max(0, Math.min(y + GAP, innerHeight - height))}px)`
}

export function showTips (): void {
  addEventListener('pointermove', ({ clientX, clientY }) => {
    mouse = [clientX, clientY]
    show()
  })
  document.addEventListener('pointerleave', () => { mouse = undefined; show() })
  new MutationObserver(show).observe($('screen'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
}
