import * as THREE from 'three';

/**
 * Enclosed Industrial Combat Arena
 * Size: 160m x 160m enclosed with barricades, support pillars, tire barriers, and lighting.
 */
export class Arena {
  constructor(scene) {
    this.scene = scene;
    this.colliders = []; // Array of collision shapes: { type: 'box'|'circle', x, z, width, depth, radius }
    this.disposables = [];

    this.init();
  }

  init() {
    this.createGround();
    this.createPerimeterWalls();
    this.createObstacles();
    this.createLighting();
  }

  trackDisposable(obj) {
    if (obj.geometry) this.disposables.push(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => this.disposables.push(m));
      } else {
        this.disposables.push(obj.material);
      }
    }
  }

  createGround() {
    const size = 160;

    // Ground Plane with industrial asphalt/grid look
    const groundGeo = new THREE.PlaneGeometry(size, size, 32, 32);
    groundGeo.rotateX(-Math.PI / 2);

    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x141822,
      roughness: 0.85,
      metalness: 0.25,
    });

    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.trackDisposable(ground);

    // Grid Floor Overlay
    const gridHelper = new THREE.GridHelper(size, 40, 0x00f0ff, 0x1f293d);
    gridHelper.position.y = 0.02;
    this.scene.add(gridHelper);
    this.disposables.push(gridHelper.geometry, gridHelper.material);

    // Center Combat Ring Marker
    const ringGeo = new THREE.RingGeometry(18, 19.5, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.03;
    this.scene.add(ringMesh);
    this.trackDisposable(ringMesh);

    // Outer Danger Perimeter Warning Line
    const outerRingGeo = new THREE.RingGeometry(68, 70, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xff3366,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.03;
    this.scene.add(outerRing);
    this.trackDisposable(outerRing);
  }

  createPerimeterWalls() {
    const half = 76;
    const height = 5;
    const thickness = 2.5;
    const wallLength = half * 2;

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x222838,
      metalness: 0.65,
      roughness: 0.35,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xffaa00,
      emissive: 0xaa6600,
      emissiveIntensity: 0.4,
      metalness: 0.8,
      roughness: 0.2,
    });

    const configs = [
      { x: 0, z: -half, w: wallLength, d: thickness, rot: 0 },
      { x: 0, z: half, w: wallLength, d: thickness, rot: 0 },
      { x: -half, z: 0, w: thickness, d: wallLength, rot: 0 },
      { x: half, z: 0, w: thickness, d: wallLength, rot: 0 },
    ];

    configs.forEach((cfg) => {
      const geo = new THREE.BoxGeometry(cfg.w, height, cfg.d);
      const wall = new THREE.Mesh(geo, wallMat);
      wall.position.set(cfg.x, height / 2, cfg.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this.trackDisposable(wall);

      // Warning hazard trim along top of barrier
      const trimGeo = new THREE.BoxGeometry(cfg.w, 0.4, cfg.d + 0.1);
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.set(cfg.x, height + 0.2, cfg.z);
      this.scene.add(trim);
      this.trackDisposable(trim);

      // Register bounding box collider
      this.colliders.push({
        type: 'box',
        minX: cfg.x - cfg.w / 2 - 1.2,
        maxX: cfg.x + cfg.w / 2 + 1.2,
        minZ: cfg.z - cfg.d / 2 - 1.2,
        maxZ: cfg.z + cfg.d / 2 + 1.2,
      });
    });
  }

  createObstacles() {
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x2d3446,
      metalness: 0.8,
      roughness: 0.3,
    });

    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0xffaa00,
      roughness: 0.4,
      metalness: 0.7,
    });

    // 4 Quad Pillars around the central zone
    const pillarCoords = [
      { x: -35, z: -35 },
      { x: 35, z: -35 },
      { x: -35, z: 35 },
      { x: 35, z: 35 },
    ];

    pillarCoords.forEach(({ x, z }) => {
      // Main octagonal concrete/steel support column
      const pillarGeo = new THREE.CylinderGeometry(3.5, 3.8, 14, 16);
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(x, 7, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
      this.trackDisposable(pillar);

      // Yellow crash collar around base
      const collarGeo = new THREE.CylinderGeometry(4.2, 4.4, 2.2, 16);
      const collar = new THREE.Mesh(collarGeo, bollardMat);
      collar.position.set(x, 1.1, z);
      collar.castShadow = true;
      this.scene.add(collar);
      this.trackDisposable(collar);

      // Add cyan spot beacon on top of pillar
      const beaconLight = new THREE.PointLight(0x00f0ff, 2.0, 30, 2);
      beaconLight.position.set(x, 13.5, z);
      this.scene.add(beaconLight);

      // Register circle collider
      this.colliders.push({
        type: 'circle',
        x,
        z,
        radius: 4.6, // cylinder radius + car buffer
      });
    });

    // Tire barrier stacks in corner zones
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x18181c,
      roughness: 0.9,
      metalness: 0.1,
    });

    const barrierLocations = [
      { x: 0, z: -48, w: 16, d: 3 },
      { x: 0, z: 48, w: 16, d: 3 },
      { x: -48, z: 0, w: 3, d: 16 },
      { x: 48, z: 0, w: 3, d: 16 },
    ];

    barrierLocations.forEach((loc) => {
      const barrierGeo = new THREE.BoxGeometry(loc.w, 1.8, loc.d);
      const barrier = new THREE.Mesh(barrierGeo, tireMat);
      barrier.position.set(loc.x, 0.9, loc.z);
      barrier.castShadow = true;
      barrier.receiveShadow = true;
      this.scene.add(barrier);
      this.trackDisposable(barrier);

      this.colliders.push({
        type: 'box',
        minX: loc.x - loc.w / 2 - 1.2,
        maxX: loc.x + loc.w / 2 + 1.2,
        minZ: loc.z - loc.d / 2 - 1.2,
        maxZ: loc.z + loc.d / 2 + 1.2,
      });
    });
  }

  createLighting() {
    // Ambient Light (deep moody blue-gray)
    const ambientLight = new THREE.AmbientLight(0x8da0cb, 0.65);
    this.scene.add(ambientLight);

    // Main Directional Sun / Overhead Floodlight
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(50, 75, 40);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 200;
    dirLight.shadow.camera.left = -90;
    dirLight.shadow.camera.right = 90;
    dirLight.shadow.camera.top = 90;
    dirLight.shadow.camera.bottom = -90;
    dirLight.shadow.bias = -0.0005;
    this.scene.add(dirLight);

    // Accent Rim Light (Cyber Pink/Orange)
    const rimLight = new THREE.DirectionalLight(0xff0055, 0.7);
    rimLight.position.set(-50, 30, -50);
    this.scene.add(rimLight);

    // Center Arena Atmospheric Cyan Point Light
    const centerLight = new THREE.PointLight(0x00f0ff, 3.0, 90, 1.6);
    centerLight.position.set(0, 16, 0);
    this.scene.add(centerLight);
  }

  checkCollision(nextX, nextZ, carRadius = 1.3) {
    for (const c of this.colliders) {
      if (c.type === 'box') {
        if (
          nextX + carRadius > c.minX &&
          nextX - carRadius < c.maxX &&
          nextZ + carRadius > c.minZ &&
          nextZ - carRadius < c.maxZ
        ) {
          // Compute normal for bounce
          const overlapLeft = nextX + carRadius - c.minX;
          const overlapRight = c.maxX - (nextX - carRadius);
          const overlapTop = nextZ + carRadius - c.minZ;
          const overlapBottom = c.maxZ - (nextZ - carRadius);

          const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
          let normalX = 0;
          let normalZ = 0;

          if (minOverlap === overlapLeft) normalX = -1;
          else if (minOverlap === overlapRight) normalX = 1;
          else if (minOverlap === overlapTop) normalZ = -1;
          else normalZ = 1;

          return { collided: true, normalX, normalZ, minOverlap };
        }
      } else if (c.type === 'circle') {
        const dx = nextX - c.x;
        const dz = nextZ - c.z;
        const distSq = dx * dx + dz * dz;
        const minDist = c.radius + carRadius;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          return {
            collided: true,
            normalX: dx / dist,
            normalZ: dz / dist,
            minOverlap: minDist - dist,
          };
        }
      }
    }
    return { collided: false };
  }

  dispose() {
    this.disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    });
    this.disposables = [];
    this.colliders = [];
  }
}
