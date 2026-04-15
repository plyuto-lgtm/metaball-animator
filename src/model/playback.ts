import { currentFrame, isPlaying, isLooping, project } from './store';

let rafId = 0;
let lastTimestamp = 0;
let accumulator = 0;

function tick(timestamp: number): void {
  if (!isPlaying.value) return;

  if (lastTimestamp === 0) lastTimestamp = timestamp;
  const delta = timestamp - lastTimestamp;
  lastTimestamp = timestamp;

  const fps = project.value.fps;
  const frameDuration = 1000 / fps;
  accumulator += delta;

  while (accumulator >= frameDuration) {
    accumulator -= frameDuration;
    let next = currentFrame.value + 1;

    if (next >= project.value.duration) {
      if (isLooping.value) {
        next = 0;
      } else {
        isPlaying.value = false;
        return;
      }
    }

    currentFrame.value = next;
  }

  rafId = requestAnimationFrame(tick);
}

export function play(): void {
  if (isPlaying.value) return;
  // If at the end, reset to start
  if (currentFrame.value >= project.value.duration - 1) {
    currentFrame.value = 0;
  }
  isPlaying.value = true;
  lastTimestamp = 0;
  accumulator = 0;
  rafId = requestAnimationFrame(tick);
}

export function pause(): void {
  isPlaying.value = false;
  cancelAnimationFrame(rafId);
  lastTimestamp = 0;
  accumulator = 0;
}

export function togglePlayback(): void {
  if (isPlaying.value) pause();
  else play();
}

export function scrubTo(frame: number): void {
  currentFrame.value = Math.max(0, Math.min(project.value.duration - 1, Math.round(frame)));
}

export function stepForward(): void {
  scrubTo(currentFrame.value + 1);
}

export function stepBackward(): void {
  scrubTo(currentFrame.value - 1);
}

export function goToStart(): void {
  currentFrame.value = 0;
}

export function goToEnd(): void {
  currentFrame.value = project.value.duration - 1;
}
