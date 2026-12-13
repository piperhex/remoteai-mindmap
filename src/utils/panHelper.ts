import type MindElixir from '../index'
import { getTranslate } from './index'

const POINTER_SLOP = 4
const TOUCH_SLOP = 9
const VISIBLE_ROOT_EDGE = 20

// A captured pointer can cross the canvas edge. Keep the grabbed part of the root within reach.
function rootBounds(mei: MindElixir, target: HTMLElement, e: PointerEvent) {
  const area = mei.container.getBoundingClientRect()
  const box = target.getBoundingClientRect()
  const insetX = Math.min(VISIBLE_ROOT_EDGE, box.width / 2)
  const insetY = Math.min(VISIBLE_ROOT_EDGE, box.height / 2)
  return {
    left: area.left + insetX + e.clientX - box.right,
    right: area.right - insetX + e.clientX - box.left,
    top: area.top + insetY + e.clientY - box.bottom,
    bottom: area.bottom - insetY + e.clientY - box.top,
  }
}

export function translateMap(mei: MindElixir, dx: number, dy: number, smooth = false) {
  if (dx === 0 && dy === 0) return false
  const { map, scaleVal, bus } = mei
  const { x, y } = getTranslate(map.style.transform)
  if (smooth) {
    map.style.transition = 'transform 0.3s'
    setTimeout(() => { map.style.transition = 'none' }, 300)
  }
  map.style.transform = `translate3d(${x + dx}px, ${y + dy}px, 0) scale(${scaleVal})`
  bus.fire('move', { dx, dy })
  return true
}

export function createPanHelper(mei: MindElixir) {
  return {
    x: 0,
    y: 0,
    moved: false, // differentiate click and move
    mousedown: false,
    bounds: undefined as ReturnType<typeof rootBounds> | undefined,
    handlePointerDown(e: PointerEvent, root = false) {
      this.clear()
      const target = e.target as HTMLElement
      const mouseMoveButton = mei.mouseSelectionButton === 0 ? 2 : 0

      // Support space + left mouse button drag
      const isSpaceDrag = mei.spacePressed && e.button === 0 && e.pointerType === 'mouse'
      // both button can be used to drag in readonly mode
      const isNormalDrag = !mei.editable || e.pointerType === 'touch' ||
        (e.button === mouseMoveButton && e.pointerType === 'mouse')

      if (!root && !isSpaceDrag && !isNormalDrag) return

      this.x = e.clientX
      this.y = e.clientY

      if (target.className !== 'circle' && target.contentEditable !== 'plaintext-only') {
        if (root) this.bounds = rootBounds(mei, target, e)
        this.mousedown = true
        target.setPointerCapture(e.pointerId)
      }
    },
    handlePointerMove(e: PointerEvent) {
      if (!this.mousedown) return false
      if ((e.target as HTMLElement).contentEditable === 'plaintext-only' && !mei.spacePressed) return false

      const bounds = this.bounds
      const x = bounds ? Math.max(bounds.left, Math.min(bounds.right, e.clientX)) : e.clientX
      const y = bounds ? Math.max(bounds.top, Math.min(bounds.bottom, e.clientY)) : e.clientY
      const dx = x - this.x, dy = y - this.y
      const slop = e.pointerType === 'touch' ? TOUCH_SLOP : POINTER_SLOP
      if (!this.moved && bounds && Math.hypot(dx, dy) <= slop) return false
      this.x = x
      this.y = y
      this.moved = true
      // Wheel and background gestures keep the usual center clamp. The root follows the pointer at any zoom.
      return bounds ? translateMap(mei, dx, dy) : mei.move(dx, dy)
    },
    handlePointerUp(e: PointerEvent) {
      if (!this.mousedown) return
      const target = e.target as HTMLElement
      if (target.hasPointerCapture && target.hasPointerCapture(e.pointerId)) {
        target.releasePointerCapture(e.pointerId)
      }
      this.mousedown = false
      this.bounds = undefined
    },
    clear() {
      this.mousedown = false
      this.moved = false
      this.bounds = undefined
    },
  }
}
