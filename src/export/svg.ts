import type { Project } from '../model/types';
import { bakeFrame, isEllipse, type BakedShape, type BakedFrame } from './bake';

/** Static SVG of a single frame. Each group becomes a `<g fill={color}>`
 *  containing one `<ellipse>` per circle and one `<path>` per bridge /
 *  stub. Overlapping fills inside a group create the metaball illusion —
 *  same approach the viewport uses, just emitted as scalable vector
 *  geometry instead of canvas paint. */
export function exportSVG(proj: Project, frame: number): string {
  const W = proj.viewport.width;
  const H = proj.viewport.height;
  const f = bakeFrame(proj, clampFrame(proj, frame));

  const lines: string[] = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  for (const g of f.groups) {
    const grp = proj.groups.find(x => x.id === g.groupId);
    if (!grp) continue;
    const fill = escapeAttr(grp.color);
    lines.push(`  <g fill="${fill}">`);
    for (const s of g.shapes) {
      const out = shapeToSVG(s);
      if (out) lines.push(`    ${out}`);
    }
    lines.push(`  </g>`);
  }
  lines.push(`</svg>`);
  return lines.join('\n');
}

function shapeToSVG(s: BakedShape): string | null {
  if (isEllipse(s)) {
    return `<ellipse cx="${num(s.cx)}" cy="${num(s.cy)}" rx="${num(s.rx)}" ry="${num(s.ry)}"/>`;
  }
  const v = s.vertices;
  const out = s.outTangents;
  const inT = s.inTangents;
  if (v.length === 0) return null;

  // Convert Lottie-style relative tangent vectors to absolute cubic
  // bezier control points. Each segment goes from vertex[i] to
  // vertex[next] with c1 = vertex[i] + outTangent[i] and
  // c2 = vertex[next] + inTangent[next].
  let d = `M ${num(v[0][0])} ${num(v[0][1])}`;
  const last = s.closed ? v.length : v.length - 1;
  for (let i = 0; i < last; i++) {
    const next = (i + 1) % v.length;
    const c1x = v[i][0] + out[i][0];
    const c1y = v[i][1] + out[i][1];
    const c2x = v[next][0] + inT[next][0];
    const c2y = v[next][1] + inT[next][1];
    d += ` C ${num(c1x)} ${num(c1y)} ${num(c2x)} ${num(c2y)} ${num(v[next][0])} ${num(v[next][1])}`;
  }
  if (s.closed) d += ' Z';
  return `<path d="${d}"/>`;
}

function clampFrame(proj: Project, f: number): number {
  return Math.max(0, Math.min(proj.duration - 1, Math.round(f)));
}

function num(n: number): string { return Number(n.toFixed(3)).toString(); }

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Draw a single baked frame onto a 2D context using the same shape
 *  rules as `exportSVG`. Re-exported here so the video exporter can
 *  reuse the same fill logic without duplicating the bezier conversion. */
export function drawBakedFrame(
  ctx: CanvasRenderingContext2D,
  frame: BakedFrame,
  proj: Project,
): void {
  for (const g of frame.groups) {
    const grp = proj.groups.find(x => x.id === g.groupId);
    if (!grp) continue;
    ctx.fillStyle = grp.color;
    for (const s of g.shapes) {
      ctx.beginPath();
      if (isEllipse(s)) {
        ctx.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2);
      } else {
        const v = s.vertices, out = s.outTangents, inT = s.inTangents;
        if (v.length === 0) continue;
        ctx.moveTo(v[0][0], v[0][1]);
        const last = s.closed ? v.length : v.length - 1;
        for (let i = 0; i < last; i++) {
          const next = (i + 1) % v.length;
          ctx.bezierCurveTo(
            v[i][0] + out[i][0], v[i][1] + out[i][1],
            v[next][0] + inT[next][0], v[next][1] + inT[next][1],
            v[next][0], v[next][1],
          );
        }
        if (s.closed) ctx.closePath();
      }
      ctx.fill();
    }
  }
}
