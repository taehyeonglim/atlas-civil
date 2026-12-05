import * as THREE from 'three';

/**
 * Pointy-top hexagon vertex positions at angle (60*i + 30) degrees.
 */
function hexCorner(radius: number, i: number): [number, number] {
  const angle = ((60 * i + 30) * Math.PI) / 180;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

/**
 * Creates a unit-height (0 -> 1 on Y) beveled pointy-top hexagonal prism
 * with vertex colors so the top cap takes the terrain tint while the bevel
 * catches sunlight and the lower cliff skirt shows earthy stratum shading.
 */
export function createBeveledHexGeometry(
  outerRadius = 0.985,
  bevelInset = 0.08,
  bevelHeight = 0.12
): THREE.BufferGeometry {
  const innerRadius = outerRadius - bevelInset;
  const topY = 1.0;
  const bevelY = 1.0 - bevelHeight;
  const bottomY = 0.0;

  const positions: number[] = [];
  const colors: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: [number, number, number],
    cb: [number, number, number],
    cc: [number, number, number]
  ) => {
    positions.push(...a, ...b, ...c);
    colors.push(...ca, ...cb, ...cc);
  };

  const cTop: [number, number, number] = [1.0, 1.0, 1.0];
  const cBevelTop: [number, number, number] = [0.95, 0.95, 0.92];
  const cBevelOut: [number, number, number] = [0.76, 0.74, 0.69];
  const cSkirtTop: [number, number, number] = [0.58, 0.54, 0.48];
  const cSkirtBot: [number, number, number] = [0.34, 0.31, 0.28];

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const [ix0, iz0] = hexCorner(innerRadius, i);
    const [ix1, iz1] = hexCorner(innerRadius, next);
    const [ox0, oz0] = hexCorner(outerRadius, i);
    const [ox1, oz1] = hexCorner(outerRadius, next);

    // 1. Top center fan (CCW looking from +Y -> normal +Y)
    pushTri(
      [0, topY, 0],
      [ix1, topY, iz1],
      [ix0, topY, iz0],
      cTop,
      cTop,
      cTop
    );

    // 2. Chamfered bevel quad
    pushTri(
      [ix0, topY, iz0],
      [ix1, topY, iz1],
      [ox1, bevelY, oz1],
      cBevelTop,
      cBevelTop,
      cBevelOut
    );
    pushTri(
      [ix0, topY, iz0],
      [ox1, bevelY, oz1],
      [ox0, bevelY, oz0],
      cBevelTop,
      cBevelOut,
      cBevelOut
    );

    // 3. Vertical cliff skirt quad
    pushTri(
      [ox0, bevelY, oz0],
      [ox1, bevelY, oz1],
      [ox1, bottomY, oz1],
      cSkirtTop,
      cSkirtTop,
      cSkirtBot
    );
    pushTri(
      [ox0, bevelY, oz0],
      [ox1, bottomY, oz1],
      [ox0, bottomY, oz0],
      cSkirtTop,
      cSkirtBot,
      cSkirtBot
    );
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Faceted multi-peak Civ-style mountain mesh with rock-to-snow vertex colors.
 */
export function createMountainGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const addPeak = (
    cx: number,
    cz: number,
    radius: number,
    height: number,
    sides: number,
    snowLine: number
  ) => {
    const baseColor = new THREE.Color('#64695d');
    const midColor = new THREE.Color('#7f837a');
    const peakColor = height > snowLine ? new THREE.Color('#eceee8') : new THREE.Color('#a4a89e');

    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const r0 = radius * (0.85 + 0.25 * Math.sin(i * 2.3 + cx * 5));
      const r1 = radius * (0.85 + 0.25 * Math.sin((i + 1) * 2.3 + cx * 5));

      const x0 = cx + Math.cos(a0) * r0;
      const z0 = cz + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r1;
      const z1 = cz + Math.sin(a1) * r1;

      // Mid-ridge ring for faceted alpine look
      const mx0 = cx + (x0 - cx) * 0.42;
      const mz0 = cz + (z0 - cz) * 0.42;
      const mx1 = cx + (x1 - cx) * 0.42;
      const mz1 = cz + (z1 - cz) * 0.42;
      const my = height * 0.56;

      // Lower slope quad
      positions.push(x1, 0, z1, x0, 0, z0, mx0, my, mz0);
      colors.push(
        baseColor.r, baseColor.g, baseColor.b,
        baseColor.r, baseColor.g, baseColor.b,
        midColor.r, midColor.g, midColor.b
      );

      positions.push(x1, 0, z1, mx0, my, mz0, mx1, my, mz1);
      colors.push(
        baseColor.r, baseColor.g, baseColor.b,
        midColor.r, midColor.g, midColor.b,
        midColor.r, midColor.g, midColor.b
      );

      // Upper peak triangle
      positions.push(mx1, my, mz1, mx0, my, mz0, cx, height, cz);
      colors.push(
        midColor.r, midColor.g, midColor.b,
        midColor.r, midColor.g, midColor.b,
        peakColor.r, peakColor.g, peakColor.b
      );
    }
  };

  // Main alpine peak + 2 secondary ridges
  addPeak(0.0, -0.04, 0.72, 1.0, 7, 0.85);
  addPeak(-0.34, 0.24, 0.46, 0.62, 6, 0.9);
  addPeak(0.32, 0.2, 0.42, 0.54, 6, 0.9);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Rolling multi-mound hill geometry sitting cleanly on HILLS hex tops.
 */
export function createHillGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const addMound = (cx: number, cz: number, radius: number, height: number) => {
    const sides = 7;
    const baseC = new THREE.Color('#7f8a42');
    const topC = new THREE.Color('#a4ac58');

    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * radius;
      const z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius;
      const z1 = cz + Math.sin(a1) * radius;

      positions.push(x1, 0, z1, x0, 0, z0, cx, height, cz);
      colors.push(
        baseC.r, baseC.g, baseC.b,
        baseC.r, baseC.g, baseC.b,
        topC.r, topC.g, topC.b
      );
    }
  };

  addMound(-0.18, -0.1, 0.52, 0.28);
  addMound(0.24, 0.14, 0.44, 0.22);
  addMound(-0.1, 0.26, 0.36, 0.17);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Miniature stylized pine tree cluster for forested tiles (Civ VI woods feel).
 */
export function createForestGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const addPine = (cx: number, cz: number, scale: number, shade: number) => {
    const sides = 5;
    const trunkC = new THREE.Color('#5a432d');
    const lowLeaf = new THREE.Color('#275429').multiplyScalar(shade);
    const highLeaf = new THREE.Color('#3e7b36').multiplyScalar(shade);

    const trunkR = 0.035 * scale;
    const trunkH = 0.14 * scale;
    const coneR = 0.17 * scale;
    const coneH = 0.38 * scale;

    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;

      // Trunk prism face (simplified triangle)
      const tx0 = cx + Math.cos(a0) * trunkR;
      const tz0 = cz + Math.sin(a0) * trunkR;
      const tx1 = cx + Math.cos(a1) * trunkR;
      const tz1 = cz + Math.sin(a1) * trunkR;
      positions.push(tx1, 0, tz1, tx0, 0, tz0, cx, trunkH * 1.4, cz);
      colors.push(
        trunkC.r, trunkC.g, trunkC.b,
        trunkC.r, trunkC.g, trunkC.b,
        trunkC.r, trunkC.g, trunkC.b
      );

      // Canopy cone face
      const x0 = cx + Math.cos(a0) * coneR;
      const z0 = cz + Math.sin(a0) * coneR;
      const x1 = cx + Math.cos(a1) * coneR;
      const z1 = cz + Math.sin(a1) * coneR;
      positions.push(x1, trunkH, z1, x0, trunkH, z0, cx, trunkH + coneH, cz);
      colors.push(
        lowLeaf.r, lowLeaf.g, lowLeaf.b,
        lowLeaf.r, lowLeaf.g, lowLeaf.b,
        highLeaf.r, highLeaf.g, highLeaf.b
      );
    }
  };

  addPine(-0.28, -0.18, 1.05, 1.0);
  addPine(0.24, -0.22, 0.92, 0.92);
  addPine(0.02, 0.1, 1.15, 1.06);
  addPine(-0.22, 0.28, 0.85, 0.9);
  addPine(0.32, 0.22, 0.96, 0.98);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Glowing hex selection/hover ring geometry (flat band around pointy-top hex).
 */
export function createHexRingGeometry(
  innerRadius = 0.86,
  outerRadius = 1.01
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const [ix0, iz0] = hexCorner(innerRadius, i);
    const [ix1, iz1] = hexCorner(innerRadius, next);
    const [ox0, oz0] = hexCorner(outerRadius, i);
    const [ox1, oz1] = hexCorner(outerRadius, next);

    positions.push(ix0, 0, iz0, ix1, 0, iz1, ox1, 0, oz1);
    positions.push(ix0, 0, iz0, ox1, 0, oz1, ox0, 0, oz0);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a single LineSegments geometry outlining all hex tile tops.
 */
export function createHexGridOverlay(
  tiles: Array<{ x: number; z: number; topY: number }>,
  radius = 0.97
): THREE.BufferGeometry {
  const positions = new Float32Array(tiles.length * 6 * 2 * 3);
  let ptr = 0;
  for (const tile of tiles) {
    const y = tile.topY + 0.015;
    for (let i = 0; i < 6; i++) {
      const next = (i + 1) % 6;
      const [x0, z0] = hexCorner(radius, i);
      const [x1, z1] = hexCorner(radius, next);
      positions[ptr++] = tile.x + x0;
      positions[ptr++] = y;
      positions[ptr++] = tile.z + z0;
      positions[ptr++] = tile.x + x1;
      positions[ptr++] = y;
      positions[ptr++] = tile.z + z1;
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geom;
}
