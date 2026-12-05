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

// Pointy-top hex outer radius in km (~7.45 km center-to-center -> ~2,200 land hexes)
const HEX_RADIUS_KM = 4.3;
const SQRT3 = Math.sqrt(3);

const MUNI_GEOJSON_URLS = [
  'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json',
  'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/gadm/json/skorea-municipalities-geo.json',
];

const TERRARIUM_ZOOM = 8;

const CODE_TO_PROVINCE = {
  '11': '서울특별시',
  '21': '부산광역시',
  '22': '대구광역시',
  '23': '인천광역시',
  '24': '광주광역시',
  '25': '대전광역시',
  '26': '울산광역시',
  '29': '세종특별자치시',
  '31': '경기도',
  '32': '강원특별자치도',
  '33': '충청북도',
  '34': '충청남도',
  '35': '전북특별자치도',
  '36': '전라남도',
  '37': '경상북도',
  '38': '경상남도',
  '39': '제주특별자치도',
};

const METRO_CODES = new Set(['11', '21', '22', '23', '24', '25', '26']);

// Curated Civilization-style HSL base colors for each of the 17 provinces
const PROVINCE_HSL = {
  서울특별시: [350, 74, 56],
  부산광역시: [204, 80, 52],
  대구광역시: [332, 66, 54],
  인천광역시: [195, 76, 54],
  광주광역시: [96, 58, 50],
  대전광역시: [26, 78, 54],
  울산광역시: [178, 68, 46],
  세종특별자치시: [282, 62, 58],
  경기도: [224, 64, 56],
  강원특별자치도: [148, 56, 46],
  충청북도: [42, 74, 52],
  충청남도: [168, 58, 46],
  전북특별자치도: [14, 72, 55],
  전라남도: [192, 64, 48],
  경상북도: [268, 52, 56],
  경상남도: [6, 68, 56],
  제주특별자치도: [32, 86, 56],
};

// Tier 1 major hubs always visible at high zoom-out
const TIER1_CITY_IDS = new Set([
  '서울특별시_서울특별시',
  '부산광역시_부산광역시',
  '인천광역시_인천광역시',
  '대구광역시_대구광역시',
  '대전광역시_대전광역시',
  '광주광역시_광주광역시',
  '울산광역시_울산광역시',
  '세종특별자치시_세종특별자치시',
  '경기도_수원시',
  '강원특별자치도_춘천시',
  '강원특별자치도_강릉시',
  '충청북도_청주시',
  '충청남도_천안시',
  '전북특별자치도_전주시',
  '전라남도_목포시',
  '전라남도_여수시',
  '경상북도_포항시',
  '경상북도_안동시',
  '경상북도_울릉군',
  '경상남도_창원시',
  '제주특별자치도_제주시',
]);

// Strategic islands preserved against grid subsampling
const PINNED_ISLANDS = [
  { lat: 37.2429, lng: 131.867, province: '경상북도', cityId: '경상북도_울릉군', label: '독도', minElev: 168, forceTerrain: 'HILLS' },
  { lat: 37.5064, lng: 130.8572, province: '경상북도', cityId: '경상북도_울릉군', label: '울릉도', minElev: 620, forceTerrain: 'MOUNTAIN' },
  { lat: 37.9675, lng: 124.6611, province: '인천광역시', cityId: '인천광역시_옹진군', label: '백령도', minElev: 120 },
  { lat: 37.6669, lng: 125.7025, province: '인천광역시', cityId: '인천광역시_옹진군', label: '연평도', minElev: 80 },
  { lat: 33.1167, lng: 126.2683, province: '제주특별자치도', cityId: '제주특별자치도_서귀포시', label: '마라도', minElev: 39 },
  { lat: 34.0278, lng: 127.3114, province: '전라남도', cityId: '전라남도_여수시', label: '거문도', minElev: 180 },
  { lat: 34.6778, lng: 125.425, province: '전라남도', cityId: '전라남도_신안군', label: '흑산도', minElev: 220 },
];

// Natural mountain landmarks (separate from city names)
const PEAK_LANDMARKS = [
  { lat: 33.3617, lng: 126.5292, label: '한라산' },
  { lat: 35.337, lng: 127.7306, label: '지리산' },
  { lat: 38.1194, lng: 128.4656, label: '설악산' },
  { lat: 37.0956, lng: 128.9167, label: '태백산' },
  { lat: 36.5439, lng: 127.87, label: '속리산' },
];

const HEX_DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

function axialToKm(q, r) {
  return {
    x: HEX_RADIUS_KM * SQRT3 * (q + r / 2),
    z: HEX_RADIUS_KM * 1.5 * r,
  };
}

function kmToLatLng(x, z) {
  return {
    lat: REF_LAT - z / KM_PER_DEG_LAT,
    lng: REF_LNG + x / KM_PER_DEG_LNG,
  };
}

function axialRound(qf, rf) {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);
  if (qDiff > rDiff && qDiff > sDiff) q = -r - s;
  else if (rDiff > sDiff) r = -q - s;
  return { q, r };
}

function latLngToAxial(lat, lng) {
  const x = (lng - REF_LNG) * KM_PER_DEG_LNG;
  const z = (REF_LAT - lat) * KM_PER_DEG_LAT;
  const qf = ((SQRT3 / 3) * x - (1 / 3) * z) / HEX_RADIUS_KM;
  const rf = ((2 / 3) * z) / HEX_RADIUS_KM;
  return axialRound(qf, rf);
}

function hexKey(q, r) {
  return `${q},${r}`;
}

function hash2D(q, r) {
  let n = Math.imul(q, 374761393) + Math.imul(r, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function hslToHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

async function fetchWithCache(url, cacheName) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, cacheName);
  try {
    return await fs.readFile(cachePath);
  } catch {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(cachePath, buf);
    return buf;
  }
}

async function loadMunicipalitiesGeoJSON() {
  let lastErr;
  for (let i = 0; i < MUNI_GEOJSON_URLS.length; i++) {
    try {
      const buf = await fetchWithCache(MUNI_GEOJSON_URLS[i], `skorea-municipalities-${i}.json`);
      const geo = JSON.parse(buf.toString('utf8'));
      console.log(`Loaded Municipalities GeoJSON (${geo.features.length} features) from source #${i + 1}`);
      return geo;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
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

function normalizeCityIdentity(feat) {
  const code = String(feat.properties?.code || '');
  const provCode = code.slice(0, 2);
  const rawName = String(feat.properties?.name || '').trim();
  let province = CODE_TO_PROVINCE[provCode] || '대한민국';

  // 2023-07 administrative update: Gunwi-gun incorporated into Daegu
  if (rawName === '군위군') {
    province = '대구광역시';
  }

  let cityName;
  let shortName;

  if (provCode === '29') {
    cityName = '세종특별자치시';
    shortName = '세종';
  } else if (METRO_CODES.has(provCode)) {
    if (rawName.endsWith('구')) {
      cityName = province;
      shortName = province.slice(0, 2);
    } else {
      cityName = rawName;
      shortName = rawName.replace(/군$/, '');
    }
  } else {
    // Merge provincial non-autonomous districts (일반구) like 수원시장안구 -> 수원시
    const guMatch = rawName.match(/^(.+시).+구$/);
    cityName = guMatch ? guMatch[1] : rawName;
    if (province === '경기도' && cityName === '광주시') {
      shortName = '경기광주';
    } else {
      shortName = cityName.replace(/(시|군)$/, '');
    }
  }

  const id = `${province}_${cityName}`;
  let tier = 3;
  if (TIER1_CITY_IDS.has(id)) tier = 1;
  else if (cityName.endsWith('시')) tier = 2;

  return { id, province, name: cityName, shortName, tier };
}

function prepareCities(geo) {
  const cityGroups = new Map();

  for (const feat of geo.features) {
    const info = normalizeCityIdentity(feat);
    const bbox = computeBBox(feat.geometry.coordinates);

    if (!cityGroups.has(info.id)) {
      cityGroups.set(info.id, {
        ...info,
        bbox: [...bbox],
        features: [],
      });
    }
    const group = cityGroups.get(info.id);
    group.features.push({ bbox, feature: feat });
    group.bbox[0] = Math.min(group.bbox[0], bbox[0]);
    group.bbox[1] = Math.min(group.bbox[1], bbox[1]);
    group.bbox[2] = Math.max(group.bbox[2], bbox[2]);
    group.bbox[3] = Math.max(group.bbox[3], bbox[3]);
  }

  // Compute centroid approximation from bbox center for fallback pinning
  for (const group of cityGroups.values()) {
    group.centroidLng = (group.bbox[0] + group.bbox[2]) / 2;
    group.centroidLat = (group.bbox[1] + group.bbox[3]) / 2;
  }

  console.log(`Unified into ${cityGroups.size} Korean cities & counties (시·군 단위)`);
  return [...cityGroups.values()];
}

function findCityAt(lat, lng, cities) {
  const pt = point([lng, lat]);
  for (const city of cities) {
    const [minLng, minLat, maxLng, maxLat] = city.bbox;
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
    for (const item of city.features) {
      const [fMinLng, fMinLat, fMaxLng, fMaxLat] = item.bbox;
      if (lng < fMinLng || lng > fMaxLng || lat < fMinLat || lat > fMaxLat) continue;
      if (booleanPointInPolygon(pt, item.feature)) {
        return city;
      }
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
    return png.data[idx] * 256 + png.data[idx + 1] + png.data[idx + 2] / 256 - 32768;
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

function shouldHaveForest(q, r, terrain, province, isCenter) {
  if (isCenter) return false;
  if (terrain === 'OCEAN' || terrain === 'COAST' || terrain === 'MOUNTAIN') return false;
  if (province === '서울특별시') return false;
  const rnd = hash2D(q + 17, r - 31);
  if (terrain === 'HILLS') return rnd < 0.56;
  if (terrain === 'PLAINS') return rnd < 0.32;
  if (terrain === 'GRASSLAND') return rnd < 0.14;
  return false;
}

async function main() {
  const geo = await loadMunicipalitiesGeoJSON();
  const cities = prepareCities(geo);
  const cityById = new Map(cities.map((c) => [c.id, c]));

  const minLat = 32.5;
  const maxLat = 39.0;
  const minLng = 124.0;
  const maxLng = 132.5;

  const sampler = new TerrariumSampler(TERRARIUM_ZOOM);
  await sampler.preloadBounds(minLat, maxLat, minLng, maxLng);

  const sampleOffsets = getSampleOffsets();
  const hexMap = new Map();

  for (let r = -60; r <= 60; r++) {
    for (let q = -80; q <= 95; q++) {
      const { x: kmX, z: kmZ } = axialToKm(q, r);
      const { lat, lng } = kmToLatLng(kmX, kmZ);
      if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) continue;

      const centerCity = findCityAt(lat, lng, cities);
      let matchedCity = centerCity;

      if (!matchedCity) {
        const hits = new Map();
        for (let i = 1; i < sampleOffsets.length; i++) {
          const s = kmToLatLng(kmX + sampleOffsets[i].dx, kmZ + sampleOffsets[i].dz);
          const c = findCityAt(s.lat, s.lng, cities);
          if (c) hits.set(c, (hits.get(c) || 0) + 1);
        }
        let bestCount = 0;
        for (const [c, cnt] of hits.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            matchedCity = c;
          }
        }
        if (bestCount < 2) matchedCity = null;
      }

      let sumElev = 0;
      let maxElev = -Infinity;
      for (const off of sampleOffsets) {
        const s = kmToLatLng(kmX + off.dx, kmZ + off.dz);
        const e = sampler.sample(s.lat, s.lng);
        sumElev += e;
        if (e > maxElev) maxElev = e;
      }
      const meanElev = sumElev / sampleOffsets.length;

      const isLand = matchedCity !== null;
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
        province: matchedCity ? matchedCity.province : '',
        cityId: matchedCity ? matchedCity.id : '',
        terrain: isLand ? classifyLandTerrain(elevation) : 'OCEAN',
        forest: false,
        isCenter: false,
      });
    }
  }

  // Ensure strategic Korean islands are included & linked to their real municipality
  for (const isl of PINNED_ISLANDS) {
    const { q, r } = latLngToAxial(isl.lat, isl.lng);
    const existing = hexMap.get(hexKey(q, r));
    if (existing) {
      existing.isLand = true;
      existing.province = isl.province;
      existing.cityId = isl.cityId;
      existing.label = isl.label;
      existing.elevation = Math.max(existing.elevation, isl.minElev);
      existing.terrain = isl.forceTerrain || classifyLandTerrain(existing.elevation);
    }
  }

  // Zero-missing-city pinning pass for compact urban cities (e.g. 과천, 구리, 광명, 군포, 오산, 계룡)
  const tilesByCity = new Map();
  for (const c of cities) tilesByCity.set(c.id, []);
  for (const tile of hexMap.values()) {
    if (tile.isLand && tile.cityId) {
      tilesByCity.get(tile.cityId)?.push(tile);
    }
  }

  const landTileList = [...hexMap.values()].filter((t) => t.isLand);
  for (const city of cities) {
    const owned = tilesByCity.get(city.id);
    if (owned && owned.length > 0) continue;

    // Pick closest land tile whose current owner has >= 2 tiles
    let bestTile = null;
    let bestDist = Infinity;
    for (const tile of landTileList) {
      const ownerList = tilesByCity.get(tile.cityId);
      if (!ownerList || ownerList.length < 2) continue;
      const dLat = (tile.lat - city.centroidLat) * KM_PER_DEG_LAT;
      const dLng = (tile.lng - city.centroidLng) * KM_PER_DEG_LNG;
      const dist = Math.hypot(dLat, dLng);
      if (dist < bestDist) {
        bestDist = dist;
        bestTile = tile;
      }
    }
    if (bestTile) {
      const prevList = tilesByCity.get(bestTile.cityId);
      const idx = prevList.indexOf(bestTile);
      if (idx >= 0) prevList.splice(idx, 1);
      bestTile.cityId = city.id;
      bestTile.province = city.province;
      tilesByCity.get(city.id).push(bestTile);
      console.log(`Pinned compact city: ${city.province} ${city.name} -> (${bestTile.q}, ${bestTile.r})`);
    }
  }

  // Select 1 optimal City Center hex per city (preferring lowland/basin near city centroid)
  const cityCenterMap = new Map();
  for (const city of cities) {
    const owned = tilesByCity.get(city.id) || [];
    if (owned.length === 0) continue;

    let avgLat = 0;
    let avgLng = 0;
    for (const t of owned) {
      avgLat += t.lat;
      avgLng += t.lng;
    }
    avgLat /= owned.length;
    avgLng /= owned.length;

    let bestTile = owned[0];
    let bestScore = Infinity;
    for (const t of owned) {
      const distKm = Math.hypot(
        (t.lat - avgLat) * KM_PER_DEG_LAT,
        (t.lng - avgLng) * KM_PER_DEG_LNG
      );
      const terrainPenalty =
        t.terrain === 'MOUNTAIN' ? 14 : t.terrain === 'HILLS' ? 4 : 0;
      const score = distKm + terrainPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestTile = t;
      }
    }
    bestTile.isCenter = true;
    cityCenterMap.set(city.id, bestTile);
  }

  // Attach iconic natural mountain peak labels
  for (const pk of PEAK_LANDMARKS) {
    const { q, r } = latLngToAxial(pk.lat, pk.lng);
    const direct = hexMap.get(hexKey(q, r));
    if (direct && direct.isLand && !direct.label) {
      direct.label = pk.label;
      continue;
    }
    for (const [dq, dr] of HEX_DIRS) {
      const nb = hexMap.get(hexKey(q + dq, r + dr));
      if (nb && nb.isLand && !nb.label) {
        nb.label = pk.label;
        break;
      }
    }
  }

  // Build city adjacency graph & greedy 5-slot color variant assignment within each province
  const cityAdj = new Map(cities.map((c) => [c.id, new Set()]));
  for (const tile of landTileList) {
    for (const [dq, dr] of HEX_DIRS) {
      const nb = hexMap.get(hexKey(tile.q + dq, tile.r + dr));
      if (nb && nb.isLand && nb.cityId && nb.cityId !== tile.cityId) {
        cityAdj.get(tile.cityId)?.add(nb.cityId);
      }
    }
  }

  const VARIANT_SHIFTS = [
    [0, 0, 0],
    [10, 6, 7],
    [-10, -4, -6],
    [16, -6, 4],
    [-16, 6, -3],
  ];
  const colorVariantMap = new Map();
  const sortedForColor = [...cities].sort((a, b) => a.id.localeCompare(b.id));
  for (const city of sortedForColor) {
    const used = new Set();
    for (const nbId of cityAdj.get(city.id) || []) {
      const nbCity = cityById.get(nbId);
      if (nbCity && nbCity.province === city.province && colorVariantMap.has(nbId)) {
        used.add(colorVariantMap.get(nbId));
      }
    }
    let slot = 0;
    while (used.has(slot) && slot < VARIANT_SHIFTS.length - 1) slot++;
    colorVariantMap.set(city.id, slot);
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
      tile.terrain = d === 1 || (d !== undefined && d <= 3 && tile.elevation >= -60)
        ? 'COAST'
        : 'OCEAN';
    } else {
      landCount++;
      if (tile.elevation > maxElevation) maxElevation = tile.elevation;
      tile.forest = shouldHaveForest(tile.q, tile.r, tile.terrain, tile.province, tile.isCenter);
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
    if (tile.cityId) out.c = tile.cityId;
    if (tile.isCenter) out.cc = 1;
    if (tile.label) out.l = tile.label;
    finalTiles.push(out);
  }

  // Assemble compact city metadata table
  const finalCities = [];
  for (const city of cities) {
    const owned = tilesByCity.get(city.id) || [];
    const center = cityCenterMap.get(city.id);
    if (!center || owned.length === 0) continue;

    const baseHsl = PROVINCE_HSL[city.province] || [200, 60, 50];
    const [dh, ds, dl] = VARIANT_SHIFTS[colorVariantMap.get(city.id) || 0];
    const color = hslToHex(baseHsl[0] + dh, baseHsl[1] + ds, baseHsl[2] + dl);
    const borderColor = hslToHex(baseHsl[0] + dh * 0.5, Math.min(92, baseHsl[1] + 12), Math.min(72, baseHsl[2] + 10));

    finalCities.push({
      id: city.id,
      name: city.name,
      shortName: city.shortName,
      province: city.province,
      tier: city.tier,
      color,
      borderColor,
      centerQ: center.q,
      centerR: center.r,
      tileCount: owned.length,
    });
  }

  finalCities.sort((a, b) => a.tier - b.tier || b.tileCount - a.tileCount);

  const payload = {
    meta: {
      hexRadiusKm: HEX_RADIUS_KM,
      totalTiles: finalTiles.length,
      landTiles: landCount,
      waterTiles: finalTiles.length - landCount,
      cityCount: finalCities.length,
      maxElevation,
      counts,
      generatedAt: new Date().toISOString(),
    },
    cities: finalCities,
    tiles: finalTiles,
  };

  await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await fs.writeFile(OUTPUT_FILE, JSON.stringify(payload));

  console.log('--- Generation Summary ---');
  console.log(`Total tiles : ${payload.meta.totalTiles} (Land: ${landCount}, Water: ${payload.meta.waterTiles})`);
  console.log(`Total cities: ${payload.meta.cityCount} (Expected: ${cities.length})`);
  console.log(`Max elev    : ${maxElevation}m`);
  console.log('By terrain  :', counts);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
