export interface Box { x: number; y: number; width: number; height: number; rotation: number }
export interface Point { x: number; y: number }
/** -1 = left/top edge, 0 = centre, 1 = right/bottom edge. */
export type Handle = readonly [-1 | 0 | 1, -1 | 0 | 1];

export function rotatePoint(p: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  return { x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) };
}

/** Resize from one handle while the opposite edge or corner stays put, rotation included. */
export function resizeBox(box: Box, [hx, hy]: Handle, pointer: Point, keepAspect: boolean, min = 8): Box {
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const local = rotatePoint({ x: pointer.x - centre.x, y: pointer.y - centre.y }, -box.rotation);
  const anchor = { x: (-hx * box.width) / 2, y: (-hy * box.height) / 2 };
  let width = hx ? Math.max(min, (local.x - anchor.x) * hx) : box.width;
  let height = hy ? Math.max(min, (local.y - anchor.y) * hy) : box.height;
  if (keepAspect && hx && hy) {
    const scale = Math.max(width / box.width, height / box.height);
    width = box.width * scale;
    height = box.height * scale;
  }
  const moved = rotatePoint({ x: hx ? anchor.x + (hx * width) / 2 : 0, y: hy ? anchor.y + (hy * height) / 2 : 0 }, box.rotation);
  return {
    x: Math.round(centre.x + moved.x - width / 2),
    y: Math.round(centre.y + moved.y - height / 2),
    width: Math.round(width),
    height: Math.round(height),
    rotation: box.rotation,
  };
}
