import * as THREE from 'three';

export type PedestalFinish = 'obsidian' | 'titanium' | 'amber';

export interface PedestalRig {
  group: THREE.Group;
  azimuthRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  pylons: THREE.Mesh[];
  matrixFrame: THREE.Group;
  frameMaterial: THREE.MeshPhysicalMaterial;
  collarMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
}

export interface PlayerRig {
  group: THREE.Group;
  chassis: THREE.Group;
  thrusterRing: THREE.Mesh;
  shieldShell: THREE.Mesh;
  bodyMaterial: THREE.MeshStandardMaterial;
  emissiveMaterial: THREE.MeshStandardMaterial;
}

export interface SentinelRig {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  coreMaterial: THREE.MeshStandardMaterial;
  bladeMaterial: THREE.MeshStandardMaterial;
}

export interface SignalNodeRig {
  group: THREE.Group;
  ring: THREE.Mesh;
  crystal: THREE.Mesh;
}

const _bevelStarShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.52);
  s.lineTo(0.22, 0.14);
  s.lineTo(0.45, -0.34);
  s.lineTo(0, -0.18);
  s.lineTo(-0.45, -0.34);
  s.lineTo(-0.22, 0.14);
  s.closePath();
  return s;
})();

const _pylonShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.18, 0);
  s.lineTo(0.18, 0);
  s.lineTo(0.11, 0.85);
  s.lineTo(0.03, 1.05);
  s.lineTo(-0.08, 1.05);
  s.lineTo(-0.14, 0.72);
  s.closePath();
  return s;
})();

export function createSculpturePedestalGroup(
  dialTexture: THREE.CanvasTexture,
  brushedRoughness: THREE.DataTexture,
  shadowTexture: THREE.CanvasTexture,
  isSoftwareGl: boolean
): PedestalRig {
  const group = new THREE.Group();

  // Ground contact shadow plane (bottom-center grounded)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 7.2),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  group.add(shadowPlane);

  // 1. Primary stepped octagonal plinth (matte dark slate)
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x101520,
    roughness: 0.78,
    metalness: 0.18,
  });
  const basePlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.65, 2.95, 0.34, 8),
    baseMaterial
  );
  basePlinth.position.y = 0.17;
  basePlinth.receiveShadow = true;
  basePlinth.castShadow = true;
  group.add(basePlinth);

  // 2. Anisotropic brushed metal collar
  const collarMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b485e,
    roughness: 0.24,
    roughnessMap: brushedRoughness,
    metalness: 0.92,
  });
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.4, 0.22, 32),
    collarMaterial
  );
  collar.position.y = 0.45;
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(collar);

  // 3. Technical azimuth calibration dial disc
  const dialDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(2.08, 2.08, 0.05, 48),
    new THREE.MeshStandardMaterial({
      map: dialTexture,
      roughness: 0.48,
      metalness: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  dialDisc.position.y = 0.58;
  dialDisc.receiveShadow = true;
  group.add(dialDisc);

  // 4. Rotating glowing phosphor azimuth ring
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.85,
  });
  const azimuthRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.14, 0.045, 16, 64),
    accentMaterial
  );
  azimuthRing.rotation.x = Math.PI / 2;
  azimuthRing.position.y = 0.62;
  group.add(azimuthRing);

  // 5-8. Four beveled stabilizer pylons around the cradle
  const pylonGeo = new THREE.ExtrudeGeometry(_pylonShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  pylonGeo.center();

  const frameMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x1a2232,
    roughness: 0.22,
    metalness: 0.86,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });

  const pylons: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pylon = new THREE.Mesh(pylonGeo, frameMaterial);
    pylon.position.set(Math.cos(angle) * 2.25, 0.96, Math.sin(angle) * 2.25);
    pylon.rotation.y = -angle + Math.PI / 2;
    pylon.castShadow = true;
    pylon.receiveShadow = true;
    group.add(pylon);
    pylons.push(pylon);
  }

  // 9. Suspended optical energy core
  const coreMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.08,
      metalness: 0.1,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: isSoftwareGl,
      opacity: isSoftwareGl ? 0.65 : 1,
      thickness: 1.2,
      ior: 1.65,
      clearcoat: 1.0,
    })
  );
  coreMesh.position.y = 1.05;
  group.add(coreMesh);

  // 10. Portrait Matrix Backing Frame (holds the 3D Voxel Portrait Relief)
  const matrixFrame = new THREE.Group();
  matrixFrame.position.set(0, 3.05, 0);

  const backingSlab = new THREE.Mesh(
    new THREE.BoxGeometry(3.88, 3.88, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.74,
      metalness: 0.25,
    })
  );
  backingSlab.position.z = -0.14;
  backingSlab.castShadow = true;
  backingSlab.receiveShadow = true;
  matrixFrame.add(backingSlab);

  const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.11, 0.26), frameMaterial);
  bezelTop.position.set(0, 1.98, -0.08);
  const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.11, 0.26), frameMaterial);
  bezelBot.position.set(0, -1.98, -0.08);
  const bezelL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.85, 0.26), frameMaterial);
  bezelL.position.set(-1.98, 0, -0.08);
  const bezelR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.85, 0.26), frameMaterial);
  bezelR.position.set(1.98, 0, -0.08);
  matrixFrame.add(bezelTop, bezelBot, bezelL, bezelR);

  group.add(matrixFrame);

  return {
    group,
    azimuthRing,
    coreMesh,
    pylons,
    matrixFrame,
    frameMaterial,
    collarMaterial,
    accentMaterial,
  };
}

export function createPlayerDroneGroup(
  shadowTexture: THREE.CanvasTexture,
  isSoftwareGl: boolean
): PlayerRig {
  const group = new THREE.Group();

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 2.3),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const chassis = new THREE.Group();
  chassis.position.y = 0.62;
  group.add(chassis);

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.84,
  });

  const darkTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.22,
  });

  const emissiveMaterial = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.7,
  });

  // 1. Primary beveled swept delta hull
  const hullGeo = new THREE.ExtrudeGeometry(_bevelStarShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  hullGeo.center();
  const hull = new THREE.Mesh(hullGeo, bodyMaterial);
  hull.rotation.x = Math.PI / 2;
  hull.scale.set(1.25, 1.45, 1);
  hull.castShadow = true;
  chassis.add(hull);

  // 2. Optical cockpit canopy dome
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.23, 24, 16),
    new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      roughness: 0.06,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.92,
      transparent: isSoftwareGl,
      opacity: isSoftwareGl ? 0.55 : 1,
      ior: 1.55,
      thickness: 0.6,
      clearcoat: 1,
    })
  );
  canopy.scale.set(0.85, 0.58, 1.35);
  canopy.position.set(0, 0.13, -0.08);
  chassis.add(canopy);

  // 3-4. Twin outboard intake nacelles
  const nacelleGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.72, 12);
  const leftNacelle = new THREE.Mesh(nacelleGeo, darkTrimMaterial);
  leftNacelle.rotation.x = Math.PI / 2;
  leftNacelle.position.set(-0.36, -0.02, 0.14);
  leftNacelle.castShadow = true;

  const rightNacelle = new THREE.Mesh(nacelleGeo, darkTrimMaterial);
  rightNacelle.rotation.x = Math.PI / 2;
  rightNacelle.position.set(0.36, -0.02, 0.14);
  rightNacelle.castShadow = true;
  chassis.add(leftNacelle, rightNacelle);

  // 5. Rear machined Lathe thruster nozzle
  const lathePts = [
    new THREE.Vector2(0.09, 0),
    new THREE.Vector2(0.17, 0.04),
    new THREE.Vector2(0.14, 0.22),
    new THREE.Vector2(0.1, 0.26),
  ];
  const thrusterBell = new THREE.Mesh(
    new THREE.LatheGeometry(lathePts, 20),
    darkTrimMaterial
  );
  thrusterBell.rotation.x = -Math.PI / 2;
  thrusterBell.position.set(0, 0.01, 0.36);
  chassis.add(thrusterBell);

  // 6. Glowing thruster plasma ring
  const thrusterRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.035, 10, 24),
    emissiveMaterial
  );
  thrusterRing.position.set(0, 0.01, 0.52);
  chassis.add(thrusterRing);

  // 7-8. Wingtip phosphor accents
  const tipGeo = new THREE.BoxGeometry(0.06, 0.04, 0.28);
  const tipL = new THREE.Mesh(tipGeo, emissiveMaterial);
  tipL.position.set(-0.54, 0, 0.34);
  const tipR = new THREE.Mesh(tipGeo, emissiveMaterial);
  tipR.position.set(0.54, 0, 0.34);
  chassis.add(tipL, tipR);

  // 9. Dash shield bubble (only visible when dashing / invulnerable)
  const shieldShell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.85, 1),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    })
  );
  shieldShell.visible = false;
  chassis.add(shieldShell);

  return {
    group,
    chassis,
    thrusterRing,
    shieldShell,
    bodyMaterial,
    emissiveMaterial,
  };
}

export function createHazardSentinelGroup(
  shadowTexture: THREE.CanvasTexture
): SentinelRig {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  group.add(shadow);

  const coreMaterial = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xbe123c,
    emissiveIntensity: 1.2,
    roughness: 0.25,
    metalness: 0.72,
  });

  const armorMaterial = new THREE.MeshStandardMaterial({
    color: 0x181c28,
    roughness: 0.76,
    metalness: 0.2,
  });

  const bladeMaterial = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xea580c,
    emissiveIntensity: 0.9,
    roughness: 0.22,
    metalness: 0.88,
  });

  // 1. Armored octahedron core
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), coreMaterial);
  core.position.y = 0.65;
  core.castShadow = true;
  group.add(core);

  // 2-3. Polar armored caps
  const capGeo = new THREE.ConeGeometry(0.24, 0.26, 6);
  const topCap = new THREE.Mesh(capGeo, armorMaterial);
  topCap.position.y = 1.02;
  const botCap = new THREE.Mesh(capGeo, armorMaterial);
  botCap.rotation.x = Math.PI;
  botCap.position.y = 0.28;
  group.add(topCap, botCap);

  // 4-5. Dual counter-rotating blade rings
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.042, 8, 24),
    bladeMaterial
  );
  outerRing.position.y = 0.65;
  outerRing.castShadow = true;

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.032, 8, 20),
    armorMaterial
  );
  innerRing.position.y = 0.65;
  innerRing.rotation.x = Math.PI / 2;
  group.add(outerRing, innerRing);

  return {
    group,
    outerRing,
    innerRing,
    coreMaterial,
    bladeMaterial,
  };
}

export function createSignalNodeGroup(
  shadowTexture: THREE.CanvasTexture
): SignalNodeRig {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.38,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  // 1. Inner crystal core
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.25, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.14,
      metalness: 0.65,
    })
  );
  crystal.position.y = 0.68;
  crystal.castShadow = true;
  group.add(crystal);

  // 2. Orbiting telemetry torus ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.035, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.2,
      roughness: 0.25,
      metalness: 0.85,
    })
  );
  ring.position.y = 0.68;
  group.add(ring);

  // 3. Ground halo ring
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.025;
  group.add(halo);

  return { group, ring, crystal };
}
