import * as THREE from 'three';

export type StagePalette = 'prism' | 'sunset' | 'aurora' | 'cyber';

export interface PedestalRig {
  group: THREE.Group;
  azimuthRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  matrixFrame: THREE.Group;
  backingGroup: THREE.Group;
  baseMaterial: THREE.MeshStandardMaterial;
  frameMaterial: THREE.MeshPhysicalMaterial;
  collarMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
  coreMaterial: THREE.MeshPhysicalMaterial;
}

export function createSculpturePedestalGroup(
  dialTexture: THREE.CanvasTexture,
  brushedRoughness: THREE.DataTexture,
  shadowTexture: THREE.CanvasTexture,
  isSoftwareGl: boolean
): PedestalRig {
  const group = new THREE.Group();

  // Ground contact shadow plane (bottom-center grounded)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 6.8),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  group.add(shadowPlane);

  // 1. Clean circular stepped plinth
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b163a,
    roughness: 0.55,
    metalness: 0.25,
  });
  const basePlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.65, 0.3, 48),
    baseMaterial
  );
  basePlinth.position.y = 0.15;
  basePlinth.receiveShadow = true;
  basePlinth.castShadow = true;
  group.add(basePlinth);

  // 2. Iridescent brushed metallic collar
  const collarMaterial = new THREE.MeshStandardMaterial({
    color: 0x6d5dfc,
    roughness: 0.22,
    roughnessMap: brushedRoughness,
    metalness: 0.85,
  });
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.98, 2.18, 0.18, 48),
    collarMaterial
  );
  collar.position.y = 0.39;
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(collar);

  // 3. Minimal colorful top plate
  const dialDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 1.9, 0.04, 48),
    new THREE.MeshStandardMaterial({
      map: dialTexture,
      roughness: 0.35,
      metalness: 0.38,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  dialDisc.position.y = 0.5;
  dialDisc.receiveShadow = true;
  group.add(dialDisc);

  // 4. Luminous floating halo ring
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.45,
    roughness: 0.18,
    metalness: 0.78,
  });
  const azimuthRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.04, 0.048, 16, 64),
    accentMaterial
  );
  azimuthRing.rotation.x = Math.PI / 2;
  azimuthRing.position.y = 0.54;
  group.add(azimuthRing);

  // 5. Floating prism core beneath the portrait
  const coreMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xf472b6,
    emissive: 0xa855f7,
    emissiveIntensity: 0.85,
    roughness: 0.08,
    metalness: 0.12,
    iridescence: 0.85,
    transmission: isSoftwareGl ? 0 : 0.84,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.72 : 1,
    thickness: 1.1,
    ior: 1.6,
    clearcoat: 1.0,
  });
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), coreMaterial);
  coreMesh.position.y = 0.96;
  group.add(coreMesh);

  // 6. Clean minimalist portrait frame (folds away in spherical mode)
  const frameMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x312e81,
    roughness: 0.2,
    metalness: 0.75,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  const matrixFrame = new THREE.Group();
  matrixFrame.position.set(0, 2.95, 0);

  const backingGroup = new THREE.Group();

  const backingSlab = new THREE.Mesh(
    new THREE.BoxGeometry(3.84, 3.84, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x110e24,
      roughness: 0.65,
      metalness: 0.25,
    })
  );
  backingSlab.position.z = -0.14;
  backingSlab.castShadow = true;
  backingSlab.receiveShadow = true;
  backingGroup.add(backingSlab);

  const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.09, 0.22), frameMaterial);
  bezelTop.position.set(0, 1.95, -0.08);
  const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.09, 0.22), frameMaterial);
  bezelBot.position.set(0, -1.95, -0.08);
  const bezelL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.82, 0.22), frameMaterial);
  bezelL.position.set(-1.95, 0, -0.08);
  const bezelR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.82, 0.22), frameMaterial);
  bezelR.position.set(1.95, 0, -0.08);
  backingGroup.add(bezelTop, bezelBot, bezelL, bezelR);

  matrixFrame.add(backingGroup);
  group.add(matrixFrame);

  return {
    group,
    azimuthRing,
    coreMesh,
    matrixFrame,
    backingGroup,
    baseMaterial,
    frameMaterial,
    collarMaterial,
    accentMaterial,
    coreMaterial,
  };
}
