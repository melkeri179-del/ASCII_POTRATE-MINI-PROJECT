import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createArenaFloorTexture,
  createBrushedRoughnessTexture,
  createContactShadowTexture,
  createDialMarkingTexture,
} from './proceduralTextures';
import {
  createSculpturePedestalGroup,
  type StagePalette,
} from './proceduralModels';

export type StageShapeMode = 'planar' | 'spherical';

export interface ThreeEngineOptions {
  container: HTMLElement;
  portraitSrc: string;
}

const VOXEL_GRID = 80;
const VOXEL_COUNT = VOXEL_GRID * VOXEL_GRID;

// Module-scope pre-allocated math scratchpads (zero GC in loop)
const _posFlat = new THREE.Vector3();
const _posSphere = new THREE.Vector3();
const _normSphere = new THREE.Vector3();
const _upZ = new THREE.Vector3(0, 0, 1);
const _quatFlat = new THREE.Quaternion();
const _quatSphere = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface PaletteSpec {
  bg: number;
  hemiSky: number;
  hemiGround: number;
  key: number;
  rimA: number;
  rimB: number;
  ring: number;
  base: number;
  collar: number;
  frame: number;
  accent: number;
  accentEmissive: number;
  core: number;
  coreEmissive: number;
  tintA: [number, number, number];
  tintB: [number, number, number];
}

const PALETTES: Record<StagePalette, PaletteSpec> = {
  prism: {
    bg: 0x0d0b1e,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x3b0764,
    key: 0xfff1d6,
    rimA: 0x38bdf8,
    rimB: 0xf472b6,
    ring: 0xe879f9,
    base: 0x1b163a,
    collar: 0x6d5dfc,
    frame: 0x312e81,
    accent: 0x38bdf8,
    accentEmissive: 0x22d3ee,
    core: 0xf472b6,
    coreEmissive: 0xa855f7,
    tintA: [0.22, 0.78, 1.0],
    tintB: [0.96, 0.36, 0.78],
  },
  sunset: {
    bg: 0x1a0b16,
    hemiSky: 0xfdba74,
    hemiGround: 0x4c0519,
    key: 0xffe4c4,
    rimA: 0xfb7185,
    rimB: 0xfbbf24,
    ring: 0xfb923c,
    base: 0x2a1222,
    collar: 0xe11d48,
    frame: 0x7c2d12,
    accent: 0xfbbf24,
    accentEmissive: 0xf97316,
    core: 0xfda4af,
    coreEmissive: 0xe11d48,
    tintA: [1.0, 0.45, 0.32],
    tintB: [0.98, 0.75, 0.2],
  },
  aurora: {
    bg: 0x06151c,
    hemiSky: 0x5eead4,
    hemiGround: 0x1e1b4b,
    key: 0xe0f2fe,
    rimA: 0x34d399,
    rimB: 0x818cf8,
    ring: 0x2dd4bf,
    base: 0x0f2530,
    collar: 0x10b981,
    frame: 0x1e3a5f,
    accent: 0x34d399,
    accentEmissive: 0x06b6d4,
    core: 0x67e8f9,
    coreEmissive: 0x6366f1,
    tintA: [0.18, 0.92, 0.68],
    tintB: [0.45, 0.56, 1.0],
  },
  cyber: {
    bg: 0x11071f,
    hemiSky: 0xf0abfc,
    hemiGround: 0x082f49,
    key: 0xf5d0fe,
    rimA: 0xec4899,
    rimB: 0x22d3ee,
    ring: 0x22d3ee,
    base: 0x1e0e33,
    collar: 0xd946ef,
    frame: 0x164e63,
    accent: 0xf43f5e,
    accentEmissive: 0xec4899,
    core: 0x22d3ee,
    coreEmissive: 0x06b6d4,
    tintA: [0.95, 0.25, 0.72],
    tintB: [0.14, 0.86, 0.98],
  },
};

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ThreeStageGameEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();

  private frameId = 0;
  private disposed = false;

  // Lighting & environment
  private disposables: Array<{ dispose: () => void }> = [];
  private envTexture: THREE.Texture;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLightA: THREE.DirectionalLight;
  private rimLightB: THREE.DirectionalLight;
  private stageRingMat: THREE.MeshBasicMaterial;

  // Stage mode state
  private pedestalRig: ReturnType<typeof createSculpturePedestalGroup>;
  private voxelMesh: THREE.InstancedMesh;
  private voxelLum = new Float32Array(VOXEL_COUNT);
  private palette: StagePalette = 'prism';
  private imageAspect = 1;
  private explodeTarget = 0;
  private explodeCurrent = 0;
  private sphereMorphTarget = 0;
  private sphereMorphCurrent = 0;
  private resettingCamera = false;
  private defaultCamPos = new THREE.Vector3(2.1, 3.15, 5.5);
  private defaultTarget = new THREE.Vector3(0, 2.75, 0);

  private resizeObserver: ResizeObserver;

  constructor(options: ThreeEngineOptions) {
    this.container = options.container;
    this.isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    const spec = PALETTES[this.palette];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(spec.bg);
    this.scene.fog = new THREE.FogExp2(spec.bg, 0.022);

    // Mandatory studio environment reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 18;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.target.copy(this.defaultTarget);
    this.controls.addEventListener('start', () => {
      this.resettingCamera = false;
    });

    // Colorful Studio Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(spec.hemiSky, spec.hemiGround, 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(spec.key, 2.25);
    this.keyLight.position.set(6, 12, 14);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 42;
    const d = 12;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLightA = new THREE.DirectionalLight(spec.rimA, 1.35);
    this.rimLightA.position.set(-10, 7, -8);
    this.scene.add(this.rimLightA);

    this.rimLightB = new THREE.DirectionalLight(spec.rimB, 1.25);
    this.rimLightB.position.set(10, 5, -9);
    this.scene.add(this.rimLightB);

    // Procedural Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorTex = createArenaFloorTexture(maxAniso);
    const dialTex = createDialMarkingTexture(maxAniso);
    const brushedTex = createBrushedRoughnessTexture();
    const shadowTex = createContactShadowTexture();
    this.disposables.push(floorTex, dialTex, brushedTex, shadowTex);

    // Simple, clean gallery floor & luminous aura ring
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.72,
        metalness: 0.14,
      })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    this.stageRingMat = new THREE.MeshBasicMaterial({
      color: spec.ring,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 4.78, 72),
      this.stageRingMat
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.02;
    this.scene.add(stageRing);

    // Stage Sculpture Pedestal + 3D Portrait Voxel Matrix
    this.pedestalRig = createSculpturePedestalGroup(
      dialTex,
      brushedTex,
      shadowTex,
      this.isSoftwareGl
    );
    this.scene.add(this.pedestalRig.group);

    const voxelGeo = new THREE.BoxGeometry(0.0435, 0.0435, 0.1);
    const voxelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    this.voxelMesh = new THREE.InstancedMesh(voxelGeo, voxelMat, VOXEL_COUNT);
    this.voxelMesh.castShadow = false;
    this.voxelMesh.receiveShadow = false;
    this.voxelMesh.frustumCulled = false;
    this.pedestalRig.matrixFrame.add(this.voxelMesh);

    // Seed initial portrait voxels
    this.seedFallbackVoxels();
    this.updatePortraitSource(options.portraitSrc);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock.start();
    this.tick();
  }

  private seedFallbackVoxels() {
    for (let y = 0; y < VOXEL_GRID; y++) {
      for (let x = 0; x < VOXEL_GRID; x++) {
        const dx = (x - VOXEL_GRID * 0.5) / (VOXEL_GRID * 0.5);
        const dy = (y - VOXEL_GRID * 0.5) / (VOXEL_GRID * 0.5);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const lum = Math.max(0.08, 1 - dist * 0.85);
        const idx = y * VOXEL_GRID + x;
        this.voxelLum[idx] = lum;
        _color.setRGB(
          0.35 + (x / VOXEL_GRID) * 0.6,
          0.35 + lum * 0.55,
          0.5 + (y / VOXEL_GRID) * 0.45,
          THREE.SRGBColorSpace
        );
        this.voxelMesh.setColorAt(idx, _color);
      }
    }
    if (this.voxelMesh.instanceColor) {
      this.voxelMesh.instanceColor.needsUpdate = true;
    }
  }

  updatePortraitSource(src: string) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      this.imageAspect = THREE.MathUtils.clamp(
        img.width / Math.max(1, img.height),
        0.58,
        1.68
      );

      // Two-step high-quality downsampling preserves fine facial & edge clarity
      let sourceDrawable: CanvasImageSource = img;
      if (img.width > VOXEL_GRID * 2 || img.height > VOXEL_GRID * 2) {
        const midCanvas = document.createElement('canvas');
        midCanvas.width = VOXEL_GRID * 2;
        midCanvas.height = VOXEL_GRID * 2;
        const midCtx = midCanvas.getContext('2d');
        if (midCtx) {
          midCtx.imageSmoothingEnabled = true;
          midCtx.imageSmoothingQuality = 'high';
          midCtx.drawImage(img, 0, 0, midCanvas.width, midCanvas.height);
          sourceDrawable = midCanvas;
        }
      }

      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = VOXEL_GRID;
      sampleCanvas.height = VOXEL_GRID;
      const ctx = sampleCanvas.getContext('2d');
      if (!ctx) return;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceDrawable, 0, 0, VOXEL_GRID, VOXEL_GRID);
      const pixels = ctx.getImageData(0, 0, VOXEL_GRID, VOXEL_GRID).data;

      for (let row = 0; row < VOXEL_GRID; row++) {
        for (let col = 0; col < VOXEL_GRID; col++) {
          const pIdx = (row * VOXEL_GRID + col) * 4;
          const r = pixels[pIdx] / 255;
          const g = pixels[pIdx + 1] / 255;
          const b = pixels[pIdx + 2] / 255;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const boostedLum = Math.min(1, Math.max(0.04, (lum - 0.03) * 1.12));

          // Crisp contrast + clean vivid saturation without washing out image details
          const contrast = 1.1;
          const cr = Math.min(1, Math.max(0, (r - 0.5) * contrast + 0.5));
          const cg = Math.min(1, Math.max(0, (g - 0.5) * contrast + 0.5));
          const cb = Math.min(1, Math.max(0, (b - 0.5) * contrast + 0.5));

          const avg = (cr + cg + cb) / 3;
          const sat = 1.28;
          const vr = Math.min(1, Math.max(0.02, avg + (cr - avg) * sat));
          const vg = Math.min(1, Math.max(0.02, avg + (cg - avg) * sat));
          const vb = Math.min(1, Math.max(0.02, avg + (cb - avg) * sat));

          const vIdx = row * VOXEL_GRID + col;
          this.voxelLum[vIdx] = boostedLum;
          _color.setRGB(vr, vg, vb, THREE.SRGBColorSpace);
          this.voxelMesh.setColorAt(vIdx, _color);
        }
      }
      if (this.voxelMesh.instanceColor) {
        this.voxelMesh.instanceColor.needsUpdate = true;
      }
    };
    img.src = src;
  }

  setExplodeAmount(amount: number) {
    this.explodeTarget = THREE.MathUtils.clamp(amount, 0, 1);
  }

  setStageShapeMode(mode: StageShapeMode) {
    this.sphereMorphTarget = mode === 'spherical' ? 1 : 0;
  }

  setStagePalette(palette: StagePalette) {
    this.palette = palette;
    const spec = PALETTES[palette];
    (this.scene.background as THREE.Color).setHex(spec.bg);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(spec.bg);
    }
    this.hemiLight.color.setHex(spec.hemiSky);
    this.hemiLight.groundColor.setHex(spec.hemiGround);
    this.keyLight.color.setHex(spec.key);
    this.rimLightA.color.setHex(spec.rimA);
    this.rimLightB.color.setHex(spec.rimB);
    this.stageRingMat.color.setHex(spec.ring);

    this.pedestalRig.baseMaterial.color.setHex(spec.base);
    this.pedestalRig.collarMaterial.color.setHex(spec.collar);
    this.pedestalRig.frameMaterial.color.setHex(spec.frame);
    this.pedestalRig.accentMaterial.color.setHex(spec.accent);
    this.pedestalRig.accentMaterial.emissive.setHex(spec.accentEmissive);
    this.pedestalRig.coreMaterial.color.setHex(spec.core);
    this.pedestalRig.coreMaterial.emissive.setHex(spec.coreEmissive);
  }

  resetCamera() {
    this.resettingCamera = true;
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.clock.elapsedTime;

    this.updateStage(dt, elapsed);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateStage(dt: number, elapsed: number) {
    this.explodeCurrent = THREE.MathUtils.damp(
      this.explodeCurrent,
      this.explodeTarget,
      7,
      dt
    );
    this.sphereMorphCurrent = THREE.MathUtils.damp(
      this.sphereMorphCurrent,
      this.sphereMorphTarget,
      6.5,
      dt
    );
    const m = this.sphereMorphCurrent;

    const aspectX = this.imageAspect >= 1 ? 1 : this.imageAspect;
    const aspectY = this.imageAspect >= 1 ? 1 / this.imageAspect : 1;

    // Smoothly collapse flat backing frame & bezel when morphed into spherical globe
    const frameScale = Math.max(0, 1 - m * 1.45);
    this.pedestalRig.backingGroup.visible = frameScale > 0.01;
    if (this.pedestalRig.backingGroup.visible) {
      this.pedestalRig.backingGroup.scale.set(
        frameScale * aspectX,
        frameScale * aspectY,
        frameScale
      );
    }

    // Pedestal gentle motion & exploded separation
    this.pedestalRig.azimuthRing.rotation.z = elapsed * 0.4;
    this.pedestalRig.coreMesh.rotation.y = elapsed * 0.85;
    this.pedestalRig.coreMesh.position.y = 0.96 + this.explodeCurrent * 0.45;
    this.pedestalRig.matrixFrame.position.y = 2.95 + this.explodeCurrent * 0.85;
    const planarRotY = Math.sin(elapsed * 0.45) * 0.05;
    const sphereRotY = elapsed * 0.35;
    this.pedestalRig.matrixFrame.rotation.y = THREE.MathUtils.lerp(
      planarRotY,
      sphereRotY,
      m
    );

    // Update 80x80 voxel instances cleanly using pre-allocated scratchpads
    const span = 3.5;
    const stepX = (span * aspectX) / VOXEL_GRID;
    const stepY = (span * aspectY) / VOXEL_GRID;
    const half = (VOXEL_GRID - 1) * 0.5;
    const flatScaleX = 0.97 * aspectX;
    const flatScaleY = 0.97 * aspectY;
    const waveAmp = 0.01 + this.explodeCurrent * 0.06;

    for (let row = 0; row < VOXEL_GRID; row++) {
      const lat = ((half - row) / half) * (Math.PI * 0.44);
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);

      for (let col = 0; col < VOXEL_GRID; col++) {
        const idx = row * VOXEL_GRID + col;
        const lum = this.voxelLum[idx];
        const wave = Math.sin(elapsed * 2.2 + col * 0.14 + row * 0.12) * waveAmp;
        const depth = 0.2 + lum * (0.55 + this.explodeCurrent * 3.2) + wave;
        const zPop = this.explodeCurrent * lum * 0.95;

        _posFlat.set((col - half) * stepX, (half - row) * stepY, depth * 0.045 + zPop);

        if (m > 0.001) {
          const lon = ((col - half) / half) * (Math.PI * 0.9);
          _normSphere.set(cosLat * Math.sin(lon), sinLat, cosLat * Math.cos(lon)).normalize();
          const sphereRadius =
            1.44 + lum * (0.2 + this.explodeCurrent * 0.65) + wave * 0.35 + zPop * 0.35;
          _posSphere.copy(_normSphere).multiplyScalar(sphereRadius);
          _quatSphere.setFromUnitVectors(_upZ, _normSphere);

          _dummy.position.copy(_posFlat).lerp(_posSphere, m);
          _dummy.quaternion.copy(_quatFlat).slerp(_quatSphere, m);

          const sphereW = 0.96 * Math.max(0.28, cosLat);
          const sphereD = Math.max(0.2, depth * 0.75);
          _dummy.scale.set(
            THREE.MathUtils.lerp(flatScaleX, sphereW, m),
            THREE.MathUtils.lerp(flatScaleY, 0.96, m),
            THREE.MathUtils.lerp(Math.max(0.18, depth), sphereD, m)
          );
        } else {
          _dummy.position.copy(_posFlat);
          _dummy.quaternion.identity();
          _dummy.scale.set(flatScaleX, flatScaleY, Math.max(0.18, depth));
        }

        _dummy.updateMatrix();
        this.voxelMesh.setMatrixAt(idx, _dummy.matrix);
      }
    }
    this.voxelMesh.instanceMatrix.needsUpdate = true;

    if (this.resettingCamera) {
      const alpha = 1 - Math.exp(-6 * dt);
      this.camera.position.lerp(this.defaultCamPos, alpha);
      this.controls.target.lerp(this.defaultTarget, alpha);
      if (this.camera.position.distanceTo(this.defaultCamPos) < 0.03) {
        this.resettingCamera = false;
      }
    }
    this.controls.update();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.envTexture.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
