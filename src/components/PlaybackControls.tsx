import { currentFrame, isPlaying, isLooping, project } from '../model/store';
import {
  togglePlayback, goToStart, goToEnd,
  stepBackward, stepForward, scrubTo,
} from '../model/playback';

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
      <button onClick={goToStart} title="Go to start">|&lt;</button>
      <button onClick={stepBackward} title="Step back">&lt;</button>
      <button
        onClick={togglePlayback}
        class={playing ? 'active' : ''}
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? '||' : '\u25B6'}
      </button>
      <button onClick={stepForward} title="Step forward">&gt;</button>
      <button onClick={goToEnd} title="Go to end">&gt;|</button>

      <div class="separator" />

      <span class="frame-display">{frame} / {duration}</span>
      <span class="frame-display" style={{ color: 'var(--text-dim)', fontSize: '9px' }}>
        {timeStr} / {totalStr}
      </span>

      <div class="spacer" />

      <button
        onClick={() => { isLooping.value = !isLooping.value; }}
        class={looping ? 'active' : ''}
        title="Toggle loop"
      >
        Loop
      </button>

      <div class="separator" />

      <span style={{ color: 'var(--text-dim)', fontSize: '9px' }}>{fps} fps</span>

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
        title="Duration (frames)"
      />
    </div>
  );
}

function formatTime(frames: number, fps: number): string {
  const secs = frames / fps;
  const m = Math.floor(secs / 60);
  const s = (secs % 60).toFixed(1);
  return m > 0 ? `${m}:${s.padStart(4, '0')}` : `${s}s`;
}
