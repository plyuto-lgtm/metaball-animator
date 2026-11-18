import { useEffect, useRef, useState } from 'preact/hooks';
import { Undo, Redo, Play, Pause } from 'iconoir-react';
import { UIModal, UIButton, UISlider, UISegmented } from './UI';
import { project, currentFrame, insertGroup } from '../model/store';
import { nextGroupColor, type Project } from '../model/types';
import { resolvedTheme } from '../model/theme';
import { bakeFrame } from '../export/bake';
import { drawBakedFrame } from '../export/svg';
import {
  type Cell, type Glyph, type SymmetryId, type IntroKind,
  SYMMETRIES, SAMPLES, key, parseKey, has, inGrid, emptyGlyph, cloneGlyph,
  addSlot, removeSlot, joinSlots, cutJoin, lineCells, applyRun, applySymmetryToDrawing,
  imagesOf, symmetryOps, transform, layoutGlyph, glyphToGroup, glyphFromSample, generateGlyph,
  liveCells, liveEdges, centerActive, levelOf, maxLevel, falloffScale, introOrigin,
} from '../glyph/glyphGrid';

interface Props { onClose: () => void }

type Tool = 'draw' | 'line' | 'erase' | 'center';

const STORE_KEY = 'metaballer.glyph-grid.v1';
const PAD = 28;

interface Saved { glyph: Omit<Glyph, 'cells' | 'edges'> & { cells: string[]; edges: string[] }; sym: SymmetryId; intro: IntroKind; stagger: number; travel: number }

function loadSaved(): Saved | null {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { return null; }
}
function initialGlyph(): Glyph {
  const s = loadSaved();
  if (s?.glyph) return { ...emptyGlyph(), ...s.glyph, cells: new Set(s.glyph.cells), edges: new Set(s.glyph.edges) };
  return glyphFromSample(SAMPLES[0], emptyGlyph());
}

/** Small inline icons for the symmetry row — drawn to match iconoir's 1.5px stroke. */
function SymIcon({ id }: { id: SymmetryId }) {
  const ax = { 'stroke-dasharray': '2 2.4', opacity: 0.7 };
  const p = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' as const };
  switch (id) {
    case 'none': return <svg {...p}><circle cx="12" cy="12" r="4" /></svg>;
    case 'x': return <svg {...p}><path {...ax} d="M12 3.5v17" /><circle cx="6.5" cy="12" r="3" /><circle cx="17.5" cy="12" r="3" /></svg>;
    case 'y': return <svg {...p}><path {...ax} d="M3.5 12h17" /><circle cx="12" cy="6.5" r="3" /><circle cx="12" cy="17.5" r="3" /></svg>;
    case 'xy': return <svg {...p}><path {...ax} d="M12 3.5v17M3.5 12h17" /><circle cx="7" cy="7" r="2.3" /><circle cx="17" cy="7" r="2.3" /><circle cx="7" cy="17" r="2.3" /><circle cx="17" cy="17" r="2.3" /></svg>;
    case 'r2': return <svg {...p}><circle cx="7" cy="8" r="2.6" /><circle cx="17" cy="16" r="2.6" /><circle cx="12" cy="12" r="0.9" fill="currentColor" /></svg>;
    case 'r4': return <svg {...p}><circle cx="12" cy="5.5" r="2.2" /><circle cx="18.5" cy="12" r="2.2" /><circle cx="12" cy="18.5" r="2.2" /><circle cx="5.5" cy="12" r="2.2" /></svg>;
    case 'k8': return <svg {...p}><circle cx="12" cy="12" r="2.4" />{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <circle cx={12 + 7 * Math.cos(i * Math.PI / 4)} cy={12 + 7 * Math.sin(i * Math.PI / 4)} r="1.5" />)}</svg>;
  }
}

/** Build a throwaway project so the preview uses Metaballer's own bake + draw path. */
function previewProject(groupProject: Project['groups'][number], w: number, h: number): Project {
  return { name: 'glyph-preview', fps: 30, duration: 10_000, groups: [groupProject], viewport: { width: w, height: h } };
}

export function GlyphGridModal({ onClose }: Props) {
  const saved = useRef(loadSaved());
  const glyphRef = useRef<Glyph>(initialGlyph());
  const [, setVersion] = useState(0);
  const bump = () => setVersion(v => v + 1);
  const g = glyphRef.current;

  const [tool, setTool] = useState<Tool>('draw');
  const [sym, setSym] = useState<SymmetryId>(saved.current?.sym ?? 'none');
  const [intro, setIntro] = useState<IntroKind>(saved.current?.intro ?? 'bloom');
  const [stagger, setStagger] = useState(saved.current?.stagger ?? 4);
  const [travel, setTravel] = useState(saved.current?.travel ?? 24);
  const [playing, setPlaying] = useState(false);
  const color = useRef(nextGroupColor()).current;

  // Local undo for the editor session.
  const undoStack = useRef<Glyph[]>([]);
  const redoStack = useRef<Glyph[]>([]);
  const checkpoint = () => { undoStack.current.push(cloneGlyph(glyphRef.current)); if (undoStack.current.length > 100) undoStack.current.shift(); redoStack.current = []; };
  const swap = (from: Glyph[], to: Glyph[]) => { const prev = from.pop(); if (!prev) return; to.push(cloneGlyph(glyphRef.current)); glyphRef.current = prev; bump(); };
  const mutate = (fn: (g: Glyph) => void) => { checkpoint(); fn(glyphRef.current); bump(); };

  useEffect(() => {
    const gl = glyphRef.current;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ glyph: { ...gl, cells: [...gl.cells], edges: [...gl.edges] }, sym, intro, stagger, travel }));
    } catch { /* storage may be unavailable */ }
  });

  // ── Canvas ──
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 520, h: 460 });
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setSize({ w: Math.max(200, r.width), h: Math.max(200, r.height) }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hover = useRef<Cell | null>(null);
  const drag = useRef<null | { mode: Tool | 'erase'; last: Cell | null; lastPt: [number, number]; start: [number, number]; moved: boolean; down: Cell | null; downWasSet: boolean; anchor?: Cell; base?: Glyph }>(null);
  const trail = useRef<[number, number][]>([]);
  const playFrame = useRef<number | null>(null);

  const layout = () => layoutGlyph(g, size.w, size.h, PAD, 'grid');
  const introOpts = { kind: intro, startFrame: 0, stagger, travel };
  const totalFrames = () => {
    const origin = introOrigin(g);
    return intro === 'none' || !origin ? 0 : maxLevel(g, origin) * stagger + travel;
  };

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = size;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const css = getComputedStyle(document.documentElement);
    const tok = (n: string, fb: string) => css.getPropertyValue(n).trim() || fb;
    const light = resolvedTheme.value === 'light';
    const accent = tok('--accent', '#ff6b35');
    const L = layout(), p = L.pitch;
    const cx = (c: number) => L.ox + c * p, cy = (r: number) => L.oy + r * p;
    const R = (p * g.size) / 200;

    // Guides: slot dots and the gap circles between slots.
    ctx.lineWidth = 1;
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      ctx.fillStyle = light ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.arc(cx(c), cy(r), Math.max(1.2, p * 0.03), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = light ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.arc(cx(c), cy(r), R, 0, Math.PI * 2); ctx.stroke();
    }

    // Symmetry axes / turn centre.
    if (sym !== 'none' && symmetryOps(g, sym).length > 1) {
      const x0 = cx(-0.5), x1 = cx(g.cols - 0.5), y0 = cy(-0.5), y1 = cy(g.rows - 0.5), gx = (x0 + x1) / 2, gy = (y0 + y1) / 2;
      ctx.save(); ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.globalAlpha = 0.55; ctx.setLineDash([5, 5]);
      const line = (a: number, b: number, c: number, d: number) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); };
      if (sym === 'x' || sym === 'xy' || sym === 'k8') line(gx, y0, gx, y1);
      if (sym === 'y' || sym === 'xy' || sym === 'k8') line(x0, gy, x1, gy);
      if (sym === 'k8') { line(x0, y0, x1, y1); line(x1, y0, x0, y1); }
      ctx.setLineDash([]); ctx.globalAlpha = 0.9;
      if (sym === 'r2' || sym === 'r4') { ctx.beginPath(); ctx.arc(gx, gy, 3, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(gx, gy, Math.max(9, p * 0.2), 0.4, Math.PI * 2 - 0.4); ctx.stroke(); }
      ctx.restore();
    }

    // The mark itself, rendered by the real metaball engine.
    if (g.cells.size) {
      const { group } = glyphToGroup(g, { width: w, height: h, name: 'preview', color, fit: 'grid', pad: PAD, intro: playFrame.current !== null ? introOpts : undefined });
      const proj = previewProject(group, w, h);
      drawBakedFrame(ctx, bakeFrame(proj, playFrame.current ?? 0), proj);
    }

    if (playFrame.current !== null) return;

    // Hover feedback, repeated for every symmetry image.
    const hv = hover.current;
    if (hv && !drag.current) {
      for (const q of imagesOf(g, sym, hv[0], hv[1])) {
        const filled = has(g, q[0], q[1]);
        ctx.beginPath(); ctx.arc(cx(q[1]), cy(q[0]), R, 0, Math.PI * 2);
        if (tool === 'erase' && filled) { ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke(); }
        else if (!filled && (tool === 'draw' || tool === 'line')) { ctx.fillStyle = light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)'; ctx.fill(); }
        else if (filled && tool === 'center') { ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
    }

    // Centre marker + ring levels.
    if (centerActive(g)) {
      const [r, c] = parseKey(g.center!);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(cx(c), cy(r), Math.max(3, p * 0.07), 0, Math.PI * 2); ctx.fill();
      if (tool === 'center') {
        ctx.font = `500 ${Math.max(9, Math.min(12, p * 0.18))}px ${tok('--font-mono', 'monospace')}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = light ? '#fff' : '#111';
        for (const [rr, cc] of liveCells(g)) if (key(rr, cc) !== g.center) ctx.fillText(String(levelOf(g, rr, cc)), cx(cc), cy(rr));
      }
    }

    // Drag trail with its mirrored copies.
    if (trail.current.length > 1) {
      ctx.save(); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = accent;
      symmetryOps(g, sym).forEach((op, i) => {
        ctx.globalAlpha = i ? 0.35 : 0.8; ctx.beginPath();
        trail.current.forEach((pt, j) => {
          const q = transform(g, op, (pt[1] - L.oy) / p, (pt[0] - L.ox) / p);
          const x = L.ox + q[1] * p, y = L.oy + q[0] * p;
          if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      });
      ctx.restore();
    }
  };

  useEffect(draw);

  // Intro preview playback.
  useEffect(() => {
    if (!playing) { playFrame.current = null; draw(); return; }
    const total = totalFrames();
    if (!total) { setPlaying(false); return; }
    let raf = 0, t0 = performance.now();
    const loop = (now: number) => {
      const f = ((now - t0) / 1000) * (project.value.fps || 30);
      playFrame.current = f > total + 18 ? (t0 = now, 0) : Math.min(f, total);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // `draw` and `totalFrames` are recreated every render; the loop only needs to restart when playback inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, intro, stagger, travel]);

  // ── Pointer input ──
  const pt = (e: PointerEvent): [number, number] => { const r = canvasRef.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const cellAt = (x: number, y: number, tight: boolean): Cell | null => {
    const L = layout();
    const c = Math.round((x - L.ox) / L.pitch), r = Math.round((y - L.oy) / L.pitch);
    if (!inGrid(g, r, c)) return null;
    if (tight && Math.hypot(x - (L.ox + c * L.pitch), y - (L.oy + r * L.pitch)) > L.pitch * 0.34) return null;
    return [r, c];
  };
  /** Nearest join whose midpoint is under the pointer (for cutting a single neck). */
  const joinAt = (x: number, y: number): [Cell, Cell] | null => {
    const L = layout();
    let best: [Cell, Cell] | null = null, bd = L.pitch * 0.3;
    for (const [a, b] of liveEdges(g)) {
      const mx = L.ox + ((a[1] + b[1]) / 2) * L.pitch, my = L.oy + ((a[0] + b[0]) / 2) * L.pitch;
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = [a, b]; }
    }
    return best;
  };
  const eraseAt = (x: number, y: number) => {
    const t = cellAt(x, y, true);
    if (t && has(g, t[0], t[1])) { removeSlot(g, sym, t[0], t[1]); return; }
    const j = joinAt(x, y);
    if (j) cutJoin(g, sym, j[0], j[1]);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    setPlaying(false);
    const [x, y] = pt(e);
    const mode: Tool = (tool === 'draw' || tool === 'line') && e.shiftKey ? 'erase' : tool;
    const loose = cellAt(x, y, false), tight = cellAt(x, y, true);
    if (mode === 'center') {
      if (!loose || !has(g, loose[0], loose[1])) return;
      mutate(gl => {
        const k = key(loose[0], loose[1]);
        gl.center = gl.center === k ? null : k;
        if (gl.center && gl.scale === 'uniform') gl.scale = 'falloff';
      });
      return;
    }
    checkpoint();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (mode === 'line') {
      if (!loose) { undoStack.current.pop(); return; }
      drag.current = { mode, last: null, lastPt: [x, y], start: [x, y], moved: false, down: loose, downWasSet: false, anchor: loose, base: cloneGlyph(g) };
      applyRun(g, sym, [loose]);
    } else {
      drag.current = { mode, last: tight, lastPt: [x, y], start: [x, y], moved: false, down: loose, downWasSet: loose ? has(g, loose[0], loose[1]) : false };
      if (mode === 'draw' && tight && !has(g, tight[0], tight[1])) addSlot(g, sym, tight[0], tight[1]);
      if (mode === 'erase') eraseAt(x, y);
      trail.current = [[x, y]];
    }
    bump();
  };

  const onPointerMove = (e: PointerEvent) => {
    const [x, y] = pt(e);
    const d = drag.current;
    if (!d) {
      const c = cellAt(x, y, false);
      const prev = hover.current;
      if ((c ? key(c[0], c[1]) : '') !== (prev ? key(prev[0], prev[1]) : '')) { hover.current = c; draw(); }
      return;
    }
    if (d.mode === 'line') {
      const L = layout();
      const target: Cell = [Math.round((y - L.oy) / L.pitch), Math.round((x - L.ox) / L.pitch)];
      const next = cloneGlyph(d.base!);
      applyRun(next, sym, lineCells(next, d.anchor!, target));
      glyphRef.current = next; bump();
      return;
    }
    strokeTo(d, x, y);
    bump();
  };

  /** Walk the drag from its last point to (x, y) so fast strokes still visit every slot in order. */
  const strokeTo = (d: NonNullable<typeof drag.current>, x: number, y: number) => {
    if (Math.hypot(x - d.start[0], y - d.start[1]) > 5) d.moved = true;
    const p = layout().pitch;
    const [lx, ly] = d.lastPt, steps = Math.max(1, Math.ceil(Math.hypot(x - lx, y - ly) / (p / 6)));
    for (let i = 1; i <= steps; i++) {
      const sx = lx + (x - lx) * i / steps, sy = ly + (y - ly) * i / steps;
      if (d.mode === 'erase') { eraseAt(sx, sy); continue; }
      const c = cellAt(sx, sy, true);
      if (!c || (d.last && key(c[0], c[1]) === key(d.last[0], d.last[1]))) continue;
      addSlot(g, sym, c[0], c[1]);
      if (d.last) joinSlots(g, sym, d.last, c);
      d.last = c;
    }
    d.lastPt = [x, y];
    trail.current.push([x, y]);
  };

  const onPointerUp = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (d.mode !== 'line' && e.type === 'pointerup') { const [x, y] = pt(e); strokeTo(d, x, y); }
    drag.current = null; trail.current = [];
    if (d.mode === 'draw' && !d.moved && d.down) {
      // A tap toggles the slot (and its mirror images).
      if (d.downWasSet) removeSlot(glyphRef.current, sym, d.down[0], d.down[1]);
      else addSlot(glyphRef.current, sym, d.down[0], d.down[1]);
    }
    const before = undoStack.current[undoStack.current.length - 1];
    const now = glyphRef.current;
    if (before && [...before.cells].join() === [...now.cells].join() && [...before.edges].join() === [...now.edges].join() && before.center === now.center) undoStack.current.pop();
    bump();
  };

  // ── Keyboard (scoped to the modal) ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || e.key === 'Escape') return;
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      // Everything else stays inside the editor so app shortcuts (Space plays the timeline,
      // arrows nudge circles, ⌘Z undoes the project) don't fire underneath the modal.
      e.stopPropagation();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) swap(redoStack.current, undoStack.current); else swap(undoStack.current, redoStack.current); return; }
      if (mod || e.altKey) return;
      if (k === 'd') setTool('draw');
      else if (k === 'l') setTool('line');
      else if (k === 'e') setTool('erase');
      else if (k === 'c') setTool('center');
      else if (k === 'm') { const i = SYMMETRIES.findIndex(s => s.id === sym); chooseSym(SYMMETRIES[(i + 1) % SYMMETRIES.length].id); }
      else if (k === 'r') generate();
      else if (e.code === 'Space') { e.preventDefault(); setPlaying(p => !p); }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); insert(); }
      else if (e.key.startsWith('Arrow')) e.preventDefault();
    };
    // Capture phase so the app-level shortcuts (Space = play timeline, arrows…) don't fire underneath.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  // ── Actions ──
  const chooseSym = (id: SymmetryId) => {
    const def = SYMMETRIES.find(s => s.id === id)!;
    if (def.square && g.rows !== g.cols) mutate(gl => { const n = Math.max(gl.rows, gl.cols); gl.rows = gl.cols = n; });
    setSym(id);
  };
  const generate = () => { checkpoint(); glyphRef.current = generateGlyph(g, sym); bump(); };
  const setNum = (prop: 'cols' | 'rows' | 'size' | 'falloff' | 'curve') => (v: number) => { glyphRef.current[prop] = v; bump(); };

  const insert = () => {
    if (!liveCells(g).length) return;
    const p = project.value;
    const n = p.groups.length + 1;
    const { group, endFrame } = glyphToGroup(g, {
      width: p.viewport.width, height: p.viewport.height, name: `Glyph ${n}`, color, fit: 'mark',
      intro: { ...introOpts, startFrame: currentFrame.value },
    });
    insertGroup(group, endFrame);
    onClose();
  };

  const slots = liveCells(g).length, joins = liveEdges(g).length;
  const total = totalFrames();
  const fps = project.value.fps || 30;

  return (
    <UIModal onClose={onClose} title="Glyph Grid" width={940} maxHeight="calc(100vh - 48px)" padding="14px">
      <div class="glyph-grid">
        <div class="glyph-grid__stage">
          <div class="glyph-grid__bar">
            <div class="glyph-grid__tools">
            <UISegmented<Tool>
              value={tool}
              onChange={setTool}
              options={[{ id: 'draw', label: 'Draw' }, { id: 'line', label: 'Line' }, { id: 'erase', label: 'Erase' }, { id: 'center', label: 'Centre' }]}
            />
            </div>
            <div class="glyph-grid__spacer" />
            <UIButton icon variant="ghost" size="sm" title="Undo (⌘Z)" disabled={!undoStack.current.length} onClick={() => swap(undoStack.current, redoStack.current)}><Undo width={14} height={14} /></UIButton>
            <UIButton icon variant="ghost" size="sm" title="Redo (⇧⌘Z)" disabled={!redoStack.current.length} onClick={() => swap(redoStack.current, undoStack.current)}><Redo width={14} height={14} /></UIButton>
          </div>
          <div class="glyph-grid__canvas" ref={wrapRef}>
            <canvas
              ref={canvasRef}
              style={{ width: `${size.w}px`, height: `${size.h}px` }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onLostPointerCapture={onPointerUp}
              onPointerLeave={() => { if (!drag.current && hover.current) { hover.current = null; draw(); } }}
            />
            {intro !== 'none' && total > 0 && (
              <div class="glyph-grid__play">
                <UIButton size="sm" active={playing} onClick={() => setPlaying(p => !p)} title="Preview the intro (Space)" noTooltip>
                  {playing ? <Pause width={12} height={12} /> : <Play width={12} height={12} />} {playing ? 'Stop' : 'Preview intro'}
                </UIButton>
              </div>
            )}
          </div>
          <div class="glyph-grid__bar">
            <span class="glyph-grid__label">Mirror</span>
            {SYMMETRIES.map(s => (
              <UIButton key={s.id} icon size="sm" variant="ghost" active={sym === s.id} title={`${s.label} (M cycles)`} onClick={() => chooseSym(s.id)}>
                <SymIcon id={s.id} />
              </UIButton>
            ))}
            <UIButton size="sm" variant="ghost" disabled={sym === 'none' || !slots} title="Mirror what is already drawn" onClick={() => mutate(gl => applySymmetryToDrawing(gl, sym))}>Apply</UIButton>
            <div class="glyph-grid__spacer" />
            <span class="glyph-grid__meta">{slots} slots · {joins} joins</span>
          </div>
        </div>

        <div class="glyph-grid__side">
          <section>
            <div class="glyph-grid__head">Grid</div>
            <UISlider label="Columns" value={g.cols} min={3} max={16} step={1} onChange={setNum('cols')} fmt={v => String(v)} />
            <UISlider label="Rows" value={g.rows} min={3} max={16} step={1} onChange={setNum('rows')} fmt={v => String(v)} />
            <UISlider label="Slot size" value={g.size} min={50} max={100} step={1} onChange={setNum('size')} fmt={v => `${v}%`} defaultValue={92}
              hint="Slot diameter as a share of the grid step. Larger slots give fuller bridges." />
          </section>

          <section>
            <div class="glyph-grid__head">Scale</div>
            <UISegmented<Glyph['scale']>
              value={g.scale}
              onChange={v => mutate(gl => { gl.scale = v; })}
              options={[{ id: 'uniform', label: 'Uniform' }, { id: 'falloff', label: 'Falloff' }]}
            />
            {g.scale === 'falloff' && (
              <>
                <UISlider label="Per level" value={g.falloff} min={0} max={60} step={1} onChange={setNum('falloff')} fmt={v => `−${v}%`} defaultValue={28} />
                <UISlider label="Curve" value={g.curve} min={-100} max={100} step={1} onChange={setNum('curve')} fmt={v => (v > 0 ? `+${v}` : `${v}`)} defaultValue={0}
                  hint="Negative drops sizes early, positive holds them and drops late." />
                {centerActive(g) ? (
                  <div class="glyph-grid__levels">
                    {Array.from({ length: maxLevel(g) + 1 }, (_, i) => {
                      const s = falloffScale(g, i, maxLevel(g));
                      return <span key={i} title={`Level ${i}: ${Math.round(s * 100)}%`}><i style={{ width: `${s * 18}px`, height: `${s * 18}px` }} /></span>;
                    })}
                  </div>
                ) : (
                  <p class="glyph-grid__note">Pick the Centre tool and click a slot to set where sizes radiate from.</p>
                )}
              </>
            )}
          </section>

          <section>
            <div class="glyph-grid__head">Intro animation</div>
            <UISegmented<IntroKind>
              value={intro}
              onChange={v => { setIntro(v); setPlaying(false); }}
              options={[{ id: 'none', label: 'None' }, { id: 'bloom', label: 'Bloom' }, { id: 'pop', label: 'Pop' }]}
            />
            {intro !== 'none' && (
              <>
                <UISlider label="Stagger" value={stagger} min={0} max={12} step={1} onChange={setStagger} fmt={v => `${v}f`}
                  hint="Frames between ring levels, counted out from the centre." />
                <UISlider label="Settle" value={travel} min={6} max={60} step={1} onChange={setTravel} fmt={v => `${v}f`} />
                <p class="glyph-grid__note">
                  {intro === 'bloom' ? 'Slots spring out of the centre slot.' : 'Slots grow from nothing in place.'} Runs {total}f ({(total / fps).toFixed(1)}s) from the playhead.
                </p>
              </>
            )}
          </section>

          <section>
            <div class="glyph-grid__head">Start from</div>
            <div class="glyph-grid__samples">
              {SAMPLES.map(s => (
                <UIButton key={s.id} size="sm" onClick={() => { checkpoint(); glyphRef.current = glyphFromSample(s, g); bump(); }}>{s.name}</UIButton>
              ))}
              <UIButton size="sm" onClick={generate} title="Random mark that follows the symmetry (R)">Random</UIButton>
              <UIButton size="sm" variant="ghost" disabled={!slots} onClick={() => mutate(gl => { gl.cells.clear(); gl.edges.clear(); gl.center = null; })}>Clear</UIButton>
            </div>
          </section>

          <div class="glyph-grid__footer">
            <UIButton variant="ghost" onClick={onClose}>Cancel</UIButton>
            <UIButton variant="primary" disabled={!slots} onClick={insert} title="Add as a metaball group (Enter)" noTooltip>Insert metaball</UIButton>
          </div>
        </div>
      </div>
    </UIModal>
  );
}
