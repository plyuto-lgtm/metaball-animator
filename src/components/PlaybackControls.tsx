import { useState, useRef, useEffect } from 'preact/hooks';
import { currentFrame, isPlaying, isLooping, showEasingCurves, project, selectedGroupId, selectedSegmentIdx, addKeyframeAtCurrentFrame, flipSelectedSegment, setProjectFps, canStagger, staggerSelectedKeyframes, bridgesVisible, toggleBridgesVisible } from '../model/store';
import {
  togglePlayback, goToStart, goToEnd,
  stepBackward, stepForward,
} from '../model/playback';
import { SkipPrev, SkipNext, Play, Pause, Rewind, Forward, Repeat, GraphUp, KeyframePlus, FlipReverse } from 'iconoir-react';
import { UIButton } from './UI';

/** Two circles connected by a line — visually maps to the bridge concept
 *  (two metaball items linked together) better than the generic Link
 *  chain icon. Stroke uses `currentColor` so the existing UIButton
 *  active/inactive coloring still drives it. */
function BridgeOn({ width = 16, height = 16 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" color="currentColor">
      <path d="M4.5 14.5C3.11929 14.5 2 13.3807 2 12C2 10.6193 3.11929 9.5 4.5 9.5C5.88071 9.5 7 10.6193 7 12C7 13.3807 5.88071 14.5 4.5 14.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M19.5 14.5C18.1193 14.5 17 13.3807 17 12C17 10.6193 18.1193 9.5 19.5 9.5C20.8807 9.5 22 10.6193 22 12C22 13.3807 20.8807 14.5 19.5 14.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M7 12L17 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** Bridge-off variant: the left node dissolves into four corner dots
 *  (the connection has lost its anchor) and a diagonal slash crosses
 *  the whole glyph — same severed-link metaphor as the iconoir
 *  LinkSlash but consistent with our custom on-state. */
function BridgeOff({ width = 16, height = 16 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" color="currentColor">
      <path d="M4.62162 9.50291C4.58132 9.50098 4.54078 9.5 4.5 9.5C4.45922 9.5 4.41868 9.50098 4.37838 9.50291M4.62162 14.4971C4.58132 14.499 4.54078 14.5 4.5 14.5C4.45922 14.5 4.41868 14.499 4.37838 14.4971M2.00181 11.9039C2.00061 11.9358 2 11.9678 2 12C2 12.0322 2.00061 12.0642 2.00181 12.0961M6.99819 11.9039C6.99939 11.9358 7 11.9678 7 12C7 12.0322 6.99939 12.0642 6.99819 12.0961" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M19.5 14.5C18.1193 14.5 17 13.3807 17 12C17 10.6193 18.1193 9.5 19.5 9.5C20.8807 9.5 22 10.6193 22 12C22 13.3807 20.8807 14.5 19.5 14.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M17 12L12 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M6 4L18 20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

const FPS_PRESETS = [24, 30, 60];

export function PlaybackControls() {
  const frame = currentFrame.value;
  const duration = project.value.duration;
  const fps = project.value.fps;
  const playing = isPlaying.value;
  const looping = isLooping.value;

  const timeStr = formatTime(frame, fps);
  const totalStr = formatTime(duration, fps);

  return (
    <div class="playback-bar">
      {/* ── Transport ──
           Icons are self-explanatory in a playback bar context, so the
           custom hover tooltips would just add visual noise. `title` still
           sets `aria-label` for screen readers via UIButton. */}
      <div class="playback-group">
        <UIButton icon size="sm" variant="ghost" noTooltip onClick={goToStart} title="Go to start"><SkipPrev width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" noTooltip onClick={stepBackward} title="Step back"><Rewind width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" noTooltip active={playing} onClick={togglePlayback} title={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause width={16} height={16} /> : <Play width={16} height={16} />}
        </UIButton>
        <UIButton icon size="sm" variant="ghost" noTooltip onClick={stepForward} title="Step forward"><Forward width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" noTooltip onClick={goToEnd} title="Go to end"><SkipNext width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" noTooltip active={looping} onClick={() => { isLooping.value = !isLooping.value; }} title="Loop" style={{ marginLeft: '24px' }}>
          <Repeat width={16} height={16} />
        </UIButton>
      </div>

      <div class="separator" />

      {/* ── Frame & Time ── */}
      <div class="playback-group">
        <span class="frame-display">{frame} / {duration}</span>
        <span class="frame-display dim">{timeStr} / {totalStr}</span>
      </div>

      <div class="spacer" />

      {/* ── Edit actions ── */}
      <div class="playback-group">
        <UIButton icon size="sm" variant="ghost" onClick={addKeyframeAtCurrentFrame} disabled={!selectedGroupId.value} title="Add keyframe">
          <KeyframePlus width={16} height={16} />
        </UIButton>
        <UIButton
          icon
          size="sm"
          variant="ghost"
          onClick={flipSelectedSegment}
          disabled={selectedSegmentIdx.value === null}
          title="Flip segment"
        >
          <FlipReverse width={16} height={16} />
        </UIButton>
        <StaggerControl />
      </div>

      <div class="separator" />

      {/* ── View toggles ── */}
      <div class="playback-group">
        <UIButton icon size="sm" active={showEasingCurves.value} onClick={() => { showEasingCurves.value = !showEasingCurves.value; }} title="Value graphs">
          <GraphUp width={16} height={16} />
        </UIButton>
        {/* Bridges are HIDDEN by default — the toolbar stays visually
            quiet at rest. The button lights up only when bridges have
            been turned on, matching the standard "active = on, neutral
            = off" toggle convention. */}
        <UIButton icon size="sm" active={bridgesVisible.value} onClick={toggleBridgesVisible} title={bridgesVisible.value ? 'Hide bridges' : 'Show bridges'} style={{ marginLeft: '8px' }}>
          {bridgesVisible.value
            ? <BridgeOn width={16} height={16} />
            : <BridgeOff width={16} height={16} />}
        </UIButton>
      </div>

      <div class="separator" />

      {/* ── Project settings ── */}
      <div class="playback-group">
        <FpsDropdown fps={fps} />
        <input
          type="number"
          value={duration}
          min={1}
          max={9999}
          style={{ width: '48px' }}
          onChange={(e) => {
            const v = parseInt((e.target as HTMLInputElement).value, 10);
            if (!isNaN(v)) project.value = { ...project.value, duration: Math.max(1, v) };
          }}
          title="Duration"
        />
      </div>
    </div>
  );
}

/** FPS picker — preset list of common rates + a custom numeric input.
 *  Switching rates calls `setProjectFps` which preserves animation time
 *  (scales duration + every keyframe frame index), so 60fps is a true
 *  "smoother rendering" mode rather than a "crunch time in half" one. */
function FpsDropdown({ fps }: { fps: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (v: number) => { setProjectFps(v); setOpen(false); };

  return (
    <div class="dropdown" ref={ref}>
      <UIButton
        size="sm"
        variant="ghost"
        active={open}
        onClick={() => setOpen(!open)}
        title="Frame rate"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {fps} fps
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ bottom: '100%', marginBottom: '4px', minWidth: '120px' }}>
          {FPS_PRESETS.map(p => (
            <button
              key={p}
              class={`dropdown-item ${fps === p ? 'active' : ''}`}
              onClick={() => pick(p)}
            >
              {p} fps
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Three short bars stepping up — communicates "stagger / offset by gap"
 *  without needing a label. Stroke matches the surrounding ghost icons
 *  (1.5 / 16x16) so it sits flush in the playback bar. */
function StaggerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 18h6" />
      <path d="M9 12h6" />
      <path d="M15 6h6" />
    </svg>
  );
}

/** Stagger button + gap popover. Disabled until the multi-selection has
 *  2+ anchors (kfs or segment-starts). The popover is closed on outside
 *  click, Escape, or Apply. Default gap (5 frames) is a pleasant starting
 *  value — the user types Enter to commit. */
function StaggerControl() {
  const [open, setOpen] = useState(false);
  const [gap, setGap] = useState(5);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    inputRef.current?.select();
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const enabled = canStagger.value;
  const apply = () => {
    if (staggerSelectedKeyframes(gap)) setOpen(false);
  };

  return (
    <span ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <UIButton
        icon
        size="sm"
        variant="ghost"
        active={open}
        disabled={!enabled}
        onClick={() => setOpen(o => !o)}
        title="Stagger keyframes"
      >
        <StaggerIcon />
      </UIButton>
      {open && enabled && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 6px)',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 8px',
            background: 'var(--bg-panel-glass)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '0.5px solid var(--outline-panel)',
            borderRadius: 6,
            boxShadow: 'var(--shadow-panel)',
            zIndex: 50,
            whiteSpace: 'nowrap',
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Gap</span>
          <input
            ref={inputRef}
            type="number"
            value={gap}
            min={0}
            max={999}
            style={{ width: '52px' }}
            onInput={(e) => {
              const v = parseInt((e.target as HTMLInputElement).value, 10);
              if (!isNaN(v)) setGap(v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); apply(); }
              else if (e.key === 'Escape') setOpen(false);
            }}
          />
          <UIButton size="sm" variant="primary" onClick={apply}>Apply</UIButton>
        </div>
      )}
    </span>
  );
}

function formatTime(frames: number, fps: number): string {
  const secs = frames / fps;
  const m = Math.floor(secs / 60);
  const s = (secs % 60).toFixed(1);
  return m > 0 ? `${m}:${s.padStart(4, '0')}` : `${s}s`;
}
