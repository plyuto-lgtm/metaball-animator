import { useEffect, useRef, useState } from 'preact/hooks';

/* Tiny self-contained animations embedded in onboarding cards. Each demo
 * renders into an SVG and loops via rAF — kept under ~50 lines per kind
 * so the file stays scannable. The shared <TourDemo> wrapper handles the
 * outer chrome (frame, label) and routes to the right sub-renderer. */

type Kind = 'merge' | 'easing' | 'flip' | 'keyframes' | 'inspector';

const W = 320;
const H = 110;

export function TourDemo({ kind }: { kind: Kind }) {
  return (
    <div class="onb-demo">
      {kind === 'merge' && <MergeDemo />}
      {kind === 'easing' && <EasingDemo />}
      {kind === 'flip' && <FlipDemo />}
      {kind === 'keyframes' && <KeyframesDemo />}
      {kind === 'inspector' && <InspectorDemo />}
    </div>
  );
}

/** rAF hook — returns a [0..1] phase that loops every `ms` milliseconds. */
function useLoop(ms: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setT(((now - start) % ms) / ms);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ms]);
  return t;
}

const easeInOut = (t: number) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const triangle = (t: number) => t < 0.5 ? t * 2 : 2 - t * 2; // 0→1→0

// ─── Metaball merge ──────────────────────────────────────────────
// Two filled circles + SVG goo filter. cx of the right circle pings
// back and forth so the user sees the fusion happen in real time.
function MergeDemo() {
  const t = useLoop(2800);
  const phase = triangle(t); // 0 → 1 → 0
  const eased = easeInOut(phase);
  const cy = H / 2;
  const r = 26;
  const sep = 20 + (1 - eased) * 70; // 20px when fused, 90px when apart
  const cx1 = W / 2 - sep / 2;
  const cx2 = W / 2 + sep / 2;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <defs>
        <filter id="goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="6" />
          <feColorMatrix
            type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
          />
        </filter>
      </defs>
      <g filter="url(#goo)">
        <circle cx={cx1} cy={cy} r={r} fill="var(--accent, #ff6b35)" />
        <circle cx={cx2} cy={cy} r={r} fill="var(--accent, #ff6b35)" />
      </g>
    </svg>
  );
}

// ─── Easing curve / value graph ──────────────────────────────────
// Draws three curves stacked: linear, ease-out, bounce. A dot rides
// each one in sync with a vertical playhead so the user can see how
// "value vs time" maps to motion.
function EasingDemo() {
  const t = useLoop(2400);
  const padX = 14;
  const padY = 14;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;
  const x = padX + t * innerW;

  // Three curves
  const linear = (u: number) => u;
  const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
  const bounce = (u: number) => {
    const n1 = 7.5625, d1 = 2.75;
    if (u < 1 / d1) return n1 * u * u;
    if (u < 2 / d1) return n1 * (u -= 1.5 / d1) * u + 0.75;
    if (u < 2.5 / d1) return n1 * (u -= 2.25 / d1) * u + 0.9375;
    return n1 * (u -= 2.625 / d1) * u + 0.984375;
  };

  const curves = [
    { fn: linear, color: 'var(--text-dim, #888)', label: 'linear' },
    { fn: easeOut, color: 'var(--accent, #ff6b35)', label: 'ease-out' },
    { fn: bounce, color: 'var(--accent, #ff7a3d)', label: 'bounce', dashed: true },
  ];

  const path = (fn: (u: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const px = padX + u * innerW;
      const py = padY + (1 - fn(u)) * innerH;
      pts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {/* Grid */}
      <rect x={padX} y={padY} width={innerW} height={innerH}
        fill="none" stroke="var(--border, rgba(0,0,0,0.08))" strokeWidth="1" />
      {/* Playhead */}
      <line x1={x} y1={padY} x2={x} y2={padY + innerH}
        stroke="var(--accent, #ff7a3d)" strokeWidth="1" opacity="0.35" />
      {/* Curves + dots */}
      {curves.map((c) => {
        const dotY = padY + (1 - c.fn(t)) * innerH;
        return (
          <g>
            <path d={path(c.fn)} fill="none" stroke={c.color} strokeWidth="1.5"
              strokeDasharray={c.dashed ? '3 3' : undefined} opacity="0.85" />
            <circle cx={x} cy={dotY} r="3" fill={c.color} />
          </g>
        );
      })}
    </svg>
  );
}

// ─── Flip ────────────────────────────────────────────────────────
// A single ease-out curve that horizontally flips on a 2-second
// cadence. Mirrors what the Flip button on the playback bar does to
// a selected segment.
function FlipDemo() {
  const t = useLoop(3200);
  const flipped = t > 0.5;
  const u = (t * 2) % 1;
  const padX = 14, padY = 14;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  const fn = (x: number) => flipped ? 1 - ease(1 - x) : ease(x);

  const path: string[] = [];
  for (let i = 0; i <= 32; i++) {
    const x = i / 32;
    const px = padX + x * innerW;
    const py = padY + (1 - fn(x)) * innerH;
    path.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
  }
  const dotX = padX + u * innerW;
  const dotY = padY + (1 - fn(u)) * innerH;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <rect x={padX} y={padY} width={innerW} height={innerH}
        fill="none" stroke="var(--border, rgba(0,0,0,0.08))" strokeWidth="1" />
      <path d={path.join(' ')} fill="none"
        stroke="var(--accent, #ff6b35)" strokeWidth="1.75"
        style={{ transition: 'd 200ms ease' }} />
      <circle cx={dotX} cy={dotY} r="3.5" fill="var(--accent, #ff6b35)" />
      <text x={W - padX} y={padY + 12} textAnchor="end"
        font-size="9" fill="var(--text-dim, #888)"
        font-family="'DM Mono', monospace" letter-spacing="0.5">
        {flipped ? 'FLIPPED' : 'FORWARD'}
      </text>
    </svg>
  );
}

// ─── Keyframes ───────────────────────────────────────────────────
// Mini timeline: a track with three diamond keyframes, a playhead
// sweeping across, and a circle below that animates between three
// x-positions defined by the keyframes.
function KeyframesDemo() {
  const t = useLoop(3200);
  const padX = 18;
  const trackY = 38;
  const ballY = 78;
  const innerW = W - padX * 2;
  const px = padX + t * innerW;

  const keys = [0, 0.5, 1];
  const ballPositions = [padX + 20, W / 2, W - padX - 20];
  // Find which segment we're in
  const segIdx = t < 0.5 ? 0 : 1;
  const segT = segIdx === 0 ? t / 0.5 : (t - 0.5) / 0.5;
  const eased = easeInOut(segT);
  const ballX = ballPositions[segIdx] + (ballPositions[segIdx + 1] - ballPositions[segIdx]) * eased;

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {/* Track baseline */}
      <line x1={padX} y1={trackY} x2={W - padX} y2={trackY}
        stroke="var(--border, rgba(0,0,0,0.18))" strokeWidth="1" />
      {/* Diamonds */}
      {keys.map(k => {
        const dx = padX + k * innerW;
        return (
          <g transform={`translate(${dx} ${trackY}) rotate(45)`}>
            <rect x={-4} y={-4} width="8" height="8" fill="var(--accent, #ff6b35)" />
          </g>
        );
      })}
      {/* Playhead */}
      <line x1={px} y1={trackY - 12} x2={px} y2={trackY + 14}
        stroke="var(--accent, #ff7a3d)" strokeWidth="1.25" />
      <polygon points={`${px - 4},${trackY - 12} ${px + 4},${trackY - 12} ${px},${trackY - 6}`}
        fill="var(--accent, #ff7a3d)" />
      {/* Ball */}
      <circle cx={ballX} cy={ballY} r="9" fill="var(--accent, #ff6b35)" />
    </svg>
  );
}

// ─── Inspector / properties ──────────────────────────────────────
// A small mock of the right sidebar: a circle on the left whose
// radius and color cycle, with two animated sliders to the right.
function InspectorDemo() {
  const t = useLoop(2800);
  const phase = triangle(t);
  const eased = easeInOut(phase);
  const r = 14 + eased * 18;
  const hue = 18 + eased * 30; // orange-ish range
  const fill = `hsl(${hue}, 90%, 58%)`;
  const sliderW = 140;
  const slidX = 140 + eased * sliderW * 0.7;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <circle cx="60" cy={H / 2} r={r} fill={fill}
        style={{ transition: 'fill 80ms linear' }} />
      {/* Slider rows */}
      {[0, 1].map(i => {
        const y = 38 + i * 24;
        return (
          <g>
            <line x1="135" y1={y} x2={135 + sliderW} y2={y}
              stroke="var(--border, rgba(0,0,0,0.18))" strokeWidth="2" strokeLinecap="round" />
            <line x1="135" y1={y} x2={i === 0 ? slidX : 135 + (1 - eased) * sliderW * 0.6} y2={y}
              stroke="var(--accent, #ff7a3d)" strokeWidth="2" strokeLinecap="round" />
            <circle cx={i === 0 ? slidX : 135 + (1 - eased) * sliderW * 0.6} cy={y}
              r="4.5" fill="var(--panel-bg, #fff)"
              stroke="var(--accent, #ff7a3d)" strokeWidth="1.5" />
          </g>
        );
      })}
      <text x="135" y="28" font-size="9" fill="var(--text-dim, #888)"
        font-family="'DM Mono', monospace" letter-spacing="0.5">
        RADIUS · COLOR
      </text>
    </svg>
  );
}
