import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  opacity: number;
  phase: number;
}

interface SnowfallCanvasProps {
  intensity?: number;
  snowstorm?: boolean;
  season?: string;
}

export function SnowfallCanvas({ intensity = 65, snowstorm = false, season = 'winter' }: SnowfallCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || intensity <= 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const scale = Math.max(0.1, Math.min(1, intensity / 100));
    const baseMax = width < 768 ? 55 : 105;
    const stormBoost = snowstorm ? 1.85 : 1;
    const flakeCount = Math.round(baseMax * scale * stormBoost);

    const flakes: Flake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: (snowstorm ? 1.4 : 1.1) + Math.random() * (snowstorm ? 3.2 : 2.5),
      speedY: (snowstorm ? 1.8 : 0.45) + Math.random() * (snowstorm ? 2.4 : 1.05),
      driftX: (snowstorm ? 1.4 : 0) + (Math.random() - 0.5) * (snowstorm ? 1.8 : 0.4),
      opacity: 0.25 + Math.random() * 0.58,
      phase: Math.random() * Math.PI * 2,
    }));

    const colorRgb =
      season === 'christmas'
        ? '240, 249, 255'
        : season === 'aurora'
          ? '186, 230, 253'
          : season === 'frost'
            ? '207, 250, 254'
            : '224, 242, 254';

    let tick = 0;
    const render = () => {
      tick += snowstorm ? 0.032 : 0.015;
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.speedY;
        f.x += f.driftX + Math.sin(tick + f.phase) * (snowstorm ? 0.9 : 0.35);

        if (f.y > height + 10) {
          f.y = -10;
          f.x = Math.random() * width;
        }
        if (f.x > width + 10) f.x = -10;
        if (f.x < -10) f.x = width + 10;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${colorRgb}, ${f.opacity})`;
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [intensity, snowstorm, season]);

  if (intensity <= 0) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20"
    />
  );
}
