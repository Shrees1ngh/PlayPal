import * as THREE from 'three';

/**
 * Procedural high-detail arcade combat racer 3D model.
 * Built with optimized Three.js primitives and metallic PBR materials.
 */
export function createVehicleModel(color = 0x00f0ff) {
  const root = new THREE.Group();
  root.name = 'VehicleRoot';

  // Materials
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: color,
    metalness: 0.85,
    roughness: 0.22,
    envMapIntensity: 1.2,
  });

  const secondaryMaterial = new THREE.MeshStandardMaterial({
    color: 0x111625,
    metalness: 0.7,
    roughness: 0.4,
  });

  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x050810,
    metalness: 0.95,
    roughness: 0.1,
    transparent: true,
    opacity: 0.85,
  });

  const wheelTireMaterial = new THREE.MeshStandardMaterial({
    color: 0x1a1a1e,
    roughness: 0.85,
    metalness: 0.1,
  });

  const wheelRimMaterial = new THREE.MeshStandardMaterial({
    color: 0xd0d5dd,
    metalness: 0.9,
    roughness: 0.2,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xe0ffff,
    emissive: 0x00f0ff,
    emissiveIntensity: 2.0,
    roughness: 0.1,
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff0033,
    emissive: 0xff0033,
    emissiveIntensity: 1.8,
    roughness: 0.1,
  });

  const nitroFlameMaterial = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.0,
  });

  // 1. Main Lower Chassis
  const chassisGeo = new THREE.BoxGeometry(1.8, 0.45, 3.8);
  const chassisMesh = new THREE.Mesh(chassisGeo, bodyMaterial);
  chassisMesh.position.y = 0.45;
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  root.add(chassisMesh);

  // 2. Aerodynamic Hood / Wedge Nose
  const noseGeo = new THREE.BoxGeometry(1.7, 0.25, 1.2);
  const noseMesh = new THREE.Mesh(noseGeo, bodyMaterial);
  noseMesh.position.set(0, 0.42, 1.8);
  noseMesh.rotation.x = 0.08;
  noseMesh.castShadow = true;
  root.add(noseMesh);

  // Front splitter
  const splitterGeo = new THREE.BoxGeometry(1.9, 0.08, 0.4);
  const splitterMesh = new THREE.Mesh(splitterGeo, secondaryMaterial);
  splitterMesh.position.set(0, 0.24, 2.3);
  root.add(splitterMesh);

  // 3. Cabin / Cockpit Roof
  const cabinGeo = new THREE.BoxGeometry(1.3, 0.48, 1.6);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMaterial);
  cabinMesh.position.set(0, 0.82, -0.1);
  cabinMesh.castShadow = true;
  root.add(cabinMesh);

  // Cabin roof plate
  const roofPlateGeo = new THREE.BoxGeometry(1.24, 0.06, 1.3);
  const roofPlate = new THREE.Mesh(roofPlateGeo, secondaryMaterial);
  roofPlate.position.set(0, 1.08, -0.15);
  root.add(roofPlate);

  // 4. Rear Spoiler & Mounts
  const spoilerWingGeo = new THREE.BoxGeometry(1.9, 0.06, 0.4);
  const spoilerWing = new THREE.Mesh(spoilerWingGeo, secondaryMaterial);
  spoilerWing.position.set(0, 1.05, -1.8);
  spoilerWing.castShadow = true;
  root.add(spoilerWing);

  const mountGeo = new THREE.BoxGeometry(0.08, 0.4, 0.1);
  const mountL = new THREE.Mesh(mountGeo, secondaryMaterial);
  mountL.position.set(-0.6, 0.85, -1.75);
  const mountR = mountL.clone();
  mountR.position.x = 0.6;
  root.add(mountL);
  root.add(mountR);

  // 5. LED Headlights & Taillights
  const headlightGeo = new THREE.BoxGeometry(0.35, 0.1, 0.08);
  const headlightL = new THREE.Mesh(headlightGeo, headlightMaterial);
  headlightL.position.set(-0.62, 0.46, 2.36);
  const headlightR = headlightL.clone();
  headlightR.position.x = 0.62;
  root.add(headlightL);
  root.add(headlightR);

  const taillightGeo = new THREE.BoxGeometry(0.5, 0.1, 0.08);
  const taillightL = new THREE.Mesh(taillightGeo, taillightMaterial);
  taillightL.position.set(-0.55, 0.52, -1.92);
  const taillightR = taillightL.clone();
  taillightR.position.x = 0.55;
  root.add(taillightL);
  root.add(taillightR);

  // 6. Wheels (Front Left, Front Right, Rear Left, Rear Right)
  const wheelRadius = 0.38;
  const wheelWidth = 0.28;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  wheelGeo.rotateZ(Math.PI / 2);

  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.65, wheelRadius * 0.65, wheelWidth + 0.01, 16);
  rimGeo.rotateZ(Math.PI / 2);

  function createWheelAssembly() {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, wheelTireMaterial);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, wheelRimMaterial);
    wheelGroup.add(tire);
    wheelGroup.add(rim);
    return wheelGroup;
  }

  // Steerable Front Wheel Pivots
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-0.95, wheelRadius, 1.25);
  const frontLeftWheel = createWheelAssembly();
  frontLeftPivot.add(frontLeftWheel);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(0.95, wheelRadius, 1.25);
  const frontRightWheel = createWheelAssembly();
  frontRightPivot.add(frontRightWheel);
  root.add(frontRightPivot);

  // Fixed Rear Wheels
  const rearLeftWheel = createWheelAssembly();
  rearLeftWheel.position.set(-0.95, wheelRadius, -1.25);
  root.add(rearLeftWheel);

  const rearRightWheel = createWheelAssembly();
  rearRightWheel.position.set(0.95, wheelRadius, -1.25);
  root.add(rearRightWheel);

  // 7. Exhaust Pipes & Nitro Flame Jets
  const exhaustGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.3, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustL = new THREE.Mesh(exhaustGeo, secondaryMaterial);
  exhaustL.position.set(-0.35, 0.32, -1.98);
  const exhaustR = exhaustL.clone();
  exhaustR.position.x = 0.35;
  root.add(exhaustL);
  root.add(exhaustR);

  const flameGeo = new THREE.ConeGeometry(0.16, 0.9, 16);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.45);

  const flameL = new THREE.Mesh(flameGeo, nitroFlameMaterial);
  flameL.position.set(-0.35, 0.32, -2.05);
  const flameR = flameL.clone();
  flameR.position.x = 0.35;
  root.add(flameL);
  root.add(flameR);

  // 8. Underglow Point Light (Cyan)
  const underglowLight = new THREE.PointLight(color, 2.5, 6, 1.5);
  underglowLight.position.set(0, 0.15, 0);
  root.add(underglowLight);

  return {
    root,
    materials: [
      bodyMaterial,
      secondaryMaterial,
      glassMaterial,
      wheelTireMaterial,
      wheelRimMaterial,
      headlightMaterial,
      taillightMaterial,
      nitroFlameMaterial,
    ],
    frontLeftPivot,
    frontRightPivot,
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    flameL,
    flameR,
    nitroFlameMaterial,
    underglowLight,
    setColor: (newColor) => {
      bodyMaterial.color.set(newColor);
      underglowLight.color.set(newColor);
    },
  };
}
