import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * High-Fidelity PBR Canyon Highway & Sunset Environment
 * Features procedural PBR asphalt (diffuse, normal, and roughness maps),
 * retro-reflective lit road markings, corrugated W-beam guardrails,
 * stratified canyon rock formations, instanced roadside boulders (1 draw call),
 * and dynamic player-tracking shadow maps.
 */
/**
 * Factory helper for independent per-vehicle track telemetry and collision cache.
 * Prevents multiple racing vehicles from thrashing each other's cached spline coordinates.
 */
export function createTrackTelemetryCache() {
  return {
    cachedT: 0,
    hasCachedT: false,
    lastQueryPos: new THREE.Vector3(-999999, -999999, -999999),
    telemetryResult: {
      t: 0,
      trackPoint: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      binormal: new THREE.Vector3(),
      lateralDist: 0,
      isOffRoad: false,
      isWallCollision: false,
    },
    collisionResult: {
      collided: false,
      clampedX: 0,
      clampedZ: 0,
      normalX: 0,
      normalZ: 0,
      tangentHeading: 0,
      lateralDist: 0,
      maxAllowedDist: 0,
    },
  };
}

/**
 * High-Fidelity PBR Canyon Highway & Sunset Environment
 * Features procedural PBR asphalt (diffuse, normal, and roughness maps),
 * retro-reflective lit road markings, corrugated W-beam guardrails,
 * stratified canyon rock formations, instanced roadside boulders (1 draw call),
 * and dynamic player-tracking shadow maps.
 */
export class CanyonTrack {
  constructor(scene) {
    this.scene = scene;
    this.disposables = [];
    this.textures = [];
    this.roadWidth = 14.0; // 14m wide asphalt highway
    this.trackLength = 0;

    // Performance & Vector Reuse
    this._tempPos = new THREE.Vector3();
    this._tempSplinePt = new THREE.Vector3();
    this._tempCandidatePt = new THREE.Vector3();
    this._toCar = new THREE.Vector3();
    this._binormal = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);

    // Default internal fallback cache (used when caller does not provide independent cache)
    this._defaultCache = createTrackTelemetryCache();

    this.init();
  }

  // Backward compatibility getters/setters for legacy callers
  get _cachedT() { return this._defaultCache.cachedT; }
  set _cachedT(v) { this._defaultCache.cachedT = v; }
  get _hasCachedT() { return this._defaultCache.hasCachedT; }
  set _hasCachedT(v) { this._defaultCache.hasCachedT = v; }
  get _lastQueryPos() { return this._defaultCache.lastQueryPos; }
  get _telemetryResult() { return this._defaultCache.telemetryResult; }
  get _collisionResult() { return this._defaultCache.collisionResult; }

  resetTelemetryCache(initialT = 0, cache = null) {
    const c = cache || this._defaultCache;
    c.cachedT = initialT;
    c.hasCachedT = true;
    c.lastQueryPos.set(-999999, -999999, -999999);
  }

  getMinimapPoints() {
    if (!this._minimapPoints && this.curve) {
      const raw = this.curve.getPoints(90);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      raw.forEach((p) => {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      });
      const rangeX = maxX - minX || 1;
      const rangeZ = maxZ - minZ || 1;
      const pad = 12;
      const w = 160 - pad * 2;
      const h = 160 - pad * 2;
      this._minimapPoints = raw.map((p) => ({
        x: Number((pad + ((p.x - minX) / rangeX) * w).toFixed(1)),
        y: Number((pad + ((maxZ - p.z) / rangeZ) * h).toFixed(1)),
      }));
      this._minimapBounds = { minX, maxX, minZ, maxZ, rangeX, rangeZ, pad, w, h };
    }
    return this._minimapPoints || [];
  }

  getMinimapCoord(pos) {
    if (!pos) return { x: 80, y: 80 };
    if (!this._minimapBounds) this.getMinimapPoints();
    if (!this._minimapBounds) return { x: 80, y: 80 };
    const { minX, maxZ, rangeX, rangeZ, pad, w, h } = this._minimapBounds;
    const x = pad + ((pos.x - minX) / rangeX) * w;
    const y = pad + ((maxZ - pos.z) / rangeZ) * h;
    return {
      x: Number(Math.max(pad, Math.min(160 - pad, x)).toFixed(1)),
      y: Number(Math.max(pad, Math.min(160 - pad, y)).toFixed(1)),
    };
  }

  trackDisposable(obj) {
    if (!obj) return;
    if (obj.geometry) this.disposables.push(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => this.disposables.push(m));
      } else {
        this.disposables.push(obj.material);
      }
    }
  }

  init() {
    this.createPBRTextures();
    this.createTrackSpline();
    this.createRoadMesh();
    this.createGuardrails();
    this.createCanyonMountains();
    this.createSunsetLighting();
    this.createSunsetSky();
  }

  /**
   * Loads verified CC0 PBR textures for asphalt road surface and alpine terrain
   * (Albedo, normal, roughness maps from Poly Haven) with procedural fallback.
   */
  createPBRTextures() {
    const texLoader = new THREE.TextureLoader();

    // 1. Authentic PBR Asphalt Material (Poly Haven CC0)
    // Physically scaled for an 800m circuit: 4 tiles across 14m width (~3.5m / tile)
    this.asphaltDiffMap = texLoader.load('/textures/road/asphalt_diff.jpg');
    this.asphaltDiffMap.wrapS = THREE.RepeatWrapping;
    this.asphaltDiffMap.wrapT = THREE.RepeatWrapping;
    this.asphaltDiffMap.repeat.set(4, 240);
    this.textures.push(this.asphaltDiffMap);

    this.asphaltNormMap = texLoader.load('/textures/road/asphalt_nor.jpg');
    this.asphaltNormMap.wrapS = THREE.RepeatWrapping;
    this.asphaltNormMap.wrapT = THREE.RepeatWrapping;
    this.asphaltNormMap.repeat.set(4, 240);
    this.textures.push(this.asphaltNormMap);

    this.asphaltRoughMap = texLoader.load('/textures/road/asphalt_rough.jpg');
    this.asphaltRoughMap.wrapS = THREE.RepeatWrapping;
    this.asphaltRoughMap.wrapT = THREE.RepeatWrapping;
    this.asphaltRoughMap.repeat.set(4, 240);
    this.textures.push(this.asphaltRoughMap);

    // 2. Alpine Terrain PBR Material (Poly Haven CC0)
    this.terrainDiffMap = texLoader.load('/textures/terrain/terrain_diff.jpg');
    this.terrainDiffMap.wrapS = THREE.RepeatWrapping;
    this.terrainDiffMap.wrapT = THREE.RepeatWrapping;
    this.terrainDiffMap.repeat.set(60, 60);
    this.textures.push(this.terrainDiffMap);

    this.terrainNormMap = texLoader.load('/textures/terrain/terrain_nor.jpg');
    this.terrainNormMap.wrapS = THREE.RepeatWrapping;
    this.terrainNormMap.wrapT = THREE.RepeatWrapping;
    this.terrainNormMap.repeat.set(60, 60);
    this.textures.push(this.terrainNormMap);

    this.terrainRoughMap = texLoader.load('/textures/terrain/terrain_rough.jpg');
    this.terrainRoughMap.wrapS = THREE.RepeatWrapping;
    this.terrainRoughMap.wrapT = THREE.RepeatWrapping;
    this.terrainRoughMap.repeat.set(60, 60);
    this.textures.push(this.terrainRoughMap);
  }


  createTrackSpline() {
    const points = [
      new THREE.Vector3(0, 0, 0),         // Start line (center straight, heading forward +Z)
      new THREE.Vector3(0, 0, 100),       // Front straight high speed
      new THREE.Vector3(30, 2, 180),      // Turn 1: Fast sweeping right
      new THREE.Vector3(110, 4, 230),     // Turn 2: Alpine hillclimb
      new THREE.Vector3(220, 5, 230),     // Turn 3: High canyon crest
      new THREE.Vector3(310, 4, 180),     // Turn 4: Scenic ridge
      new THREE.Vector3(380, 2, 100),     // Turn 5: Fast sweeping descent
      new THREE.Vector3(410, 0, 0),       // Turn 6: Eastern bend
      new THREE.Vector3(370, -2, -100),   // Turn 7: Downhill canyon straight
      new THREE.Vector3(270, -3, -190),   // Turn 8: Lower valley sweep
      new THREE.Vector3(140, -1, -220),   // Turn 9: South valley
      new THREE.Vector3(0, 1, -200),      // Turn 10: South pass
      new THREE.Vector3(-120, 3, -160),   // Turn 11: West mountain climb
      new THREE.Vector3(-210, 5, -80),    // Turn 12: High cliffside sweep
      new THREE.Vector3(-240, 4, 20),     // Turn 13: Western ridge
      new THREE.Vector3(-210, 3, 110),    // Turn 14: North mountain descent
      new THREE.Vector3(-140, 2, 140),    // Turn 15: Upper infield turn
      new THREE.Vector3(-90, 1, 90),      // Turn 16: Infield sweep
      new THREE.Vector3(-70, 0, 0),       // Turn 17: Sweeping south
      new THREE.Vector3(-70, 0, -80),     // Turn 18: Southbound run
      new THREE.Vector3(-40, 0, -120),    // Turn 19: Turn onto front stretch
      new THREE.Vector3(0, 0, -80),       // Turn 20: Aligning straight onto start line
    ];

    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.sampleCount = 420;
    this.curvePoints = this.curve.getPoints(this.sampleCount);
    this.trackLength = this.curve.getLength();

    // Fast, zero-allocation coarse sample lookup tables for O(1) spline searches
    const sampleTotal = this.curvePoints.length;
    this._sampleX = new Float32Array(sampleTotal);
    this._sampleZ = new Float32Array(sampleTotal);
    this._sampleT = new Float32Array(sampleTotal);
    for (let i = 0; i < sampleTotal; i++) {
      this._sampleX[i] = this.curvePoints[i].x;
      this._sampleZ[i] = this.curvePoints[i].z;
      this._sampleT[i] = (i / this.sampleCount) % 1;
    }
  }

  createRoadMesh() {
    const segments = this.sampleCount;
    const halfW = this.roadWidth / 2;

    // Realistic PBR Asphalt Material - Matte, deep slate, non-metallic
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x484b54,
      map: this.asphaltDiffMap,
      normalMap: this.asphaltNormMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: this.asphaltRoughMap,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.trackDisposable({ material: asphaltMat });

    // Highway Markings - Matte realistic road paint (no blinding specular glare)
    const yellowLineMat = new THREE.MeshStandardMaterial({
      color: 0xcc9216,
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: yellowLineMat });

    const whiteLineMat = new THREE.MeshStandardMaterial({
      color: 0xc6cbd6,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: whiteLineMat });

    const shoulderMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.03,
    });
    this.trackDisposable({ material: shoulderMat });

    // Vertex buffer arrays
    const roadVerts = [];
    const roadNorms = [];
    const roadUvs = [];
    const roadIndices = [];

    const yellowVertsL = [];
    const yellowVertsR = [];
    const yellowIndicesL = [];
    const yellowIndicesR = [];

    const whiteVertsL = [];
    const whiteVertsR = [];
    const whiteIndicesL = [];
    const whiteIndicesR = [];

    const shoulderVerts = [];
    const shoulderIndices = [];

    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const pt = this.curve.getPointAt(t % 1);
      const tangent = this.curve.getTangentAt(t % 1).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const roadL = pt.clone().addScaledVector(binormal, -halfW);
      const roadR = pt.clone().addScaledVector(binormal, halfW);

      const vi = i * 2;
      roadVerts.push(roadL.x, roadL.y + 0.02, roadL.z);
      roadVerts.push(roadR.x, roadR.y + 0.02, roadR.z);

      roadNorms.push(0, 1, 0, 0, 1, 0);
      roadUvs.push(0, t, 1, t);

      if (i < segments) {
        roadIndices.push(vi, vi + 1, vi + 2);
        roadIndices.push(vi + 1, vi + 3, vi + 2);
      }

      // Yellow Center Divider Lines (Double yellow lines with gap)
      const yL1 = pt.clone().addScaledVector(binormal, -0.26);
      const yL2 = pt.clone().addScaledVector(binormal, -0.08);
      yellowVertsL.push(yL1.x, yL1.y + 0.038, yL1.z, yL2.x, yL2.y + 0.038, yL2.z);

      const yR1 = pt.clone().addScaledVector(binormal, 0.08);
      const yR2 = pt.clone().addScaledVector(binormal, 0.26);
      yellowVertsR.push(yR1.x, yR1.y + 0.038, yR1.z, yR2.x, yR2.y + 0.038, yR2.z);

      if (i < segments) {
        yellowIndicesL.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
        yellowIndicesR.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      }

      // White Outer Shoulder Edge Lines
      const wL1 = pt.clone().addScaledVector(binormal, -halfW + 0.25);
      const wL2 = pt.clone().addScaledVector(binormal, -halfW + 0.55);
      whiteVertsL.push(wL1.x, wL1.y + 0.038, wL1.z, wL2.x, wL2.y + 0.038, wL2.z);

      const wR1 = pt.clone().addScaledVector(binormal, halfW - 0.55);
      const wR2 = pt.clone().addScaledVector(binormal, halfW - 0.25);
      whiteVertsR.push(wR1.x, wR1.y + 0.038, wR1.z, wR2.x, wR2.y + 0.038, wR2.z);

      if (i < segments) {
        whiteIndicesL.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
        whiteIndicesR.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      }

      // Road Shoulders: High-fidelity FIA 3D beveled racing kerb
      const isRed = Math.floor(t * 160) % 2 === 0;
      const cr = isRed ? 0.82 : 0.96;
      const cg = isRed ? 0.12 : 0.96;
      const cb = isRed ? 0.12 : 0.98;

      // Left curb profile: road edge -> crown bevel -> outer drop -> verge apron
      const sL0 = roadL;
      const sL1 = pt.clone().addScaledVector(binormal, -halfW - 0.35);
      const sL2 = pt.clone().addScaledVector(binormal, -halfW - 1.15);
      const sL3 = pt.clone().addScaledVector(binormal, -halfW - 1.55);

      // Right curb profile: road edge -> crown bevel -> outer drop -> verge apron
      const sR0 = roadR;
      const sR1 = pt.clone().addScaledVector(binormal, halfW + 0.35);
      const sR2 = pt.clone().addScaledVector(binormal, halfW + 1.15);
      const sR3 = pt.clone().addScaledVector(binormal, halfW + 1.55);

      const svi = i * 8;
      shoulderVerts.push(
        sL0.x, sL0.y + 0.020, sL0.z, // inside road junction
        sL1.x, sL1.y + 0.058, sL1.z, // raised crown bevel (+5.8cm)
        sL2.x, sL2.y + 0.030, sL2.z, // outer bevel drop
        sL3.x, sL3.y + 0.012, sL3.z, // verge apron

        sR0.x, sR0.y + 0.020, sR0.z,
        sR1.x, sR1.y + 0.058, sR1.z,
        sR2.x, sR2.y + 0.030, sR2.z,
        sR3.x, sR3.y + 0.012, sR3.z
      );

      if (!this._shoulderColors) this._shoulderColors = [];
      const cr_dark = cr * 0.88, cg_dark = cg * 0.88, cb_dark = cb * 0.88;
      this._shoulderColors.push(
        cr, cg, cb,
        cr, cg, cb,
        cr_dark, cg_dark, cb_dark,
        0.28, 0.35, 0.24,

        cr, cg, cb,
        cr, cg, cb,
        cr_dark, cg_dark, cb_dark,
        0.28, 0.35, 0.24
      );

      if (i < segments) {
        // Left curb 3 quad strips
        for (let k = 0; k < 3; k++) {
          shoulderIndices.push(svi + k, svi + k + 1, svi + 8 + k);
          shoulderIndices.push(svi + k + 1, svi + 8 + k + 1, svi + 8 + k);
        }
        // Right curb 3 quad strips
        for (let k = 0; k < 3; k++) {
          shoulderIndices.push(svi + 4 + k, svi + 4 + k + 1, svi + 8 + 4 + k);
          shoulderIndices.push(svi + 4 + k + 1, svi + 8 + 4 + k + 1, svi + 8 + 4 + k);
        }
      }
    }

    // Build Road Surface Mesh
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorms, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);
    this.trackDisposable(roadMesh);

    // Build Centerline Meshes
    const yellowGeoL = new THREE.BufferGeometry();
    yellowGeoL.setAttribute('position', new THREE.Float32BufferAttribute(yellowVertsL, 3));
    yellowGeoL.setIndex(yellowIndicesL);
    yellowGeoL.computeVertexNormals();
    const yellowMeshL = new THREE.Mesh(yellowGeoL, yellowLineMat);
    this.scene.add(yellowMeshL);
    this.trackDisposable(yellowMeshL);

    const yellowGeoR = new THREE.BufferGeometry();
    yellowGeoR.setAttribute('position', new THREE.Float32BufferAttribute(yellowVertsR, 3));
    yellowGeoR.setIndex(yellowIndicesR);
    yellowGeoR.computeVertexNormals();
    const yellowMeshR = new THREE.Mesh(yellowGeoR, yellowLineMat);
    this.scene.add(yellowMeshR);
    this.trackDisposable(yellowMeshR);

    // Build Edge Lines
    const whiteGeoL = new THREE.BufferGeometry();
    whiteGeoL.setAttribute('position', new THREE.Float32BufferAttribute(whiteVertsL, 3));
    whiteGeoL.setIndex(whiteIndicesL);
    whiteGeoL.computeVertexNormals();
    const whiteMeshL = new THREE.Mesh(whiteGeoL, whiteLineMat);
    this.scene.add(whiteMeshL);
    this.trackDisposable(whiteMeshL);

    const whiteGeoR = new THREE.BufferGeometry();
    whiteGeoR.setAttribute('position', new THREE.Float32BufferAttribute(whiteVertsR, 3));
    whiteGeoR.setIndex(whiteIndicesR);
    whiteGeoR.computeVertexNormals();
    const whiteMeshR = new THREE.Mesh(whiteGeoR, whiteLineMat);
    this.scene.add(whiteMeshR);
    this.trackDisposable(whiteMeshR);

    // Build Shoulder Apron with vertex colors
    const shoulderGeo = new THREE.BufferGeometry();
    shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderVerts, 3));
    shoulderGeo.setAttribute('color', new THREE.Float32BufferAttribute(this._shoulderColors || [], 3));
    shoulderGeo.setIndex(shoulderIndices);
    shoulderGeo.computeVertexNormals();
    const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
    shoulderMesh.receiveShadow = true;
    this.scene.add(shoulderMesh);
    this.trackDisposable(shoulderMesh);

    // Build Chequered Start / Finish Line Ribbon across the road
    const sfCanvas = document.createElement('canvas');
    sfCanvas.width = 256;
    sfCanvas.height = 64;
    const sfCtx = sfCanvas.getContext('2d');
    const cols = 16, rows = 4;
    const cw = 256 / cols, ch = 64 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        sfCtx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#14171d';
        sfCtx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
    const sfTex = new THREE.CanvasTexture(sfCanvas);
    sfTex.wrapS = THREE.ClampToEdgeWrapping;
    sfTex.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.push(sfTex);

    const sfMat = new THREE.MeshStandardMaterial({
      map: sfTex,
      roughness: 0.85,
      metalness: 0.0,
      transparent: true,
      opacity: 0.95,
    });
    this.trackDisposable({ material: sfMat });

    const pt0 = this.curve.getPointAt(0);
    const tan0 = this.curve.getTangentAt(0).normalize();
    const bin0 = new THREE.Vector3().crossVectors(tan0, up).normalize();
    const sfL_rear = pt0.clone().addScaledVector(bin0, -halfW).addScaledVector(tan0, -1.8);
    const sfR_rear = pt0.clone().addScaledVector(bin0, halfW).addScaledVector(tan0, -1.8);
    const sfL_front = pt0.clone().addScaledVector(bin0, -halfW).addScaledVector(tan0, 1.8);
    const sfR_front = pt0.clone().addScaledVector(bin0, halfW).addScaledVector(tan0, 1.8);

    const sfGeo = new THREE.BufferGeometry();
    sfGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      sfL_rear.x, sfL_rear.y + 0.032, sfL_rear.z,
      sfR_rear.x, sfR_rear.y + 0.032, sfR_rear.z,
      sfL_front.x, sfL_front.y + 0.032, sfL_front.z,
      sfR_front.x, sfR_front.y + 0.032, sfR_front.z,
    ], 3));
    sfGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    sfGeo.setIndex([0, 1, 2, 1, 3, 2]);
    sfGeo.computeVertexNormals();
    const sfMesh = new THREE.Mesh(sfGeo, sfMat);
    sfMesh.receiveShadow = true;
    this.scene.add(sfMesh);
    this.trackDisposable(sfMesh);
  }

  /**
   * Adds galvanized steel W-beam guardrails right along the outer edge of the shoulder
   * Double-sided so both rails are 100% visible from every viewing angle
   */
  createGuardrails() {
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xc8d2de, // Authentic galvanized zinc steel
      metalness: 0.86,
      roughness: 0.28,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: railMat });

    const postMat = new THREE.MeshStandardMaterial({
      color: 0x3c424d, // Dark galvanized structural steel posts
      metalness: 0.80,
      roughness: 0.45,
    });
    this.trackDisposable({ material: postMat });

    const railSegments = this.sampleCount;
    const halfW = this.roadWidth / 2;
    const up = new THREE.Vector3(0, 1, 0);

    const railVertsL = [];
    const railIndicesL = [];
    const railVertsR = [];
    const railIndicesR = [];

    // Continuous 3D W-Beam Corrugated Profile: 5 cross-section vertices per segment
    const profileOffsets = [
      { y: 0.82, d: -0.04 },
      { y: 0.70, d: 0.06 },
      { y: 0.58, d: -0.03 },
      { y: 0.46, d: 0.06 },
      { y: 0.34, d: -0.04 },
    ];

    for (let i = 0; i <= railSegments; i++) {
      const t = i / railSegments;
      const pt = this.curve.getPointAt(t % 1);
      const tangent = this.curve.getTangentAt(t % 1).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const baseL = pt.clone().addScaledVector(binormal, -halfW - 1.25);
      const baseR = pt.clone().addScaledVector(binormal, halfW + 1.25);

      const vi = i * 5;

      for (let p = 0; p < 5; p++) {
        const prof = profileOffsets[p];
        const vL = baseL.clone().addScaledVector(binormal, prof.d);
        railVertsL.push(vL.x, vL.y + prof.y, vL.z);

        const vR = baseR.clone().addScaledVector(binormal, -prof.d);
        railVertsR.push(vR.x, vR.y + prof.y, vR.z);
      }

      if (i < railSegments) {
        for (let p = 0; p < 4; p++) {
          const a = vi + p;
          const b = vi + p + 1;
          const c = vi + 5 + p;
          const d = vi + 5 + p + 1;

          railIndicesL.push(a, b, c);
          railIndicesL.push(b, d, c);

          railIndicesR.push(a, c, b);
          railIndicesR.push(b, c, d);
        }
      }
    }

    const railGeoL = new THREE.BufferGeometry();
    railGeoL.setAttribute('position', new THREE.Float32BufferAttribute(railVertsL, 3));
    railGeoL.setIndex(railIndicesL);
    railGeoL.computeVertexNormals();
    const railMeshL = new THREE.Mesh(railGeoL, railMat);
    railMeshL.castShadow = true;
    railMeshL.receiveShadow = true;
    this.scene.add(railMeshL);
    this.trackDisposable(railMeshL);

    const railGeoR = new THREE.BufferGeometry();
    railGeoR.setAttribute('position', new THREE.Float32BufferAttribute(railVertsR, 3));
    railGeoR.setIndex(railIndicesR);
    railGeoR.computeVertexNormals();
    const railMeshR = new THREE.Mesh(railGeoR, railMat);
    railMeshR.castShadow = true;
    railMeshR.receiveShadow = true;
    this.scene.add(railMeshR);
    this.trackDisposable(railMeshR);

    // Guardrail Support Posts using InstancedMesh (140 pairs = 280 posts along the 800m circuit)
    const postCount = 140;
    const postGeo = new THREE.BoxGeometry(0.12, 0.95, 0.12);
    const postInstanced = new THREE.InstancedMesh(postGeo, postMat, postCount * 2);
    postInstanced.castShadow = true;
    postInstanced.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let p = 0; p < postCount; p++) {
      const t = p / postCount;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const pL = pt.clone().addScaledVector(binormal, -halfW - 1.25);
      dummy.position.set(pL.x, pL.y + 0.42, pL.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInstanced.setMatrixAt(p, dummy.matrix);

      const pR = pt.clone().addScaledVector(binormal, halfW + 1.25);
      dummy.position.set(pR.x, pR.y + 0.42, pR.z);
      dummy.updateMatrix();
      postInstanced.setMatrixAt(postCount + p, dummy.matrix);
    }

    postInstanced.instanceMatrix.needsUpdate = true;
    this.scene.add(postInstanced);
    this.trackDisposable(postInstanced);

    // High-visibility retroreflector markers on posts (Amber on right, white on left)
    const refMatR = new THREE.MeshStandardMaterial({
      color: 0xff9900,
      emissive: 0xaa5500,
      emissiveIntensity: 0.6,
      roughness: 0.25,
      metalness: 0.8,
    });
    this.trackDisposable({ material: refMatR });

    const refMatL = new THREE.MeshStandardMaterial({
      color: 0xedf2f7,
      emissive: 0x8898aa,
      emissiveIntensity: 0.5,
      roughness: 0.25,
      metalness: 0.8,
    });
    this.trackDisposable({ material: refMatL });

    const refGeo = new THREE.BoxGeometry(0.06, 0.16, 0.03);
    const refInstL = new THREE.InstancedMesh(refGeo, refMatL, postCount);
    const refInstR = new THREE.InstancedMesh(refGeo, refMatR, postCount);

    for (let p = 0; p < postCount; p++) {
      const t = p / postCount;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const pL = pt.clone().addScaledVector(binormal, -halfW - 1.25);
      dummy.position.set(pL.x, pL.y + 0.68, pL.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      refInstL.setMatrixAt(p, dummy.matrix);

      const pR = pt.clone().addScaledVector(binormal, halfW + 1.25);
      dummy.position.set(pR.x, pR.y + 0.68, pR.z);
      dummy.updateMatrix();
      refInstR.setMatrixAt(p, dummy.matrix);
    }
    refInstL.instanceMatrix.needsUpdate = true;
    refInstR.instanceMatrix.needsUpdate = true;
    this.scene.add(refInstL);
    this.scene.add(refInstR);
    this.trackDisposable(refInstL);
    this.trackDisposable(refInstR);
  }

  createCanyonMountains() {
    this.createTerrain();
    this.createVegetationEnvironment();
    this.createHorizonMountainPanorama();
    this.createInstancedBoulders();
  }

  // Alias for backward compatibility
  createAlpinePineTrees() {
    this.createVegetationEnvironment();
  }

  getGroundY(x, z) {
    const S = this.groundSamples;
    let best = 1e12;
    let by = 0;
    for (let i = 0; i < S.length; i += 3) {
      const dx = S[i] - x;
      const dz = S[i + 2] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; by = S[i + 1]; }
    }
    const d = Math.sqrt(best);
    const flatDist = this.roadWidth / 2 + 5.5; // Flat verge 5.5m past road edge (preserved)
    const fadeDist = 60.0;                    // Hermite transition to rolling hills over 60m
    let t = Math.min(1, Math.max(0, (d - flatDist) / fadeDist));
    t = t * t * (3 - 2 * t);

    const b = this.terrainBounds;
    const edge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
    let e = Math.min(1, Math.max(0, edge / 75));
    e = e * e * (3 - 2 * e);

    const hills =
      (Math.sin(x * 0.012 + 1.2) * Math.cos(z * 0.014) * 8.5 +
       Math.sin(x * 0.024 + z * 0.018) * 4.2 +
       Math.cos(x * 0.038 - z * 0.031) * 2.1) * t * e;

    return (by - 0.06) + hills;
  }

  createTerrain() {
    this.groundSamples = [];
    const pts = this.curve.getSpacedPoints(750);
    pts.forEach((p) => this.groundSamples.push(p.x, p.y, p.z));

    const minX = -450, maxX = 560, minZ = -360, maxZ = 370, cell = 4;
    this.terrainBounds = { minX, maxX, minZ, maxZ };

    const nx = Math.ceil((maxX - minX) / cell);
    const nz = Math.ceil((maxZ - minZ) / cell);
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, nx, nz);
    geo.rotateX(-Math.PI / 2);
    geo.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const turfDeep = new THREE.Color(0x2d4824);
    const turfMeadow = new THREE.Color(0x3e652d);
    const turfLoam = new THREE.Color(0x283b20);
    const turfRidge = new THREE.Color(0x5a4f3d);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getGroundY(x, z);
      pos.setY(i, y);

      const n1 = 0.5 + 0.5 * Math.sin(x * 0.035) * Math.cos(z * 0.032 + 0.8);
      const n2 = 0.5 + 0.5 * Math.sin(x * 0.082 + 1.5) * Math.cos(z * 0.075);

      tmp.copy(turfDeep).lerp(turfMeadow, n1 * 0.7 + n2 * 0.3);
      if (y > 4.5) {
        tmp.lerp(turfRidge, Math.min(0.55, (y - 4.5) / 10));
      } else if (y < 0.5) {
        tmp.lerp(turfLoam, 0.35);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // High-resolution alpine terrain PBR material (Poly Haven CC0)
    const mat = new THREE.MeshStandardMaterial({
      map: this.terrainDiffMap,
      normalMap: this.terrainNormMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.terrainRoughMap,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
      flatShading: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.trackDisposable(mesh);

    const baseGeo = new THREE.PlaneGeometry(3600, 3600);
    baseGeo.rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e361a,
      roughness: 0.98,
      metalness: 0.0,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -14.0;
    this.scene.add(base);
    this.trackDisposable(base);
  }

  /**
   * Calculates the exact perpendicular Euclidean distance from (px, pz) to the closest track segment
   * across the entire circuit. Essential for preventing vegetation clipping near parallel straights or hairpin turns.
   */
  getGlobalTrackDistance(px, pz) {
    if (!this._sampleX || this._sampleX.length < 2) return 9999;
    let minDSq = Infinity;
    const count = this._sampleX.length;
    for (let i = 0; i < count - 1; i++) {
      const ax = this._sampleX[i];
      const az = this._sampleZ[i];
      const bx = this._sampleX[i + 1];
      const bz = this._sampleZ[i + 1];

      const abx = bx - ax;
      const abz = bz - az;
      const apx = px - ax;
      const apz = pz - az;

      const abLenSq = abx * abx + abz * abz;
      let proj = 0;
      if (abLenSq > 0.00001) {
        proj = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
      }
      const closeX = ax + abx * proj;
      const closeZ = az + abz * proj;
      const dSq = (px - closeX) * (px - closeX) + (pz - closeZ) * (pz - closeZ);
      if (dSq < minDSq) {
        minDSq = dSq;
      }
    }
    return Math.sqrt(minDSq);
  }

  /**
   * Real 3D Vegetation Environment using Quaternius Nature Pack (CC0)
   * 6 distinct species: PineTree_1, PineTree_3, CommonTree_1, CommonTree_3, BirchTree_1, Bush_1
   * Fully instanced GPU draw calls with natural scale/rotation variation and distance-based LOD.
   * Uses deterministic seeded placement and strict bounding-radius roadside exclusion zone.
   */
  createVegetationEnvironment() {
    const gltfLoader = new GLTFLoader();

    // Actual 3D model bounding radius (at baseScale) to ensure no trunks, canopies or branches clip the road
    const speciesConfig = {
      pine1: { url: '/models/vegetation/PineTree_1.glb', baseScale: 3.8, boundRadius: 1.6, yOff: 0.0 },
      pine3: { url: '/models/vegetation/PineTree_3.glb', baseScale: 4.2, boundRadius: 2.2, yOff: 0.0 },
      oak1: { url: '/models/vegetation/CommonTree_1.glb', baseScale: 3.6, boundRadius: 4.4, yOff: 0.0 },
      oak3: { url: '/models/vegetation/CommonTree_3.glb', baseScale: 3.8, boundRadius: 2.8, yOff: 0.0 },
      birch: { url: '/models/vegetation/BirchTree_1.glb', baseScale: 3.6, boundRadius: 5.6, yOff: 0.0 },
      bush: { url: '/models/vegetation/Bush_1.glb', baseScale: 2.0, boundRadius: 2.0, yOff: 0.0 },
    };

    // Drivable road half-width (7.0m) + curbs/shoulder (1.55m) + safety margin buffer (1.5m)
    const baseClearZone = this.roadWidth / 2 + 1.55 + 1.5; // 10.05m
    const up = new THREE.Vector3(0, 1, 0);

    // Deterministic pseudorandom generator (fixed seed ensures exact repeatability across restarts)
    let seed = 42;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    // Placements partitioned into LOD 0 (near road, shadow casting) and LOD 1/2 (groves/stands)
    const placements = {
      pine1: [],
      pine3: [],
      oak1: [],
      oak3: [],
      birch: [],
      bush: [],
    };

    // 1. Road-flanking trees (Tree-Tunnel corridor on both sides of roadway)
    for (let i = 0; i < 280; i++) {
      const t = i / 280;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      for (const side of [1, -1]) {
        // Pick species first to know exact bounding radius and scale
        const rType = rnd();
        let sp = 'pine1';
        if (rType < 0.28) sp = 'pine1';
        else if (rType < 0.48) sp = 'pine3';
        else if (rType < 0.68) sp = 'oak1';
        else if (rType < 0.84) sp = 'birch';
        else sp = 'bush';

        const cfg = speciesConfig[sp];
        const scale = cfg.baseScale * (0.80 + rnd() * 0.45);
        const effectiveModelRadius = cfg.boundRadius * (scale / cfg.baseScale);
        const requiredExclusionDist = baseClearZone + effectiveModelRadius;

        // Position along track binormal plus natural jitter
        const offsetDist = requiredExclusionDist + 0.8 + rnd() * 14.0;
        const candidate = pt.clone().addScaledVector(binormal, side * offsetDist);
        candidate.x += (rnd() - 0.5) * 3.0;
        candidate.z += (rnd() - 0.5) * 3.0;

        // Check global Euclidean distance against the ENTIRE circuit
        const globalDist = this.getGlobalTrackDistance(candidate.x, candidate.z);
        if (globalDist >= requiredExclusionDist) {
          const gy = this.getGroundY(candidate.x, candidate.z);
          placements[sp].push({
            pos: new THREE.Vector3(candidate.x, gy + cfg.yOff, candidate.z),
            scale,
            rotY: rnd() * Math.PI * 2,
            rotX: (rnd() - 0.5) * 0.08,
            rotZ: (rnd() - 0.5) * 0.08,
            lod: 0,
          });
        }
      }
    }

    // 2. Rolling forest stands and distant groves across both infield and outfield
    for (let i = 0; i < 480; i++) {
      const t = ((i * 1.6180339887) % 1);
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const rType = rnd();
      let sp = 'pine1';
      if (rType < 0.35) sp = 'pine1';
      else if (rType < 0.60) sp = 'pine3';
      else if (rType < 0.80) sp = 'oak3';
      else sp = 'birch';

      const cfg = speciesConfig[sp];
      const scale = cfg.baseScale * (0.85 + rnd() * 0.50);
      const effectiveModelRadius = cfg.boundRadius * (scale / cfg.baseScale);
      const requiredExclusionDist = baseClearZone + effectiveModelRadius + 4.0;

      const side = (i % 2 === 0 ? 1 : -1);
      const offsetDist = 26.0 + rnd() * 140.0;
      const candidate = pt.clone().addScaledVector(binormal, side * offsetDist);
      candidate.x += (rnd() - 0.5) * 12.0;
      candidate.z += (rnd() - 0.5) * 12.0;

      // Verify global clearance to prevent trees spawning on parallel straights or turns
      const globalDist = this.getGlobalTrackDistance(candidate.x, candidate.z);
      if (globalDist >= requiredExclusionDist) {
        const gy = this.getGroundY(candidate.x, candidate.z);
        placements[sp].push({
          pos: new THREE.Vector3(candidate.x, gy + cfg.yOff, candidate.z),
          scale,
          rotY: rnd() * Math.PI * 2,
          rotX: (rnd() - 0.5) * 0.08,
          rotZ: (rnd() - 0.5) * 0.08,
          lod: offsetDist > 90 ? 2 : 1,
        });
      }
    }

    this.vegetationLODGroups = [];
    const dummy = new THREE.Object3D();

    Object.keys(speciesConfig).forEach((spKey) => {
      const cfg = speciesConfig[spKey];
      const items = placements[spKey];
      if (!items || items.length === 0) return;

      gltfLoader.load(
        cfg.url,
        (gltf) => {
          try {
            gltf.scene.updateMatrixWorld(true);
            const meshes = [];
            gltf.scene.traverse((c) => {
              if (c.isMesh) {
                const bakedGeo = c.geometry.clone();
                c.updateWorldMatrix(true, false);
                bakedGeo.applyMatrix4(c.matrixWorld);
                bakedGeo.computeVertexNormals();

                if (c.material) {
                  c.material.side = THREE.DoubleSide;
                  c.material.roughness = 0.82;
                }
                meshes.push({ geometry: bakedGeo, material: c.material });
              }
            });

            if (meshes.length === 0) return;

            const nearItems = items.filter((it) => it.lod === 0);
            const farItems = items.filter((it) => it.lod > 0);

            const createInstancedBatch = (itemList, castShadow) => {
              if (itemList.length === 0) return;
              const count = itemList.length;

              const batchMeshes = [];
              meshes.forEach((src) => {
                const instMesh = new THREE.InstancedMesh(
                  src.geometry,
                  src.material,
                  count
                );
                instMesh.castShadow = castShadow;
                instMesh.receiveShadow = true;

                for (let i = 0; i < count; i++) {
                  const it = itemList[i];
                  dummy.position.copy(it.pos);
                  dummy.rotation.set(it.rotX, it.rotY, it.rotZ);
                  dummy.scale.set(it.scale, it.scale, it.scale);
                  dummy.updateMatrix();
                  instMesh.setMatrixAt(i, dummy.matrix);
                }

                instMesh.instanceMatrix.needsUpdate = true;
                instMesh.computeBoundingSphere();
                instMesh.computeBoundingBox();
                this.scene.add(instMesh);
                this.trackDisposable(instMesh);
                batchMeshes.push(instMesh);
              });

              this.vegetationLODGroups.push({
                type: castShadow ? 'near' : 'far',
                meshes: batchMeshes,
                items: itemList,
              });
            };

            createInstancedBatch(nearItems, true);
            createInstancedBatch(farItems, false);
          } catch (err) {
            console.warn('Error instancing vegetation model ' + cfg.url, err);
          }
        },
        undefined,
        (err) => {
          console.warn('Failed to load vegetation model ' + cfg.url, err);
        }
      );
    });
  }

  /**
   * Multi-tiered Alpine Mountain Massifs & Canyon Escarpments
   * Features stratified granite relief, knife-edge alpine ridges, snowcaps, and cliff walls
   */
  createHorizonMountainPanorama() {
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x5a544c,
      map: this.terrainDiffMap,
      normalMap: this.terrainNormMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: this.terrainRoughMap,
      roughness: 0.88,
      metalness: 0.05,
      flatShading: false,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: mountainMat });

    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0x4a4238,
      map: this.terrainDiffMap,
      normalMap: this.terrainNormMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughness: 0.90,
      metalness: 0.04,
      flatShading: false,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: cliffMat });

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe4eff7,
      roughness: 0.60,
      metalness: 0.02,
      flatShading: false,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: snowMat });

    const centerX = 65;
    const centerZ = 0;

    // --- Tier 1: Distant Alpine Massifs & Snowpeaks (r = 540m to 820m) ---
    const mVerts = [];
    const mUvs = [];
    const mIndices = [];
    const snowVerts = [];
    const snowUvs = [];
    const snowIndices = [];
    // 720 sample steps for silky smooth alpine ridgelines with zero polygonal sawteeth
    const numPeaks = 720;

    for (let p = 0; p <= numPeaks; p++) {
      const angle = (p / numPeaks) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const rBase = 540 + Math.sin(angle * 3) * 35 + Math.cos(angle * 6) * 25;
      const rRidge = 660 + Math.sin(angle * 4 + 0.8) * 55 + Math.cos(angle * 7) * 35;
      const rBack = 820 + Math.sin(angle * 3) * 45;

      // Smooth, natural alpine peaks using continuous low-frequency harmonic octaves
      const peakH = 115 +
        Math.sin(angle * 2 + 0.4) * 48 +
        Math.cos(angle * 3 + 1.1) * 34 +
        Math.sin(angle * 5 + 2.0) * 22 +
        Math.cos(angle * 7 + 0.8) * 14 +
        Math.sin(angle * 11 + 1.5) * 5;

      const midH = peakH * 0.48;
      const snowH = Math.max(85, peakH * 0.72);

      const vi = p * 4;
      const u = (p / numPeaks) * 28.0;

      mVerts.push(centerX + cosA * rBase, -0.06, centerZ + sinA * rBase);
      mUvs.push(u, 0.0);

      mVerts.push(centerX + cosA * rRidge * 0.98, midH, centerZ + sinA * rRidge * 0.98);
      mUvs.push(u, 0.5);

      mVerts.push(centerX + cosA * rRidge, peakH, centerZ + sinA * rRidge);
      mUvs.push(u, 1.0);

      mVerts.push(centerX + cosA * rBack, -0.06, centerZ + sinA * rBack);
      mUvs.push(u, 0.0);

      const svi = p * 2;
      snowVerts.push(centerX + cosA * rRidge * 0.99, snowH, centerZ + sinA * rRidge * 0.99);
      snowUvs.push(u, 0.0);

      snowVerts.push(centerX + cosA * rRidge, peakH + 0.20, centerZ + sinA * rRidge);
      snowUvs.push(u, 1.0);

      if (p < numPeaks) {
        for (let r = 0; r < 3; r++) {
          const a = vi + r;
          const b = vi + r + 1;
          const c = vi + 4 + r;
          const d = vi + 4 + r + 1;
          mIndices.push(a, c, b);
          mIndices.push(b, c, d);
        }

        const sa = svi;
        const sb = svi + 1;
        const sc = svi + 2;
        const sd = svi + 3;
        snowIndices.push(sa, sc, sb);
        snowIndices.push(sb, sc, sd);
      }
    }

    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mVerts, 3));
    mGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mUvs, 2));
    mGeo.setIndex(mIndices);
    mGeo.computeVertexNormals();
    const mMesh = new THREE.Mesh(mGeo, mountainMat);
    mMesh.receiveShadow = true;
    this.scene.add(mMesh);
    this.trackDisposable(mMesh);

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowVerts, 3));
    snowGeo.setAttribute('uv', new THREE.Float32BufferAttribute(snowUvs, 2));
    snowGeo.setIndex(snowIndices);
    snowGeo.computeVertexNormals();
    const snowMesh = new THREE.Mesh(snowGeo, snowMat);
    this.scene.add(snowMesh);
    this.trackDisposable(snowMesh);

    // --- Tier 2: Mid-Range Rocky Escarpments & Canyon Bluffs (r = 430m to 540m) ---
    const cliffVerts = [];
    const cliffUvs = [];
    const cliffIndices = [];
    const numBluffs = 480;

    for (let p = 0; p <= numBluffs; p++) {
      const angle = (p / numBluffs) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const rInner = 430 + Math.sin(angle * 4 + 1.1) * 28 + Math.cos(angle * 6) * 18;
      const rOuter = 530 + Math.sin(angle * 3) * 32;
      const bluffH = 44 + Math.sin(angle * 4 + 0.7) * 20 + Math.cos(angle * 7 + 1.4) * 12;

      const cvi = p * 3;
      const u = (p / numBluffs) * 20.0;

      cliffVerts.push(centerX + cosA * rInner, -0.06, centerZ + sinA * rInner);
      cliffUvs.push(u, 0.0);

      cliffVerts.push(centerX + cosA * (rInner * 0.7 + rOuter * 0.3), bluffH, centerZ + sinA * (rInner * 0.7 + rOuter * 0.3));
      cliffUvs.push(u, 1.0);

      cliffVerts.push(centerX + cosA * rOuter, -0.06, centerZ + sinA * rOuter);
      cliffUvs.push(u, 0.0);

      if (p < numBluffs) {
        const a = cvi, b = cvi + 1, c = cvi + 2;
        const d = cvi + 3, e = cvi + 4, f = cvi + 5;
        cliffIndices.push(a, b, d);
        cliffIndices.push(b, e, d);
        cliffIndices.push(b, c, e);
        cliffIndices.push(c, f, e);
      }
    }

    const cliffGeo = new THREE.BufferGeometry();
    cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cliffVerts, 3));
    cliffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cliffUvs, 2));
    cliffGeo.setIndex(cliffIndices);
    cliffGeo.computeVertexNormals();
    const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
    cliffMesh.receiveShadow = true;
    this.scene.add(cliffMesh);
    this.trackDisposable(cliffMesh);
  }

  /**
   * Instanced 3D Boulders from Quaternius Nature Pack (Rock_1.glb & Rock_Moss_1.glb)
   * Deterministically placed with strict clearance outside the drivable road, shoulders and curbs.
   */
  createInstancedBoulders() {
    const gltfLoader = new GLTFLoader();
    const up = new THREE.Vector3(0, 1, 0);
    const dummy = new THREE.Object3D();

    const boulderCount = 64;
    const placements = [];

    // Deterministic RNG for boulder placement
    let bSeed = 99;
    const bRnd = () => {
      bSeed = (bSeed * 9301 + 49297) % 233280;
      return bSeed / 233280;
    };

    const baseClearZone = this.roadWidth / 2 + 1.55 + 1.5; // 10.05m
    const rockBoundingRadius = 1.8;
    const minSafeDist = baseClearZone + rockBoundingRadius;

    for (let i = 0; i < boulderCount; i++) {
      const t = (i / boulderCount + (i % 3) * 0.04) % 1;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const side = (i % 2 === 0 ? 1 : -1);
      const offsetDist = minSafeDist + 0.8 + bRnd() * 8.5;
      const rockPos = pt.clone().addScaledVector(binormal, side * offsetDist);
      rockPos.x += (bRnd() - 0.5) * 2.0;
      rockPos.z += (bRnd() - 0.5) * 2.0;

      // Ensure boulder is safely clear of all track segments across the entire circuit
      const globalDist = this.getGlobalTrackDistance(rockPos.x, rockPos.z);
      if (globalDist >= minSafeDist) {
        const gy = this.getGroundY(rockPos.x, rockPos.z);
        const scale = 2.0 + bRnd() * 1.8;
        placements.push({
          pos: new THREE.Vector3(rockPos.x, gy + 0.08, rockPos.z),
          scaleX: scale * (0.85 + bRnd() * 0.3),
          scaleY: scale * (0.80 + bRnd() * 0.4),
          scaleZ: scale * (0.85 + bRnd() * 0.3),
          rotX: (bRnd() - 0.5) * 0.25,
          rotY: bRnd() * Math.PI * 2,
          rotZ: (bRnd() - 0.5) * 0.25,
          isMossy: i % 2 === 0,
        });
      }
    }

    const loadBoulderModel = (url, isMossy) => {
      gltfLoader.load(url, (gltf) => {
        const matchingPlacements = placements.filter((p) => p.isMossy === isMossy);
        if (matchingPlacements.length === 0) return;

        const count = matchingPlacements.length;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((c) => {
          if (c.isMesh) {
            const bakedGeo = c.geometry.clone();
            c.updateWorldMatrix(true, false);
            bakedGeo.applyMatrix4(c.matrixWorld);
            bakedGeo.computeVertexNormals();

            if (c.material) {
              c.material.roughness = 0.88;
            }

            const instMesh = new THREE.InstancedMesh(bakedGeo, c.material, count);
            instMesh.castShadow = true;
            instMesh.receiveShadow = true;

            for (let j = 0; j < count; j++) {
              const p = matchingPlacements[j];
              dummy.position.copy(p.pos);
              dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
              dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
              dummy.updateMatrix();
              instMesh.setMatrixAt(j, dummy.matrix);
            }

            instMesh.instanceMatrix.needsUpdate = true;
            instMesh.computeBoundingSphere();
            this.scene.add(instMesh);
            this.trackDisposable(instMesh);
          }
        });
      });
    };

    loadBoulderModel('/models/vegetation/Rock_1.glb', false);
    loadBoulderModel('/models/vegetation/Rock_Moss_1.glb', true);
  }

  createSunsetLighting() {
    this.scene.fog = new THREE.Fog(0xb8d4eb, 200, 750);

    // Warm high-altitude sun light (calibrated to prevent car body blowout)
    this.sunLight = new THREE.DirectionalLight(0xfff6ea, 1.25);
    this.sunLight.position.set(160, 260, 180);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 450;
    this.sunLight.shadow.camera.left = -60;
    this.sunLight.shadow.camera.right = 60;
    this.sunLight.shadow.camera.top = 60;
    this.sunLight.shadow.camera.bottom = -60;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Natural alpine atmosphere hemisphere lighting
    const hemiLight = new THREE.HemisphereLight(0x7eb0db, 0x2e3d25, 0.40);
    this.scene.add(hemiLight);

    // Diffuse sky cross-fill: placed high to side-front (-140, 160, 140)
    // Eliminates direct specular glare onto the vehicle's rear deck
    const fillLight = new THREE.DirectionalLight(0x9fc2e6, 0.20);
    fillLight.position.set(-140, 160, 140);
    this.scene.add(fillLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.05);
    this.scene.add(ambientLight);
  }

  updateShadows(playerPosition) {
    if (!this.sunLight || !playerPosition) return;

    this.sunLight.target.position.copy(playerPosition);
    this.sunLight.position.set(
      playerPosition.x + 75,
      playerPosition.y + 110,
      playerPosition.z + 85
    );

  }


  createSunsetSky() {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 512;
    skyCanvas.height = 512;
    const skyCtx = skyCanvas.getContext('2d');

    const grad = skyCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#104494');
    grad.addColorStop(0.35, '#307cd4');
    grad.addColorStop(0.70, '#6aaeee');
    grad.addColorStop(1.0, '#b8d4eb');
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 512, 512);

    const skyTex = new THREE.CanvasTexture(skyCanvas);
    this.textures.push(skyTex);

    const skyGeo = new THREE.SphereGeometry(760, 32, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);
    this.trackDisposable(skyDome);

    const sunGeo = new THREE.SphereGeometry(22, 24, 24);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfffae8,
      fog: false,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(240, 380, 260);
    this.scene.add(sunMesh);
    this.trackDisposable(sunMesh);

    const coronaGeo = new THREE.RingGeometry(22, 70, 32);
    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      fog: false,
    });
    const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
    coronaMesh.position.copy(sunMesh.position);
    coronaMesh.lookAt(0, 0, 0);
    this.scene.add(coronaMesh);
    this.trackDisposable(coronaMesh);

    this.createDriftingClouds();
  }

  /**
   * Generates a high-quality soft cumulus procedural cloud texture with smooth cubic falloff
   */
  createProceduralCloudTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 256);

    // Multiple soft, overlapping gaussian puffs that form natural cumulus silhouettes
    const puffs = [
      { x: 256, y: 138, rx: 170, ry: 75, a: 0.62 },
      { x: 190, y: 145, rx: 130, ry: 65, a: 0.56 },
      { x: 320, y: 140, rx: 135, ry: 68, a: 0.58 },
      { x: 130, y: 160, rx: 95, ry: 50, a: 0.45 },
      { x: 380, y: 155, rx: 100, ry: 52, a: 0.46 },
      { x: 220, y: 105, rx: 110, ry: 55, a: 0.65 },
      { x: 290, y: 110, rx: 115, ry: 58, a: 0.65 },
      { x: 256, y: 85, rx: 80, ry: 45, a: 0.70 },
      { x: 75, y: 175, rx: 65, ry: 35, a: 0.32 },
      { x: 435, y: 170, rx: 70, ry: 36, a: 0.32 },
    ];

    puffs.forEach((p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.rx, p.ry);
      const grad = ctx.createRadialGradient(0, -0.2, 0.05, 0, 0, 1.0);
      grad.addColorStop(0.0, `rgba(255, 255, 255, ${p.a})`);
      grad.addColorStop(0.50, `rgba(250, 252, 255, ${p.a * 0.82})`);
      grad.addColorStop(0.80, `rgba(230, 240, 252, ${p.a * 0.35})`);
      grad.addColorStop(1.0, 'rgba(215, 230, 248, 0.0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.push(tex);
    return tex;
  }

  /**
   * Adds soft, natural atmospheric cloud formations high in the sky (y = 220m to 320m)
   * Replaces crude faceted dodecahedrons with soft-edged billboard cloud sheets (0 grey lumps)
   */
  createDriftingClouds() {
    const cloudTex = this.createProceduralCloudTexture();
    const cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.trackDisposable({ material: cloudMat });

    // Cloud billboard placements spread across high altitude (y = 220m to 320m)
    const cloudFormations = [
      { x: 140, y: 260, z: -100, w: 260, h: 110, rotY: 0.15, rotX: 0.20 },
      { x: -160, y: 290, z: 140, w: 320, h: 135, rotY: -0.25, rotX: 0.18 },
      { x: 310, y: 275, z: 210, w: 290, h: 120, rotY: 0.35, rotX: 0.15 },
      { x: -110, y: 310, z: -250, w: 360, h: 145, rotY: -0.10, rotX: 0.22 },
      { x: 390, y: 250, z: -160, w: 270, h: 115, rotY: 0.40, rotX: 0.18 },
      { x: 25, y: 280, z: 340, w: 300, h: 125, rotY: -0.30, rotX: 0.16 },
      { x: -280, y: 320, z: -80, w: 340, h: 140, rotY: 0.20, rotX: 0.24 },
      { x: 200, y: 300, z: 380, w: 310, h: 130, rotY: -0.15, rotX: 0.19 },
    ];

    cloudFormations.forEach((cf) => {
      const geo = new THREE.PlaneGeometry(cf.w, cf.h);
      const mesh = new THREE.Mesh(geo, cloudMat);
      mesh.position.set(cf.x, cf.y, cf.z);
      mesh.rotation.set(cf.rotX, cf.rotY, 0);
      this.scene.add(mesh);
      this.trackDisposable(mesh);
    });
  }

  _findGlobalClosestT(position) {
    if (!this._sampleT || this._sampleT.length === 0) return 0;
    let closestDistSq = Infinity;
    let closestIdx = 0;
    const px = position.x;
    const pz = position.z;
    const count = this._sampleT.length;

    // 1. Fast coarse scan over precomputed contiguous coordinates (0 vector allocations)
    for (let i = 0; i < count; i++) {
      const dx = this._sampleX[i] - px;
      const dz = this._sampleZ[i] - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < closestDistSq) {
        closestDistSq = dSq;
        closestIdx = i;
      }
    }

    const coarseT = this._sampleT[closestIdx];
    const step = 1 / this.sampleCount;
    let bestT = coarseT;

    // 2. Local refinement around closest coarse step with reusable vector
    for (let offset = -step; offset <= step; offset += step * 0.1) {
      const t = (coarseT + offset + 1) % 1;
      this.curve.getPointAt(t, this._tempCandidatePt);
      const dx = this._tempCandidatePt.x - px;
      const dz = this._tempCandidatePt.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < closestDistSq) {
        closestDistSq = dSq;
        bestT = t;
      }
    }
    return bestT;
  }

  getTrackTelemetry(position, cache = null) {
    if (!this.curve || !position) return null;
    const c = cache || this._defaultCache;

    // Reuse telemetry if querying exact or nearly identical position (e.g. within 10cm)
    if (c.hasCachedT && c.lastQueryPos.distanceToSquared(position) < 0.01) {
      return c.telemetryResult;
    }

    let closestDistSq = Infinity;
    let closestT = c.cachedT;
    let closestPoint = this._tempSplinePt;

    if (c.hasCachedT) {
      // Localized window search around vehicle's own cachedT (no interference from other cars)
      const windowSamples = 28;
      const halfWindow = 0.05;
      const step = (halfWindow * 2) / windowSamples;
      for (let i = -windowSamples / 2; i <= windowSamples / 2; i++) {
        const t = (c.cachedT + i * step + 1) % 1;
        this.curve.getPointAt(t, this._tempCandidatePt);
        const dSq = (this._tempCandidatePt.x - position.x) ** 2 + (this._tempCandidatePt.z - position.z) ** 2;
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closestT = t;
          closestPoint.copy(this._tempCandidatePt);
        }
      }

      // If reasonably close to road (< 25m), refine locally
      if (closestDistSq < 625) {
        const refineStep = 0.0006;
        for (let offset = -step; offset <= step; offset += refineStep) {
          const t = (closestT + offset + 1) % 1;
          this.curve.getPointAt(t, this._tempCandidatePt);
          const dSq = (this._tempCandidatePt.x - position.x) ** 2 + (this._tempCandidatePt.z - position.z) ** 2;
          if (dSq < closestDistSq) {
            closestDistSq = dSq;
            closestT = t;
            closestPoint.copy(this._tempCandidatePt);
          }
        }
        c.cachedT = closestT;
      } else {
        // Fallback: Global search (only if car was warped or reset)
        closestT = this._findGlobalClosestT(position);
        c.cachedT = closestT;
        this.curve.getPointAt(closestT, closestPoint);
      }
    } else {
      closestT = this._findGlobalClosestT(position);
      c.cachedT = closestT;
      c.hasCachedT = true;
      this.curve.getPointAt(closestT, closestPoint);
    }

    // Reuse tangent vector
    this.curve.getTangentAt(closestT, c.telemetryResult.tangent).normalize();
    this._binormal.crossVectors(c.telemetryResult.tangent, this._up).normalize();
    c.telemetryResult.binormal.copy(this._binormal);
    c.telemetryResult.trackPoint.copy(closestPoint);
    c.telemetryResult.t = closestT;

    this._toCar.subVectors(position, closestPoint);
    const lateralDist = this._toCar.dot(this._binormal);
    const halfW = this.roadWidth / 2;

    c.telemetryResult.lateralDist = lateralDist;
    c.telemetryResult.isOffRoad = Math.abs(lateralDist) > halfW;
    c.telemetryResult.isWallCollision = Math.abs(lateralDist) > halfW + 0.12;

    c.lastQueryPos.copy(position);
    return c.telemetryResult;
  }

  checkCollision(nextX, nextZ, carHeading = 0, cache = null) {
    this._tempPos.set(nextX, 0, nextZ);
    const info = this.getTrackTelemetry(this._tempPos, cache);
    if (!info) return { collided: false };

    const c = cache || this._defaultCache;
    const res = c.collisionResult;

    const halfW = this.roadWidth / 2;
    // Hard barrier limit: 7.90m (strictly inside the 8.05m physical steel rail)
    const barrierLimit = halfW + 0.90;

    const tangentHeading = Math.atan2(info.tangent.x, info.tangent.z);
    const headingVal = typeof carHeading === 'number' ? carHeading : 0;
    const relAngle = headingVal - tangentHeading;

    // Maximum extent from car center to any corner (chassis half-width 1.10m, half-length 2.35m)
    const maxExtent = Math.abs(Math.cos(relAngle)) * 1.10 + Math.abs(Math.sin(relAngle)) * 2.35;
    const maxCenterDist = Math.max(1.5, barrierLimit - maxExtent);

    if (Math.abs(info.lateralDist) > maxCenterDist) {
      const sign = Math.sign(info.lateralDist);
      const clampedX = info.trackPoint.x + info.binormal.x * (sign * maxCenterDist);
      const clampedZ = info.trackPoint.z + info.binormal.z * (sign * maxCenterDist);

      res.collided = true;
      res.clampedX = clampedX;
      res.clampedZ = clampedZ;
      res.normalX = -info.binormal.x * sign;
      res.normalZ = -info.binormal.z * sign;
      res.tangentHeading = tangentHeading;
      res.lateralDist = info.lateralDist;
      res.maxAllowedDist = maxCenterDist;
      return res;
    }

    res.collided = false;
    return res;
  }



  dispose() {
    this.disposables.forEach((item) => {
      if (item.dispose) item.dispose();
    });
    this.disposables = [];

    this.textures.forEach((tex) => {
      if (tex && tex.dispose) tex.dispose();
    });
    this.textures = [];
  }
}
