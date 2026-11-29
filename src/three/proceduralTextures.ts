import * as THREE from 'three';

export function createArenaFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, size, size);

  // Subtle radial vignette tile gradient
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    16,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  grad.addColorStop(0, 'rgba(30, 58, 95, 0.14)');
  grad.addColorStop(1, 'rgba(5, 8, 15, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine sub-grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const subStep = size / 8;
  for (let i = 0; i <= 8; i++) {
    const p = i * subStep + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Primary tile border
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Corner intersection ticks
  ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
  const tick = 8;
  ctx.fillRect(0, 0, tick, 2);
  ctx.fillRect(0, 0, 2, tick);
  ctx.fillRect(size - tick, 0, tick, 2);
  ctx.fillRect(size - 2, 0, 2, tick);
  ctx.fillRect(0, size - 2, tick, 2);
  ctx.fillRect(0, size - tick, 2, tick);
  ctx.fillRect(size - tick, size - 2, tick, 2);
  ctx.fillRect(size - 2, size - tick, 2, tick);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 28);
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

export function createDialMarkingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#0d1320';
  ctx.fillRect(0, 0, size, size);

  // Concentric technical rings
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  // 72 degree tick marks
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r0 = size * (isMajor ? 0.39 : 0.42);
    const r1 = size * 0.455;
    ctx.strokeStyle = isMajor ? 'rgba(186, 230, 253, 0.78)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = isMajor ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
    ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

export function createBrushedRoughnessTexture(): THREE.DataTexture {
  const width = 256;
  const height = 256;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rowStreak = Math.sin(y * 0.55) * 18 + Math.cos(y * 1.9) * 10;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const grain = ((x * 37 + y * 13) % 19) - 9;
      const val = Math.max(40, Math.min(220, Math.round(115 + rowStreak + grain)));
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
