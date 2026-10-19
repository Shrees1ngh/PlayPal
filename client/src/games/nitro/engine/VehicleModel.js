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

  // Steering Pivots (Y-axis rotation for steering)
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.name = 'FrontLeftPivot';
  frontLeftPivot.position.set(-0.92, 0.38, 1.35);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.name = 'FrontRightPivot';
  frontRightPivot.position.set(0.92, 0.38, 1.35);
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
  rearLeftWheel.position.set(-0.94, 0.40, -1.35);
  root.add(rearLeftWheel);

  const rearRightWheel = new THREE.Group();
  rearRightWheel.name = 'RearRightWheel';
  rearRightWheel.position.set(0.94, 0.40, -1.35);
  root.add(rearRightWheel);

  // Nitro Exhaust Jet Flames
  const nitroFlameMaterial = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x0088cc,
    emissiveIntensity: 1.2,
    roughness: 0.4,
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
  flameL.position.set(-0.37, 0.25, -2.2);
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

      // If no explicit body paint material was found, pick the largest mesh
      if (bodyPaintMaterials.length === 0) {
        carScene.traverse((child) => {
          if (child.isMesh && child.material && bodyPaintMaterials.length === 0) {
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            bodyPaintMaterials.push(mat);
          }
        });
      }

      // Re-parent wheel nodes to pivots
      if (wheelMatches.fl) {
        const wp = wheelMatches.fl.position.clone();
        frontLeftPivot.position.copy(wp);
        wheelMatches.fl.position.set(0, 0, 0);
        frontLeftWheel.clear();
        frontLeftWheel.add(wheelMatches.fl);
      }

      if (wheelMatches.fr) {
        const wp = wheelMatches.fr.position.clone();
        frontRightPivot.position.copy(wp);
        wheelMatches.fr.position.set(0, 0, 0);
        frontRightWheel.clear();
        frontRightWheel.add(wheelMatches.fr);
      }

      if (wheelMatches.rl) {
        const wp = wheelMatches.rl.position.clone();
        rearLeftWheel.position.copy(wp);
        wheelMatches.rl.position.set(0, 0, 0);
        rearLeftWheel.clear();
        rearLeftWheel.add(wheelMatches.rl);
      }

      if (wheelMatches.rr) {
        const wp = wheelMatches.rr.position.clone();
        rearRightWheel.position.copy(wp);
        wheelMatches.rr.position.set(0, 0, 0);
        rearRightWheel.clear();
        rearRightWheel.add(wheelMatches.rr);
      }

      // Apply initial body color
      applyColor(currentColor);

      // Add remaining vehicle body to root
      root.add(carScene);

      if (typeof onLoaded === 'function') {
        onLoaded();
      }
    },
    (err) => {
      console.warn('[VehicleModel] Error loading car GLB:', err);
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
