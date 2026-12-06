import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { getCityTrait } from '../data/cityTraits';
import { CityVisibility } from '../game/gameState';
import { EmpireColorPreset, SEA_ROUTES, TechId } from '../game/seaRoutes';
import {
  createBeveledHexGeometry,
  createCityBorderRibbonGeometry,
  createCityCenterGeometry,
  createCityHighlightGeometry,
  createCitySetPerimeterGeometry,
  createForestGeometry,
  createHexGridOverlay,
  createHexRingGeometry,
  createHillGeometry,
  createMountainGeometry,
} from '../hex/hexGeometry';
import {
  CityMeta,
  HexMapPayload,
  HexTile,
  TERRAIN_CATALOG,
  TerrainType,
  ViewMode,
} from '../types';

export interface SceneCallbacks {
  onHoverTile: (tile: HexTile | null) => void;
  onSelectTile: (tile: HexTile | null, isProgrammatic?: boolean) => void;
  onCityBannerClick: (cityId: string) => void;
}

export interface GameVisualState {
  appMode: 'game' | 'vs' | 'atlas';
  visibilityMap: Map<string, CityVisibility>;
  capitalId: string | null;
  empireColor: EmpireColorPreset;
  unlockedTechs: TechId[];
  aiCapitalId?: string | null;
  aiEmpireColor?: EmpireColorPreset | null;
  aiGeneralEmoji?: string;
  treasureCityIds?: string[];
  fortifiedCityIds?: Record<string, number>;
  aiFortifiedCityIds?: Record<string, number>;
  telegraphedCityId?: string | null;
}

interface CityBanner {
  city: CityMeta;
  centerTile: HexTile;
  baseTopY: number;
  el: HTMLButtonElement;
  approxW: number;
}

interface LandmarkPin {
  tile: HexTile;
  worldPos: THREE.Vector3;
  el: HTMLDivElement;
  approxW: number;
}

function tileHash(q: number, r: number): number {
  let n = Math.imul(q, 374761393) + Math.imul(r, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function computeTileHeight(tile: HexTile): number {
  switch (tile.t) {
    case 'OCEAN':
      return 0.14;
    case 'COAST':
      return 0.21;
    case 'GRASSLAND':
      return 0.42 + Math.min(0.1, (tile.e / 90) * 0.1);
    case 'PLAINS':
      return 0.54 + Math.min(0.14, ((tile.e - 90) / 130) * 0.14);
    case 'HILLS':
      return 0.78 + Math.min(0.28, ((tile.e - 220) / 330) * 0.28);
    case 'MOUNTAIN':
      return 1.05 + Math.min(0.55, ((tile.e - 550) / 900) * 0.55);
  }
}

export class HexMapScene {
  private canvas: HTMLCanvasElement;
  private labelLayer: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: MapControls;
  private callbacks: SceneCallbacks;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-99, -99);
  private pointerDownPos = { x: 0, y: 0 };
  private activePointers = new Set<number>();
  private wasMultiTouch = false;

  private landMesh: THREE.InstancedMesh | null = null;
  private waterMesh: THREE.InstancedMesh | null = null;
  private mountainMesh: THREE.InstancedMesh | null = null;
  private hillMesh: THREE.InstancedMesh | null = null;
  private forestMesh: THREE.InstancedMesh | null = null;
  private cityCenterMesh: THREE.InstancedMesh | null = null;
  private cityBorderMesh: THREE.Mesh | null = null;
  private activeCityMesh: THREE.Mesh | null = null;
  private playerEmpireMesh: THREE.Mesh | null = null;
  private aiEmpireMesh: THREE.Mesh | null = null;
  private frontierBorderMesh: THREE.Mesh | null = null;
  private seaRouteGroup = new THREE.Group();
  private gridLines: THREE.LineSegments | null = null;

  private terrainColors: Float32Array | null = null;
  private empireColors: Float32Array | null = null;
  private empireLensEnabled = false;
  private userBordersVisible = true;
  private gameVisual: GameVisualState | null = null;

  private landTiles: HexTile[] = [];
  private waterTiles: HexTile[] = [];
  private mountainTiles: HexTile[] = [];
  private hillTiles: HexTile[] = [];
  private forestTiles: HexTile[] = [];
  private forestBaseMatrices: THREE.Matrix4[] = [];
  private centerTiles: HexTile[] = [];
  private centerBaseMatrices: THREE.Matrix4[] = [];

  private tileMap = new Map<string, HexTile>();
  private cityMap = new Map<string, CityMeta>();
  private tilesByCity = new Map<string, HexTile[]>();

  private cityBanners: CityBanner[] = [];
  private landmarkPins: LandmarkPin[] = [];

  private hoverRing: THREE.Mesh;
  private selectedRing: THREE.Mesh;
  private hoveredTile: HexTile | null = null;
  private selectedTile: HexTile | null = null;
  private highlightedCityId: string | null = null;

  private showLabels = true;
  private clock = new THREE.Clock();
  private elapsedTime = 0;
  private rafId = 0;

  private cameraLerp: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  private readonly defaultPos = new THREE.Vector3(6, 62, 68);
  private readonly defaultTarget = new THREE.Vector3(2, 0, 2);

  // World-space panning bounds keeping South Korea + Jeju + Ulleung/Dokdo framed
  private readonly panBounds = {
    minX: -52,
    maxX: 66,
    minZ: -64,
    maxZ: 68,
  };

  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private lastGestureScale = 1;

  constructor(
    canvas: HTMLCanvasElement,
    labelLayer: HTMLDivElement,
    callbacks: SceneCallbacks
  ) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1e2c');
    this.scene.fog = new THREE.FogExp2('#0c1e2c', 0.0026);

    // Tightened near/far frustum (2 -> 320) for 4x+ depth precision at all zoom levels
    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / window.innerHeight,
      2.0,
      320
    );
    this.camera.position.copy(this.defaultPos);

    this.controls = new MapControls(this.camera, this.canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 155;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minPolarAngle = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.update();

    this.setupLighting();
    this.setupOceanBackdrop();
    this.scene.add(this.seaRouteGroup);

    // Depth-tested rings with polygonOffset prevent Z-fighting AND mountain bleed-through
    const ringGeom = createHexRingGeometry(0.84, 1.03);
    this.hoverRing = new THREE.Mesh(
      ringGeom,
      new THREE.MeshBasicMaterial({
        color: 0xf6d57a,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      })
    );
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 10;
    this.scene.add(this.hoverRing);

    this.selectedRing = new THREE.Mesh(
      createHexRingGeometry(0.8, 1.06),
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      })
    );
    this.selectedRing.visible = false;
    this.selectedRing.renderOrder = 11;
    this.scene.add(this.selectedRing);

    this.bindEvents();
    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdbeeff, 0x3b3326, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.05);
    sun.position.set(48, 78, 42);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 220;
    const d = 72;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7cc6fe, 0.45);
    rim.position.set(-55, 35, -48);
    this.scene.add(rim);
  }

  private setupOceanBackdrop(): void {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.MeshStandardMaterial({
        color: 0x0b1f2e,
        roughness: 0.85,
        metalness: 0.15,
      })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.02;
    plane.receiveShadow = true;
    this.scene.add(plane);
  }

  public loadMap(payload: HexMapPayload): void {
    this.landTiles = [];
    this.waterTiles = [];
    this.mountainTiles = [];
    this.hillTiles = [];
    this.forestTiles = [];
    this.forestBaseMatrices = [];
    this.centerTiles = [];
    this.centerBaseMatrices = [];
    this.tileMap.clear();
    this.cityMap.clear();
    this.tilesByCity.clear();

    for (const city of payload.cities) {
      this.cityMap.set(city.id, city);
      this.tilesByCity.set(city.id, []);
    }

    const gridTargets: Array<{ x: number; z: number; topY: number }> = [];

    for (const tile of payload.tiles) {
      this.tileMap.set(`${tile.q},${tile.r}`, tile);
      const topY = computeTileHeight(tile);
      gridTargets.push({ x: tile.x, z: tile.z, topY });

      if (tile.t === 'OCEAN' || tile.t === 'COAST') {
        this.waterTiles.push(tile);
      } else {
        this.landTiles.push(tile);
        if (tile.c) this.tilesByCity.get(tile.c)?.push(tile);
        if (tile.cc === 1) {
          this.centerTiles.push(tile);
        } else {
          if (tile.t === 'MOUNTAIN') this.mountainTiles.push(tile);
          if (tile.t === 'HILLS') this.hillTiles.push(tile);
          if (tile.f === 1) this.forestTiles.push(tile);
        }
      }
    }

    const hexGeom = createBeveledHexGeometry();
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const colorAlt = new THREE.Color();
    const cityCol = new THREE.Color();
    const white = new THREE.Color(1, 1, 1);

    // 1. Land hex prisms + dual color buffers
    const landMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.04,
      flatShading: true,
    });
    this.landMesh = new THREE.InstancedMesh(hexGeom, landMat, this.landTiles.length);
    this.landMesh.castShadow = true;
    this.landMesh.receiveShadow = true;

    this.terrainColors = new Float32Array(this.landTiles.length * 3);
    this.empireColors = new Float32Array(this.landTiles.length * 3);

    this.landTiles.forEach((tile, i) => {
      const h = computeTileHeight(tile);
      dummy.position.set(tile.x, 0, tile.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      this.landMesh!.setMatrixAt(i, dummy.matrix);

      const meta = TERRAIN_CATALOG[tile.t];
      color.set(meta.color);
      colorAlt.set(meta.colorAlt);
      color.lerp(colorAlt, tileHash(tile.q, tile.r));
      this.landMesh!.setColorAt(i, color);

      this.terrainColors![i * 3] = color.r;
      this.terrainColors![i * 3 + 1] = color.g;
      this.terrainColors![i * 3 + 2] = color.b;

      const city = tile.c ? this.cityMap.get(tile.c) : undefined;
      if (city) {
        cityCol.set(city.color).lerp(color, 0.34);
      } else {
        cityCol.copy(color);
      }
      this.empireColors![i * 3] = cityCol.r;
      this.empireColors![i * 3 + 1] = cityCol.g;
      this.empireColors![i * 3 + 2] = cityCol.b;
    });
    this.landMesh.instanceMatrix.needsUpdate = true;
    if (this.landMesh.instanceColor) this.landMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.landMesh);

    // 2. Water hex prisms
    const waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.22,
      flatShading: true,
    });
    this.waterMesh = new THREE.InstancedMesh(hexGeom, waterMat, this.waterTiles.length);
    this.waterMesh.receiveShadow = true;

    this.waterTiles.forEach((tile, i) => {
      const h = computeTileHeight(tile);
      dummy.position.set(tile.x, 0, tile.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      this.waterMesh!.setMatrixAt(i, dummy.matrix);

      const meta = TERRAIN_CATALOG[tile.t];
      color.set(meta.color);
      colorAlt.set(meta.colorAlt);
      color.lerp(colorAlt, tileHash(tile.q + 11, tile.r - 7));
      this.waterMesh!.setColorAt(i, color);
    });
    this.waterMesh.instanceMatrix.needsUpdate = true;
    if (this.waterMesh.instanceColor) this.waterMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.waterMesh);

    // 3. Sculpted 3D Mountains (with per-instance color for Fog of War)
    if (this.mountainTiles.length > 0) {
      const mGeom = createMountainGeometry();
      const mMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.02,
        flatShading: true,
      });
      this.mountainMesh = new THREE.InstancedMesh(mGeom, mMat, this.mountainTiles.length);
      this.mountainMesh.castShadow = true;
      this.mountainMesh.receiveShadow = true;

      this.mountainTiles.forEach((tile, i) => {
        const baseH = computeTileHeight(tile);
        const peakScale = 0.85 + Math.min(1.45, ((tile.e - 550) / 800) * 1.45);
        dummy.position.set(tile.x, baseH - 0.04, tile.z);
        dummy.rotation.set(0, tileHash(tile.q, tile.r) * Math.PI * 2, 0);
        dummy.scale.set(1.0, peakScale, 1.0);
        dummy.updateMatrix();
        this.mountainMesh!.setMatrixAt(i, dummy.matrix);
        this.mountainMesh!.setColorAt(i, white);
      });
      this.mountainMesh.instanceMatrix.needsUpdate = true;
      if (this.mountainMesh.instanceColor) this.mountainMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.mountainMesh);
    }

    // 4. Rolling Hill Mounds (with per-instance color for Fog of War)
    if (this.hillTiles.length > 0) {
      const hGeom = createHillGeometry();
      const hMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.02,
        flatShading: true,
      });
      this.hillMesh = new THREE.InstancedMesh(hGeom, hMat, this.hillTiles.length);
      this.hillMesh.castShadow = true;
      this.hillMesh.receiveShadow = true;

      this.hillTiles.forEach((tile, i) => {
        const baseH = computeTileHeight(tile);
        const s = 0.85 + Math.min(0.65, ((tile.e - 220) / 330) * 0.65);
        dummy.position.set(tile.x, baseH - 0.03, tile.z);
        dummy.rotation.set(0, tileHash(tile.q + 5, tile.r + 3) * Math.PI * 2, 0);
        dummy.scale.set(1.0, s, 1.0);
        dummy.updateMatrix();
        this.hillMesh!.setMatrixAt(i, dummy.matrix);
        this.hillMesh!.setColorAt(i, white);
      });
      this.hillMesh.instanceMatrix.needsUpdate = true;
      if (this.hillMesh.instanceColor) this.hillMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.hillMesh);
    }

    // 5. Stylized Pine Forest Clusters
    if (this.forestTiles.length > 0) {
      const fGeom = createForestGeometry();
      const fMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.0,
        flatShading: true,
      });
      this.forestMesh = new THREE.InstancedMesh(fGeom, fMat, this.forestTiles.length);
      this.forestMesh.castShadow = true;
      this.forestMesh.receiveShadow = true;

      this.forestTiles.forEach((tile, i) => {
        const baseH = computeTileHeight(tile);
        const yOff = tile.t === 'HILLS' ? baseH + 0.12 : baseH - 0.02;
        const sc = 0.85 + tileHash(tile.q - 3, tile.r + 9) * 0.3;
        dummy.position.set(tile.x, yOff, tile.z);
        dummy.rotation.set(0, tileHash(tile.q + 19, tile.r) * Math.PI * 2, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        this.forestBaseMatrices.push(dummy.matrix.clone());
        this.forestMesh!.setMatrixAt(i, dummy.matrix);
      });
      this.forestMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.forestMesh);
    }

    // 6. 3D Low-Poly City Center Miniatures
    if (this.centerTiles.length > 0) {
      const cGeom = createCityCenterGeometry();
      const cMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.08,
        flatShading: true,
      });
      this.cityCenterMesh = new THREE.InstancedMesh(cGeom, cMat, this.centerTiles.length);
      this.cityCenterMesh.castShadow = true;
      this.cityCenterMesh.receiveShadow = true;

      this.centerTiles.forEach((tile, i) => {
        const city = tile.c ? this.cityMap.get(tile.c) : undefined;
        const sc = city?.tier === 1 ? 1.24 : city?.tier === 2 ? 1.02 : 0.84;
        const baseH = computeTileHeight(tile);
        dummy.position.set(tile.x, baseH - 0.01, tile.z);
        dummy.rotation.set(0, tileHash(tile.q * 3, tile.r * 5) * Math.PI * 2, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        this.centerBaseMatrices.push(dummy.matrix.clone());
        this.cityCenterMesh!.setMatrixAt(i, dummy.matrix);
      });
      this.cityCenterMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.cityCenterMesh);
    }

    // 7. Civilization-style City Boundary Ribbons (Atlas Mode)
    const borderGeom = createCityBorderRibbonGeometry(
      this.landTiles,
      this.tileMap,
      this.cityMap,
      computeTileHeight
    );
    const borderMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.cityBorderMesh = new THREE.Mesh(borderGeom, borderMat);
    this.cityBorderMesh.renderOrder = 3;
    this.scene.add(this.cityBorderMesh);

    // 8. Game Mode: Player Empire Outer Border & Frontier City Border
    this.playerEmpireMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xffe082,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    this.playerEmpireMesh.visible = false;
    this.playerEmpireMesh.renderOrder = 6;
    this.scene.add(this.playerEmpireMesh);

    this.aiEmpireMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xff6b81,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    this.aiEmpireMesh.visible = false;
    this.aiEmpireMesh.renderOrder = 6;
    this.scene.add(this.aiEmpireMesh);

    this.frontierBorderMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.frontierBorderMesh.visible = false;
    this.frontierBorderMesh.renderOrder = 5;
    this.scene.add(this.frontierBorderMesh);

    // 9. Dynamic Active City Perimeter Highlight Mesh
    this.activeCityMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xffea96,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    this.activeCityMesh.visible = false;
    this.activeCityMesh.renderOrder = 9;
    this.scene.add(this.activeCityMesh);

    // 10. Toggleable Civ Hex Grid Overlay
    const gridGeom = createHexGridOverlay(gridTargets);
    const gridMat = new THREE.LineBasicMaterial({
      color: 0xe6d4a3,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    this.gridLines = new THREE.LineSegments(gridGeom, gridMat);
    this.gridLines.renderOrder = 2;
    this.scene.add(this.gridLines);

    // 11. City Nameplate Banners + Natural Pins
    this.buildLabels(payload);
  }

  private buildLabels(payload: HexMapPayload): void {
    this.labelLayer.innerHTML = '';
    this.cityBanners = [];
    this.landmarkPins = [];

    for (const city of payload.cities) {
      const centerTile = this.tileMap.get(`${city.centerQ},${city.centerR}`);
      if (!centerTile) continue;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `city-banner city-banner--t${city.tier}`;
      btn.innerHTML = `<span class="city-dot" style="background:${city.borderColor}"></span><span class="city-name">${city.shortName}</span>`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onCityBannerClick(city.id);
      });
      this.labelLayer.appendChild(btn);

      this.cityBanners.push({
        city,
        centerTile,
        baseTopY: computeTileHeight(centerTile),
        el: btn,
        approxW: city.shortName.length * 12 + 42,
      });
    }

    for (const tile of payload.tiles) {
      if (!tile.l) continue;
      const el = document.createElement('div');
      const isPeak = tile.t === 'MOUNTAIN' && tile.l.endsWith('산');
      el.className = isPeak ? 'map-pin map-pin--peak' : 'map-pin';
      el.textContent = tile.l;
      this.labelLayer.appendChild(el);

      const h = computeTileHeight(tile) + (tile.t === 'MOUNTAIN' ? 1.85 : 0.65);
      this.landmarkPins.push({
        tile,
        worldPos: new THREE.Vector3(tile.x, h, tile.z),
        el,
        approxW: tile.l.length * 10 + 18,
      });
    }
  }

  public syncGameVisuals(visual: GameVisualState): void {
    this.gameVisual = visual;
    this.refreshLandColors();
    this.refreshFog3DProps();

    const isPlayMode = visual.appMode === 'game' || visual.appMode === 'vs';

    // Hide full-map city borders in Game/VS Mode so unexplored fogged borders aren't spoiled
    if (this.cityBorderMesh) {
      this.cityBorderMesh.visible = !isPlayMode && this.userBordersVisible;
    }

    const treasureSet = new Set(visual.treasureCityIds || []);
    const fortMap = visual.fortifiedCityIds || {};
    const aiFortMap = visual.aiFortifiedCityIds || {};
    const teleId = visual.telegraphedCityId || null;

    for (const b of this.cityBanners) {
      const vis = visual.visibilityMap.get(b.city.id) || 'fogged';
      b.el.classList.remove(
        'city-banner--owned',
        'city-banner--capital',
        'city-banner--frontier',
        'city-banner--locked',
        'city-banner--ai-owned',
        'city-banner--ai-frontier',
        'city-banner--ai-capital',
        'city-banner--treasure',
        'city-banner--fortified',
        'city-banner--warning'
      );

      if (!isPlayMode) {
        b.el.innerHTML = `<span class="city-dot" style="background:${b.city.borderColor}"></span><span class="city-name">${b.city.shortName}</span>`;
        continue;
      }

      const isTreasure = treasureSet.has(b.city.id);
      const fortTurns = fortMap[b.city.id] ?? 0;
      const isWarning = b.city.id === teleId;

      if (vis === 'owned') {
        const trait = getCityTrait(b.city.id);
        const isCap = b.city.id === visual.capitalId;
        b.el.classList.add('city-banner--owned');
        if (isCap) b.el.classList.add('city-banner--capital');
        if (fortTurns > 0) b.el.classList.add('city-banner--fortified');
        if (isWarning) b.el.classList.add('city-banner--warning');
        const prefix = isWarning ? '⚠️' : fortTurns > 0 ? '🛡️' : isCap ? '⭐' : trait.emoji;
        b.el.innerHTML = `<span class="city-emoji">${prefix}</span><span class="city-name">${b.city.shortName}</span>`;
      } else if (vis === 'ai_frontier') {
        const isAiCap = b.city.id === visual.aiCapitalId;
        const isAiFort = (aiFortMap[b.city.id] ?? 0) > 0;
        b.el.classList.add('city-banner--ai-frontier');
        if (isAiCap) b.el.classList.add('city-banner--ai-capital');
        if (isAiFort) b.el.classList.add('city-banner--fortified');
        b.el.innerHTML = `<span class="city-emoji">${isAiCap ? '🏴⚔️' : isAiFort ? '🛡️⚔️' : '⚔️'}</span><span class="city-name">${b.city.shortName}</span>`;
      } else if (vis === 'ai_owned') {
        const isAiCap = b.city.id === visual.aiCapitalId;
        const isAiFort = (aiFortMap[b.city.id] ?? 0) > 0;
        b.el.classList.add('city-banner--ai-owned');
        if (isAiCap) b.el.classList.add('city-banner--ai-capital');
        if (isAiFort) b.el.classList.add('city-banner--fortified');
        b.el.innerHTML = `<span class="city-emoji">${isAiCap ? `${visual.aiGeneralEmoji || '🏴'}` : isAiFort ? '🛡️' : '🚩'}</span><span class="city-name">${b.city.shortName}</span>`;
      } else if (vis === 'frontier') {
        b.el.classList.add('city-banner--frontier');
        if (isTreasure) b.el.classList.add('city-banner--treasure');
        b.el.innerHTML = `<span class="city-emoji">${isTreasure ? '🎁' : '🧭'}</span><span class="city-name">${b.city.shortName}</span>`;
      } else if (vis === 'locked_sea') {
        b.el.classList.add('city-banner--locked');
        b.el.innerHTML = `<span class="city-emoji">⛵</span><span class="city-name">${b.city.shortName}</span>`;
      } else if (isTreasure) {
        // Reveal glittering 🎁 Treasure Hubs through the fog so both sides race for them!
        b.el.classList.add('city-banner--treasure');
        b.el.innerHTML = `<span class="city-emoji">🎁</span><span class="city-name">${b.city.shortName}</span>`;
      }
    }

    if (!isPlayMode) {
      if (this.playerEmpireMesh) this.playerEmpireMesh.visible = false;
      if (this.aiEmpireMesh) this.aiEmpireMesh.visible = false;
      if (this.frontierBorderMesh) this.frontierBorderMesh.visible = false;
      this.seaRouteGroup.visible = false;
      return;
    }

    const ownedSet = new Set<string>();
    const aiOwnedSet = new Set<string>();
    const frontierSet = new Set<string>();
    for (const [id, vis] of visual.visibilityMap.entries()) {
      if (vis === 'owned') ownedSet.add(id);
      else if (vis === 'ai_owned' || vis === 'ai_frontier') aiOwnedSet.add(id);
      else if (vis === 'frontier') frontierSet.add(id);
    }

    if (this.playerEmpireMesh) {
      const geom = createCitySetPerimeterGeometry(
        ownedSet,
        this.landTiles,
        this.tileMap,
        computeTileHeight,
        0.042,
        0.74,
        0.99
      );
      this.playerEmpireMesh.geometry.dispose();
      this.playerEmpireMesh.geometry = geom;
      (this.playerEmpireMesh.material as THREE.MeshBasicMaterial).color.set(
        visual.empireColor.border
      );
      this.playerEmpireMesh.visible = ownedSet.size > 0;
    }

    if (this.aiEmpireMesh) {
      if (aiOwnedSet.size > 0 && visual.aiEmpireColor) {
        const geom = createCitySetPerimeterGeometry(
          aiOwnedSet,
          this.landTiles,
          this.tileMap,
          computeTileHeight,
          0.042,
          0.74,
          0.99
        );
        this.aiEmpireMesh.geometry.dispose();
        this.aiEmpireMesh.geometry = geom;
        (this.aiEmpireMesh.material as THREE.MeshBasicMaterial).color.set(
          visual.aiEmpireColor.border
        );
        this.aiEmpireMesh.visible = true;
      } else {
        this.aiEmpireMesh.visible = false;
      }
    }

    if (this.frontierBorderMesh) {
      const geom = createCitySetPerimeterGeometry(
        frontierSet,
        this.landTiles,
        this.tileMap,
        computeTileHeight,
        0.032,
        0.84,
        0.975
      );
      this.frontierBorderMesh.geometry.dispose();
      this.frontierBorderMesh.geometry = geom;
      this.frontierBorderMesh.visible = frontierSet.size > 0;
    }

    this.rebuildSeaRoutes(ownedSet, visual.unlockedTechs);
  }

  /**
   * Synchronizes 3D buildings, forests, mountains, and hills with Fog of War
   * so unexplored regions never leak bright props on top of dark fogged tiles.
   */
  private refreshFog3DProps(): void {
    const isGame = this.gameVisual?.appMode === 'game' || this.gameVisual?.appMode === 'vs';
    const visMap = this.gameVisual?.visibilityMap;

    const isFogged = (tile: HexTile): boolean => {
      if (!isGame || !visMap) return false;
      return (tile.c ? visMap.get(tile.c) : 'fogged') === 'fogged';
    };

    if (this.cityCenterMesh) {
      for (let i = 0; i < this.centerTiles.length; i++) {
        this.cityCenterMesh.setMatrixAt(
          i,
          isFogged(this.centerTiles[i]) ? this.zeroMatrix : this.centerBaseMatrices[i]
        );
      }
      this.cityCenterMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.forestMesh) {
      for (let i = 0; i < this.forestTiles.length; i++) {
        this.forestMesh.setMatrixAt(
          i,
          isFogged(this.forestTiles[i]) ? this.zeroMatrix : this.forestBaseMatrices[i]
        );
      }
      this.forestMesh.instanceMatrix.needsUpdate = true;
    }

    const white = new THREE.Color(1, 1, 1);
    const fogTint = new THREE.Color('#344658');

    if (this.mountainMesh) {
      for (let i = 0; i < this.mountainTiles.length; i++) {
        this.mountainMesh.setColorAt(i, isFogged(this.mountainTiles[i]) ? fogTint : white);
      }
      if (this.mountainMesh.instanceColor) this.mountainMesh.instanceColor.needsUpdate = true;
    }

    if (this.hillMesh) {
      for (let i = 0; i < this.hillTiles.length; i++) {
        this.hillMesh.setColorAt(i, isFogged(this.hillTiles[i]) ? fogTint : white);
      }
      if (this.hillMesh.instanceColor) this.hillMesh.instanceColor.needsUpdate = true;
    }
  }

  private rebuildSeaRoutes(ownedSet: Set<string>, unlockedTechs: TechId[]): void {
    while (this.seaRouteGroup.children.length > 0) {
      const child = this.seaRouteGroup.children[0] as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
      this.seaRouteGroup.remove(child);
    }

    this.seaRouteGroup.visible = true;
    for (const route of SEA_ROUTES) {
      const fromOwned = ownedSet.has(route.from);
      const toOwned = ownedSet.has(route.to);
      if (!fromOwned && !toOwned) continue;

      const cA = this.cityMap.get(route.from);
      const cB = this.cityMap.get(route.to);
      if (!cA || !cB) continue;
      const tA = this.tileMap.get(`${cA.centerQ},${cA.centerR}`);
      const tB = this.tileMap.get(`${cB.centerQ},${cB.centerR}`);
      if (!tA || !tB) continue;

      const unlocked = unlockedTechs.includes(route.requiredTech);
      const p0 = new THREE.Vector3(tA.x, computeTileHeight(tA) + 0.35, tA.z);
      const p2 = new THREE.Vector3(tB.x, computeTileHeight(tB) + 0.35, tB.z);
      const mid = p0.clone().add(p2).multiplyScalar(0.5);
      mid.y += Math.min(5.5, p0.distanceTo(p2) * 0.14);

      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const pts = curve.getPoints(28);
      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineDashedMaterial({
        color: unlocked ? 0x62f0ff : 0x7e94a8,
        dashSize: 0.7,
        gapSize: 0.45,
        transparent: true,
        opacity: unlocked ? 0.92 : 0.42,
      });
      const line = new THREE.Line(geom, mat);
      line.computeLineDistances();
      this.seaRouteGroup.add(line);
    }
  }

  private refreshLandColors(): void {
    if (!this.landMesh || !this.landMesh.instanceColor || !this.terrainColors || !this.empireColors) {
      return;
    }

    const out = this.landMesh.instanceColor.array as Float32Array;
    const isGame = this.gameVisual?.appMode === 'game' || this.gameVisual?.appMode === 'vs';

    if (!isGame || !this.gameVisual) {
      out.set(this.empireLensEnabled ? this.empireColors : this.terrainColors);
      this.landMesh.instanceColor.needsUpdate = true;
      return;
    }

    const fogColor = new THREE.Color('#283847');
    const lockedColor = new THREE.Color('#3c5569');
    const playerTint = new THREE.Color(this.gameVisual.empireColor.fill);
    const aiTint = new THREE.Color(this.gameVisual.aiEmpireColor?.fill || '#d9485f');
    const tmp = new THREE.Color();

    for (let i = 0; i < this.landTiles.length; i++) {
      const tile = this.landTiles[i];
      const vis = tile.c ? this.gameVisual.visibilityMap.get(tile.c) || 'fogged' : 'fogged';

      tmp.setRGB(
        this.terrainColors[i * 3],
        this.terrainColors[i * 3 + 1],
        this.terrainColors[i * 3 + 2]
      );

      if (vis === 'owned') {
        tmp.lerp(playerTint, this.empireLensEnabled ? 0.58 : 0.28);
      } else if (vis === 'ai_owned' || vis === 'ai_frontier') {
        tmp.lerp(aiTint, this.empireLensEnabled ? 0.62 : 0.38);
      } else if (vis === 'frontier') {
        // Bright natural terrain
      } else if (vis === 'locked_sea') {
        tmp.lerp(lockedColor, 0.45);
      } else {
        tmp.lerp(fogColor, 0.82);
      }

      out[i * 3] = tmp.r;
      out[i * 3 + 1] = tmp.g;
      out[i * 3 + 2] = tmp.b;
    }

    this.landMesh.instanceColor.needsUpdate = true;
  }

  public getCity(cityId: string | undefined): CityMeta | null {
    if (!cityId) return null;
    return this.cityMap.get(cityId) ?? null;
  }

  public getCityTerrainSummary(cityId: string): Record<TerrainType, number> {
    const counts: Record<TerrainType, number> = {
      OCEAN: 0,
      COAST: 0,
      GRASSLAND: 0,
      PLAINS: 0,
      HILLS: 0,
      MOUNTAIN: 0,
    };
    const tiles = this.tilesByCity.get(cityId) || [];
    for (const t of tiles) counts[t.t]++;
    return counts;
  }

  public clearHover(): void {
    if (!this.hoveredTile) return;
    this.hoveredTile = null;
    this.positionRing(this.hoverRing, null);
    this.updateActiveCityHighlight(this.selectedTile?.c ?? null);
    this.callbacks.onHoverTile(null);
  }

  private updateActiveCityHighlight(cityId: string | null): void {
    if (this.highlightedCityId === cityId) return;
    this.highlightedCityId = cityId;

    if (!this.activeCityMesh) return;
    if (!cityId) {
      this.activeCityMesh.visible = false;
      return;
    }

    if (this.gameVisual?.appMode === 'game' || this.gameVisual?.appMode === 'vs') {
      const vis = this.gameVisual.visibilityMap.get(cityId);
      if (vis === 'fogged') {
        this.activeCityMesh.visible = false;
        return;
      }
    }

    const cityTiles = this.tilesByCity.get(cityId);
    if (!cityTiles || cityTiles.length === 0) {
      this.activeCityMesh.visible = false;
      return;
    }

    const nextGeom = createCityHighlightGeometry(cityTiles, this.tileMap, computeTileHeight);
    this.activeCityMesh.geometry.dispose();
    this.activeCityMesh.geometry = nextGeom;
    this.activeCityMesh.visible = true;
  }

  public setEmpireLens(enabled: boolean): void {
    this.empireLensEnabled = enabled;
    this.refreshLandColors();
  }

  public setBordersVisible(visible: boolean): void {
    this.userBordersVisible = visible;
    if (this.cityBorderMesh) {
      const isGame = this.gameVisual?.appMode === 'game' || this.gameVisual?.appMode === 'vs';
      this.cityBorderMesh.visible = !isGame && visible;
    }
  }

  public setGridVisible(visible: boolean): void {
    if (this.gridLines) this.gridLines.visible = visible;
  }

  public setFoliageVisible(visible: boolean): void {
    if (this.forestMesh) this.forestMesh.visible = visible;
  }

  public setLabelsVisible(visible: boolean): void {
    this.showLabels = visible;
    this.labelLayer.style.display = visible ? 'block' : 'none';
  }

  private startCameraLerp(endPos: THREE.Vector3, endTarget: THREE.Vector3, duration = 0.55): void {
    this.cameraLerp = {
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget,
      elapsed: 0,
      duration,
    };
  }

  public setViewMode(mode: ViewMode): void {
    const target = this.controls.target.clone();
    if (mode === 'topdown') {
      this.startCameraLerp(new THREE.Vector3(target.x, 96, target.z + 6), target);
    } else {
      this.startCameraLerp(new THREE.Vector3(target.x + 4, 56, target.z + 60), target);
    }
  }

  public flyToCity(cityId: string, zoomDist = 30): void {
    const city = this.cityMap.get(cityId);
    if (!city) return;
    const centerTile = this.tileMap.get(`${city.centerQ},${city.centerR}`);
    if (!centerTile) return;

    this.selectedTile = centerTile;
    this.positionRing(this.selectedRing, centerTile);
    this.updateActiveCityHighlight(city.id);
    this.callbacks.onSelectTile(centerTile, true);

    this.startCameraLerp(
      new THREE.Vector3(centerTile.x + 2, zoomDist, centerTile.z + zoomDist * 0.85),
      new THREE.Vector3(centerTile.x, 0, centerTile.z)
    );
  }

  public resetCamera(): void {
    this.startCameraLerp(this.defaultPos.clone(), this.defaultTarget.clone());
  }

  /**
   * Smoothly zooms camera closer (factor < 1) or farther (factor > 1)
   * for on-screen + / - buttons used on trackpads & tablets.
   */
  public zoomByStep(factor: number): void {
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    const curDist = offset.length();
    const nextDist = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, curDist * factor)
    );
    offset.setLength(nextDist);
    this.startCameraLerp(target.clone().add(offset), target, 0.32);
  }

  /**
   * Immediate camera distance zoom used when intercepting trackpad pinch
   * or wheel events over floating city banners without touching DOM scale.
   */
  public zoomByWheelDelta(deltaY: number): void {
    this.cameraLerp = null;
    const clamped = Math.max(-180, Math.min(180, deltaY));
    const factor = Math.pow(1.0025, clamped);
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const nextDist = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, offset.length() * factor)
    );
    offset.setLength(nextDist);
    this.camera.position.copy(target).add(offset);
  }

  private isModalOpen(): boolean {
    const overlay = document.getElementById('game-modal-overlay');
    return Boolean(overlay && !overlay.classList.contains('hidden'));
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerCancel);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('wheel', this.onGlobalWheel, { capture: true, passive: false });
    window.addEventListener('gesturestart', this.onGestureStart as EventListener, { capture: true, passive: false });
    window.addEventListener('gesturechange', this.onGestureChange as EventListener, { capture: true, passive: false });
    window.addEventListener('gestureend', this.onGestureEnd as EventListener, { capture: true, passive: false });
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private onGlobalWheel = (e: WheelEvent): void => {
    const targetEl = e.target as HTMLElement | null;

    // Always block browser pinch-zoom (ctrlKey/metaKey + wheel) across the ENTIRE page
    // so quiz popups and city cards NEVER enlarge with browser viewport zoom.
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (!this.isModalOpen()) {
        this.zoomByWheelDelta(e.deltaY * 2.2);
      }
      return;
    }

    if (e.target === this.canvas) {
      this.cameraLerp = null;
      return;
    }

    // Forward mouse wheel over floating city banners directly to 3D map zoom
    if (!this.isModalOpen() && targetEl?.closest('.city-banner, .map-pin')) {
      e.preventDefault();
      this.zoomByWheelDelta(e.deltaY);
    }
  };

  private onTouchStart = (): void => {
    this.cameraLerp = null;
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onGestureStart = (e: Event): void => {
    e.preventDefault();
    this.lastGestureScale = (e as unknown as { scale?: number }).scale ?? 1;
  };

  private onGestureChange = (e: Event): void => {
    e.preventDefault();
    const scale = (e as unknown as { scale?: number }).scale ?? 1;
    if (!this.isModalOpen() && this.lastGestureScale > 0 && scale > 0) {
      const ratio = this.lastGestureScale / scale;
      this.lastGestureScale = scale;
      const target = this.controls.target;
      const offset = this.camera.position.clone().sub(target);
      const nextDist = Math.max(
        this.controls.minDistance,
        Math.min(this.controls.maxDistance, offset.length() * ratio)
      );
      offset.setLength(nextDist);
      this.camera.position.copy(target).add(offset);
    }
  };

  private onGestureEnd = (e: Event): void => {
    e.preventDefault();
    this.lastGestureScale = 1;
  };

  private updatePointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickTile(): HexTile | null {
    const targets: THREE.Object3D[] = [];
    if (this.landMesh) targets.push(this.landMesh);
    if (this.waterMesh) targets.push(this.waterMesh);
    if (targets.length === 0) return null;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;

    const hit = hits[0];
    if (hit.instanceId === undefined) return null;
    if (hit.object === this.landMesh) {
      return this.landTiles[hit.instanceId] ?? null;
    }
    if (hit.object === this.waterMesh) {
      return this.waterTiles[hit.instanceId] ?? null;
    }
    return null;
  }

  private positionRing(ring: THREE.Mesh, tile: HexTile | null): void {
    if (!tile) {
      ring.visible = false;
      return;
    }
    ring.visible = true;
    ring.position.set(tile.x, computeTileHeight(tile) + 0.04, tile.z);
  }

  private onPointerMove = (e: PointerEvent): void => {
    // Skip hover raycasting on touch pointers so sticky hover never blocks taps on mobile
    if (e.pointerType === 'touch') return;
    this.updatePointer(e);
    const tile = this.pickTile();
    if (tile !== this.hoveredTile) {
      this.hoveredTile = tile;
      this.positionRing(this.hoverRing, tile);
      const activeCityId = tile?.c ?? this.selectedTile?.c ?? null;
      this.updateActiveCityHighlight(activeCityId);
      this.canvas.style.cursor = tile ? 'pointer' : 'grab';
      this.callbacks.onHoverTile(tile);
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size > 1) {
      this.wasMultiTouch = true;
    } else {
      this.wasMultiTouch = false;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    }
    this.cameraLerp = null;
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.wasMultiTouch) {
      if (this.activePointers.size === 0) this.wasMultiTouch = false;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const maxTapMove = e.pointerType === 'touch' ? 16 : 6;
    if (Math.hypot(dx, dy) > maxTapMove) return;

    this.updatePointer(e);
    const tile = this.pickTile();
    this.selectedTile = tile;
    this.positionRing(this.selectedRing, tile);
    this.updateActiveCityHighlight(tile?.c ?? null);
    this.callbacks.onSelectTile(tile);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) this.wasMultiTouch = false;
  };

  private onPointerLeave = (): void => {
    this.clearHover();
  };

  private clampCameraTarget(): void {
    const t = this.controls.target;
    const clampedX = Math.max(this.panBounds.minX, Math.min(this.panBounds.maxX, t.x));
    const clampedZ = Math.max(this.panBounds.minZ, Math.min(this.panBounds.maxZ, t.z));
    const dx = clampedX - t.x;
    const dy = -t.y;
    const dz = clampedZ - t.z;

    if (dx !== 0 || dy !== 0 || dz !== 0) {
      t.set(clampedX, 0, clampedZ);
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
    }
  }

  private updateLabels(): void {
    if (!this.showLabels) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const proj = new THREE.Vector3();

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const maxTier = camDist > 76 ? 1 : camDist > 42 ? 2 : 3;
    const activeCityId = this.hoveredTile?.c ?? this.selectedTile?.c ?? null;
    const isGame = this.gameVisual?.appMode === 'game' || this.gameVisual?.appMode === 'vs';
    const cssTopStack = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--hud-top-stack') ||
        getComputedStyle(document.documentElement).getPropertyValue('--topbar-bottom')
    );
    const topSafeY =
      Number.isFinite(cssTopStack) && cssTopStack > 40
        ? cssTopStack + (width < 960 ? 52 : 12)
        : width < 960
          ? 210
          : 84;
    const bottomSafeY = width < 960 ? height - Math.min(220, height * 0.3) : height - 16;
    const closeZoomOffset = camDist < 28 ? 0.55 : 0.85;

    const placed: Array<[number, number, number, number]> = [];
    const collides = (x0: number, y0: number, x1: number, y1: number): boolean => {
      for (const b of placed) {
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return true;
      }
      return false;
    };

    const orderedBanners = [...this.cityBanners].sort((a, b) => {
      const aAct = a.city.id === activeCityId ? 0 : 1;
      const bAct = b.city.id === activeCityId ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
      if (isGame && this.gameVisual) {
        const aCap =
          a.city.id === this.gameVisual.capitalId || a.city.id === this.gameVisual.aiCapitalId
            ? 0
            : 1;
        const bCap =
          b.city.id === this.gameVisual.capitalId || b.city.id === this.gameVisual.aiCapitalId
            ? 0
            : 1;
        if (aCap !== bCap) return aCap - bCap;

        const aVis = this.gameVisual.visibilityMap.get(a.city.id);
        const bVis = this.gameVisual.visibilityMap.get(b.city.id);
        const rank = (v?: CityVisibility) =>
          v === 'ai_frontier'
            ? 0
            : v === 'frontier'
              ? 1
              : v === 'owned'
                ? 2
                : v === 'ai_owned'
                  ? 3
                  : v === 'locked_sea'
                    ? 4
                    : 5;
        if (rank(aVis) !== rank(bVis)) return rank(aVis) - rank(bVis);
      }
      if (a.city.tier !== b.city.tier) return a.city.tier - b.city.tier;
      return b.city.tileCount - a.city.tileCount;
    });

    for (const banner of orderedBanners) {
      const isActive = banner.city.id === activeCityId;
      banner.el.classList.toggle('city-banner--active', isActive);

      if (isGame && this.gameVisual) {
        const vis = this.gameVisual.visibilityMap.get(banner.city.id) || 'fogged';
        const isTreasure = this.gameVisual.treasureCityIds?.includes(banner.city.id) ?? false;
        if (vis === 'fogged' && !isTreasure) {
          banner.el.style.display = 'none';
          continue;
        }
      } else if (!isActive && banner.city.tier > maxTier) {
        banner.el.style.display = 'none';
        continue;
      }

      proj.set(
        banner.centerTile.x,
        banner.baseTopY + closeZoomOffset,
        banner.centerTile.z
      ).project(this.camera);

      // Guard both near (-1) and far (+1) clip planes to prevent inverted phantom labels
      if (proj.z < -1 || proj.z > 1 || proj.x < -1.05 || proj.x > 1.05 || proj.y < -1.05 || proj.y > 1.05) {
        banner.el.style.display = 'none';
        continue;
      }

      const sx = (proj.x * 0.5 + 0.5) * width;
      const sy = (-proj.y * 0.5 + 0.5) * height;
      const hw = banner.approxW * 0.5 + 4;
      const hh = 13;

      if (!isActive && (sy - hh * 2 < topSafeY || sy > bottomSafeY)) {
        banner.el.style.display = 'none';
        continue;
      }

      if (!isActive && collides(sx - hw, sy - hh * 2, sx + hw, sy + 2)) {
        banner.el.style.display = 'none';
        continue;
      }

      placed.push([sx - hw, sy - hh * 2, sx + hw, sy + 2]);
      banner.el.style.display = 'inline-flex';
      banner.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    for (const pin of this.landmarkPins) {
      if (isGame && this.gameVisual && pin.tile.c) {
        const vis = this.gameVisual.visibilityMap.get(pin.tile.c);
        if (vis === 'fogged') {
          pin.el.style.display = 'none';
          continue;
        }
      }
      proj.copy(pin.worldPos).project(this.camera);
      if (proj.z < -1 || proj.z > 1 || proj.x < -1.05 || proj.x > 1.05 || proj.y < -1.05 || proj.y > 1.05) {
        pin.el.style.display = 'none';
        continue;
      }
      const sx = (proj.x * 0.5 + 0.5) * width;
      const sy = (-proj.y * 0.5 + 0.5) * height;
      const hw = pin.approxW * 0.5 + 3;
      const isDokdo = pin.tile.l === '독도';
      if (sy - 22 < topSafeY) {
        pin.el.style.display = 'none';
        continue;
      }
      if (!isDokdo && collides(sx - hw, sy - 22, sx + hw, sy + 2)) {
        pin.el.style.display = 'none';
        continue;
      }
      placed.push([sx - hw, sy - 22, sx + hw, sy + 2]);
      pin.el.style.display = 'block';
      pin.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.elapsedTime += dt;

    if (this.cameraLerp) {
      this.cameraLerp.elapsed += dt;
      const rawT = Math.min(1, this.cameraLerp.elapsed / this.cameraLerp.duration);
      const eased = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.cameraLerp.startPos, this.cameraLerp.endPos, eased);
      this.controls.target.lerpVectors(this.cameraLerp.startTarget, this.cameraLerp.endTarget, eased);
      if (rawT >= 1) {
        this.cameraLerp = null;
      }
    }

    if (this.waterMesh) {
      this.waterMesh.position.y = Math.sin(this.elapsedTime * 1.4) * 0.015;
    }

    if (this.frontierBorderMesh && this.frontierBorderMesh.visible) {
      (this.frontierBorderMesh.material as THREE.MeshBasicMaterial).opacity =
        0.62 + 0.26 * Math.sin(this.elapsedTime * 2.8);
    }

    this.controls.update();
    this.clampCameraTarget();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('wheel', this.onGlobalWheel, { capture: true });
    window.removeEventListener('gesturestart', this.onGestureStart as EventListener, { capture: true });
    window.removeEventListener('gesturechange', this.onGestureChange as EventListener, { capture: true });
    window.removeEventListener('gestureend', this.onGestureEnd as EventListener, { capture: true });
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
