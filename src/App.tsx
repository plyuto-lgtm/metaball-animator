import { useState } from 'preact/hooks';
import { Toolbar } from './components/Toolbar';
import { Viewport } from './components/Viewport';
import { Timeline } from './components/Timeline';
import { RightSidebar } from './components/RightSidebar';
import { ExportModal } from './components/ExportModal';
import { Onboarding } from './components/Onboarding';
import { useEffect } from 'preact/hooks';
import { togglePlayback, stepForward, stepBackward, goToStart, goToEnd, scrubTo } from './model/playback';
import { undo, redo } from './model/history';
import { selectedLayerId, currentFrame, nudgeSelectedCircles, effectiveMultiLayers, nudgeStep, nudgeStepShift } from './model/store';

export function App() {
  const [showExport, setShowExport] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;

      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlayback();
          break;
        case 'ArrowRight':
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'ArrowDown': {
          // When a circle layer is selected, arrows nudge it on the canvas
          // by `nudgeStep` (or `nudgeStepShift` with Shift). Otherwise fall
          // back to scrubbing the playhead with Left/Right.
          const step = e.shiftKey ? nudgeStepShift.value : nudgeStep.value;
          let dx = 0, dy = 0;
          if (e.code === 'ArrowRight') dx = step;
          else if (e.code === 'ArrowLeft') dx = -step;
          else if (e.code === 'ArrowDown') dy = step;
          else if (e.code === 'ArrowUp') dy = -step;

          // Nudge if any layer target exists — single primary or a multi-set
          // (the multi-set can span groups, and may have been promoted from
          // "all keyframes of a layer selected" via effectiveMultiLayers).
          if ((selectedLayerId.value || effectiveMultiLayers.value.size >= 2)
              && nudgeSelectedCircles(dx, dy)) {
            e.preventDefault();
            break;
          }

          // No circle selected → only Left/Right affect the playhead
          if (e.code === 'ArrowRight') {
            e.preventDefault();
            if (e.shiftKey) scrubTo(currentFrame.value + step);
            else stepForward();
          } else if (e.code === 'ArrowLeft') {
            e.preventDefault();
            if (e.shiftKey) scrubTo(currentFrame.value - step);
            else stepBackward();
          }
          break;
        }
        case 'Home':
          e.preventDefault();
          goToStart();
          break;
        case 'End':
          e.preventDefault();
          goToEnd();
          break;
        case 'KeyE':
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            setShowExport(true);
          }
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <Toolbar onExport={() => setShowExport(true)} />
      <div class="main-area">
        <Viewport />
        <RightSidebar />
      </div>
      <Timeline />
      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
      <Onboarding />
    </>
  );
}
