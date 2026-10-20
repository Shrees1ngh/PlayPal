import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();
let cachedGltf = null;
let pendingCallbacks = [];
let isGltfLoading = false;

/**
 * Shared GLTF loader to avoid redundant network requests across multiple vehicles
 */
function loadCarGLB(onSuccess, onError) {
  if (cachedGltf) {
    onSuccess(cachedGltf);
    return;
  }

  pendingCallbacks.push({ onSuccess, onError });
  if (isGltfLoading) return;
  isGltfLoading = true;

  gltfLoader.load(
    '/models/car.glb',
    (gltf) => {
      cachedGltf = gltf;
      isGltfLoading = false;
      const callbacks = pendingCallbacks;
      pendingCallbacks = [];
      callbacks.forEach((cb) => cb.onSuccess(gltf));
    },
    undefined,
    (err) => {
      isGltfLoading = false;
      const callbacks = pendingCallbacks;
      pendingCallbacks = [];
      callbacks.forEach((cb) => {
        if (cb.onError) cb.onError(err);
      });
    }
  );
}

function isFrontLeftWheel(name) {
  const n = (name || '').toLowerCase();
  return (
    /^(.*_)?wheel(_|\.)?(fl|front(_|\.)?l(eft)?|l(eft)?(_|\.)?front)(_.*)?$/i.test(n) ||
    ((n.includes('wheel') || n.includes('tire')) && (n.includes('fl') || (n.includes('front') && n.includes('left'))))
  );
}

function isFrontRightWheel(name) {
  const n = (name || '').toLowerCase();
  return (
    /^(.*_)?wheel(_|\.)?(fr|front(_|\.)?r(ight)?|r(ight)?(_|\.)?front)(_.*)?$/i.test(n) ||
    ((n.includes('wheel') || n.includes('tire')) && (n.includes('fr') || (n.includes('front') && n.includes('right'))))
  );
}

function isRearLeftWheel(name) {
  const n = (name || '').toLowerCase();
  return (
    /^(.*_)?wheel(_|\.)?(rl|bl|rear(_|\.)?l(eft)?|back(_|\.)?l(eft)?|l(eft)?(_|\.)?rear)(_.*)?$/i.test(n) ||
    ((n.includes('wheel') || n.includes('tire')) &&
      (n.includes('rl') || n.includes('bl') || ((n.includes('rear') || n.includes('back')) && n.includes('left'))))
  );
}

function isRearRightWheel(name) {
  const n = (name || '').toLowerCase();
  return (
    /^(.*_)?wheel(_|\.)?(rr|br|rear(_|\.)?r(ight)?|back(_|\.)?r(ight)?|r(ight)?(_|\.)?rear)(_.*)?$/i.test(n) ||
    ((n.includes('wheel') || n.includes('tire')) &&
      (n.includes('rr') || n.includes('br') || ((n.includes('rear') || n.includes('back')) && n.includes('right'))))
  );
}

function isBodyPart(name, materialName) {
  const n = (name + ' ' + (materialName || '')).toLowerCase();
  // Ensure we don't treat glass, tires, chrome, lights as body paint
  if (
    n.includes('glass') ||
    n.includes('window') ||
    n.includes('tire') ||
    n.includes('rubber') ||
    n.includes('wheel') ||
    n.includes('rim') ||
    n.includes('interior') ||
    n.includes('seat') ||
    n.includes('steering') ||
    n.includes('light') ||
    n.includes('emissive') ||
    n.includes('carbon')
  ) {
    return false;
  }
  return (
    n.includes('body') ||
    n.includes('paint') ||
    n.includes('car_body') ||
    n.includes('chassis') ||
    n.includes('hood') ||
    n.includes('roof') ||
    n.includes('exterior')
  );
}

/**
 * Creates high-fidelity procedural wheel with alloy rims and brake caliper for fallback
 */
function createProceduralWheel(geometries, materials, isFront = false) {
  const wheelGroup = new THREE.Group();
  const radius = isFront ? 0.38 : 0.40;
  const width = isFront ? 0.32 : 0.36;

  // Rubber Tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  geometries.push(tireGeo);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.88,
    metalness: 0.1,
  });
  materials.push(tireMat);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Alloy Rim
  const rimGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width * 1.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  geometries.push(rimGeo);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde4,
    roughness: 0.22,
    metalness: 0.85,
  });
  materials.push(rimMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  wheelGroup.add(rimMesh);

  return wheelGroup;
}

/**
 * Builds a sleek procedural sports car (Forza Horizon style wedge supercar)
 * Used as reliable fallback if GLB loading fails or while loading
 */
function buildProceduralSportsCar(root, geometries, materials, bodyPaintMaterials, primaryColor) {
  const fallbackGroup = new THREE.Group();
  fallbackGroup.name = 'ProceduralSportsCarFallback';

  // Body Paint Material
  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryColor),
    metalness: 0.78,
    roughness: 0.24,
    envMapIntensity: 1.2,
  });
  materials.push(paintMat);
  bodyPaintMaterials.push(paintMat);

  // Dark Carbon Fiber / Trim
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    metalness: 0.3,
    roughness: 0.65,
  });
  materials.push(carbonMat);

  // Tinted Windshield & Glass
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0a1018,
    metalness: 0.9,
    roughness: 0.08,
    transparent: true,
    opacity: 0.82,
  });
  materials.push(glassMat);

  // Headlights & Taillights
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xccf0ff,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff0033,
    emissive: 0xff0022,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  materials.push(headLightMat, tailLightMat);

  // 1. Lower Main Chassis / Tub
  const tubGeo = new THREE.BoxGeometry(1.88, 0.44, 4.3);
  tubGeo.translate(0, 0.36, 0);
  geometries.push(tubGeo);
  const tubMesh = new THREE.Mesh(tubGeo, paintMat);
  tubMesh.castShadow = true;
  tubMesh.receiveShadow = true;
  fallbackGroup.add(tubMesh);

  // 2. Sloped Front Hood & Nose Cone
  const noseGeo = new THREE.BoxGeometry(1.82, 0.28, 1.4);
  noseGeo.translate(0, 0.38, 1.6);
  geometries.push(noseGeo);
  const noseMesh = new THREE.Mesh(noseGeo, paintMat);
  noseMesh.castShadow = true;
  fallbackGroup.add(noseMesh);

  // 3. Cabin & Cockpit Canopy
  const cabinGeo = new THREE.BoxGeometry(1.42, 0.46, 2.0);
  cabinGeo.translate(0, 0.72, -0.2);
  geometries.push(cabinGeo);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  fallbackGroup.add(cabinMesh);

  // 4. Roof Plate
  const roofGeo = new THREE.BoxGeometry(1.36, 0.06, 1.4);
  roofGeo.translate(0, 0.96, -0.2);
  geometries.push(roofGeo);
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.castShadow = true;
  fallbackGroup.add(roofMesh);

  // 5. Rear Aerodynamic Wing / Spoiler
  const wingGeo = new THREE.BoxGeometry(1.86, 0.06, 0.42);
  wingGeo.translate(0, 0.92, -2.0);
  geometries.push(wingGeo);
  const wingMesh = new THREE.Mesh(wingGeo, carbonMat);
  wingMesh.castShadow = true;
  fallbackGroup.add(wingMesh);

  // Wing Struts
  const strutLGeo = new THREE.BoxGeometry(0.06, 0.38, 0.16);
  strutLGeo.translate(-0.55, 0.72, -1.95);
  geometries.push(strutLGeo);
  const strutL = new THREE.Mesh(strutLGeo, carbonMat);
  const strutR = strutL.clone();
  strutR.position.x = 1.1;
  fallbackGroup.add(strutL, strutR);

  // 6. Front Splitter
  const splitterGeo = new THREE.BoxGeometry(1.92, 0.06, 0.6);
  splitterGeo.translate(0, 0.14, 2.2);
  geometries.push(splitterGeo);
  const splitterMesh = new THREE.Mesh(splitterGeo, carbonMat);
  splitterMesh.castShadow = true;
  fallbackGroup.add(splitterMesh);

  // 7. Headlight Blades
  const headLGeo = new THREE.BoxGeometry(0.32, 0.08, 0.14);
  headLGeo.translate(-0.65, 0.46, 2.15);
  geometries.push(headLGeo);
  const headL = new THREE.Mesh(headLGeo, headLightMat);
  const headR = headL.clone();
  headR.position.x = 1.3;
  fallbackGroup.add(headL, headR);

  // 8. Rear Full-width LED Lightbar
  const tailGeo = new THREE.BoxGeometry(1.72, 0.06, 0.08);
  tailGeo.translate(0, 0.52, -2.16);
  geometries.push(tailGeo);
  const tailMesh = new THREE.Mesh(tailGeo, tailLightMat);
  fallbackGroup.add(tailMesh);

  root.add(fallbackGroup);
  return fallbackGroup;
}

/**
 * Creates a high-fidelity sports car loaded from GLTF (client/public/models/car.glb)
 * Returns object shape compatible with Vehicle.js & RivalVehicle.js:
 * { root, frontLeftPivot, frontRightPivot, frontLeftWheel, frontRightWheel,
 *   rearLeftWheel, rearRightWheel, flameL, flameR, nitroFlameMaterial,
 *   underglowLight, setColor, materials, geometries }
 */
export function createVehicleModel({
  primaryColor = '#9a6bb2',
  stripeColor1 = '#f5f5f7',
  stripeColor2 = '#ff6b2b',
  isOpponent = false,
  onLoaded = null,
} = {}) {
  const root = new THREE.Group();
  root.name = isOpponent ? 'OpponentVehicleRoot' : 'PlayerVehicleRoot';

  const materials = [];
  const geometries = [];

  let currentColor = primaryColor;
  const bodyPaintMaterials = [];

  // Wheel placement coordinates (normalized sports car stance)
  const WHEEL_X = 0.94;
  const FRONT_Z = 1.35;
  const REAR_Z = -1.35;
  const WHEEL_Y = 0.38;

  // Steering Pivots (Y-axis rotation for steering)
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.name = 'FrontLeftPivot';
  frontLeftPivot.position.set(-WHEEL_X, WHEEL_Y, FRONT_Z);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.name = 'FrontRightPivot';
  frontRightPivot.position.set(WHEEL_X, WHEEL_Y, FRONT_Z);
  root.add(frontRightPivot);

  // Wheel Objects (X-axis rotation for tire spin)
  const frontLeftWheel = new THREE.Group();
  frontLeftWheel.name = 'FrontLeftWheel';
  frontLeftPivot.add(frontLeftWheel);

  const frontRightWheel = new THREE.Group();
  frontRightWheel.name = 'FrontRightWheel';
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = new THREE.Group();
  rearLeftWheel.name = 'RearLeftWheel';
  rearLeftWheel.position.set(-WHEEL_X, WHEEL_Y, REAR_Z);
  root.add(rearLeftWheel);

  const rearRightWheel = new THREE.Group();
  rearRightWheel.name = 'RearRightWheel';
  rearRightWheel.position.set(WHEEL_X, WHEEL_Y, REAR_Z);
  root.add(rearRightWheel);

  // Populate procedural wheels initially so car is never wheel-less
  const pWheelFL = createProceduralWheel(geometries, materials, true);
  const pWheelFR = createProceduralWheel(geometries, materials, true);
  const pWheelRL = createProceduralWheel(geometries, materials, false);
  const pWheelRR = createProceduralWheel(geometries, materials, false);

  frontLeftWheel.add(pWheelFL);
  frontRightWheel.add(pWheelFR);
  rearLeftWheel.add(pWheelRL);
  rearRightWheel.add(pWheelRR);

  // Build sleek procedural fallback body initially
  const fallbackMesh = buildProceduralSportsCar(root, geometries, materials, bodyPaintMaterials, currentColor);

  // Nitro Exhaust Jet Flames
  const nitroFlameMaterial = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x0088cc,
    emissiveIntensity: 1.5,
    roughness: 0.3,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
  });
  materials.push(nitroFlameMaterial);

  const flameGeo = new THREE.ConeGeometry(0.14, 0.85, 10);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.42);
  geometries.push(flameGeo);

  const flameL = new THREE.Mesh(flameGeo, nitroFlameMaterial);
  flameL.position.set(-0.37, 0.28, -2.2);
  flameL.visible = false;
  const flameR = flameL.clone();
  flameR.position.x = 0.37;
  flameR.visible = false;
  root.add(flameL);
  root.add(flameR);

  // Ground Underglow - Soft subtle ambient ground wash
  const underglowColor = isOpponent ? 0xffaa00 : 0x00f0ff;
  const underglowLight = new THREE.PointLight(underglowColor, 0.45, 3.5, 2.0);
  underglowLight.position.set(0, 0.14, 0);
  root.add(underglowLight);

  function applyColor(color) {
    currentColor = color;
    bodyPaintMaterials.forEach((mat) => {
      if (mat && mat.color) {
        mat.color.set(color);
      }
    });
  }

  // Load GLB model from /models/car.glb
  loadCarGLB(
    (gltf) => {
      try {
        // Clone GLTF scene hierarchy for this vehicle instance
        const carScene = gltf.scene.clone(true);

        const wheelMatches = {
          fl: null,
          fr: null,
          rl: null,
          rr: null,
        };

        // Traverse scene to collect wheel nodes and body materials
        carScene.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.geometry) geometries.push(child.geometry);

            if (child.material) {
              // Clone materials so each vehicle has independent materials
              if (Array.isArray(child.material)) {
                child.material = child.material.map((m) => m.clone());
                child.material.forEach((m) => materials.push(m));
              } else {
                child.material = child.material.clone();
                materials.push(child.material);
              }
            }
          }

          const name = child.name || '';
          const matName = (child.material && child.material.name) || '';

          // Check for wheel nodes
          if (!wheelMatches.fl && isFrontLeftWheel(name)) {
            wheelMatches.fl = child;
          } else if (!wheelMatches.fr && isFrontRightWheel(name)) {
            wheelMatches.fr = child;
          } else if (!wheelMatches.rl && isRearLeftWheel(name)) {
            wheelMatches.rl = child;
          } else if (!wheelMatches.rr && isRearRightWheel(name)) {
            wheelMatches.rr = child;
          }

          // Check for body paint materials
          if (isBodyPart(name, matName) && child.isMesh && child.material) {
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (!bodyPaintMaterials.includes(mat)) {
              bodyPaintMaterials.push(mat);
            }
          }
        });

        // Compute bounding box and normalize car scale & ground alignment
        carScene.updateMatrixWorld(true);
        const bbox = new THREE.Box3().setFromObject(carScene);
        const size = bbox.getSize(new THREE.Vector3());
        const center = bbox.getCenter(new THREE.Vector3());

        // Target length ~ 4.4 meters
        if (size.z > 0.1) {
          const targetLength = 4.4;
          const scaleFactor = targetLength / size.z;
          carScene.scale.multiplyScalar(scaleFactor);

          // Re-evaluate bounding box after scaling
          carScene.updateMatrixWorld(true);
          const scaledBbox = new THREE.Box3().setFromObject(carScene);
          // Ground offset: align bottom of tires with y = 0
          carScene.position.y = -scaledBbox.min.y;
          carScene.position.z = -center.z * scaleFactor;
          carScene.position.x = -center.x * scaleFactor;
        }

        // If GLB has genuine wheels, re-parent them safely preserving relative transforms
        if (wheelMatches.fl || wheelMatches.fr || wheelMatches.rl || wheelMatches.rr) {
          carScene.updateMatrixWorld(true);

          const reparentWheel = (wheelMesh, wheelContainer, pivotGroup = null) => {
            if (!wheelMesh) return;
            const worldPos = new THREE.Vector3();
            wheelMesh.getWorldPosition(worldPos);

            if (pivotGroup) {
              pivotGroup.position.copy(worldPos);
            }

            wheelContainer.clear();
            wheelMesh.position.set(0, 0, 0);
            wheelContainer.add(wheelMesh);
          };

          if (wheelMatches.fl) reparentWheel(wheelMatches.fl, frontLeftWheel, frontLeftPivot);
          if (wheelMatches.fr) reparentWheel(wheelMatches.fr, frontRightWheel, frontRightPivot);
          if (wheelMatches.rl) reparentWheel(wheelMatches.rl, rearLeftWheel);
          if (wheelMatches.rr) reparentWheel(wheelMatches.rr, rearRightWheel);
        }

        // If explicit body paint materials were found, apply color
        if (bodyPaintMaterials.length > 0) {
          applyColor(currentColor);
        }

        // Remove fallback body and replace with loaded GLB car
        if (fallbackMesh && fallbackMesh.parent) {
          fallbackMesh.parent.remove(fallbackMesh);
        }
        root.add(carScene);

        if (typeof onLoaded === 'function') {
          onLoaded();
        }
      } catch (err) {
        console.warn('[VehicleModel] Error applying GLB hierarchy, using fallback:', err);
        if (typeof onLoaded === 'function') {
          onLoaded();
        }
      }
    },
    (err) => {
      console.warn('[VehicleModel] Error loading car GLB, using fallback sports car:', err);
      // Procedural fallback is already mounted and painted
      if (typeof onLoaded === 'function') {
        onLoaded();
      }
    }
  );

  return {
    root,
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
    setColor: (newPrimary) => {
      applyColor(newPrimary);
    },
    materials,
    geometries,
  };
}
