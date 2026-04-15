export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export function createCamera(): Camera {
  return { x: 0, y: 0, zoom: 1 };
}

export function screenToWorld(
  sx: number, sy: number,
  cam: Camera, viewW: number, viewH: number
): { x: number; y: number } {
  return {
    x: (sx - viewW / 2) / cam.zoom + viewW / 2 - cam.x,
    y: (sy - viewH / 2) / cam.zoom + viewH / 2 - cam.y,
  };
}

export function applyCamera(
  ctx: CanvasRenderingContext2D,
  cam: Camera, dpr: number,
  viewW: number, viewH: number
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-viewW / 2 + cam.x, -viewH / 2 + cam.y);
}
