import * as THREE from 'three';
import type { SketchStroke } from '../../shared/coupleGames';

export interface StudioTextures {
  tableAlbedo: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  spectrumArc: THREE.CanvasTexture;
  getCardTexture: (symbol: string | null, revealed: boolean, matchedSeat: number | null) => THREE.CanvasTexture;
  getTileTexture: (char: string, state: 'hidden' | 'revealed' | 'accent') => THREE.CanvasTexture;
  drawSketchToTexture: (strokes: SketchStroke[], emojis?: string[], clueText?: string | null) => THREE.CanvasTexture;
  dispose: () => void;
}

export function createStudioTextures(maxAnisotropy: number): StudioTextures {
  const cachedTextures = new Map<string, THREE.CanvasTexture>();

  // 1. Dark Slate-Walnut Radial Table Surface
  const tableCanvas = document.createElement('canvas');
  tableCanvas.width = 512;
  tableCanvas.height = 512;
  const tCtx = tableCanvas.getContext('2d')!;
  const grad = tCtx.createRadialGradient(256, 256, 30, 256, 256, 256);
  grad.addColorStop(0, '#182342');
  grad.addColorStop(0.55, '#111933');
  grad.addColorStop(1, '#0b1022');
  tCtx.fillStyle = grad;
  tCtx.fillRect(0, 0, 512, 512);
  tCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  tCtx.lineWidth = 1.5;
  for (let r = 64; r <= 230; r += 55) {
    tCtx.beginPath();
    tCtx.arc(256, 256, r, 0, Math.PI * 2);
    tCtx.stroke();
  }
  const tableAlbedo = new THREE.CanvasTexture(tableCanvas);
  tableAlbedo.colorSpace = THREE.SRGBColorSpace;
  tableAlbedo.anisotropy = maxAnisotropy;

  // 2. Brushed Satin Metal Bump Map (Linear — no SRGBColorSpace)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 116 + ((y * 37) % 24);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(0, y, 256, 1);
  }
  const metalBump = new THREE.CanvasTexture(bumpCanvas);
  metalBump.wrapS = THREE.RepeatWrapping;
  metalBump.wrapT = THREE.RepeatWrapping;
  metalBump.anisotropy = maxAnisotropy;

  // 3. Soft Radial Contact Shadow Plane Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  sGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // 4. Spectrum Gradient Texture for Wavelength Arch
  const specCanvas = document.createElement('canvas');
  specCanvas.width = 512;
  specCanvas.height = 64;
  const spCtx = specCanvas.getContext('2d')!;
  const spGrad = spCtx.createLinearGradient(0, 0, 512, 0);
  spGrad.addColorStop(0, '#2563eb');
  spGrad.addColorStop(0.32, '#1e293b');
  spGrad.addColorStop(0.5, '#0f172a');
  spGrad.addColorStop(0.68, '#1e293b');
  spGrad.addColorStop(1, '#7c3aed');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 512, 64);
  for (let i = 0; i <= 20; i++) {
    const x = (i / 20) * 512;
    spCtx.fillStyle = i % 5 === 0 ? 'rgba(248, 250, 252, 0.65)' : 'rgba(148, 163, 184, 0.35)';
    spCtx.fillRect(x - 1, 0, 2, i % 5 === 0 ? 18 : 10);
  }
  const spectrumArc = new THREE.CanvasTexture(specCanvas);
  spectrumArc.colorSpace = THREE.SRGBColorSpace;
  spectrumArc.anisotropy = maxAnisotropy;

  // 5. Sketch & Emoji Live Gallery Canvas Texture
  const easelCanvas = document.createElement('canvas');
  easelCanvas.width = 512;
  easelCanvas.height = 320;
  const easelCtx = easelCanvas.getContext('2d')!;
  const easelTexture = new THREE.CanvasTexture(easelCanvas);
  easelTexture.colorSpace = THREE.SRGBColorSpace;
  easelTexture.anisotropy = maxAnisotropy;

  function drawSketchToTexture(strokes: SketchStroke[], emojis?: string[], clueText?: string | null): THREE.CanvasTexture {
    easelCtx.fillStyle = '#070b19';
    easelCtx.fillRect(0, 0, 512, 320);

    // Subtle blueprint grid
    easelCtx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
    easelCtx.lineWidth = 1;
    for (let x = 32; x < 512; x += 32) {
      easelCtx.beginPath();
      easelCtx.moveTo(x, 0);
      easelCtx.lineTo(x, 320);
      easelCtx.stroke();
    }
    for (let y = 32; y < 320; y += 32) {
      easelCtx.beginPath();
      easelCtx.moveTo(0, y);
      easelCtx.lineTo(512, y);
      easelCtx.stroke();
    }

    if (strokes.length > 0) {
      for (const s of strokes) {
        if (!s.points || s.points.length === 0) continue;
        easelCtx.strokeStyle = s.color;
        easelCtx.fillStyle = s.color;
        easelCtx.lineWidth = Math.max(2, s.size * 0.85);
        easelCtx.lineCap = 'round';
        easelCtx.lineJoin = 'round';
        if (s.points.length === 1) {
          easelCtx.beginPath();
          easelCtx.arc(s.points[0].x * 512, s.points[0].y * 320, s.size * 0.45, 0, Math.PI * 2);
          easelCtx.fill();
        } else {
          easelCtx.beginPath();
          easelCtx.moveTo(s.points[0].x * 512, s.points[0].y * 320);
          for (let i = 1; i < s.points.length; i++) {
            easelCtx.lineTo(s.points[i].x * 512, s.points[i].y * 320);
          }
          easelCtx.stroke();
        }
      }
    } else if (emojis && emojis.length > 0) {
      easelCtx.font = '56px sans-serif';
      easelCtx.textAlign = 'center';
      easelCtx.textBaseline = 'middle';
      const line1 = emojis.slice(0, 6).join(' ');
      const line2 = emojis.slice(6).join(' ');
      if (line2) {
        easelCtx.fillText(line1, 256, 128);
        easelCtx.fillText(line2, 256, 206);
      } else {
        easelCtx.fillText(line1, 256, 160);
      }
    } else {
      easelCtx.fillStyle = '#94a3b8';
      easelCtx.font = '600 22px system-ui, sans-serif';
      easelCtx.textAlign = 'center';
      easelCtx.textBaseline = 'middle';
      easelCtx.fillText(clueText || 'LIVE STUDIO CANVAS', 256, 160);
    }

    easelTexture.needsUpdate = true;
    return easelTexture;
  }

  function getCardTexture(symbol: string | null, revealed: boolean, matchedSeat: number | null): THREE.CanvasTexture {
    const key = `card:${revealed ? symbol ?? '?' : 'back'}:${matchedSeat ?? 0}`;
    const existing = cachedTextures.get(key);
    if (existing) return existing;

    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 192;
    const ctx = c.getContext('2d')!;

    if (!revealed) {
      const g = ctx.createLinearGradient(0, 0, 192, 192);
      g.addColorStop(0, '#131d3b');
      g.addColorStop(1, '#090f22');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 192, 192);
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, 164, 164);
      ctx.fillStyle = '#a78bfa';
      ctx.font = '700 54px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 96, 98);
    } else {
      ctx.fillStyle = matchedSeat === 1 ? '#221847' : matchedSeat === 2 ? '#14264a' : '#192442';
      ctx.fillRect(0, 0, 192, 192);
      ctx.strokeStyle = matchedSeat === 1 ? '#a78bfa' : matchedSeat === 2 ? '#60a5fa' : '#e2e8f0';
      ctx.lineWidth = 5;
      ctx.strokeRect(10, 10, 172, 172);
      ctx.font = '86px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(symbol ?? '✨', 96, 102);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    cachedTextures.set(key, tex);
    return tex;
  }

  function getTileTexture(char: string, state: 'hidden' | 'revealed' | 'accent'): THREE.CanvasTexture {
    const key = `tile:${char}:${state}`;
    const existing = cachedTextures.get(key);
    if (existing) return existing;

    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = state === 'accent' ? '#102c2a' : state === 'revealed' ? '#182144' : '#0b1022';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = state === 'accent' ? '#34d399' : state === 'revealed' ? '#a78bfa' : '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 116, 116);
    ctx.fillStyle = state === 'accent' ? '#6ee7b7' : state === 'revealed' ? '#ffffff' : '#64748b';
    ctx.font = '700 66px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, 64, 68);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    cachedTextures.set(key, tex);
    return tex;
  }

  return {
    tableAlbedo,
    metalBump,
    contactShadow,
    spectrumArc,
    getCardTexture,
    getTileTexture,
    drawSketchToTexture,
    dispose: () => {
      tableAlbedo.dispose();
      metalBump.dispose();
      contactShadow.dispose();
      spectrumArc.dispose();
      easelTexture.dispose();
      for (const tex of cachedTextures.values()) {
        tex.dispose();
      }
      cachedTextures.clear();
    },
  };
}
