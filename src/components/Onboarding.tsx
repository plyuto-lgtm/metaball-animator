import { zipChannelsToLegacy } from '../model/types';
import { useEffect, useRef, useState, useMemo } from 'preact/hooks';
import { signal } from '@preact/signals';
import { TourDemo } from './TourDemo';
import { showEasingCurves, selectedGroupId, selectedLayerId, selectedSegmentIdx, project } from '../model/store';

/* First-run tour. Stages:
 *  0 viewport  → 1 toolbar  → 2 layer list  → 3 right sidebar
 *  → 4 timeline + playback  → 5 outro (centered, no spotlight)
 *
 * Steps target panels via `data-tour="<key>"` attributes. The Right Sidebar
 * only mounts when something is selected, so its step gracefully degrades
 * (centered card, no spotlight) when the target isn't in the DOM. */

const STORAGE_KEY = 'metaballer:onboarded';

type DemoKind = 'merge' | 'easing' | 'flip' | 'keyframes' | 'inspector';
type Step = {
  target: string | null; // data-tour attr value, or null for centered
  title: string;
  body: string | preact.JSX.Element;
  demo?: DemoKind;
  /** Secondary highlights — pulsing dots anchored to specific elements
   *  (CSS selectors) within the spotlit region. Use for "and this one
   *  in particular" callouts without splitting the main spotlight. */
  pings?: string[];
  /** Side-effect that runs when this step becomes active. Use for things
   *  like opening the value-graph panel so the spotlight has something
   *  to point at. Returns an optional cleanup. */
  onEnter?: () => void | (() => void);
};

/** Match the Shortcuts modal: each key is its own filled pill, combos
 *  are joined by a faint `+`. Pass a single string ("Esc"), a multi-key
 *  string ("⌘Z" or "⇧⌘Z" — auto-split), or an explicit array. */
function Kbd({ children }: { children: any }) {
  const keys: any[] = Array.isArray(children)
    ? children
    : typeof children === 'string' && children.length > 1 && /[⌘⇧⌥⌃]/.test(children)
      ? Array.from(children) // split modifier+letter combos like "⌘Z"
      : [children];
  return (
    <span class="onb-kbd-combo">
      {keys.map((k, i) => (
        <>
          <span class="onb-kbd">{k}</span>
          {i < keys.length - 1 && <span class="onb-kbd-plus">+</span>}
        </>
      ))}
    </span>
  );
}

const STEPS: Step[] = [
  {
    target: null,
    title: 'Welcome to Metaballer',
    demo: 'merge',
    body: (
      <>
        A tiny studio for animating <em>metaballs</em> — circles that
        <strong> fuse </strong>into one organic blob when they overlap.
        That demo above? Real metaballs, rendered the same way the canvas
        does it. Press <Kbd>→</Kbd> or <Kbd>Enter</Kbd> to keep going,
        <Kbd>Esc</Kbd> to skip.
      </>
    ),
  },
  {
    target: 'viewport',
    title: 'Your canvas',
    body: (
      <>
        Drag any circle to reposition it. Bring two close together and
        they'll melt — pull them apart and they snap back into separate
        blobs. Scroll to zoom, drag empty canvas to pan, and hold
        {' '}<Kbd>⇧</Kbd>{' '}while dragging to lock to one axis.
      </>
    ),
  },
  {
    target: 'toolbar',
    title: 'The top bar',
    body: (
      <>
        <strong>File</strong> renames the project and sets canvas size.
        <strong> Settings</strong> tunes the metaball field strength and
        theme. The right side holds zoom, theme toggle, undo/redo
        (<Kbd>⌘Z</Kbd> / <Kbd>⇧⌘Z</Kbd>) and the
        {' '}<strong>Export</strong>{' '}button for MP4, WebM, GIF or SVG.
      </>
    ),
  },
  {
    target: 'layers',
    title: 'Groups & layers',
    body: (
      <>
        A <strong>group</strong> is one blob — only circles inside the
        same group fuse together. A <strong>layer</strong> is a single
        circle inside a group. Click <Kbd>+</Kbd> on a group to add a
        circle, drag layers to reorder, click the eye to hide. Two
        groups can pass through each other without merging.
      </>
    ),
  },
  {
    target: 'right-sidebar',
    title: 'The inspector',
    body: (
      <>
        Selecting a layer reveals its <strong>position</strong>,
        <strong> radius</strong>, <strong>color</strong> and per-keyframe
        easing. We've selected one for you so you can see it live —
        multi-select with <Kbd>⇧</Kbd>+click to align several circles
        at once.
      </>
    ),
    onEnter: () => {
      // Make the floating inspector panel appear by selecting the first
      // layer of the first group. Restore the previous selection on exit.
      const prevG = selectedGroupId.value;
      const prevL = selectedLayerId.value;
      const g = project.value.groups[0];
      const l = g?.circles[0];
      if (g && l) {
        selectedGroupId.value = g.id;
        selectedLayerId.value = l.id;
      }
      return () => {
        selectedGroupId.value = prevG;
        selectedLayerId.value = prevL;
      };
    },
  },
  {
    target: 'tracks',
    title: 'Keyframes',
    demo: 'keyframes',
    body: (
      <>
        Move the playhead, then drag a circle — a
        {' '}<strong>diamond</strong>{' '}keyframe snaps in. Between two keyframes the canvas tweens
        smoothly. <Kbd>Space</Kbd> plays, <Kbd>←</Kbd>/<Kbd>→</Kbd> step
        a frame, <Kbd>Home</Kbd>/<Kbd>End</Kbd> jump to start or end.
      </>
    ),
  },
  {
    // Spotlight the actual graph-toggle button — not the whole timeline
    // — so the user knows exactly what to click. The `onEnter` below
    // toggles it on for them so they see the result simultaneously.
    target: 'button[aria-label="Value graphs"]',
    title: 'The value graph',
    demo: 'easing',
    body: (
      <>
        Toggle the <strong>graph icon</strong> on the playback bar to
        expand each track into a <em>value-over-time</em> curve. Linear
        is even, ease-out is fast then slow, bounce overshoots and
        settles — pick a feel for every segment, not just every animation.
      </>
    ),
    onEnter: () => {
      const prev = showEasingCurves.value;
      const prevG = selectedGroupId.value;
      const prevL = selectedLayerId.value;
      showEasingCurves.value = true;
      // Pick a layer that actually has keyframes so the user can see a
      // real curve, not the flat baseline of an unanimated track.
      const g = project.value.groups[0];
      const animated = g?.circles.find(c => zipChannelsToLegacy(c).length >= 2);
      const target = animated ?? g?.circles[0];
      if (g && target) {
        selectedGroupId.value = g.id;
        selectedLayerId.value = target.id;
      }
      return () => {
        showEasingCurves.value = prev;
        selectedGroupId.value = prevG;
        selectedLayerId.value = prevL;
      };
    },
  },
  {
    target: 'button[aria-label="Flip segment"]',
    title: 'Flip a segment',
    demo: 'flip',
    body: (
      <>
        Click the gap between two keyframes, then hit
        {' '}<strong>Flip</strong>{' '}on the playback bar. The easing
        reverses in place — a slow start becomes a slow finish without
        re-keying anything. Great for "in-out" pairs and ping-pong loops.
      </>
    ),
    onEnter: () => {
      // The Flip button is disabled until a segment is selected. Pick
      // the first segment of an animated layer so the button lights up
      // and the spotlight has a real, clickable target to ring.
      const prevG = selectedGroupId.value;
      const prevL = selectedLayerId.value;
      const prevS = selectedSegmentIdx.value;
      const g = project.value.groups[0];
      // Prefer a layer with a Position segment to spotlight; fall back to
      // a Size segment if Position is flat. Avoids highlighting an empty
      // channel and breaking the tour callout.
      const animated = g?.circles.find(c => c.posKeyframes.length >= 2 || c.sizeKeyframes.length >= 2);
      if (g && animated) {
        selectedGroupId.value = g.id;
        selectedLayerId.value = animated.id;
        selectedSegmentIdx.value = animated.posKeyframes.length >= 2
          ? { idx: 0, channel: 'pos' }
          : { idx: 0, channel: 'size' };
      }
      return () => {
        selectedGroupId.value = prevG;
        selectedLayerId.value = prevL;
        selectedSegmentIdx.value = prevS;
      };
    },
  },
  {
    target: null,
    title: "That's it — go make a blob",
    body: (
      <>
        You can replay this tour anytime from <strong>About → Tutorial</strong>,
        and the full shortcut sheet is one click away under
        <strong> About → Shortcuts</strong>. The best metaball animations
        come from <em>fewer</em>, not more, circles. Have fun.
      </>
    ),
  },
];

/** External trigger so the same component handles first-run + manual replay. */
export const onboardingActive = signal(false);
export function startOnboarding() { onboardingActive.value = true; }
export function dismissOnboarding() {
  localStorage.setItem(STORAGE_KEY, '1');
  onboardingActive.value = false;
}

type Rect = { x: number; y: number; w: number; h: number };

/** Resolve a step target to a screen rect. Accepts either a `data-tour`
 *  key (e.g. "viewport") or any CSS selector (e.g.
 *  `button[aria-label="Flip segment"]`) so steps can spotlight a single
 *  button rather than the entire panel that contains it. */
function findTargetRect(target: string | null): { rect: Rect; el: HTMLElement } | null {
  if (!target) return null;
  const isSelector = /[\[\.\#\:]/.test(target);
  const el = document.querySelector<HTMLElement>(
    isSelector ? target : `[data-tour="${target}"]`
  );
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { rect: { x: r.left, y: r.top, w: r.width, h: r.height }, el };
}

/** Pick a card position that doesn't overlap the spotlight. */
function placeCard(_rect: Rect | null, vw: number, vh: number, cardW = 360, cardH = 240) {
  return { left: vw / 2 - cardW / 2, top: vh / 2 - cardH / 2 };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [vis, setVis] = useState(false);
  const [tick, setTick] = useState(0); // re-measure on resize
  // Default card dims must match the fixed CSS values (.onb-card height
  // 390px, width 360px) so the initial render centers correctly without
  // a one-frame jump from the prior 240 default.
  const [cardSize, setCardSize] = useState({ w: 360, h: 390 });
  const active = onboardingActive.value;
  const cardRef = useRef<HTMLDivElement>(null);
  // Lock the card's screen position to wherever the FIRST step centered it.
  // Subsequent steps grow/shrink the card vertically from that anchor —
  // height animates, top stays put. Reset when the tour closes so the
  // next run re-measures from scratch.
  const cardLockedRef = useRef(false);

  // Auto-start on first ever visit
  useEffect(() => {
    if (!localStorage.getItem(STORAGE_KEY)) {
      // Defer so panels mount and have measurable rects
      const t = setTimeout(() => { onboardingActive.value = true; }, 350);
      return () => clearTimeout(t);
    }
  }, []);

  // Fade in/out. Also unlock the card's screen position so the next run
  // can re-anchor on its own first-step measurement.
  useEffect(() => {
    if (active) {
      setStep(0);
      const t = setTimeout(() => setVis(true), 16);
      return () => clearTimeout(t);
    }
    setVis(false);
    cardLockedRef.current = false;
  }, [active]);

  // Re-measure on resize
  useEffect(() => {
    if (!active) return;
    const onResize = () => setTick(t => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  // Per-step side effects (e.g. open the value-graph panel, select a
  // layer to mount the inspector). After running, force a re-measure on
  // the next animation frame so the spotlight lands on the just-mounted
  // panel rather than its previous (or absent) location.
  useEffect(() => {
    if (!active) return;
    const cleanup = STEPS[step]?.onEnter?.();
    const raf = requestAnimationFrame(() => setTick(t => t + 1));
    return () => {
      cancelAnimationFrame(raf);
      if (typeof cleanup === 'function') cleanup();
    };
  }, [active, step]);

  // Keyboard nav
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') { e.preventDefault(); dismissOnboarding(); }
      else if (e.code === 'ArrowRight' || e.code === 'Enter') {
        e.preventDefault();
        if (step >= STEPS.length - 1) dismissOnboarding();
        else setStep(step + 1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setStep(Math.max(0, step - 1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active, step]);

  const current = STEPS[step];
  const found = useMemo(
    () => findTargetRect(current?.target ?? null),
    [step, active, tick]
  );
  const rect = found?.rect ?? null;
  const targetEl = found?.el ?? null;

  // Resolve ping selectors to centre-points so the dots can be absolutely
  // positioned. Re-run on tick (resize, layout shifts). Lifted above the
  // `if (!active) return null` early-out so all hooks run on every render
  // — react-hooks/rules-of-hooks requires stable hook order.
  const pingPoints = useMemo(() => {
    void tick;
    if (!current?.pings) return [];
    return current.pings
      .map(sel => document.querySelector<HTMLElement>(sel))
      .filter(Boolean)
      .map(el => {
        const r = (el as HTMLElement).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
  }, [step, active, tick]);

  if (!active) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Padding & hole rounding adapt to target size. Small controls (a 32px
  // icon button) get a generous halo so they don't disappear into the
  // ring; large panels get a tight 3px bezel to hug the edge.
  const isSmallTarget = !!rect && rect.w < 80 && rect.h < 80;
  const pad = isSmallTarget ? 6 : -2;
  const targetRadius = targetEl
    ? parseFloat(getComputedStyle(targetEl).borderTopLeftRadius) || 0
    : 0;
  // For tiny targets fall back to a pill-ish radius so the spotlight
  // reads as an emphasis ring rather than a sharp rectangle.
  const holeR = isSmallTarget
    ? Math.max(targetRadius + pad, 10)
    : Math.max(targetRadius + pad, 8);
  const isToolbar = STEPS[step]?.target === 'toolbar';
  const isInspector = STEPS[step]?.target === 'right-sidebar';
  const holeRect = rect ? (() => {
    const vpMargin = 4;
    let x = rect.x - pad;
    let y = rect.y - pad;
    let w = rect.w + pad * 2;
    let h = rect.h + pad * 2;
    if (isToolbar) {
      const targetH = 40;
      y = rect.y + (rect.h - targetH) / 2;
      h = targetH;
    }
    if (isInspector) {
      const out = 8;
      x -= out;
      y -= out;
      w += out * 2;
      h += out * 2;
    }
    const minX = vpMargin;
    const minY = vpMargin;
    const maxRight = vw - vpMargin;
    const maxBottom = vh - vpMargin;
    if (x < minX) { w -= (minX - x); x = minX; }
    if (y < minY) { h -= (minY - y); y = minY; }
    if (x + w > maxRight) w = maxRight - x;
    if (y + h > maxBottom) h = maxBottom - y;
    w = Math.max(0, w);
    h = Math.max(0, h);
    return { x, y, w, h, r: holeR };
  })() : null;

  const cardPos = placeCard(holeRect, vw, vh, cardSize.w, cardSize.h);
  const isLast = step === STEPS.length - 1;

  return (
    <div class="onb-root" role="dialog" aria-label="Welcome tour">
      <svg
        class="onb-backdrop"
        data-visible={vis}
        width={vw}
        height={vh}
        viewBox={`0 0 ${vw} ${vh}`}
        preserveAspectRatio="none"
      >
        <defs>
          <mask id="onb-mask">
            <rect x={0} y={0} width={vw} height={vh} fill="white" />
            {holeRect && (
              <rect
                class="onb-hole"
                x={holeRect.x}
                y={holeRect.y}
                width={holeRect.w}
                height={holeRect.h}
                rx={holeRect.r}
                ry={holeRect.r}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x={0} y={0} width={vw} height={vh}
          class="onb-backdrop-fill"
          mask="url(#onb-mask)"
        />
      </svg>

      {/* Static grain layer over the muted areas. Reuses the SVG mask
          via `mask: url(#onb-mask)`. Noise is a CSS background-image
          (see `.onb-backdrop-blur` in onboarding.css) — static, no
          per-frame repaints. */}
      <div
        class="onb-backdrop-blur"
        data-visible={vis}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          mask: 'url(#onb-mask)',
          WebkitMask: 'url(#onb-mask)',
        }}
      />

      {pingPoints.map((p, i) => (
        <span
          class="onb-ping"
          data-i={i}
          style={{ left: `${p.x}px`, top: `${p.y}px` }}
          aria-hidden="true"
        />
      ))}

      {holeRect && (
        <div
          class="onb-ring"
          data-visible={vis}
          data-small={isSmallTarget}
          style={{
            transform: `translate(${holeRect.x}px, ${holeRect.y}px)`,
            width: `${holeRect.w}px`,
            height: `${holeRect.h}px`,
            borderRadius: `${holeRect.r}px`,
          }}
        />
      )}

      <div
        class="onb-card"
        data-visible={vis}
        ref={(el) => {
          cardRef.current = el;
          if (!el) return;
          // Measure once per tour run; subsequent step changes only
          // animate height, not top/left.
          if (cardLockedRef.current) return;
          const r = el.getBoundingClientRect();
          const w = Math.round(r.width);
          const h = Math.round(r.height);
          if (w !== cardSize.w || h !== cardSize.h) setCardSize({ w, h });
          cardLockedRef.current = true;
        }}
        style={{
          left: `${cardPos.left}px`,
          top: `${cardPos.top}px`,
        }}
      >
        <div class="onb-card-header">
          <div class="onb-card-step">Step {step + 1} of {STEPS.length}</div>
          <div class="onb-dots" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span class="onb-dot" data-active={i === step} />
            ))}
          </div>
        </div>
        <h3 class="onb-card-title">{current.title}</h3>
        {current.demo && <TourDemo kind={current.demo} />}
        <p class="onb-card-body">{current.body}</p>
        <div class="onb-card-actions">
          <button class="onb-skip" onClick={dismissOnboarding}>
            {isLast ? '' : 'Skip tour'}
          </button>
          <div class="onb-card-nav">
            {step > 0 && (
              <button class="onb-btn" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button
              class="onb-btn onb-btn--primary"
              onClick={() => isLast ? dismissOnboarding() : setStep(step + 1)}
            >
              {isLast ? 'Got it' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
