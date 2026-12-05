import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import { PNG } from 'pngjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache');
const OUTPUT_FILE = path.join(ROOT_DIR, 'public', 'data', 'korea-hex-map.json');

// Reference projection center (South Korea center)
const REF_LAT = 36.0;
const REF_LNG = 127.8;
const KM_PER_DEG_LAT = 111.32;
const KM_PER_DEG_LNG = 111.32 * Math.cos((REF_LAT * Math.PI) / 180);

// Pointy-top hex outer radius in km (~7.45 km center-to-center -> ~2,000 land hexes)
const HEX_RADIUS_KM = 4.3;
const SQRT3 = Math.sqrt(3);

const GEOJSON_URLS = [
  'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-provinces-2018-geo.json',
  'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/gadm/json/skorea-provinces-geo.json',
];

const TERRARIUM_ZOOM = 8;

const PROVINCE_NAME_MAP = {
  서울특별시: '서울특별시',
  부산광역시: '부산광역시',
  대구광역시: '대구광역시',
  인천광역시: '인천광역시',
  광주광역시: '광주광역시',
  대전광역시: '대전광역시',
  울산광역시: '울산광역시',
  세종특별자치시: '세종특별자치시',
  경기도: '경기도',
  강원도: '강원특별자치도',
  강원특별자치도: '강원특별자치도',
  충청북도: '충청북도',
  충청남도: '충청남도',
  전라북도: '전북특별자치도',
  전북특별자치도: '전북특별자치도',
  전라남도: '전라남도',
  경상북도: '경상북도',
  경상남도: '경상남도',
  제주특별자치도: '제주특별자치도',
};

// Strategic islands that can be missed by grid sampling
const PINNED_ISLANDS = [
  { lat: 37.2429, lng: 131.867, province: '경상북도', label: '독도', minElev: 168, forceTerrain: 'HILLS' },
  { lat: 37.5064, lng: 130.8572, province: '경상북도', label: '울릉도', minElev: 620, forceTerrain: 'MOUNTAIN' },
  { lat: 37.9675, lng: 124.6611, province: '인천광역시', label: '백령도', minElev: 120 },
  { lat: 37.6669, lng: 125.7025, province: '인천광역시', label: '연평도', minElev: 80 },
  { lat: 33.1167, lng: 126.2683, province: '제주특별자치도', label: '마라도', minElev: 39 },
  { lat: 34.0278, lng: 127.3114, province: '전라남도', label: '거문도', minElev: 180 },
  { lat: 34.6778, lng: 125.425, province: '전라남도', label: '흑산도', minElev: 220 },
];

// Landmarks to label on their nearest land hex
const LANDMARKS = [
  { lat: 37.5665, lng: 126.978, label: '서울' },
  { lat: 35.1796, lng: 129.0756, label: '부산' },
  { lat: 37.4563, lng: 126.7052, label: '인천' },
  { lat: 35.8714, lng: 128.6014, label: '대구' },
  { lat: 36.3504, lng: 127.3845, label: '대전' },
  { lat: 35.1595, lng: 126.8526, label: '광주' },
  { lat: 35.5384, lng: 129.3114, label: '울산' },
  { lat: 36.48, lng: 127.289, label: '세종' },
  { lat: 33.3617, lng: 126.5292, label: '한라산' },
  { lat: 35.337, lng: 127.7306, label: '지리산' },
  { lat: 38.1194, lng: 128.4656, label: '설악산' },
  { lat: 37.0956, lng: 128.9167, label: '태백산' },
  { lat: 36.5439, lng: 127.87, label: '속리산' },
  { lat: 35.8562, lng: 129.2247, label: '경주' },
  { lat: 37.7519, lng: 128.8761, label: '강릉' },
  { lat: 34.7604, lng: 127.6622, label: '여수' },
  { lat: 35.8242, lng: 127.148, label: '전주' },
];

function axialToKm(q, r) {
  const x = HEX_RADIUS_KM * SQRT3 * (q + r / 2);
  const z = HEX_RADIUS_KM * 1.5 * r;
  return { x, z };
}

function kmToLatLng(x, z) {
  const lng = REF_LNG + x / KM_PER_DEG_LNG;
  const lat = REF_LAT - z / KM_PER_DEG_LAT;
  return { lat, lng };
}

function latLngToAxial(lat, lng) {
  const x = (lng - REF_LNG) * KM_PER_DEG_LNG;
  const z = (REF_LAT - lat) * KM_PER_DEG_LAT;
  const qf = ((SQRT3 / 3) * x - (1 / 3) * z) / HEX_RADIUS_KM;
  const rf = ((2 / 3) * z) / HEX_RADIUS_KM;
  return axialRound(qf, rf);
}

function axialRound(qf, rf) {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  let s = Math.round(sf);
  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);
  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  return { q, r };
}

function hexKey(q, r) {
  return `${q},${r}`;
}

const HEX_DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

function hash2D(q, r) {
  let n = Math.imul(q, 374761393) + Math.imul(r, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

async function fetchWithCache(url, cacheName) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, cacheName);
  try {
    return await fs.readFile(cachePath);
  } catch {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(cachePath, buf);
    return buf;
  }
}

async function loadKoreaGeoJSON() {
  let lastError;
  for (let i = 0; i < GEOJSON_URLS.length; i++) {
    try {
      const buf = await fetchWithCache(GEOJSON_URLS[i], `skorea-provinces-${i}.json`);
      const geo = JSON.parse(buf.toString('utf8'));
      console.log(`Loaded GeoJSON (${geo.features.length} features) from source #${i + 1}`);
      return geo;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

function computeBBox(coords, bbox = [Infinity, Infinity, -Infinity, -Infinity]) {
  if (typeof coords[0] === 'number') {
    const [lng, lat] = coords;
    if (lng < bbox[0]) bbox[0] = lng;
    if (lat < bbox[1]) bbox[1] = lat;
    if (lng > bbox[2]) bbox[2] = lng;
    if (lat > bbox[3]) bbox[3] = lat;
  } else {
    for (const c of coords) computeBBox(c, bbox);
  }
  return bbox;
}

function prepareProvinces(geo) {
  return geo.features.map((feat) => {
    const rawName = feat.properties?.name || feat.properties?.NAME_1 || '대한민국';
    const name = PROVINCE_NAME_MAP[rawName] || rawName;
    const bbox = computeBBox(feat.geometry.coordinates);
    return { name, bbox, feature: feat };
  });
}

function findProvince(lat, lng, provinces) {
  const pt = point([lng, lat]);
  for (const prov of provinces) {
    const [minLng, minLat, maxLng, maxLat] = prov.bbox;
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
    if (booleanPointInPolygon(pt, prov.feature)) {
      return prov.name;
    }
  }
  return null;
}

function latLngToTilePixel(lat, lng, zoom) {
  const n = 2 ** zoom;
  const xFloat = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const px = Math.min(255, Math.max(0, Math.floor((xFloat - tileX) * 256)));
  const py = Math.min(255, Math.max(0, Math.floor((yFloat - tileY) * 256)));
  return { tileX, tileY, px, py };
}

class TerrariumSampler {
  constructor(zoom) {
    this.zoom = zoom;
    this.tiles = new Map();
  }

  async preloadBounds(minLat, maxLat, minLng, maxLng) {
    const tl = latLngToTilePixel(maxLat, minLng, this.zoom);
    const br = latLngToTilePixel(minLat, maxLng, this.zoom);
    const jobs = [];
    for (let tx = tl.tileX; tx <= br.tileX; tx++) {
      for (let ty = tl.tileY; ty <= br.tileY; ty++) {
        jobs.push(this.loadTile(tx, ty));
      }
    }
    await Promise.all(jobs);
    console.log(`Preloaded ${this.tiles.size} Terrarium DEM tiles (z=${this.zoom})`);
  }

  async loadTile(tx, ty) {
    const key = `${this.zoom}_${tx}_${ty}`;
    if (this.tiles.has(key)) return;
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${this.zoom}/${tx}/${ty}.png`;
    const buf = await fetchWithCache(url, `terrarium_${key}.png`);
    const png = PNG.sync.read(buf);
    this.tiles.set(key, png);
  }

  sample(lat, lng) {
    const { tileX, tileY, px, py } = latLngToTilePixel(lat, lng, this.zoom);
    const png = this.tiles.get(`${this.zoom}_${tileX}_${tileY}`);
    if (!png) return 0;
    const idx = (py * png.width + px) * 4;
    const r = png.data[idx];
    const g = png.data[idx + 1];
    const b = png.data[idx + 2];
    return r * 256 + g + b / 256 - 32768;
  }
}

function getSampleOffsets() {
  const offsets = [{ dx: 0, dz: 0 }];
  const sampleRadius = HEX_RADIUS_KM * 0.55;
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i + 30);
    offsets.push({
      dx: Math.cos(angle) * sampleRadius,
      dz: Math.sin(angle) * sampleRadius,
    });
  }
  return offsets;
}

function classifyLandTerrain(elevation) {
  if (elevation >= 550) return 'MOUNTAIN';
  if (elevation >= 220) return 'HILLS';
  if (elevation >= 90) return 'PLAINS';
  return 'GRASSLAND';
}

function shouldHaveForest(q, r, terrain, province) {
  if (terrain === 'OCEAN' || terrain === 'COAST' || terrain === 'MOUNTAIN') return false;
  if (province === '서울특별시') return false;
  const rnd = hash2D(q + 17, r - 31);
  if (terrain === 'HILLS') return rnd < 0.58;
  if (terrain === 'PLAINS') return rnd < 0.34;
  if (terrain === 'GRASSLAND') return rnd < 0.16;
  return false;
}

async function main() {
  const geo = await loadKoreaGeoJSON();
  const provinces = prepareProvinces(geo);

  const minLat = 32.5;
  const maxLat = 39.0;
  const minLng = 124.0;
  const maxLng = 132.5;

  const sampler = new TerrariumSampler(TERRARIUM_ZOOM);
  await sampler.preloadBounds(minLat, maxLat, minLng, maxLng);

  const sampleOffsets = getSampleOffsets();
  const hexMap = new Map();

  // Compute axial bounds conservatively
  const rMin = -60;
  const rMax = 60;
  const qMin = -80;
  const qMax = 95;

  for (let r = rMin; r <= rMax; r++) {
    for (let q = qMin; q <= qMax; q++) {
      const { x: kmX, z: kmZ } = axialToKm(q, r);
      const { lat, lng } = kmToLatLng(kmX, kmZ);
      if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) continue;

      // Check center and 6 inner points for province membership
      const centerProv = findProvince(lat, lng, provinces);
      let province = centerProv;

      if (!province) {
        const hits = new Map();
        for (let i = 1; i < sampleOffsets.length; i++) {
          const s = kmToLatLng(kmX + sampleOffsets[i].dx, kmZ + sampleOffsets[i].dz);
          const p = findProvince(s.lat, s.lng, provinces);
          if (p) hits.set(p, (hits.get(p) || 0) + 1);
        }
        let bestCount = 0;
        for (const [p, cnt] of hits.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            province = p;
          }
        }
        // Require at least 2 inner hits to smooth jagged edges while keeping thin peninsulas
        if (bestCount < 2) province = null;
      }

      // Sample elevation across the hex
      let sumElev = 0;
      let maxElev = -Infinity;
      for (const off of sampleOffsets) {
        const s = kmToLatLng(kmX + off.dx, kmZ + off.dz);
        const e = sampler.sample(s.lat, s.lng);
        sumElev += e;
        if (e > maxElev) maxElev = e;
      }
      const meanElev = sumElev / sampleOffsets.length;

      const isLand = province !== null;
      const elevation = isLand
        ? Math.max(2, Math.round(meanElev * 0.6 + Math.max(meanElev, maxElev) * 0.4))
        : Math.min(0, Math.round(meanElev));

      hexMap.set(hexKey(q, r), {
        q,
        r,
        x: Number((SQRT3 * (q + r / 2)).toFixed(4)),
        z: Number((1.5 * r).toFixed(4)),
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        isLand,
        elevation,
        province: province || '',
        terrain: isLand ? classifyLandTerrain(elevation) : 'OCEAN',
        forest: false,
      });
    }
  }

  // Ensure strategic Korean islands (Dokdo, Ulleungdo, Baengnyeongdo, etc.) are present
  for (const isl of PINNED_ISLANDS) {
    const { q, r } = latLngToAxial(isl.lat, isl.lng);
    const key = hexKey(q, r);
    const existing = hexMap.get(key);
    if (existing) {
      existing.isLand = true;
      existing.province = isl.province;
      existing.label = isl.label;
      existing.elevation = Math.max(existing.elevation, isl.minElev);
      existing.terrain = isl.forceTerrain || classifyLandTerrain(existing.elevation);
    }
  }

  // Attach major city & mountain labels to nearest land hex
  for (const lm of LANDMARKS) {
    const { q, r } = latLngToAxial(lm.lat, lm.lng);
    const direct = hexMap.get(hexKey(q, r));
    if (direct && direct.isLand) {
      if (!direct.label) direct.label = lm.label;
      continue;
    }
    for (const [dq, dr] of HEX_DIRS) {
      const nb = hexMap.get(hexKey(q + dq, r + dr));
      if (nb && nb.isLand && !nb.label) {
        nb.label = lm.label;
        break;
      }
    }
  }

  // BFS distance from land hexes to classify Coast vs Ocean & trim outer ocean
  const distMap = new Map();
  const queue = [];
  for (const [key, tile] of hexMap.entries()) {
    if (tile.isLand) {
      distMap.set(key, 0);
      queue.push(tile);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curDist = distMap.get(hexKey(cur.q, cur.r));
    if (curDist >= 10) continue;
    for (const [dq, dr] of HEX_DIRS) {
      const nKey = hexKey(cur.q + dq, cur.r + dr);
      if (!hexMap.has(nKey) || distMap.has(nKey)) continue;
      distMap.set(nKey, curDist + 1);
      queue.push(hexMap.get(nKey));
    }
  }

  const finalTiles = [];
  const counts = {
    OCEAN: 0,
    COAST: 0,
    GRASSLAND: 0,
    PLAINS: 0,
    HILLS: 0,
    MOUNTAIN: 0,
  };
  let landCount = 0;
  let maxElevation = 0;

  for (const [key, tile] of hexMap.entries()) {
    const d = distMap.get(key);
    const inEastSeaCorridor =
      tile.lat >= 36.75 && tile.lat <= 37.95 && tile.lng >= 129.15 && tile.lng <= 132.15;

    if (!tile.isLand) {
      if ((d === undefined || d > 5) && !inEastSeaCorridor) continue;
      if (d === 1 || (d !== undefined && d <= 3 && tile.elevation >= -60)) {
        tile.terrain = 'COAST';
      } else {
        tile.terrain = 'OCEAN';
      }
    } else {
      landCount++;
      if (tile.elevation > maxElevation) maxElevation = tile.elevation;
      tile.forest = shouldHaveForest(tile.q, tile.r, tile.terrain, tile.province);
    }

    counts[tile.terrain]++;

    const out = {
      q: tile.q,
      r: tile.r,
      x: tile.x,
      z: tile.z,
      lat: tile.lat,
      lng: tile.lng,
      e: tile.elevation,
      t: tile.terrain,
      f: tile.forest ? 1 : 0,
      p: tile.province,
    };
    if (tile.label) out.l = tile.label;
    finalTiles.push(out);
  }

  const payload = {
    meta: {
      hexRadiusKm: HEX_RADIUS_KM,
      totalTiles: finalTiles.length,
      landTiles: landCount,
      waterTiles: finalTiles.length - landCount,
      maxElevation,
      counts,
      generatedAt: new Date().toISOString(),
    },
    tiles: finalTiles,
  };

  await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await fs.writeFile(OUTPUT_FILE, JSON.stringify(payload));

  console.log('--- Generation Summary ---');
  console.log(`Total tiles : ${payload.meta.totalTiles}`);
  console.log(`Land tiles  : ${payload.meta.landTiles}`);
  console.log(`Water tiles : ${payload.meta.waterTiles}`);
  console.log(`Max elev    : ${payload.meta.maxElevation}m`);
  console.log('By terrain  :', counts);
  console.log(`Output      : ${OUTPUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
