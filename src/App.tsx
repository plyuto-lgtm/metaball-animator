import { useState } from 'preact/hooks';
import { Toolbar } from './components/Toolbar';
import { Viewport } from './components/Viewport';
import { Timeline } from './components/Timeline';
import { RightSidebar } from './components/RightSidebar';
import { ExportModal } from './components/ExportModal';
import { useEffect } from 'preact/hooks';
import { togglePlayback, stepForward, stepBackward, goToStart, goToEnd } from './model/playback';
import { undo, redo } from './model/history';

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
          e.preventDefault();
          stepForward();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          stepBackward();
          break;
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
    </>
  );
}
