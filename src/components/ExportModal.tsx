import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { NavArrowDown } from 'iconoir-react';
import { project, currentFrame } from '../model/store';
import type { Project } from '../model/types';
import { exportCustomJSON } from '../export/custom-json';
import { exportLottie } from '../export/lottie';
import { exportSVG } from '../export/svg';
import { exportVideo, isVideoExportSupported, probeVideoExt } from '../export/video';
import { UIInput } from './UI';
import { resolvedTheme } from '../model/theme';

interface Props {
  onClose: () => void;
}

type Format = 'custom' | 'lottie' | 'svg' | 'video';
type Quality = 'low' | 'medium' | 'high';

const FORMAT_LABELS: Record<Format, string> = {
  custom: 'Custom JSON',
  lottie: 'Lottie JSON',
  svg: 'Static SVG',
  video: 'Video',
};

const SCALE_OPTIONS = [0.5, 1, 2, 4] as const;
const FPS_OPTIONS = [30, 60, 120] as const;
const QUALITY_OPTIONS: { id: Quality; label: string; bpp: number }[] = [
  // Bits per pixel per frame — the unit codecs actually budget against.
  // Multiplying by W × H × fps gives the bitrate, so the same setting
  // automatically scales up as the user picks larger scale or higher
  // framerate. Reference: 1080p30 medium quality ≈ 6 Mbps → 0.1 bpp.
  { id: 'low',    label: 'Low',    bpp: 0.05 },
  { id: 'medium', label: 'Medium', bpp: 0.10 },
  { id: 'high',   label: 'High',   bpp: 0.20 },
];

/** Derive a target bitrate from output dimensions, framerate, and the
 *  picked quality bpp. Floored to a sensible minimum so very small
 *  exports still encode without artefacts. */
function bitrateFor(width: number, height: number, fps: number, quality: Quality): number {
  const bpp = QUALITY_OPTIONS.find(q => q.id === quality)!.bpp;
  return Math.max(500_000, Math.round(width * height * fps * bpp));
}

export function ExportModal({ onClose }: Props) {
  const [format, setFormat] = useState<Format>('custom');
  const [scale, setScale] = useState<number>(1);
  const [fps, setFps] = useState<number>(() => pickClosest(FPS_OPTIONS, project.value.fps));
  const [frameNum, setFrameNum] = useState<number>(currentFrame.value);
  const [quality, setQuality] = useState<Quality>('medium');

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);

  const videoExt = useMemo(() => probeVideoExt(), []);
  const videoSupported = useMemo(() => isVideoExportSupported(), []);

  // Escape closes — but not while a video render is in progress, since
  // closing wouldn't actually cancel the recorder cleanly.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !exporting) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, exporting]);

  const proj = project.value;

  // Estimated video size. Bitrate scales with output pixel area and
  // framerate (via bits-per-pixel-per-frame), so changing scale or fps
  // both move the estimate. Wall-clock duration stays constant — the
  // exporter resamples to keep playback speed fixed.
  const videoSize = useMemo(() => {
    const W = proj.viewport.width * scale;
    const H = proj.viewport.height * scale;
    const bps = bitrateFor(W, H, fps, quality);
    const seconds = proj.duration / proj.fps;
    return (bps * seconds) / 8 / 1024 / 1024;
  }, [proj.duration, proj.fps, proj.viewport.width, proj.viewport.height, scale, fps, quality]);

  const doExport = async () => {
    setExporting(true);
    setProgress(0);
    try {
      const baseName = proj.name || 'metaball';
      const scaledProj = scale === 1 ? proj : scaleProject(proj, scale);

      if (format === 'custom') {
        const out = scale === 1 && fps === proj.fps
          ? exportCustomJSON(scaledProj)
          : exportCustomJSON({ ...scaledProj, fps });
        downloadBlob(new Blob([out], { type: 'application/json' }), `${baseName}.metaball.json`);
      } else if (format === 'lottie') {
        const data = JSON.stringify(exportLottie({ ...scaledProj, fps }));
        downloadBlob(new Blob([data], { type: 'application/json' }), `${baseName}.lottie.json`);
      } else if (format === 'svg') {
        const f = clampFrame(scaledProj, frameNum);
        const svg = exportSVG(scaledProj, f);
        downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${baseName}.frame${f}.svg`);
      } else if (format === 'video') {
        const bps = bitrateFor(scaledProj.viewport.width, scaledProj.viewport.height, fps, quality);
        const { blob, ext } = await exportVideo(scaledProj, {
          background: '#ffffff',
          fps,
          videoBitsPerSecond: bps,
          onProgress: setProgress,
        });
        downloadBlob(blob, `${baseName}.${ext}`);
      }
      onClose();
    } catch (err) {
      console.error('Export failed:', err);
      alert(`Export failed: ${(err as Error).message ?? err}`);
    } finally {
      setExporting(false);
      setProgress(0);
    }
  };

  const showFramerate = format !== 'svg';
  const showFrame = format === 'svg';
  const showQuality = format === 'video';
  const formatDisabled = format === 'video' && !videoSupported;

  return (
    <div
      class="modal-backdrop"
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !exporting) onClose(); }}
    >
      <div
        class="modal-panel"
        style={{
          background: 'var(--bg-panel)',
          border: '0.5px solid var(--outline-panel)',
          borderRadius: '10px',
          boxShadow: 'var(--shadow-panel)',
          padding: '14px',
          width: '100%',
          maxWidth: '320px',
          display: 'flex', flexDirection: 'column', gap: '12px',
        }}>
        <div style={{
          fontSize: 'var(--fs-xl)',
          color: 'var(--text-bright)',
          fontFamily: "'Instrument Serif', serif",
          lineHeight: 1,
          marginBottom: '2px',
        }}>
          Export
        </div>

        <Field label="Format">
          <FormatDropdown
            value={format}
            onChange={setFormat}
            videoBadge={videoExt ? videoExt.toUpperCase() : null}
            videoSupported={videoSupported}
          />
        </Field>

        <Field label="Scale">
          <Segmented
            options={SCALE_OPTIONS.map(s => ({ id: String(s), label: `${s}×` }))}
            value={String(scale)}
            onChange={(v) => setScale(Number(v))}
          />
        </Field>

        {showFramerate && (
          <Field label="Framerate">
            <Segmented
              options={FPS_OPTIONS.map(f => ({ id: String(f), label: String(f) }))}
              value={String(fps)}
              onChange={(v) => setFps(Number(v))}
            />
          </Field>
        )}

        {showFrame && (
          <Field label="Frame">
            <UIInput
              type="number"
              value={frameNum}
              min={0}
              max={proj.duration - 1}
              step={1}
              shiftStep={10}
              onChange={(v) => setFrameNum(Math.round(v))}
            />
          </Field>
        )}

        {showQuality && (
          <Field label="Quality">
            <Segmented
              options={QUALITY_OPTIONS.map(q => ({ id: q.id, label: q.label }))}
              value={quality}
              onChange={(v) => setQuality(v as Quality)}
            />
          </Field>
        )}

        {exporting && format === 'video' && (
          <div style={{
            height: 4, borderRadius: 2, background: 'var(--fg-a-06)', overflow: 'hidden',
          }}>
            <div style={{
              width: `${Math.round(progress * 100)}%`,
              height: '100%',
              background: 'var(--accent)',
              transition: 'width 0.12s ease-out',
            }} />
          </div>
        )}

        {/* Footer row — inset under the form field column so the
            action cluster (and size readout when present) aligns with
            the controls above. Mirrors the 30% label slot from
            `Field` with an empty leading flex item. */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          marginTop: '4px',
        }}>
          <div style={{ flexBasis: '30%', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            {showQuality && (
              <span style={{
                fontSize: 'var(--fs-sm)',
                color: 'var(--text-dim)',
                flexShrink: 0,
              }}>
                ~ <span style={{ color: 'var(--text)' }}>{formatSize(videoSize)}</span>
              </span>
            )}
            {/* Cancel / Download — raw <button> with `.ui-btn` so the
                global press-scale + transition tokens apply. UIButton
                wraps in an inline-flex span which fights `flex: 1`
                fill behavior, so for the action row we use the styled
                primitive directly with design-system tokens. Hover bg
                swap mirrors UIButton's variant-aware handlers. */}
            <button
              class="ui-btn"
              onClick={onClose}
              disabled={exporting}
              style={btnSecondary(exporting)}
              onMouseEnter={(e) => { if (!exporting) (e.currentTarget as HTMLElement).style.background = 'var(--fg-a-06)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              Cancel
            </button>
            <button
              class="ui-btn"
              onClick={doExport}
              disabled={exporting || formatDisabled}
              style={btnPrimary(exporting || formatDisabled)}
              onMouseEnter={(e) => { if (!exporting && !formatDisabled) (e.currentTarget as HTMLElement).style.background = 'var(--accent-hover)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--accent-dim)'; }}
            >
              {exporting
                ? format === 'video'
                  ? `Rendering ${Math.round(progress * 100)}%`
                  : 'Exporting…'
                : 'Download'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Form primitives ─────────────────────────────────────────────────

/** A label/control row. Label is uppercase fs-xs, sitting flush above
 *  the control. Matches the section labels used elsewhere in the app. */
function Field({ label, children }: { label: string; children: any }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    }}>
      <div style={{
        flexBasis: '30%',
        flexShrink: 0,
        fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.8px',
      }}>{label}</div>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

/** Generic segmented control. Caller passes any option set; selection
 *  state is just an `id` string the caller maps as it likes. Active-pill
 *  visuals split by theme — same convention as `ThemeSegment` in the
 *  toolbar: in light mode the panel bg pops as a white pill, but in
 *  dark mode that same `--bg-panel` value blends with the modal, so we
 *  switch to the accent-dim treatment for legible selection. */
function Segmented<T extends string>({ options, value, onChange }: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const isLight = resolvedTheme.value === 'light';
  const selBg = isLight ? 'var(--bg-panel)' : 'var(--accent-dim)';
  const selColor = isLight ? 'var(--text-bright)' : 'var(--accent)';
  const selShadow = isLight ? '0 1px 2px rgba(0,0,0,0.08)' : 'none';

  return (
    <div style={{
      display: 'flex',
      gap: 2,
      padding: 2,
      background: 'var(--fg-a-04)',
      borderRadius: 6,
    }}>
      {options.map(opt => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            class="ui-btn"
            onClick={() => onChange(opt.id)}
            style={{
              flex: 1,
              height: 24,
              border: 'none',
              borderRadius: 4,
              background: selected ? selBg : 'transparent',
              color: selected ? selColor : 'var(--text)',
              fontSize: 'var(--fs-sm)',
              cursor: 'pointer',
              boxShadow: selected ? selShadow : 'none',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Custom format selector — opens a dropdown panel below the trigger
 *  button using the same `dropdown-menu` styling as the toolbar menus.
 *  Click-outside closes it. The Video row gets a small badge showing
 *  which extension the browser will actually produce, and is disabled
 *  when MediaRecorder isn't available at all. */
function FormatDropdown({ value, onChange, videoBadge, videoSupported }: {
  value: Format;
  onChange: (f: Format) => void;
  videoBadge: string | null;
  videoSupported: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const options: { id: Format; disabled?: boolean; badge?: string }[] = [
    { id: 'custom' },
    { id: 'lottie' },
    { id: 'svg' },
    { id: 'video', disabled: !videoSupported, badge: videoBadge ?? undefined },
  ];

  return (
    <div class="dropdown" ref={ref} style={{ position: 'relative' }}>
      <button
        class="ui-btn"
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          width: '100%',
          height: 32,
          padding: '0 10px',
          background: 'transparent',
          border: '1px solid var(--border-strong)',
          borderRadius: 6,
          color: 'var(--text-bright)',
          fontSize: 'var(--fs-md)',
          fontFamily: "'DM Mono', monospace",
          cursor: 'pointer',
        }}
      >
        <span>{FORMAT_LABELS[value]}</span>
        <NavArrowDown
          width={14}
          height={14}
          color="var(--text-dim)"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform var(--dur-fast) var(--ease-out)' }}
        />
      </button>
      {open && (
        <div
          class="dropdown-menu"
          style={{
            position: 'absolute', top: '100%', left: 0, right: 0,
            marginTop: 4,
            zIndex: 10,
          }}
        >
          {options.map(opt => (
            <button
              key={opt.id}
              class={`dropdown-item ${value === opt.id ? 'active' : ''}`}
              disabled={opt.disabled}
              onClick={() => { if (!opt.disabled) { onChange(opt.id); setOpen(false); } }}
              style={{ opacity: opt.disabled ? 0.45 : 1 }}
            >
              <span style={{ flex: 1 }}>{FORMAT_LABELS[opt.id]}</span>
              {opt.badge && (
                <span style={{
                  fontSize: 'var(--fs-xs)',
                  color: 'var(--text-dim)',
                  padding: '1px 5px',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 3,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                }}>{opt.badge}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────

/** Multiply every coordinate, radius, and viewport dimension by `factor`.
 *  Cheap immutable rebuild used by JSON/SVG/Video paths so the export
 *  pipeline can stay format-agnostic — each exporter just sees a
 *  pre-scaled project. */
function scaleProject(p: Project, factor: number): Project {
  if (factor === 1) return p;
  return {
    ...p,
    viewport: {
      ...p.viewport,
      width: Math.round(p.viewport.width * factor),
      height: Math.round(p.viewport.height * factor),
    },
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(c => ({
        ...c,
        keyframes: c.keyframes.map(k => ({
          ...k,
          x: k.x * factor,
          y: k.y * factor,
          radius: k.radius * factor,
        })),
      })),
    })),
  };
}

function clampFrame(p: Project, f: number): number {
  return Math.max(0, Math.min(p.duration - 1, Math.round(f)));
}

function pickClosest<T extends number>(opts: readonly T[], v: number): T {
  let best = opts[0];
  let bestDiff = Math.abs(v - best);
  for (const o of opts) {
    const d = Math.abs(v - o);
    if (d < bestDiff) { best = o; bestDiff = d; }
  }
  return best;
}

function formatSize(mb: number): string {
  if (mb < 1) return `${(mb * 1024).toFixed(0)} KB`;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/** Action-row button styling. Matches `UIButton`'s `lg` size tokens
 *  (32px tall, 6px radius, fs-md, uppercase + 0.5px tracking) so the
 *  modal's actions sit visually next to UIButton instances elsewhere
 *  in the app. `flex: 1` makes Cancel + Download split the action
 *  column evenly. */
function btnBase(disabled: boolean): Record<string, string | number> {
  return {
    flex: 1,
    minWidth: 0,
    height: 32,
    padding: '0 14px',
    borderRadius: 6,
    fontSize: 'var(--fs-md)',
    fontFamily: "'DM Mono', monospace",
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.5 : 1,
  };
}

function btnSecondary(disabled: boolean): Record<string, string | number> {
  return {
    ...btnBase(disabled),
    color: 'var(--text)',
    border: '1px solid var(--border)',
    background: 'transparent',
  };
}

function btnPrimary(disabled: boolean): Record<string, string | number> {
  return {
    ...btnBase(disabled),
    color: 'var(--accent)',
    border: '1px solid var(--accent)',
    background: 'var(--accent-dim)',
    opacity: disabled ? 0.6 : 1,
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
