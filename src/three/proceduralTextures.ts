import * as THREE from 'three';

export function createArenaFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d0b1e';
  ctx.fillRect(0, 0, size, size);

  // Soft polychromatic ambient glow across floor tiles
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    12,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  grad.addColorStop(0, 'rgba(139, 92, 246, 0.16)');
  grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
  grad.addColorStop(1, 'rgba(13, 11, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Clean subtle minimal tile outline
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(22, 22);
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

  const bgGrad = ctx.createRadialGradient(cx, cy, 16, cx, cy, size * 0.5);
  bgGrad.addColorStop(0, '#1e1b4b');
  bgGrad.addColorStop(0.65, '#13112b');
  bgGrad.addColorStop(1, '#0b0a1a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Clean luminous concentric rings
  const ringGrad = ctx.createLinearGradient(0, 0, size, size);
  ringGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
  ringGrad.addColorStop(0.5, 'rgba(232, 121, 249, 0.65)');
  ringGrad.addColorStop(1, 'rgba(251, 191, 36, 0.65)');

  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.31, 0, Math.PI * 2);
  ctx.stroke();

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
