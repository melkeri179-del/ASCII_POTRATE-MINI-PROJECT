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
  createHazardSentinelGroup,
  createPlayerDroneGroup,
  createSculpturePedestalGroup,
  createSignalNodeGroup,
  type PedestalFinish,
  type SentinelRig,
  type SignalNodeRig,
} from './proceduralModels';
import { synthAudio } from './synthAudio';

export type ThreeSubMode = 'stage' | 'game';
export type CameraPresetId = 'front' | 'orbit' | 'overhead' | 'macro';
export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface GameHudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  wave: number;
  totalWaves: number;
  coresCollected: number;
  coresTarget: number;
  shields: number;
  maxShields: number;
  combo: number;
  dashReadyRatio: number;
}

export interface ThreeEngineOptions {
  container: HTMLElement;
  initialSubMode: ThreeSubMode;
  portraitSrc: string;
  onHudUpdate: (hud: GameHudSnapshot) => void;
}

const VOXEL_GRID = 20;
const VOXEL_COUNT = VOXEL_GRID * VOXEL_GRID;
const ARENA_RADIUS = 13.5;
const PARTICLE_POOL_SIZE = 120;
const BEST_SCORE_KEY = 'living_ascii_signal_breach_best';

// Module-scope pre-allocated math scratchpads (zero GC in loop)
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface SentinelState {
  rig: SentinelRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  phase: 'patrol' | 'windup' | 'lunge' | 'recover';
  timer: number;
  lungeDir: THREE.Vector3;
  orbitAngle: number;
  orbitSpeed: number;
}

interface ParticleState {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
  scale: number;
}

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
  private onHudUpdate: (hud: GameHudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();

  private frameId = 0;
  private disposed = false;
  private subMode: ThreeSubMode;

  // Textures & environment
  private disposables: Array<{ dispose: () => void }> = [];
  private envTexture: THREE.Texture;

  // Stage mode state
  private pedestalRig: ReturnType<typeof createSculpturePedestalGroup>;
  private voxelMesh: THREE.InstancedMesh;
  private voxelLum = new Float32Array(VOXEL_COUNT);
  private voxelColors: Array<[number, number, number]> = Array.from(
    { length: VOXEL_COUNT },
    () => [0.22, 0.74, 0.97]
  );
  private explodeTarget = 0;
  private explodeCurrent = 0;
  private activePreset: CameraPresetId | null = 'orbit';
  private presetPos = new THREE.Vector3(4.6, 3.8, 7.2);
  private presetTarget = new THREE.Vector3(0, 2.55, 0);

  // Game mode state
  private gameGroup = new THREE.Group();
  private playerRig: ReturnType<typeof createPlayerDroneGroup>;
  private playerPos = new THREE.Vector3(0, 0, 5.5);
  private playerVel = new THREE.Vector3();
  private playerFacing = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashBuffered = false;
  private invulnTimer = 0;
  private hitFlashTimer = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;

  private signalRig: SignalNodeRig;
  private signalPos = new THREE.Vector3(0, 0, -5);
  private sentinels: SentinelState[] = [];
  private shadowTex: THREE.CanvasTexture;

  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleState[] = [];

  private keys: Record<string, boolean> = {};
  private pointerTarget: THREE.Vector3 | null = null;
  private pointerActive = false;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private arenaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private hud: GameHudSnapshot;
  private comboTimer = 0;
  private waveGoal = 6;
  private waveCollected = 0;
  private lastHudPush = 0;
  private resizeObserver: ResizeObserver;

  constructor(options: ThreeEngineOptions) {
    this.container = options.container;
    this.subMode = options.initialSubMode;
    this.onHudUpdate = options.onHudUpdate;

    let savedBest = 0;
    try {
      savedBest = Number(localStorage.getItem(BEST_SCORE_KEY) || '0') || 0;
    } catch {
      savedBest = 0;
    }

    this.hud = {
      phase: 'title',
      score: 0,
      bestScore: savedBest,
      wave: 1,
      totalWaves: 3,
      coresCollected: 0,
      coresTarget: 20,
      shields: 3,
      maxShields: 3,
      combo: 1,
      dashReadyRatio: 1,
    };

    this.isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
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

    this.scene = new THREE.Scene();
    const bgHex = 0x060911;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.024);

    // Mandatory studio environment reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 140);
    this.camera.position.copy(this.presetPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.target.copy(this.presetTarget);
    this.controls.addEventListener('start', () => {
      this.activePreset = null;
    });

    // Warm/Cool 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0x60a5fa, 0x0f172a, 0.72);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe6c7, 2.1);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 16;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-12, 8, -14);
    this.scene.add(rimLight);

    // Procedural Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorTex = createArenaFloorTexture(maxAniso);
    const dialTex = createDialMarkingTexture(maxAniso);
    const brushedTex = createBrushedRoughnessTexture();
    this.shadowTex = createContactShadowTexture();
    this.disposables.push(floorTex, dialTex, brushedTex, this.shadowTex);

    // Extended infinite-feel horizon ground deck + outer monolith perimeter
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.82,
        metalness: 0.16,
      })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS - 0.14, ARENA_RADIUS + 0.14, 72),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.02;
    this.scene.add(arenaRing);

    // Horizon monolith pillars via InstancedMesh
    const pillarCount = 36;
    const pillarGeo = new THREE.BoxGeometry(0.9, 1, 0.9);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.65,
      metalness: 0.45,
    });
    const pillarInst = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarCount);
    pillarInst.castShadow = !this.isSoftwareGl;
    pillarInst.receiveShadow = true;
    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2;
      const dist = ARENA_RADIUS + 4.5 + ((i * 7) % 5) * 2.2;
      const h = 3.2 + ((i * 13) % 7) * 1.1;
      const s = 0.85 + ((i * 3) % 4) * 0.12;
      _dummy.position.set(Math.cos(ang) * dist, h * 0.5, Math.sin(ang) * dist);
      _dummy.rotation.set(0, -ang, 0);
      _dummy.scale.set(s, h, s);
      _dummy.updateMatrix();
      pillarInst.setMatrixAt(i, _dummy.matrix);
    }
    pillarInst.instanceMatrix.needsUpdate = true;
    pillarInst.computeBoundingSphere();
    this.scene.add(pillarInst);

    // Stage Sculpture Pedestal + 3D Portrait Voxel Matrix
    this.pedestalRig = createSculpturePedestalGroup(
      dialTex,
      brushedTex,
      this.shadowTex,
      this.isSoftwareGl
    );
    this.scene.add(this.pedestalRig.group);

    const voxelGeo = new THREE.BoxGeometry(0.155, 0.155, 0.18);
    const voxelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.65,
    });
    this.voxelMesh = new THREE.InstancedMesh(voxelGeo, voxelMat, VOXEL_COUNT);
    this.voxelMesh.castShadow = !this.isSoftwareGl;
    this.voxelMesh.frustumCulled = false;
    this.pedestalRig.matrixFrame.add(this.voxelMesh);

    // Game Actors Group
    this.scene.add(this.gameGroup);
    this.playerRig = createPlayerDroneGroup(this.shadowTex, this.isSoftwareGl);
    this.gameGroup.add(this.playerRig.group);

    this.signalRig = createSignalNodeGroup(this.shadowTex);
    this.gameGroup.add(this.signalRig.group);

    // Particle burst InstancedMesh pool
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    this.gameGroup.add(this.particleMesh);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -20, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        color: new THREE.Color(0x38bdf8),
        scale: 1,
      });
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0x38bdf8));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Seed initial portrait voxels + apply active mode visibility
    this.seedFallbackVoxels();
    this.updatePortraitSource(options.portraitSrc);
    this.applySubModeVisibility();

    // Events
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.pushHud(true);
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
        this.voxelColors[idx] = [0.18 + lum * 0.65, 0.65 + lum * 0.3, 0.96];
      }
    }
  }

  updatePortraitSource(src: string) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = VOXEL_GRID;
      sampleCanvas.height = VOXEL_GRID;
      const ctx = sampleCanvas.getContext('2d');
      if (!ctx) return;

      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) * 0.5;
      const sy = (img.height - minDim) * 0.35;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, VOXEL_GRID, VOXEL_GRID);
      const pixels = ctx.getImageData(0, 0, VOXEL_GRID, VOXEL_GRID).data;

      for (let row = 0; row < VOXEL_GRID; row++) {
        for (let col = 0; col < VOXEL_GRID; col++) {
          const pIdx = (row * VOXEL_GRID + col) * 4;
          const r = pixels[pIdx] / 255;
          const g = pixels[pIdx + 1] / 255;
          const b = pixels[pIdx + 2] / 255;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const boostedLum = Math.min(1, Math.max(0.05, (lum - 0.1) * 1.25));
          const vIdx = row * VOXEL_GRID + col;
          this.voxelLum[vIdx] = boostedLum;
          this.voxelColors[vIdx] = [
            0.14 + r * 0.55 + boostedLum * 0.28,
            0.22 + g * 0.55 + boostedLum * 0.22,
            0.35 + b * 0.45 + boostedLum * 0.25,
          ];
        }
      }
    };
    img.src = src;
  }

  setSubMode(mode: ThreeSubMode) {
    if (this.subMode === mode) return;
    this.subMode = mode;
    this.applySubModeVisibility();
  }

  private applySubModeVisibility() {
    if (this.subMode === 'stage') {
      this.pedestalRig.group.visible = true;
      this.gameGroup.visible = false;
      this.controls.enabled = true;
      this.setCameraPreset('orbit');
    } else {
      this.pedestalRig.group.visible = false;
      this.gameGroup.visible = true;
      this.controls.enabled = false;
      this.resetGameToTitle();
    }
  }

  setExplodeAmount(amount: number) {
    this.explodeTarget = THREE.MathUtils.clamp(amount, 0, 1);
  }

  setPedestalFinish(finish: PedestalFinish) {
    if (finish === 'obsidian') {
      this.pedestalRig.frameMaterial.color.setHex(0x1a2232);
      this.pedestalRig.collarMaterial.color.setHex(0x3b485e);
      this.pedestalRig.accentMaterial.color.setHex(0x38bdf8);
      this.pedestalRig.accentMaterial.emissive.setHex(0x0ea5e9);
    } else if (finish === 'titanium') {
      this.pedestalRig.frameMaterial.color.setHex(0x94a3b8);
      this.pedestalRig.collarMaterial.color.setHex(0xcbd5e1);
      this.pedestalRig.accentMaterial.color.setHex(0x67e8f9);
      this.pedestalRig.accentMaterial.emissive.setHex(0x06b6d4);
    } else {
      this.pedestalRig.frameMaterial.color.setHex(0x3f2e1d);
      this.pedestalRig.collarMaterial.color.setHex(0xb45309);
      this.pedestalRig.accentMaterial.color.setHex(0xfbbf24);
      this.pedestalRig.accentMaterial.emissive.setHex(0xd97706);
    }
  }

  setCameraPreset(preset: CameraPresetId) {
    this.activePreset = preset;
    if (preset === 'front') {
      this.presetPos.set(0, 3.05, 7.6);
      this.presetTarget.set(0, 2.85, 0);
    } else if (preset === 'orbit') {
      this.presetPos.set(4.8, 3.8, 7.1);
      this.presetTarget.set(0, 2.5, 0);
    } else if (preset === 'overhead') {
      this.presetPos.set(0, 9.6, 3.8);
      this.presetTarget.set(0, 1.4, 0);
    } else {
      this.presetPos.set(2.1, 3.35, 3.45);
      this.presetTarget.set(0, 3.05, 0.25);
    }
  }

  startGame() {
    this.subMode = 'game';
    this.pedestalRig.group.visible = false;
    this.gameGroup.visible = true;
    this.controls.enabled = false;

    this.hud.phase = 'playing';
    this.hud.score = 0;
    this.hud.wave = 1;
    this.hud.coresCollected = 0;
    this.hud.shields = 3;
    this.hud.combo = 1;
    this.comboTimer = 0;
    this.waveCollected = 0;
    this.waveGoal = 6;

    this.playerPos.set(0, 0, 5.5);
    this.playerVel.set(0, 0, 0);
    this.playerFacing = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 1.0;
    this.hitFlashTimer = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;

    this.spawnWaveSentinels(1);
    this.relocateSignalCore();
    this.pushHud(true);
  }

  togglePause() {
    if (this.hud.phase === 'playing') {
      this.hud.phase = 'paused';
      this.pushHud(true);
    } else if (this.hud.phase === 'paused') {
      this.hud.phase = 'playing';
      this.clock.getDelta();
      this.pushHud(true);
    }
  }

  private resetGameToTitle() {
    this.hud.phase = 'title';
    this.hud.score = 0;
    this.hud.wave = 1;
    this.hud.coresCollected = 0;
    this.hud.shields = 3;
    this.hud.combo = 1;
    this.playerPos.set(0, 0, 4.5);
    this.playerVel.set(0, 0, 0);
    this.spawnWaveSentinels(1);
    this.signalPos.set(0, 0, -4.5);
    this.signalRig.group.position.copy(this.signalPos);
    this.pushHud(true);
  }

  private clearSentinels() {
    for (const s of this.sentinels) {
      this.gameGroup.remove(s.rig.group);
    }
    this.sentinels = [];
  }

  private spawnWaveSentinels(wave: number) {
    this.clearSentinels();
    const count = wave === 1 ? 2 : wave === 2 ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const rig = createHazardSentinelGroup(this.shadowTex);
      const ang = (i / count) * Math.PI * 2;
      const dist = 6.5 + (i % 2) * 3.0;
      const pos = new THREE.Vector3(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      rig.group.position.copy(pos);
      this.gameGroup.add(rig.group);
      this.sentinels.push({
        rig,
        pos,
        vel: new THREE.Vector3(),
        phase: 'patrol',
        timer: 1.5 + i * 0.55,
        lungeDir: new THREE.Vector3(0, 0, 1),
        orbitAngle: ang,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.55 + wave * 0.14),
      });
    }
  }

  private relocateSignalCore() {
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.6 + Math.random() * (ARENA_RADIUS - 4.2);
      const nx = Math.cos(ang) * rad;
      const nz = Math.sin(ang) * rad;
      const dist = Math.hypot(nx - this.playerPos.x, nz - this.playerPos.z);
      if (dist > 4.2) {
        this.signalPos.set(nx, 0, nz);
        this.signalRig.group.position.copy(this.signalPos);
        return;
      }
    }
    this.signalPos.set(-this.playerPos.x * 0.6, 0, -this.playerPos.z * 0.6);
    this.signalRig.group.position.copy(this.signalPos);
  }

  private spawnBurst(origin: THREE.Vector3, hexColor: number, count: number) {
    let spawned = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.pos.copy(origin);
      p.pos.y = 0.65;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.5;
      p.vel.set(Math.cos(a) * spd, 2.2 + Math.random() * 4.5, Math.sin(a) * spd);
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.color.setHex(hexColor);
      p.scale = 0.7 + Math.random() * 0.8;
      spawned++;
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (this.subMode !== 'game') return;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (this.hud.phase === 'playing') {
        e.preventDefault();
        this.dashBuffered = true;
      }
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.hud.phase === 'playing' || this.hud.phase === 'paused') {
        this.togglePause();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private updatePointerPlane(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (!this.pointerTarget) this.pointerTarget = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.arenaPlane, this.pointerTarget);
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (this.subMode !== 'game' || this.hud.phase !== 'playing') return;
    this.pointerActive = true;
    this.updatePointerPlane(e);
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.pointerActive || this.subMode !== 'game') return;
    this.updatePointerPlane(e);
  };

  private handlePointerUp = () => {
    this.pointerActive = false;
  };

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

    if (this.subMode === 'stage') {
      this.updateStage(dt, elapsed);
    } else {
      this.updateGame(dt, elapsed);
    }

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

    // Pedestal smooth motion & exploded separation
    this.pedestalRig.azimuthRing.rotation.z = elapsed * 0.35;
    this.pedestalRig.coreMesh.rotation.y = elapsed * 0.9;
    this.pedestalRig.coreMesh.position.y = 1.05 + this.explodeCurrent * 0.55;
    this.pedestalRig.matrixFrame.position.y = 3.05 + this.explodeCurrent * 0.9;
    this.pedestalRig.matrixFrame.rotation.y = Math.sin(elapsed * 0.45) * 0.1;

    for (let i = 0; i < this.pedestalRig.pylons.length; i++) {
      const pylon = this.pedestalRig.pylons[i];
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const rad = 2.25 + this.explodeCurrent * 0.72;
      pylon.position.set(
        Math.cos(angle) * rad,
        0.96 + this.explodeCurrent * 0.25,
        Math.sin(angle) * rad
      );
    }

    // Update 400 voxel instances cleanly using pre-allocated _dummy and _color
    const span = 3.45;
    const step = span / VOXEL_GRID;
    const half = (VOXEL_GRID - 1) * 0.5;
    for (let row = 0; row < VOXEL_GRID; row++) {
      for (let col = 0; col < VOXEL_GRID; col++) {
        const idx = row * VOXEL_GRID + col;
        const lum = this.voxelLum[idx];
        const wave = Math.sin(elapsed * 2.2 + col * 0.35 + row * 0.25) * 0.08;
        const depth = 0.25 + lum * (1.8 + this.explodeCurrent * 2.4) + wave;
        const zPop = this.explodeCurrent * lum * 0.9;

        _dummy.position.set(
          (col - half) * step,
          (half - row) * step,
          depth * 0.09 + zPop
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.92, 0.92, Math.max(0.15, depth));
        _dummy.updateMatrix();
        this.voxelMesh.setMatrixAt(idx, _dummy.matrix);

        const [cr, cg, cb] = this.voxelColors[idx];
        _color.setRGB(cr, cg, cb);
        this.voxelMesh.setColorAt(idx, _color);
      }
    }
    this.voxelMesh.instanceMatrix.needsUpdate = true;
    if (this.voxelMesh.instanceColor) {
      this.voxelMesh.instanceColor.needsUpdate = true;
    }

    // Damped camera preset transition (cancelled on OrbitControls 'start')
    if (this.activePreset) {
      const alpha = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(this.presetPos, alpha);
      this.controls.target.lerp(this.presetTarget, alpha);
      if (this.camera.position.distanceTo(this.presetPos) < 0.03) {
        this.activePreset = null;
      }
    }
    this.controls.update();
  }

  private updateGame(dt: number, elapsed: number) {
    // Particles always update cleanly even during hitstop
    this.updateParticles(dt);

    // Signal core bobbing & spin
    this.signalRig.crystal.rotation.y = elapsed * 2.4;
    this.signalRig.crystal.position.y = 0.68 + Math.sin(elapsed * 3.4) * 0.14;
    this.signalRig.ring.rotation.x = Math.PI * 0.35 + Math.sin(elapsed * 2) * 0.25;
    this.signalRig.ring.rotation.y = elapsed * 1.6;

    if (this.hud.phase === 'title') {
      // Atmospheric idle flyover preview
      this.playerPos.set(Math.cos(elapsed * 0.45) * 3.8, 0, Math.sin(elapsed * 0.45) * 3.8);
      this.playerRig.group.position.copy(this.playerPos);
      this.playerRig.chassis.rotation.y = -elapsed * 0.45;
      this.playerRig.chassis.position.y = 0.62 + Math.sin(elapsed * 2.5) * 0.08;

      _vec3.set(0, 14, 17);
      this.camera.position.lerp(_vec3, 1 - Math.exp(-4 * dt));
      _vec3B.set(0, 0.5, 0);
      this.camera.lookAt(_vec3B);
      return;
    }

    if (this.hud.phase !== 'playing') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Timers
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.playerRig.bodyMaterial.emissive.setHex(
        this.hitFlashTimer > 0 ? 0xf43f5e : 0x000000
      );
      this.playerRig.bodyMaterial.emissiveIntensity = this.hitFlashTimer > 0 ? 1.5 : 0;
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0 && this.hud.combo > 1) {
        this.hud.combo = 1;
      }
    }

    // Input direction
    _vec3.set(0, 0, 0);
    if (this.keys['KeyW'] || this.keys['ArrowUp']) _vec3.z -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) _vec3.z += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) _vec3.x -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) _vec3.x += 1;

    if (_vec3.lengthSq() === 0 && this.pointerActive && this.pointerTarget) {
      _vec3.subVectors(this.pointerTarget, this.playerPos);
      _vec3.y = 0;
      if (_vec3.lengthSq() < 0.16) _vec3.set(0, 0, 0);
    }

    const hasMove = _vec3.lengthSq() > 0.001;
    if (hasMove) _vec3.normalize();

    // Buffered Dash
    if (this.dashBuffered && this.dashCooldown <= 0) {
      this.dashBuffered = false;
      this.dashTimer = 0.22;
      this.dashCooldown = 1.15;
      this.invulnTimer = Math.max(this.invulnTimer, 0.28);
      if (hasMove) {
        this.playerVel.copy(_vec3).multiplyScalar(22);
      } else {
        this.playerVel.set(Math.sin(this.playerFacing) * -22, 0, Math.cos(this.playerFacing) * -22);
      }
      this.spawnBurst(this.playerPos, 0x38bdf8, 12);
      synthAudio.playDash();
    } else {
      this.dashBuffered = false;
    }

    const moveSpeed = this.dashTimer > 0 ? 18.5 : 9.4;
    _vec3B.copy(_vec3).multiplyScalar(moveSpeed);
    const accel = this.dashTimer > 0 ? 4 : 11;
    this.playerVel.lerp(_vec3B, 1 - Math.exp(-accel * dt));

    this.playerPos.addScaledVector(this.playerVel, dt);
    const distFromCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (distFromCenter > ARENA_RADIUS - 0.8) {
      const scale = (ARENA_RADIUS - 0.8) / distFromCenter;
      this.playerPos.x *= scale;
      this.playerPos.z *= scale;
    }

    // Orient chassis smoothly
    if (this.playerVel.lengthSq() > 0.35) {
      const targetAngle = Math.atan2(-this.playerVel.x, -this.playerVel.z);
      let diff = targetAngle - this.playerFacing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacing += diff * (1 - Math.exp(-14 * dt));
    }

    this.playerRig.group.position.copy(this.playerPos);
    this.playerRig.chassis.rotation.y = this.playerFacing;
    this.playerRig.chassis.rotation.z = THREE.MathUtils.clamp(
      -this.playerVel.x * 0.032,
      -0.38,
      0.38
    );
    this.playerRig.chassis.position.y = 0.62 + Math.sin(elapsed * 4.5) * 0.06;
    this.playerRig.shieldShell.visible = this.invulnTimer > 0;
    if (this.invulnTimer > 0) {
      this.playerRig.shieldShell.rotation.y = elapsed * 3.5;
    }

    // Signal Core Pickup Check
    const signalDist = Math.hypot(
      this.playerPos.x - this.signalPos.x,
      this.playerPos.z - this.signalPos.z
    );
    if (signalDist < 1.25) {
      this.spawnBurst(this.signalPos, 0xfbbf24, 18);
      synthAudio.playPickup(this.hud.combo);

      this.hud.coresCollected += 1;
      this.waveCollected += 1;
      this.hud.score += 100 * this.hud.combo;
      this.hud.combo = Math.min(8, this.hud.combo + 1);
      this.comboTimer = 3.8;
      if (this.hud.score > this.hud.bestScore) {
        this.hud.bestScore = this.hud.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(this.hud.bestScore));
        } catch {
          // ignore storage restrictions
        }
      }

      if (this.hud.coresCollected >= this.hud.coresTarget) {
        this.hud.phase = 'victory';
        synthAudio.playWaveClear();
        this.pushHud(true);
        return;
      }

      if (this.waveCollected >= this.waveGoal && this.hud.wave < this.hud.totalWaves) {
        this.hud.wave += 1;
        this.waveCollected = 0;
        this.waveGoal = 7;
        this.hud.shields = Math.min(this.hud.maxShields, this.hud.shields + 1);
        synthAudio.playWaveClear();
        this.spawnWaveSentinels(this.hud.wave);
      }

      this.relocateSignalCore();
      this.pushHud(true);
    }

    // Update Sentinels (patrol -> windup telegraph -> lunge -> recover)
    for (const s of this.sentinels) {
      s.rig.outerRing.rotation.y += dt * (s.phase === 'windup' ? 9 : 2.8);
      s.rig.outerRing.rotation.x += dt * 1.4;
      s.rig.innerRing.rotation.z -= dt * 3.2;

      s.timer -= dt;
      if (s.phase === 'patrol') {
        s.orbitAngle += s.orbitSpeed * dt;
        const targetRad = 5.5 + Math.sin(elapsed * 0.8 + s.orbitAngle) * 3.8;
        _vec3.set(
          Math.cos(s.orbitAngle) * targetRad,
          0,
          Math.sin(s.orbitAngle) * targetRad
        );
        _vec3B.subVectors(_vec3, s.pos).multiplyScalar(2.4);
        s.vel.lerp(_vec3B, 1 - Math.exp(-5 * dt));
        s.pos.addScaledVector(s.vel, dt);

        s.rig.coreMaterial.emissive.setHex(0xbe123c);
        s.rig.bladeMaterial.emissiveIntensity = 0.85;
        s.rig.group.scale.setScalar(1);

        if (s.timer <= 0) {
          s.phase = 'windup';
          s.timer = 0.95; // crisp windup telegraph!
          s.lungeDir.subVectors(this.playerPos, s.pos).setY(0).normalize();
        }
      } else if (s.phase === 'windup') {
        s.vel.multiplyScalar(Math.exp(-8 * dt));
        s.pos.addScaledVector(s.vel, dt);
        const pulse = 1 + Math.sin(elapsed * 26) * 0.14;
        s.rig.group.scale.setScalar(pulse);
        s.rig.coreMaterial.emissive.setHex(0xf59e0b);
        s.rig.bladeMaterial.emissiveIntensity = 2.4;

        if (s.timer <= 0) {
          s.phase = 'lunge';
          s.timer = 0.55;
          s.vel.copy(s.lungeDir).multiplyScalar(13.5 + this.hud.wave * 1.6);
          s.rig.group.scale.setScalar(1.08);
        }
      } else if (s.phase === 'lunge') {
        s.pos.addScaledVector(s.vel, dt);
        const r = Math.hypot(s.pos.x, s.pos.z);
        if (r > ARENA_RADIUS - 1.0) {
          s.vel.multiplyScalar(-0.5);
        }
        if (s.timer <= 0) {
          s.phase = 'recover';
          s.timer = 0.85;
          s.rig.group.scale.setScalar(1);
        }
      } else {
        s.vel.multiplyScalar(Math.exp(-6 * dt));
        s.pos.addScaledVector(s.vel, dt);
        s.rig.coreMaterial.emissive.setHex(0xbe123c);
        s.rig.bladeMaterial.emissiveIntensity = 0.85;
        if (s.timer <= 0) {
          s.phase = 'patrol';
          s.timer = Math.max(1.2, 2.8 - this.hud.wave * 0.45) + Math.random() * 1.1;
        }
      }

      s.rig.group.position.copy(s.pos);

      // Player-Sentinel Collision Check
      if (this.invulnTimer <= 0) {
        const hitDist = Math.hypot(this.playerPos.x - s.pos.x, this.playerPos.z - s.pos.z);
        if (hitDist < 1.05) {
          this.hud.shields -= 1;
          this.hud.combo = 1;
          this.comboTimer = 0;
          this.invulnTimer = 1.4;
          this.hitFlashTimer = 0.25;
          this.hitstopTimer = 0.055;
          this.shakeTrauma = 0.55;
          this.spawnBurst(this.playerPos, 0xf43f5e, 24);
          _vec3C.subVectors(this.playerPos, s.pos).setY(0).normalize();
          this.playerVel.copy(_vec3C).multiplyScalar(14);
          synthAudio.playHit();

          if (this.hud.shields <= 0) {
            this.hud.phase = 'gameover';
            synthAudio.playGameOver();
          }
          this.pushHud(true);
        }
      }
    }

    // Damped Chase Camera + Trauma Shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.8);
    const shakeAmp = this.shakeTrauma * this.shakeTrauma * 0.45;
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    _vec3.set(
      this.playerPos.x * 0.58 + shakeX,
      12.8 + shakeY,
      this.playerPos.z * 0.58 + 12.6
    );
    this.camera.position.lerp(_vec3, 1 - Math.exp(-6.5 * dt));
    _vec3B.set(this.playerPos.x * 0.42, 0.5, this.playerPos.z * 0.42);
    this.camera.lookAt(_vec3B);

    this.hud.dashReadyRatio = this.dashCooldown <= 0 ? 1 : 1 - this.dashCooldown / 1.15;
    if (elapsed - this.lastHudPush > 0.08) {
      this.lastHudPush = elapsed;
      this.pushHud(false);
    }
  }

  private updateParticles(dt: number) {
    let anyDirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vel.y -= 11 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(p.scale * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private pushHud(force: boolean) {
    if (force) {
      this.hud.dashReadyRatio = this.dashCooldown <= 0 ? 1 : 1 - this.dashCooldown / 1.15;
    }
    this.onHudUpdate({ ...this.hud });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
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
