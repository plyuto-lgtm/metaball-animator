import { useState, useEffect, useRef } from 'preact/hooks';
import { project, showDebug, snapToPixel, clipToCanvas, cameraZoom, zoomCommand } from '../model/store';
import { undo, redo, canUndo, canRedo } from '../model/history';
import { Undo, Redo, Bug, Download, Settings, Magnet, Palette, Crop } from 'iconoir-react';
import { UIButton } from './UI';
import { ConnectionDropdownContent } from './ConnectionParams';
import { AppearanceGrid } from './SettingsModal';

interface Props {
  onExport: () => void;
}

export function Toolbar({ onExport }: Props) {
  const sep = <div style={{ width: '1px', height: '16px', background: 'var(--border)' }} />;

  return (
    <>
      <div class="toolbar">
        {/* ── Project ── */}
        <span class="project-name">{project.value.name}</span>
        <CanvasSizeDropdown />

        <div class="spacer" />

        {/* ── Tools ── */}
        <UIButton icon active={snapToPixel.value} onClick={() => { snapToPixel.value = !snapToPixel.value; }} title="Snap to pixel grid">
          <Magnet width={16} height={16} />
        </UIButton>
        <UIButton icon active={clipToCanvas.value} onClick={() => { clipToCanvas.value = !clipToCanvas.value; }} title="Clip shapes to canvas (preview export)">
          <Crop width={16} height={16} />
        </UIButton>
        <UIButton icon active={showDebug.value} onClick={() => { showDebug.value = !showDebug.value; }} title="Toggle debug">
          <Bug width={16} height={16} />
        </UIButton>

        {sep}

        {/* ── View ── */}
        <ZoomDropdown />

        {sep}

        {/* ── History ── */}
        <UIButton icon onClick={undo} disabled={!canUndo()} title="Undo (Cmd+Z)">
          <Undo width={16} height={16} />
        </UIButton>
        <UIButton icon onClick={redo} disabled={!canRedo()} title="Redo (Cmd+Shift+Z)">
          <Redo width={16} height={16} />
        </UIButton>

        {sep}

        {/* ── App settings (appearance, etc.) ── */}
        <AppearanceDropdown />

        {/* ── Connection & Export ── */}
        <ConnectionDropdown />
        <UIButton variant="primary" onClick={onExport}><Download width={16} height={16} /> Export</UIButton>
      </div>
    </>
  );
}

// ─── Zoom Dropdown ───

const ZOOM_PRESETS = [
  { label: 'Fit', value: -1 },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
  { label: '200%', value: 2 },
];

function ZoomDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const zoom = cameraZoom.value;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const setZoom = (value: number) => {
    zoomCommand.value = { zoom: value, centerOnCanvas: true };
    setOpen(false);
  };

  return (
    <div class="dropdown" ref={ref}>
      <UIButton active={open} onClick={() => setOpen(!open)} style={{ fontVariantNumeric: 'tabular-nums', minWidth: '52px' }}>
        {Math.round(zoom * 100)}%
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ top: '100%', marginTop: '4px' }}>
          {ZOOM_PRESETS.map(p => (
            <button
              key={p.label}
              class={`dropdown-item ${p.value > 0 && Math.abs(zoom - p.value) < 0.01 ? 'active' : ''}`}
              onClick={() => setZoom(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Canvas Size Dropdown ───

const SIZE_PRESETS = [
  { label: '1920 × 1080', w: 1920, h: 1080 },
  { label: '1080 × 1080', w: 1080, h: 1080 },
  { label: '800 × 600', w: 800, h: 600 },
  { label: '1280 × 720', w: 1280, h: 720 },
];

function CanvasSizeDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const vp = project.value.viewport;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const setSize = (w: number, h: number) => {
    project.value = { ...project.value, viewport: { width: w, height: h } };
  };

  const updateW = (v: number) => {
    if (v > 0) project.value = { ...project.value, viewport: { ...vp, width: v } };
  };
  const updateH = (v: number) => {
    if (v > 0) project.value = { ...project.value, viewport: { ...vp, height: v } };
  };

  return (
    <div class="dropdown" ref={ref} style={{ marginLeft: '6px' }}>
      <UIButton active={open} onClick={() => setOpen(!open)} title="Canvas settings"
        style={{ fontSize: 'var(--fs-sm)', color: open ? undefined : 'var(--text-dim)' }}
      >
        {vp.width}×{vp.height}
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ left: 0, right: 'auto', minWidth: '180px', top: '100%', marginTop: '4px' }}>
          <div style={{ padding: '6px 12px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="number" value={vp.width} min={100} max={7680}
              style={{ width: '60px' }}
              onChange={e => updateW(parseInt((e.target as HTMLInputElement).value, 10))}
            />
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>×</span>
            <input
              type="number" value={vp.height} min={100} max={4320}
              style={{ width: '60px' }}
              onChange={e => updateH(parseInt((e.target as HTMLInputElement).value, 10))}
            />
          </div>
          <div class="dropdown-sep" />
          {SIZE_PRESETS.map(p => (
            <button
              key={p.label}
              class={`dropdown-item ${vp.width === p.w && vp.height === p.h ? 'active' : ''}`}
              onClick={() => { setSize(p.w, p.h); setOpen(false); }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Appearance Dropdown ───

function AppearanceDropdown() {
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

  return (
    <div class="dropdown" ref={ref}>
      <UIButton icon active={open} onClick={() => setOpen(!open)} title="Appearance">
        <Palette width={16} height={16} />
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ width: '360px', padding: '12px', top: '100%', marginTop: '4px' }}>
          <AppearanceGrid onSelect={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

// ─── Connection Dropdown ───

function ConnectionDropdown() {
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

  return (
    <div class="dropdown" ref={ref}>
      <UIButton icon active={open} onClick={() => setOpen(!open)} title="Connection settings">
        <Settings width={16} height={16} />
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ minWidth: '260px', top: '100%', marginTop: '4px' }}>
          <ConnectionDropdownContent />
        </div>
      )}
    </div>
  );
}
