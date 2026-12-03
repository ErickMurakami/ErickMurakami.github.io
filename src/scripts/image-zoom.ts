/**
 * Zoom and pan for an enlarged image. The image sits in a clipping stage and is
 * scaled with a transform around the pointer: wheel to zoom, click or double-tap
 * to toggle, drag to pan, pinch on touch screens, +/-/0 on the keyboard.
 * Returns a reset function to call whenever a new image is shown.
 */
const MIN = 1, MAX = 6, CLICK_ZOOM = 2.5;

export function attachImageZoom(stage: HTMLElement, image: HTMLImageElement, signal: AbortSignal) {
  let scale = 1, x = 0, y = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDistance = 0, moved = 0, dragStart = { x: 0, y: 0, px: 0, py: 0 };

  const apply = (animate = false) => {
    const rect = stage.getBoundingClientRect();
    const limitX = (rect.width * (scale - 1)) / 2, limitY = (rect.height * (scale - 1)) / 2;
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    image.style.transition = animate ? 'transform 180ms cubic-bezier(.2,.7,.2,1)' : 'none';
    image.style.transform = scale === 1 ? '' : `translate(${x}px, ${y}px) scale(${scale})`;
    stage.dataset.zoomed = scale > 1 ? '' : 'false';
    if (scale === 1) delete stage.dataset.zoomed;
  };
  const zoomAt = (next: number, clientX: number, clientY: number, animate = false) => {
    next = Math.max(MIN, Math.min(MAX, next));
    const rect = stage.getBoundingClientRect();
    const cx = clientX - (rect.left + rect.width / 2), cy = clientY - (rect.top + rect.height / 2);
    const ratio = next / scale;
    // Keep the point under the cursor fixed while the scale changes.
    x = cx - (cx - x) * ratio;
    y = cy - (cy - y) * ratio;
    scale = next;
    if (scale === 1) { x = 0; y = 0; }
    apply(animate);
  };
  const centre = () => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoomAt(scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0025)), event.clientX, event.clientY);
  }, { passive: false, signal });

  stage.addEventListener('pointerdown', event => {
    if ((event.target as Element).closest('button')) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved = 0;
    if (pointers.size === 1) dragStart = { x: event.clientX, y: event.clientY, px: x, py: y };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }, { signal });
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDistance) zoomAt(scale * (distance / pinchDistance), (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinchDistance = distance;
      moved = 99;
    } else if (pointers.size === 1 && scale > 1) {
      moved = Math.max(moved, Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y));
      x = dragStart.px + (event.clientX - dragStart.x);
      y = dragStart.py + (event.clientY - dragStart.y);
      apply();
    }
  }, { signal });
  const end = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const wasSingle = pointers.size === 1;
    pointers.delete(event.pointerId);
    pinchDistance = 0;
    if (pointers.size === 1) { const [p] = [...pointers.values()]; dragStart = { x: p.x, y: p.y, px: x, py: y }; }
    if (wasSingle && event.type === 'pointerup' && moved < 6) {
      scale > 1 ? zoomAt(1, event.clientX, event.clientY, true) : zoomAt(CLICK_ZOOM, event.clientX, event.clientY, true);
    }
  };
  stage.addEventListener('pointerup', end, { signal });
  stage.addEventListener('pointercancel', end, { signal });

  const keys = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const c = centre();
    if (event.key === '+' || event.key === '=') { zoomAt(scale * 1.4, c.x, c.y, true); event.preventDefault(); }
    else if (event.key === '-' || event.key === '_') { zoomAt(scale / 1.4, c.x, c.y, true); event.preventDefault(); }
    else if (event.key === '0') { zoomAt(1, c.x, c.y, true); event.preventDefault(); }
  };
  document.addEventListener('keydown', keys, { signal });

  return () => { scale = 1; x = 0; y = 0; pointers.clear(); apply(); };
}
