import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// Setup shared GLTF loader with DRACO decoder (from client/public/draco/)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

let cachedGltf = null;
let pendingCallbacks = [];
let isGltfLoading = false;

/**
 * Loads the realistic game-ready Ferrari 458 Italia GLB (Three.js official CC-BY asset)
 * with graceful fallback to /models/car.glb if unavailable.
 */
function loadRealisticCarGLB(onSuccess, onError) {
  if (cachedGltf) {
    onSuccess(cachedGltf);
    return;
  }

  pendingCallbacks.push({ onSuccess, onError });
  if (isGltfLoading) return;
  isGltfLoading = true;

  const tryLoad = (modelPath, fallbackPath) => {
    gltfLoader.load(
      modelPath,
      (gltf) => {
        cachedGltf = gltf;
        isGltfLoading = false;
        const callbacks = pendingCallbacks;
        pendingCallbacks = [];
        callbacks.forEach((cb) => cb.onSuccess(gltf));
      },
      undefined,
      (err) => {
        if (fallbackPath) {
          console.warn(`[VehicleModel] Primary model ${modelPath} failed, attempting ${fallbackPath}:`, err);
          tryLoad(fallbackPath, null);
        } else {
          isGltfLoading = false;
          const callbacks = pendingCallbacks;
          pendingCallbacks = [];
          callbacks.forEach((cb) => {
            if (cb.onError) cb.onError(err);
          });
        }
      }
    );
  };

  tryLoad('/models/ferrari.glb', '/models/car.glb');
}

/**
 * Creates a procedural fallback wheel in case of model load delay
 */
function createProceduralWheel(geometries, materials, isFront = false) {
  const wheelGroup = new THREE.Group();
  const radius = isFront ? 0.36 : 0.36;
  const width = isFront ? 0.30 : 0.34;

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  geometries.push(tireGeo);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.88,
    metalness: 0.08,
  });
  materials.push(tireMat);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width * 1.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  geometries.push(rimGeo);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde4,
    roughness: 0.22,
    metalness: 0.88,
  });
  materials.push(rimMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  wheelGroup.add(rimMesh);

  return wheelGroup;
}

/**
 * Creates procedural wedge fallback body while GLB loads
 */
function buildProceduralSportsCar(root, geometries, materials, bodyPaintMaterials, primaryColor) {
  const fallbackGroup = new THREE.Group();
  fallbackGroup.name = 'ProceduralSportsCarFallback';

  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryColor),
    metalness: 0.82,
    roughness: 0.26,
    envMapIntensity: 1.2,
  });
  materials.push(paintMat);
  bodyPaintMaterials.push(paintMat);

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    metalness: 0.3,
    roughness: 0.65,
  });
  materials.push(carbonMat);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0a1018,
    metalness: 0.9,
    roughness: 0.08,
    transparent: true,
    opacity: 0.82,
  });
  materials.push(glassMat);

  const tubGeo = new THREE.BoxGeometry(1.88, 0.44, 4.3);
  tubGeo.translate(0, 0.36, 0);
  geometries.push(tubGeo);
  const tubMesh = new THREE.Mesh(tubGeo, paintMat);
  tubMesh.castShadow = true;
  tubMesh.receiveShadow = true;
  fallbackGroup.add(tubMesh);

  const cabinGeo = new THREE.BoxGeometry(1.42, 0.46, 2.0);
  cabinGeo.translate(0, 0.72, -0.2);
  geometries.push(cabinGeo);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  fallbackGroup.add(cabinMesh);

  root.add(fallbackGroup);
  return fallbackGroup;
}

/**
 * Creates high-fidelity sports car model (Ferrari 458 Italia)
 * Compatible with Vehicle.js & RivalVehicle.js:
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

  // Wheel placement coordinates matching Ferrari 458 Italia hub positions
  // Wheelbase = 2.65m (front +1.155m, rear -1.495m), Track width = 1.67m (±0.835m)
  const WHEEL_X_FRONT = 0.835;
  const WHEEL_X_REAR = 0.820;
  const FRONT_Z = 1.155;
  const REAR_Z = -1.495;
  const WHEEL_Y = 0.358;

  // Steering Pivots (Y-axis rotation for front wheels)
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.name = 'FrontLeftPivot';
  frontLeftPivot.position.set(-WHEEL_X_FRONT, WHEEL_Y, FRONT_Z);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.name = 'FrontRightPivot';
  frontRightPivot.position.set(WHEEL_X_FRONT, WHEEL_Y, FRONT_Z);
  root.add(frontRightPivot);

  // Wheel Spin Containers (X-axis rotation for tire rotation)
  const frontLeftWheel = new THREE.Group();
  frontLeftWheel.name = 'FrontLeftWheel';
  frontLeftPivot.add(frontLeftWheel);

  const frontRightWheel = new THREE.Group();
  frontRightWheel.name = 'FrontRightWheel';
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = new THREE.Group();
  rearLeftWheel.name = 'RearLeftWheel';
  rearLeftWheel.position.set(-WHEEL_X_REAR, WHEEL_Y, REAR_Z);
  root.add(rearLeftWheel);

  const rearRightWheel = new THREE.Group();
  rearRightWheel.name = 'RearRightWheel';
  rearRightWheel.position.set(WHEEL_X_REAR, WHEEL_Y, REAR_Z);
  root.add(rearRightWheel);

  // Initial procedural wheels while loading
  const pWheelFL = createProceduralWheel(geometries, materials, true);
  const pWheelFR = createProceduralWheel(geometries, materials, true);
  const pWheelRL = createProceduralWheel(geometries, materials, false);
  const pWheelRR = createProceduralWheel(geometries, materials, false);

  frontLeftWheel.add(pWheelFL);
  frontRightWheel.add(pWheelFR);
  rearLeftWheel.add(pWheelRL);
  rearRightWheel.add(pWheelRR);

  // Mount procedural fallback initially
  const fallbackMesh = buildProceduralSportsCar(root, geometries, materials, bodyPaintMaterials, currentColor);

  // Nitro Exhaust Jet Flames (Aligned with Ferrari twin center-exit exhaust)
  const nitroFlameMaterial = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x0088cc,
    emissiveIntensity: 1.8,
    roughness: 0.25,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
  });
  materials.push(nitroFlameMaterial);

  const flameGeo = new THREE.ConeGeometry(0.12, 0.95, 12);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.48);
  geometries.push(flameGeo);

  const flameL = new THREE.Mesh(flameGeo, nitroFlameMaterial);
  flameL.position.set(-0.16, 0.34, -2.18);
  flameL.visible = false;
  const flameR = flameL.clone();
  flameR.position.x = 0.16;
  flameR.visible = false;
  root.add(flameL);
  root.add(flameR);

  // Ground Underglow (Subtle in daytime)
  const underglowColor = isOpponent ? 0xffaa00 : 0x00d4ff;
  const underglowLight = new THREE.PointLight(underglowColor, 0.12, 3.2, 2.0);
  underglowLight.position.set(0, 0.14, 0);
  root.add(underglowLight);

  // Soft Contact Ambient Occlusion Shadow Plane (Grounds the Ferrari firmly onto the road surface)
  const aoTexture = new THREE.TextureLoader().load('/models/ferrari_ao.png');
  const shadowGeo = new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4);
  geometries.push(shadowGeo);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: aoTexture,
    blending: THREE.MultiplyBlending,
    toneMapped: false,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  materials.push(shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.015, -0.15); // Aligned with Ferrari wheelbase center
  contactShadow.renderOrder = 2;
  root.add(contactShadow);

  function applyColor(color) {
    currentColor = color;
    bodyPaintMaterials.forEach((mat) => {
      if (mat && mat.color) {
        mat.color.set(color);
      }
    });
  }

  // Load realistic sports car GLB
  loadRealisticCarGLB(
    (gltf) => {
      try {
        const carScene = gltf.scene.clone(true);

        // Automotive High-Gloss Clearcoat Lacquer Material (PBR MeshPhysicalMaterial)
        // Calibrated envMapIntensity to prevent excessive specular glare and whiteout
        const bodyMaterial = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(currentColor),
          metalness: 0.90,
          roughness: 0.44,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          reflectivity: 0.85,
          envMapIntensity: 0.72,
        });
        materials.push(bodyMaterial);
        bodyPaintMaterials.push(bodyMaterial);

        // Machined Alloy Rim Material
        const rimMaterial = new THREE.MeshStandardMaterial({
          color: 0xd8dde4,
          metalness: 0.92,
          roughness: 0.28,
          envMapIntensity: 0.75,
        });
        materials.push(rimMaterial);

        // Tinted Automotive Glass Material
        const glassMaterial = new THREE.MeshPhysicalMaterial({
          color: 0x141820,
          metalness: 0.12,
          roughness: 0.04,
          transmission: 0.72,
          transparent: true,
          opacity: 0.85,
          ior: 1.5,
          envMapIntensity: 0.85,
        });
        materials.push(glassMaterial);

        // High-Grip Tire Rubber
        const tireMaterial = new THREE.MeshStandardMaterial({
          color: 0x18191c,
          metalness: 0.05,
          roughness: 0.90,
        });
        materials.push(tireMaterial);

        // High-Performance Brembo Brake Calipers
        const brakeMaterial = new THREE.MeshStandardMaterial({
          color: isOpponent ? 0xe68a00 : 0xb30018,
          metalness: 0.65,
          roughness: 0.35,
        });
        materials.push(brakeMaterial);

        // Sleek Matte Carbon & Dark Bodywork Trim
        const trimMaterial = new THREE.MeshStandardMaterial({
          color: 0x1a1c20,
          metalness: 0.7,
          roughness: 0.45,
        });
        materials.push(trimMaterial);

        // Dark Interior Cockpit Material (Replaces unintended emissive lighting on cabin)
        const interiorMaterial = new THREE.MeshStandardMaterial({
          color: 0x141518,
          metalness: 0.1,
          roughness: 0.85,
        });
        materials.push(interiorMaterial);

        // Dark Accents (grills, wipers, underbody diffusers, exhaust shrouds)
        const darkAccentsMaterial = new THREE.MeshStandardMaterial({
          color: 0x191a1d,
          metalness: 0.3,
          roughness: 0.72,
        });
        materials.push(darkAccentsMaterial);

        // Crisp Projector Headlights & Translucent Taillights (Visible without washing out car)
        const headLightMaterial = new THREE.MeshStandardMaterial({
          color: 0xcfd6dc,
          emissive: 0x252a30,
          emissiveIntensity: 0.25,
          roughness: 0.2,
          metalness: 0.8,
        });
        const tailLightMaterial = new THREE.MeshStandardMaterial({
          color: 0x880005,
          emissive: 0x550003,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.1,
        });
        materials.push(headLightMaterial, tailLightMaterial);

        // Traverse scene and assign precise PBR automotive materials by exact component name
        carScene.traverse((child) => {
          if (!child.isMesh) return;
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.geometry) geometries.push(child.geometry);

          const name = child.name || '';
          if (name === 'body') {
            child.material = bodyMaterial;
          } else if (name.startsWith('rim_') || name === 'wheel') {
            child.material = rimMaterial;
          } else if (name === 'trim') {
            child.material = trimMaterial;
          } else if (name === 'glass') {
            child.material = glassMaterial;
          } else if (name === 'lights_red' || name === 'steering_red_lights') {
            child.material = tailLightMaterial;
          } else if (name === 'lights' || name === 'leds') {
            child.material = headLightMaterial;
          } else if (name === 'brakes' || name === 'brake') {
            child.material = brakeMaterial;
          } else if (name === 'tire') {
            child.material = tireMaterial;
          } else if (name.includes('interior') || name === 'leather' || name === 'carpet' || name.includes('steering_')) {
            child.material = interiorMaterial;
          } else if (name === 'plastic_gray' || name === 'metal' || name === 'grills' || name === 'wipers' || name.includes('carbon') || name === 'blue' || name === 'yellow_trim' || name === 'centre') {
            child.material = darkAccentsMaterial;
          }
        });

        // Ferrari 458 GLB hierarchy setup:
        // Rotate 180 deg around Y so front of car faces PlayPal's forward direction (+Z)
        const carBody = new THREE.Group();
        carBody.name = 'RealisticCarBody';
        carBody.rotation.y = Math.PI;

        // Collect wheel groups before detaching
        const wheelFL = carScene.getObjectByName('wheel_fl');
        const wheelFR = carScene.getObjectByName('wheel_fr');
        const wheelRL = carScene.getObjectByName('wheel_rl');
        const wheelRR = carScene.getObjectByName('wheel_rr');

        // Main chassis/body node
        const mainNode = carScene.getObjectByName('main') || carScene;
        carBody.add(mainNode);
        root.add(carBody);

        // Wire wheels to steering pivots & spin containers
        // Note: 180 deg Y rotation maps:
        // Original wheel_fr (-Z, +X) -> Front Left in PlayPal (+Z, -X)
        // Original wheel_fl (-Z, -X) -> Front Right in PlayPal (+Z, +X)
        // Original wheel_rr (+Z, +X) -> Rear Left in PlayPal (-Z, -X)
        // Original wheel_rl (+Z, -X) -> Rear Right in PlayPal (-Z, +X)
        const mountWheel = (sourceWheel, targetContainer) => {
          if (!sourceWheel) return;
          targetContainer.clear(); // Remove temporary procedural wheel
          sourceWheel.position.set(0, 0, 0);
          sourceWheel.rotation.set(0, 0, 0);
          targetContainer.add(sourceWheel);
        };

        if (wheelFR) mountWheel(wheelFR, frontLeftWheel);
        if (wheelFL) mountWheel(wheelFL, frontRightWheel);
        if (wheelRR) mountWheel(wheelRR, rearLeftWheel);
        if (wheelRL) mountWheel(wheelRL, rearRightWheel);

        // Remove temporary procedural fallback
        if (fallbackMesh && fallbackMesh.parent) {
          fallbackMesh.parent.remove(fallbackMesh);
        }

        applyColor(currentColor);

        if (typeof onLoaded === 'function') {
          onLoaded();
        }
      } catch (err) {
        console.warn('[VehicleModel] Error initializing realistic car GLB:', err);
        if (typeof onLoaded === 'function') {
          onLoaded();
        }
      }
    },
    (err) => {
      console.warn('[VehicleModel] Fallback to procedural sports car:', err);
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
