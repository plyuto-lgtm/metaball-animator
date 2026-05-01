import { useEffect, useRef } from 'preact/hooks';

interface NoiseProps {
  patternRefreshInterval?: number;
  patternAlpha?: number;
  className?: string;
  style?: Record<string, string | number>;
}

export function Noise({
  patternRefreshInterval = 2,
  patternAlpha = 15,
  className,
  style,
}: NoiseProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const canvasSize = 1024;
    let frame = 0;
    let raf = 0;

    const resize = () => {
      canvas.width = canvasSize;
      canvas.height = canvasSize;
      canvas.style.width = '100vw';
      canvas.style.height = '100vh';
    };

    const drawGrain = () => {
      const img = ctx.createImageData(canvasSize, canvasSize);
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.random() * 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = patternAlpha;
      }
      ctx.putImageData(img, 0, 0);
    };

    const loop = () => {
      if (frame % patternRefreshInterval === 0) drawGrain();
      frame++;
      raf = window.requestAnimationFrame(loop);
    };

    window.addEventListener('resize', resize);
    resize();
    loop();
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(raf);
    };
  }, [patternRefreshInterval, patternAlpha]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ imageRendering: 'pixelated', ...(style || {}) }}
    />
  );
}
