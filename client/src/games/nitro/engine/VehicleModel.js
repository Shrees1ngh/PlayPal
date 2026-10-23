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

let sharedContactShadowTexture = null;

function getCarContactShadowTexture() {
  if (sharedContactShadowTexture) return sharedContactShadowTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 512, 512);

  // 1. Broad chassis ground ambient occlusion (elliptical gradient under vehicle center)
  // Scaled to fit Ferrari 1.94m width x 4.53m length
  const chassisGrad = ctx.createRadialGradient(256, 256, 35, 256, 256, 230);
  chassisGrad.addColorStop(0.0, 'rgba(10, 12, 16, 0.72)');
  chassisGrad.addColorStop(0.35, 'rgba(10, 12, 16, 0.48)');
  chassisGrad.addColorStop(0.70, 'rgba(10, 12, 16, 0.20)');
  chassisGrad.addColorStop(0.92, 'rgba(10, 12, 16, 0.04)');
  chassisGrad.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');

  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(0.82, 1.0);
  ctx.beginPath();
  ctx.arc(0, 0, 230, 0, Math.PI * 2);
  ctx.fillStyle = chassisGrad;
  ctx.fill();
  ctx.restore();

  // 2. High-density contact patches under the 4 tire footprints
  // Note: Three.js PlaneGeometry with rotateX(-PI/2) maps bottom of texture (ty = 512) to +Z (Front)
  // and top of texture (ty = 0) to -Z (Rear).
  // Ferrari wheelbase (+1.155m front, -1.495m rear, center -0.17m):
  // Front tires (+1.325m from shadow center): ty = 386.5
  // Rear tires (-1.325m from shadow center): ty = 125.5
  const tireCoords = [
    [78, 386.5],   // Front Left
    [434, 386.5],  // Front Right
    [78, 125.5],   // Rear Left
    [434, 125.5],  // Rear Right
  ];

  tireCoords.forEach(([tx, ty]) => {
    const tireGrad = ctx.createRadialGradient(tx, ty, 6, tx, ty, 44);
    tireGrad.addColorStop(0.0, 'rgba(6, 8, 10, 0.88)');
    tireGrad.addColorStop(0.40, 'rgba(8, 10, 12, 0.60)');
    tireGrad.addColorStop(0.75, 'rgba(10, 12, 16, 0.16)');
    tireGrad.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');

    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(0.70, 1.0);
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fillStyle = tireGrad;
    ctx.fill();
    ctx.restore();
  });

  sharedContactShadowTexture = new THREE.CanvasTexture(canvas);
  sharedContactShadowTexture.wrapS = THREE.ClampToEdgeWrapping;
  sharedContactShadowTexture.wrapT = THREE.ClampToEdgeWrapping;
  return sharedContactShadowTexture;
}

/**
 * Creates high-fidelity sports car model (Ferrari 458 Italia)
 * Compatible with Vehicle.js & RivalVehicle.js:
 * { root, chassisGroup, frontLeftPivot, frontRightPivot, frontLeftWheel, frontRightWheel,
 *   rearLeftWheel, rearRightWheel, flameL, flameR, nitroFlameMaterial,
 *   underglowLight, setColor, materials, geometries }
 */
export function createVehicleModel({
  primaryColor = '#FF0055',
  stripeColor1 = '#f5f5f7',
  stripeColor2 = '#ff6b2b',
  isOpponent = false,
  onLoaded = null,
} = {}) {
  const root = new THREE.Group();
  root.name = isOpponent ? 'OpponentVehicleRoot' : 'PlayerVehicleRoot';

  // chassisGroup isolates body pitch and roll movements from the ground contact shadow plane
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'ChassisGroup';
  root.add(chassisGroup);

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

  // Mount procedural fallback into chassisGroup initially
  const fallbackMesh = buildProceduralSportsCar(chassisGroup, geometries, materials, bodyPaintMaterials, currentColor);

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
  chassisGroup.add(flameL);
  chassisGroup.add(flameR);

  // Ground Underglow (Subtle in daytime, strictly directed downward onto tarmac)
  const underglowColor = isOpponent ? 0xffaa00 : 0x00d4ff;
  const underglowLight = new THREE.PointLight(underglowColor, 0.10, 2.2, 2.5);
  underglowLight.position.set(0, 0.04, 0);
  root.add(underglowLight);

  // Believable Soft Contact Shadow Plane under Chassis and Tires
  // Centered at z = -0.17 (exact midpoint of Ferrari wheelbase) and y = 0.026 (safe from Z-fighting with y = 0.020 road)
  // Attached to root (yaw only), completely isolated from chassis pitch and roll
  const shadowTex = getCarContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.4, 5.2);
  geometries.push(shadowGeo);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  materials.push(shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.026, -0.17); // Aligned with wheel contact plane and wheelbase midpoint
  contactShadow.renderOrder = 3;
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
        // Realistic dielectric basecoat (metalness 0.10) with protective lacquer clearcoat
        // Eliminates rear deck specular blowout caused by false 90% metalness
        const bodyMaterial = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(currentColor),
          metalness: 0.10,
          roughness: 0.34,
          clearcoat: 0.85,
          clearcoatRoughness: 0.06,
          reflectivity: 0.50,
          envMapIntensity: 0.40,
        });
        materials.push(bodyMaterial);
        bodyPaintMaterials.push(bodyMaterial);

        // Machined Alloy Rim Material
        const rimMaterial = new THREE.MeshStandardMaterial({
          color: 0xd8dde4,
          metalness: 0.90,
          roughness: 0.30,
          envMapIntensity: 0.60,
        });
        materials.push(rimMaterial);

        // Tinted Automotive Glass Material (Windshield & Rear Engine Deck Glass)
        // Clean alpha-blended smoke tint without transmission blowout
        const glassMaterial = new THREE.MeshPhysicalMaterial({
          color: 0x111620,
          metalness: 0.08,
          roughness: 0.08,
          transparent: true,
          opacity: 0.68,
          reflectivity: 0.50,
          envMapIntensity: 0.35,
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
          metalness: 0.6,
          roughness: 0.50,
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

        // Machined Engine Block & Rear Deck Mechanicals (prevents unmapped bright white chrome under rear glass)
        const chromeMaterial = new THREE.MeshStandardMaterial({
          color: 0x2a2d34,
          metalness: 0.82,
          roughness: 0.38,
          envMapIntensity: 0.40,
        });
        materials.push(chromeMaterial);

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
          } else if (name === 'chrome' || name === 'nuts') {
            child.material = chromeMaterial;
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
        chassisGroup.add(carBody);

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
    chassisGroup,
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
