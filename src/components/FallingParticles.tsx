import { useEffect, useRef } from 'react';
import { useResolvedMediaUrl } from '../services/cloudMedia.ts';
import type { ParticleSettings } from '../types.ts';

interface Particle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  swayPhase: number;
  swaySpeed: number;
  rotation: number;
  rotationSpeed: number;
  kind: 'petal' | 'heart' | 'dot';
  alphaScale: number;
}

interface FallingParticlesProps {
  settings: ParticleSettings;
}

export function FallingParticles({ settings }: FallingParticlesProps) {
  const resolvedImageUrl = useResolvedMediaUrl(settings.imageUrl);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const customImageRef = useRef<HTMLImageElement | null>(null);
  const customImageLoadedRef = useRef(false);

  useEffect(() => {
    customImageLoadedRef.current = false;
    if (!resolvedImageUrl) {
      customImageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      customImageRef.current = img;
      customImageLoadedRef.current = true;
    };
    img.onerror = () => {
      customImageRef.current = null;
      customImageLoadedRef.current = false;
    };
    img.src = resolvedImageUrl;
  }, [resolvedImageUrl]);

  useEffect(() => {
    if (!settings.enabled) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const count = Math.max(6, Math.min(48, settings.density || 18));
    const kinds: Particle['kind'][] = ['petal', 'heart', 'dot'];
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 10 + Math.random() * 12,
      speedY: 0.45 + Math.random() * 0.9,
      speedX: (Math.random() - 0.5) * 0.35,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 0.01 + Math.random() * 0.02,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.02,
      kind: kinds[idx % kinds.length],
      alphaScale: 0.55 + Math.random() * 0.45,
    }));

    let rafId = 0;

    const drawDefaultParticle = (p: Particle) => {
      if (p.kind === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#F7B2CC';
        ctx.lineWidth = 1;
        ctx.stroke();
        return;
      }

      if (p.kind === 'heart') {
        const s = p.size * 0.48;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.35);
        ctx.bezierCurveTo(s * 0.65, -s * 0.45, s * 1.15, s * 0.35, 0, s);
        ctx.bezierCurveTo(-s * 1.15, s * 0.35, -s * 0.65, -s * 0.45, 0, s * 0.35);
        ctx.closePath();
        ctx.fillStyle = '#F9C4D8';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        return;
      }

      // Soft sakura petal
      const w = p.size * 0.52;
      const h = p.size * 0.85;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.5);
      ctx.quadraticCurveTo(w, -h * 0.15, w * 0.45, h * 0.5);
      ctx.quadraticCurveTo(0, h * 0.32, -w * 0.45, h * 0.5);
      ctx.quadraticCurveTo(-w, -h * 0.15, 0, -h * 0.5);
      ctx.closePath();
      ctx.fillStyle = '#FFD7E6';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      const baseOpacity = Math.max(0, Math.min(1, settings.opacity));

      for (const p of particles) {
        p.swayPhase += p.swaySpeed;
        p.x += p.speedX + Math.sin(p.swayPhase) * 0.45;
        p.y += p.speedY;
        p.rotation += p.rotationSpeed;

        if (p.y - p.size > height + 16) {
          p.y = -p.size - 12;
          p.x = Math.random() * width;
        }
        if (p.x < -30) p.x = width + 24;
        if (p.x > width + 30) p.x = -24;

        ctx.save();
        ctx.globalAlpha = baseOpacity * p.alphaScale;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        if (customImageLoadedRef.current && customImageRef.current) {
          const drawSize = p.size * 1.45;
          ctx.drawImage(
            customImageRef.current,
            -drawSize / 2,
            -drawSize / 2,
            drawSize,
            drawSize,
          );
        } else {
          drawDefaultParticle(p);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, [settings.enabled, settings.opacity, settings.density, settings.imageUrl]);

  if (!settings.enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20"
    />
  );
}
