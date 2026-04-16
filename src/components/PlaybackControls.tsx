import { currentFrame, isPlaying, isLooping, showEasingCurves, project, selectedGroupId, addKeyframeAtCurrentFrame } from '../model/store';
import {
  togglePlayback, goToStart, goToEnd,
  stepBackward, stepForward, scrubTo,
} from '../model/playback';
import { SkipPrev, SkipNext, Play, Pause, Rewind, Forward, Repeat, GraphUp, KeyframePlus } from 'iconoir-react';
import { UIButton } from './UI';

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
      <UIButton icon size="sm" variant="ghost" onClick={goToStart} title="Go to start"><SkipPrev width={16} height={16} /></UIButton>
      <UIButton icon size="sm" variant="ghost" onClick={stepBackward} title="Step back"><Rewind width={16} height={16} /></UIButton>
      <UIButton icon size="sm" variant="ghost" active={playing} onClick={togglePlayback} title={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause width={16} height={16} /> : <Play width={16} height={16} />}
      </UIButton>
      <UIButton icon size="sm" variant="ghost" onClick={stepForward} title="Step forward"><Forward width={16} height={16} /></UIButton>
      <UIButton icon size="sm" variant="ghost" onClick={goToEnd} title="Go to end"><SkipNext width={16} height={16} /></UIButton>

      <div class="separator" />

      <UIButton icon size="sm" variant="ghost" onClick={addKeyframeAtCurrentFrame} disabled={!selectedGroupId.value} title="Add keyframe at current frame">
        <KeyframePlus width={16} height={16} />
      </UIButton>

      <div class="separator" />

      <span class="frame-display">{frame} / {duration}</span>
      <span class="frame-display" style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>
        {timeStr} / {totalStr}
      </span>

      <div class="spacer" />

      <UIButton icon size="sm" active={looping} onClick={() => { isLooping.value = !isLooping.value; }} title="Toggle loop">
        <Repeat width={16} height={16} />
      </UIButton>
      <UIButton icon size="sm" active={showEasingCurves.value} onClick={() => { showEasingCurves.value = !showEasingCurves.value; }} title="Show easing curves">
        <GraphUp width={16} height={16} />
      </UIButton>

      <div class="separator" />

      <span style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>{fps} fps</span>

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
