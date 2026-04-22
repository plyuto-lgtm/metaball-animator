import { useState } from 'preact/hooks';
import { project } from '../model/store';
import { exportCustomJSON } from '../export/custom-json';
import { exportLottie } from '../export/lottie';

interface Props {
  onClose: () => void;
}

export function ExportModal({ onClose }: Props) {
  const [format, setFormat] = useState<'custom' | 'lottie'>('custom');
  const [exporting, setExporting] = useState(false);

  const doExport = () => {
    setExporting(true);
    setTimeout(() => {
      try {
        let data: string;
        let filename: string;

        if (format === 'custom') {
          data = exportCustomJSON(project.value);
          filename = `${project.value.name || 'metaball'}.metaball.json`;
        } else {
          const lottie = exportLottie(project.value);
          data = JSON.stringify(lottie);
          filename = `${project.value.name || 'metaball'}.lottie.json`;
        }

        downloadJSON(data, filename);
      } catch (err) {
        console.error('Export failed:', err);
        alert('Export failed. Check console for details.');
      }
      setExporting(false);
    }, 50);
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: 'var(--bg-panel)',
        border: '0.5px solid var(--outline-panel)',
        borderRadius: '8px',
        padding: '20px',
        width: '320px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}>
        <div style={{ fontSize: 'var(--fs-xl)', color: 'var(--blob)', fontFamily: "'Instrument Serif', serif" }}>
          Export Animation
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <FormatBtn
            label="Custom JSON"
            desc="Compact keyframe format. Requires metaball player."
            active={format === 'custom'}
            onClick={() => setFormat('custom')}
          />
          <FormatBtn
            label="Lottie JSON"
            desc="Baked paths. Works with any Lottie player."
            active={format === 'lottie'}
            onClick={() => setFormat('lottie')}
          />
        </div>

        <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', lineHeight: '1.5' }}>
          {format === 'custom'
            ? `Exports ${project.value.groups.length} group(s), ${project.value.duration} frames at ${project.value.fps}fps. File will contain keyframes and metaball parameters.`
            : `Bakes ${project.value.duration} frames at ${project.value.fps}fps. Each frame's metaball geometry is converted to bezier paths. File may be large.`
          }
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '6px 14px', border: '1px solid var(--border)',
              borderRadius: '4px', color: 'var(--text-dim)',
            }}
          >
            Cancel
          </button>
          <button
            onClick={doExport}
            disabled={exporting}
            style={{
              padding: '6px 14px', border: '1px solid var(--accent)',
              borderRadius: '4px', color: 'var(--accent)',
              background: 'var(--accent-dim)', opacity: exporting ? 0.5 : 1,
            }}
          >
            {exporting ? 'Exporting...' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}

function FormatBtn({ label, desc, active, onClick }: {
  label: string; desc: string; active: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1,
        padding: '10px',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        borderRadius: '6px',
        background: active ? 'var(--accent-dim)' : 'transparent',
        textAlign: 'left',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}
    >
      <span style={{ fontSize: 'var(--fs-md)', color: active ? 'var(--accent)' : 'var(--text)' }}>
        {label}
      </span>
      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', lineHeight: '1.4' }}>
        {desc}
      </span>
    </button>
  );
}

function downloadJSON(data: string, filename: string): void {
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
