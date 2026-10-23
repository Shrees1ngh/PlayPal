import * as THREE from 'three';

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
    this.createProceduralTextures();
    this.createTrackSpline();
    this.createRoadMesh();
    this.createGuardrails();
    this.createCanyonMountains();
    this.createInstancedBoulders();
    this.createSunsetLighting();
    this.createSunsetSky();
  }

  /**
   * Generates procedural PBR asphalt and sedimentary rock textures on HTML5 canvases
   */
  createProceduralTextures() {
    const size = 512;

    // --- 1. Asphalt Diffuse Map ---
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const diffCtx = diffCanvas.getContext('2d');

    // Base dark slate asphalt tone
    diffCtx.fillStyle = '#22252c';
    diffCtx.fillRect(0, 0, size, size);

    // Multi-frequency noise & aggregate stone flecks
    const imgData = diffCtx.getImageData(0, 0, size, size);
    const data = imgData.data;
    const heightMap = new Float32Array(size * size);

    for (let i = 0; i < size * size; i++) {
      const x = i % size;
      const y = Math.floor(i / size);

      // Procedural aggregate noise
      const n1 = Math.sin(x * 0.45) * Math.cos(y * 0.45) * 18;
      const n2 = (Math.random() - 0.5) * 26;
      const stoneSpeck = Math.random() < 0.08 ? 32 : Math.random() < 0.03 ? -22 : 0;
      let brightness = Math.max(22, Math.min(65, 38 + n1 * 0.2 + n2 + stoneSpeck));

      // Dark rubber racing grooves along the tire tracks (simulating laid rubber)
      const dL1 = Math.abs((x / size) - 0.28);
      const dL2 = Math.abs((x / size) - 0.72);
      const tireGroove = (Math.exp(-dL1 * dL1 * 90) + Math.exp(-dL2 * dL2 * 90)) * 12;
      brightness = Math.max(16, brightness - tireGroove);

      const idx = i * 4;
      data[idx] = brightness;         // R
      data[idx + 1] = brightness + 1; // G
      data[idx + 2] = brightness + 4; // B (subtle cold asphalt tint)
      data[idx + 3] = 255;

      heightMap[i] = brightness / 255;
    }
    diffCtx.putImageData(imgData, 0, 0);

    this.asphaltDiffMap = new THREE.CanvasTexture(diffCanvas);
    this.asphaltDiffMap.wrapS = THREE.RepeatWrapping;
    this.asphaltDiffMap.wrapT = THREE.RepeatWrapping;
    this.asphaltDiffMap.repeat.set(6, 140);
    this.textures.push(this.asphaltDiffMap);

    // --- 2. Asphalt Normal Map (Derived via Sobel Filter from aggregate height) ---
    const normCanvas = document.createElement('canvas');
    normCanvas.width = size;
    normCanvas.height = size;
    const normCtx = normCanvas.getContext('2d');
    const normData = normCtx.createImageData(size, size);

    const normalScale = 3.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const xL = (x - 1 + size) % size;
        const xR = (x + 1) % size;
        const yU = (y - 1 + size) % size;
        const yD = (y + 1) % size;

        const dX = (heightMap[y * size + xR] - heightMap[y * size + xL]) * normalScale;
        const dY = (heightMap[yD * size + x] - heightMap[yU * size + x]) * normalScale;

        // Normal vector (dX, dY, 1.0) normalized to [0..255]
        const len = Math.sqrt(dX * dX + dY * dY + 1.0);
        const nx = ((-dX / len) * 0.5 + 0.5) * 255;
        const ny = ((-dY / len) * 0.5 + 0.5) * 255;
        const nz = ((1.0 / len) * 0.5 + 0.5) * 255;

        const idx = (y * size + x) * 4;
        normData.data[idx] = nx;
        normData.data[idx + 1] = ny;
        normData.data[idx + 2] = nz;
        normData.data[idx + 3] = 255;
      }
    }
    normCtx.putImageData(normData, 0, 0);

    this.asphaltNormMap = new THREE.CanvasTexture(normCanvas);
    this.asphaltNormMap.wrapS = THREE.RepeatWrapping;
    this.asphaltNormMap.wrapT = THREE.RepeatWrapping;
    this.asphaltNormMap.repeat.set(6, 140);
    this.textures.push(this.asphaltNormMap);

    // --- 3. Asphalt Roughness Map ---
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const roughCtx = roughCanvas.getContext('2d');
    const roughData = roughCtx.createImageData(size, size);

    for (let i = 0; i < size * size; i++) {
      // Smooth tar binder (0.65) vs stone aggregate (0.95)
      const roughVal = Math.floor(165 + heightMap[i] * 70);
      const idx = i * 4;
      roughData.data[idx] = roughVal;
      roughData.data[idx + 1] = roughVal;
      roughData.data[idx + 2] = roughVal;
      roughData.data[idx + 3] = 255;
    }
    roughCtx.putImageData(roughData, 0, 0);

    this.asphaltRoughMap = new THREE.CanvasTexture(roughCanvas);
    this.asphaltRoughMap.wrapS = THREE.RepeatWrapping;
    this.asphaltRoughMap.wrapT = THREE.RepeatWrapping;
    this.asphaltRoughMap.repeat.set(6, 140);
    this.textures.push(this.asphaltRoughMap);

    // --- 4. Stratified Daytime Mountain Rock Texture ---
    const rockCanvas = document.createElement('canvas');
    rockCanvas.width = 512;
    rockCanvas.height = 512;
    const rockCtx = rockCanvas.getContext('2d');

    // Layered mountain sediment & granite strata
    const grad = rockCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#7c7267'); // Mountain ridge crest
    grad.addColorStop(0.18, '#94897d'); // Sunlit limestone
    grad.addColorStop(0.32, '#695f54'); // Dark shale band
    grad.addColorStop(0.48, '#a3988c'); // Pale sandstone layer
    grad.addColorStop(0.65, '#5e5449'); // Granite layer
    grad.addColorStop(0.82, '#857a6e'); // Rocky slope
    grad.addColorStop(0.94, '#50473e'); // Mountain base rock
    grad.addColorStop(1.0, '#424f3c'); // Subtle alpine moss/shrub at mountain base
    rockCtx.fillStyle = grad;
    rockCtx.fillRect(0, 0, 512, 512);

    // Fine geological rock strata grain
    for (let y = 0; y < 512; y += 3) {
      const alpha = 0.04 + Math.random() * 0.1;
      rockCtx.fillStyle = Math.random() < 0.5 ? `rgba(235, 225, 215, ${alpha})` : `rgba(35, 30, 25, ${alpha})`;
      rockCtx.fillRect(0, y, 512, 2);
    }

    this.rockTexture = new THREE.CanvasTexture(rockCanvas);
    this.rockTexture.wrapS = THREE.RepeatWrapping;
    this.rockTexture.wrapT = THREE.RepeatWrapping;
    this.rockTexture.repeat.set(4, 8);
    this.textures.push(this.rockTexture);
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
      color: 0x32353c,
      map: this.asphaltDiffMap,
      normalMap: this.asphaltNormMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: this.asphaltRoughMap,
      roughness: 0.94,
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
      roughness: 0.88,
      metalness: 0.04,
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
      roadUvs.push(0, t * 140, 1, t * 140);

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

      // Road Shoulders (1.0m alternating red-and-white FIA racing rumble kerb)
      const isRed = Math.floor(t * 160) % 2 === 0;
      const cr = isRed ? 0.88 : 0.95;
      const cg = isRed ? 0.14 : 0.96;
      const cb = isRed ? 0.14 : 0.98;

      const sL1 = pt.clone().addScaledVector(binormal, -halfW - 1.0);
      const sL2 = roadL;
      const sR1 = roadR;
      const sR2 = pt.clone().addScaledVector(binormal, halfW + 1.0);

      const svi = i * 4;
      shoulderVerts.push(
        sL1.x, sL1.y + 0.045, sL1.z, // 4.5cm elevated beveled curb
        sL2.x, sL2.y + 0.015, sL2.z,
        sR1.x, sR1.y + 0.015, sR1.z,
        sR2.x, sR2.y + 0.045, sR2.z
      );

      if (!this._shoulderColors) this._shoulderColors = [];
      this._shoulderColors.push(
        cr, cg, cb,
        cr, cg, cb,
        cr, cg, cb,
        cr, cg, cb
      );

      if (i < segments) {
        shoulderIndices.push(svi, svi + 1, svi + 4);
        shoulderIndices.push(svi + 1, svi + 5, svi + 4);
        shoulderIndices.push(svi + 2, svi + 3, svi + 6);
        shoulderIndices.push(svi + 3, svi + 7, svi + 6);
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

      const baseL = pt.clone().addScaledVector(binormal, -halfW - 1.05);
      const baseR = pt.clone().addScaledVector(binormal, halfW + 1.05);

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

      const pL = pt.clone().addScaledVector(binormal, -halfW - 1.05);
      dummy.position.set(pL.x, pL.y + 0.42, pL.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInstanced.setMatrixAt(p, dummy.matrix);

      const pR = pt.clone().addScaledVector(binormal, halfW + 1.05);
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

      const pL = pt.clone().addScaledVector(binormal, -halfW - 1.05);
      dummy.position.set(pL.x, pL.y + 0.68, pL.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      refInstL.setMatrixAt(p, dummy.matrix);

      const pR = pt.clone().addScaledVector(binormal, halfW + 1.05);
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
    this.createAlpinePineTrees();
    this.createHorizonMountainPanorama();
    this.createInstancedBoulders();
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
    const flatDist = this.roadWidth / 2 + 5.5; // Flat verge 5.5m past road edge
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

    const turfDeep = new THREE.Color(0x284620);
    const turfMeadow = new THREE.Color(0x3a652c);
    const turfLoam = new THREE.Color(0x223a1a);
    const turfRidge = new THREE.Color(0x564936);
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

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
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

  createAlpinePineTrees() {
    const pineFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x163820,
      roughness: 0.82,
      metalness: 0.03,
      flatShading: false,
    });
    this.trackDisposable({ material: pineFoliageMat });

    const pineTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x3d2b1c,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.trackDisposable({ material: pineTrunkMat });

    const oakFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x2b5e27,
      roughness: 0.85,
      metalness: 0.02,
      flatShading: false,
    });
    this.trackDisposable({ material: oakFoliageMat });

    const oakTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x483728,
      roughness: 0.90,
      metalness: 0.02,
    });
    this.trackDisposable({ material: oakTrunkMat });

    const pineTiers = [
      { r: 1.1, h: 2.2, y: 7.2 },
      { r: 1.7, h: 2.5, y: 5.8 },
      { r: 2.3, h: 2.8, y: 4.4 },
      { r: 2.9, h: 3.0, y: 3.1 },
      { r: 3.5, h: 3.2, y: 1.8 },
    ];
    const pineGeoParts = [];
    pineTiers.forEach((tier) => {
      const cGeo = new THREE.ConeGeometry(tier.r, tier.h, 8);
      cGeo.translate(0, tier.y, 0);
      pineGeoParts.push(cGeo);
    });

    let totalVerts = 0, totalIndices = 0;
    pineGeoParts.forEach((g) => {
      totalVerts += g.attributes.position.count;
      totalIndices += g.index ? g.index.count : 0;
    });
    const pineFoliageGeo = new THREE.BufferGeometry();
    const pinePos = new Float32Array(totalVerts * 3);
    const pineIdx = new Uint32Array(totalIndices);
    let vOffset = 0, iOffset = 0, vertCountOffset = 0;

    pineGeoParts.forEach((g) => {
      const p = g.attributes.position.array;
      pinePos.set(p, vOffset);
      if (g.index) {
        for (let j = 0; j < g.index.count; j++) {
          pineIdx[iOffset + j] = g.index.array[j] + vertCountOffset;
        }
        iOffset += g.index.count;
      }
      vertCountOffset += g.attributes.position.count;
      vOffset += p.length;
      g.dispose();
    });
    pineFoliageGeo.setAttribute('position', new THREE.BufferAttribute(pinePos, 3));
    pineFoliageGeo.setIndex(new THREE.BufferAttribute(pineIdx, 1));
    pineFoliageGeo.computeVertexNormals();

    const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.40, 7.2, 8);
    pineTrunkGeo.translate(0, 3.6, 0);

    const oakClusters = [
      { r: 2.2, x: 0, y: 5.4, z: 0 },
      { r: 1.7, x: 1.1, y: 4.6, z: 0.6 },
      { r: 1.8, x: -1.0, y: 4.7, z: -0.5 },
      { r: 1.6, x: 0.4, y: 4.5, z: -1.1 },
    ];
    const oakGeoParts = [];
    oakClusters.forEach((cl) => {
      const sGeo = new THREE.DodecahedronGeometry(cl.r, 1);
      sGeo.translate(cl.x, cl.y, cl.z);
      oakGeoParts.push(sGeo);
    });
    let oakTotalV = 0, oakTotalI = 0;
    oakGeoParts.forEach((g) => {
      oakTotalV += g.attributes.position.count;
      oakTotalI += g.index ? g.index.count : 0;
    });
    const oakFoliageGeo = new THREE.BufferGeometry();
    const oakPos = new Float32Array(oakTotalV * 3);
    const oakIdx = new Uint32Array(oakTotalI);
    let ovOffset = 0, oiOffset = 0, overtCountOffset = 0;

    oakGeoParts.forEach((g) => {
      const p = g.attributes.position.array;
      oakPos.set(p, ovOffset);
      if (g.index) {
        for (let j = 0; j < g.index.count; j++) {
          oakIdx[oiOffset + j] = g.index.array[j] + overtCountOffset;
        }
        oiOffset += g.index.count;
      }
      overtCountOffset += g.attributes.position.count;
      ovOffset += p.length;
      g.dispose();
    });
    oakFoliageGeo.setAttribute('position', new THREE.BufferAttribute(oakPos, 3));
    oakFoliageGeo.setIndex(new THREE.BufferAttribute(oakIdx, 1));
    oakFoliageGeo.computeVertexNormals();

    const oakTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.4, 8);
    oakTrunkGeo.translate(0, 2.2, 0);

    const pineCount = 360;
    const oakCount = 190;

    const pineFoliageInst = new THREE.InstancedMesh(pineFoliageGeo, pineFoliageMat, pineCount);
    const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineCount);
    const oakFoliageInst = new THREE.InstancedMesh(oakFoliageGeo, oakFoliageMat, oakCount);
    const oakTrunkInst = new THREE.InstancedMesh(oakTrunkGeo, oakTrunkMat, oakCount);

    pineFoliageInst.castShadow = true;
    pineTrunkInst.castShadow = true;
    oakFoliageInst.castShadow = true;
    oakTrunkInst.castShadow = true;

    const placedPine = [];
    const placedOak = [];
    const minSafeDist = this.roadWidth / 2 + 7.2;
    const up = new THREE.Vector3(0, 1, 0);

    let seed = 42;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    // 1. Road-flanking trees (tree-tunnel effect)
    for (let i = 0; i < 280; i++) {
      const t = (i / 280);
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      for (const side of [1, -1]) {
        const offsetDist = minSafeDist + 1.5 + rnd() * 12.0;
        const candidate = pt.clone().addScaledVector(binormal, side * offsetDist);
        candidate.x += (rnd() - 0.5) * 4.0;
        candidate.z += (rnd() - 0.5) * 4.0;

        const telem = this.getTrackTelemetry(candidate);
        if (telem) {
          const dCenter = Math.abs(telem.lateralDist);
          const dEuc = Math.hypot(candidate.x - telem.trackPoint.x, candidate.z - telem.trackPoint.z);
          if (dCenter >= minSafeDist && dEuc >= minSafeDist) {
            const isPine = rnd() < 0.65;
            if (isPine && placedPine.length < pineCount) {
              placedPine.push({ pos: candidate, scale: 0.85 + rnd() * 0.45, rotY: rnd() * Math.PI * 2 });
            } else if (!isPine && placedOak.length < oakCount) {
              placedOak.push({ pos: candidate, scale: 0.82 + rnd() * 0.40, rotY: rnd() * Math.PI * 2 });
            }
          }
        }
      }
    }

    // 2. Rolling forest groves and distant stands
    for (let i = 0; i < 400 && (placedPine.length < pineCount || placedOak.length < oakCount); i++) {
      const t = (i / 200) % 1;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const side = (i % 2 === 0 ? 1 : -1);
      const offsetDist = 26.0 + rnd() * 110.0;
      const candidate = pt.clone().addScaledVector(binormal, side * offsetDist);
      candidate.x += (rnd() - 0.5) * 12.0;
      candidate.z += (rnd() - 0.5) * 12.0;

      const telem = this.getTrackTelemetry(candidate);
      if (telem) {
        const dCenter = Math.abs(telem.lateralDist);
        const dEuc = Math.hypot(candidate.x - telem.trackPoint.x, candidate.z - telem.trackPoint.z);
        if (dCenter >= minSafeDist + 4.0 && dEuc >= minSafeDist + 4.0) {
          const isPine = rnd() < 0.68;
          if (isPine && placedPine.length < pineCount) {
            placedPine.push({ pos: candidate, scale: 0.90 + rnd() * 0.50, rotY: rnd() * Math.PI * 2 });
          } else if (!isPine && placedOak.length < oakCount) {
            placedOak.push({ pos: candidate, scale: 0.85 + rnd() * 0.45, rotY: rnd() * Math.PI * 2 });
          }
        }
      }
    }

    const dummy = new THREE.Object3D();

    for (let i = 0; i < pineCount; i++) {
      const item = placedPine[i] || { pos: new THREE.Vector3(9999, -999, 9999), scale: 1, rotY: 0 };
      const gy = this.getGroundY(item.pos.x, item.pos.z);
      dummy.position.set(item.pos.x, gy - 0.1, item.pos.z);
      dummy.scale.set(item.scale, item.scale, item.scale);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.updateMatrix();

      pineFoliageInst.setMatrixAt(i, dummy.matrix);
      pineTrunkInst.setMatrixAt(i, dummy.matrix);
    }

    for (let i = 0; i < oakCount; i++) {
      const item = placedOak[i] || { pos: new THREE.Vector3(9999, -999, 9999), scale: 1, rotY: 0 };
      const gy = this.getGroundY(item.pos.x, item.pos.z);
      dummy.position.set(item.pos.x, gy - 0.1, item.pos.z);
      dummy.scale.set(item.scale, item.scale, item.scale);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.updateMatrix();

      oakFoliageInst.setMatrixAt(i, dummy.matrix);
      oakTrunkInst.setMatrixAt(i, dummy.matrix);
    }

    pineFoliageInst.instanceMatrix.needsUpdate = true;
    pineTrunkInst.instanceMatrix.needsUpdate = true;
    oakFoliageInst.instanceMatrix.needsUpdate = true;
    oakTrunkInst.instanceMatrix.needsUpdate = true;

    this.scene.add(pineFoliageInst);
    this.scene.add(pineTrunkInst);
    this.scene.add(oakFoliageInst);
    this.scene.add(oakTrunkInst);

    this.trackDisposable(pineFoliageInst);
    this.trackDisposable(pineTrunkInst);
    this.trackDisposable(oakFoliageInst);
    this.trackDisposable(oakTrunkInst);
  }

  createHorizonMountainPanorama() {
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x565046, // Sunlit granite & mountain shale
      roughness: 0.88,
      metalness: 0.06,
      flatShading: false, // Smooth shading eliminates origami facet triangles
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: mountainMat });

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xd8e4ee, // Soft alpine snowdust on upper ridges
      roughness: 0.65,
      metalness: 0.04,
      flatShading: false,
      side: THREE.DoubleSide,
    });
    this.trackDisposable({ material: snowMat });

    const centerX = 65;
    const centerZ = 0;

    const mVerts = [];
    const mIndices = [];
    const snowVerts = [];
    const snowIndices = [];
    const numPeaks = 360;

    for (let p = 0; p <= numPeaks; p++) {
      const angle = (p / numPeaks) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const rBase = 530 + Math.sin(angle * 3) * 35 + Math.cos(angle * 6) * 25;
      const rRidge = 620 + Math.sin(angle * 4 + 0.8) * 45 + Math.cos(angle * 7) * 30;
      const rBack = 750 + Math.sin(angle * 3) * 40;

      const peakH = 82 +
        Math.sin(angle * 3 + 0.5) * 30 +
        Math.cos(angle * 5 + 1.2) * 22 +
        Math.sin(angle * 8 + 2.1) * 14 +
        Math.cos(angle * 14 + 0.9) * 8 +
        Math.sin(angle * 22 + 1.7) * 4;

      const midH = peakH * 0.46;
      const snowH = Math.max(65, peakH * 0.74);

      const vi = p * 4;
      mVerts.push(centerX + cosA * rBase, -0.06, centerZ + sinA * rBase);
      mVerts.push(centerX + cosA * rRidge * 0.98, midH, centerZ + sinA * rRidge * 0.98);
      mVerts.push(centerX + cosA * rRidge, peakH, centerZ + sinA * rRidge);
      mVerts.push(centerX + cosA * rBack, -0.06, centerZ + sinA * rBack);

      const svi = p * 2;
      snowVerts.push(centerX + cosA * rRidge * 0.99, snowH, centerZ + sinA * rRidge * 0.99);
      snowVerts.push(centerX + cosA * rRidge, peakH + 0.15, centerZ + sinA * rRidge);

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
    mGeo.setIndex(mIndices);
    mGeo.computeVertexNormals();
    const mMesh = new THREE.Mesh(mGeo, mountainMat);
    mMesh.receiveShadow = true;
    this.scene.add(mMesh);
    this.trackDisposable(mMesh);

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowVerts, 3));
    snowGeo.setIndex(snowIndices);
    snowGeo.computeVertexNormals();
    const snowMesh = new THREE.Mesh(snowGeo, snowMat);
    this.scene.add(snowMesh);
    this.trackDisposable(snowMesh);
  }

  createInstancedBoulders() {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x6e655c,
      roughness: 0.88,
      metalness: 0.08,
      flatShading: true,
    });
    this.trackDisposable({ material: rockMat });

    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    this.trackDisposable({ geometry: rockGeo });

    const count = 46;
    const instancedRocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
    instancedRocks.castShadow = true;
    instancedRocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < count; i++) {
      const t = (i / count + (i % 3) * 0.04) % 1;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const side = (i % 2 === 0 ? 1 : -1);
      const offsetDist = this.roadWidth / 2 + 3.8 + Math.random() * 4.0;
      const rockPos = pt.clone().addScaledVector(binormal, side * offsetDist);

      const scaleX = 0.7 + Math.random() * 1.1;
      const scaleY = 0.5 + Math.random() * 0.8;
      const scaleZ = 0.7 + Math.random() * 1.1;

      dummy.position.set(rockPos.x, pt.y - 0.2 + scaleY * 0.45, rockPos.z);
      dummy.scale.set(scaleX, scaleY, scaleZ);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      dummy.updateMatrix();

      instancedRocks.setMatrixAt(i, dummy.matrix);
    }

    instancedRocks.instanceMatrix.needsUpdate = true;
    this.scene.add(instancedRocks);
    this.trackDisposable(instancedRocks);
  }

  createSunsetLighting() {
    this.scene.fog = new THREE.Fog(0xb8d4eb, 200, 750);

    this.sunLight = new THREE.DirectionalLight(0xfff6ea, 1.35);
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

    const hemiLight = new THREE.HemisphereLight(0x8ac2f2, 0x3a4b30, 0.45);
    this.scene.add(hemiLight);

    const fillLight = new THREE.DirectionalLight(0xb5d3f2, 0.35);
    fillLight.position.set(-180, 150, -160);
    this.scene.add(fillLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.06);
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
   * Adds fluffy low-poly daylight clouds high in the sky (y = 120m to 160m)
   */
  createDriftingClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.98,
      metalness: 0.02,
      flatShading: true,
      transparent: true,
      opacity: 0.88,
    });
    this.trackDisposable({ material: cloudMat });

    const cloudClusterCenters = [
      { x: 120, y: 140, z: -80, scale: 22 },
      { x: -140, y: 155, z: 120, scale: 28 },
      { x: 260, y: 145, z: 180, scale: 25 },
      { x: -90, y: 160, z: -220, scale: 32 },
      { x: 340, y: 135, z: -140, scale: 24 },
      { x: 20, y: 150, z: 290, scale: 26 },
    ];

    const puffGeo = new THREE.DodecahedronGeometry(1, 1);
    this.trackDisposable({ geometry: puffGeo });

    cloudClusterCenters.forEach((cluster) => {
      const group = new THREE.Group();
      // 5-7 overlapping puffs per cloud cluster
      const puffs = [
        { x: 0, y: 0, z: 0, s: 1.0 },
        { x: 0.65, y: -0.15, z: 0.2, s: 0.8 },
        { x: -0.65, y: -0.1, z: -0.2, s: 0.75 },
        { x: 0.3, y: 0.3, z: -0.1, s: 0.7 },
        { x: -0.3, y: 0.25, z: 0.2, s: 0.72 },
        { x: 1.1, y: -0.25, z: 0.1, s: 0.55 },
      ];

      puffs.forEach((p) => {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(p.x * cluster.scale, p.y * cluster.scale * 0.6, p.z * cluster.scale);
        const sz = p.s * cluster.scale;
        puff.scale.set(sz, sz * 0.55, sz);
        group.add(puff);
      });

      group.position.set(cluster.x, cluster.y, cluster.z);
      this.scene.add(group);
      this.trackDisposable(group);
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
