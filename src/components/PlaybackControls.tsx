import { currentFrame, isPlaying, isLooping, showEasingCurves, project, selectedGroupId, selectedSegmentIdx, addKeyframeAtCurrentFrame, flipSelectedSegment } from '../model/store';
import {
  togglePlayback, goToStart, goToEnd,
  stepBackward, stepForward,
} from '../model/playback';
import { SkipPrev, SkipNext, Play, Pause, Rewind, Forward, Repeat, GraphUp, KeyframePlus, FlipReverse } from 'iconoir-react';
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
      {/* ── Transport ── */}
      <div class="playback-group">
        <UIButton icon size="sm" variant="ghost" onClick={goToStart} title="Go to start"><SkipPrev width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" onClick={stepBackward} title="Step back"><Rewind width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" active={playing} onClick={togglePlayback} title={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause width={16} height={16} /> : <Play width={16} height={16} />}
        </UIButton>
        <UIButton icon size="sm" variant="ghost" onClick={stepForward} title="Step forward"><Forward width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" onClick={goToEnd} title="Go to end"><SkipNext width={16} height={16} /></UIButton>
        <UIButton icon size="sm" variant="ghost" active={looping} onClick={() => { isLooping.value = !isLooping.value; }} title="Toggle loop" style={{ marginLeft: '24px' }}>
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
        <UIButton icon size="sm" variant="ghost" onClick={addKeyframeAtCurrentFrame} disabled={!selectedGroupId.value} title="Add keyframe at current frame">
          <KeyframePlus width={16} height={16} />
        </UIButton>
        <UIButton
          icon
          size="sm"
          variant="ghost"
          onClick={flipSelectedSegment}
          disabled={selectedSegmentIdx.value === null}
          title="Flip — swap start/end values of the selected segment"
        >
          <FlipReverse width={16} height={16} />
        </UIButton>
      </div>

      <div class="separator" />

      {/* ── View toggles ── */}
      <div class="playback-group">
        <UIButton icon size="sm" active={showEasingCurves.value} onClick={() => { showEasingCurves.value = !showEasingCurves.value; }} title="Value graphs">
          <GraphUp width={16} height={16} />
        </UIButton>
      </div>

      <div class="separator" />

      {/* ── Project settings ── */}
      <div class="playback-group">
        <span class="frame-display dim">{fps} fps</span>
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
    </div>
  );
}

function formatTime(frames: number, fps: number): string {
  const secs = frames / fps;
  const m = Math.floor(secs / 60);
  const s = (secs % 60).toFixed(1);
  return m > 0 ? `${m}:${s.padStart(4, '0')}` : `${s}s`;
}
