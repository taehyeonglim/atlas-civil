export type TerrainType =
  | 'OCEAN'
  | 'COAST'
  | 'GRASSLAND'
  | 'PLAINS'
  | 'HILLS'
  | 'MOUNTAIN';

export interface CityMeta {
  id: string;
  name: string;
  shortName: string;
  province: string;
  tier: 1 | 2 | 3;
  color: string;
  borderColor: string;
  centerQ: number;
  centerR: number;
  tileCount: number;
}

export interface HexTile {
  q: number;
  r: number;
  x: number;
  z: number;
  lat: number;
  lng: number;
  e: number; // elevation in meters
  t: TerrainType;
  f: 0 | 1; // forest feature
  p: string; // Korean province name
  c?: string; // cityId
  cc?: 1; // 1 if city center hex
  l?: string; // optional natural/island landmark label
}

export interface HexMapPayload {
  meta: {
    hexRadiusKm: number;
    totalTiles: number;
    landTiles: number;
    waterTiles: number;
    cityCount: number;
    maxElevation: number;
    counts: Record<TerrainType, number>;
    generatedAt: string;
  };
  cities: CityMeta[];
  tiles: HexTile[];
}

export interface TerrainInfo {
  id: TerrainType;
  nameKo: string;
  nameEn: string;
  color: string;
  colorAlt: string;
  food: number;
  production: number;
  gold: number;
  movement: string;
  description: string;
}

export const TERRAIN_CATALOG: Record<TerrainType, TerrainInfo> = {
  OCEAN: {
    id: 'OCEAN',
    nameKo: '대양',
    nameEn: 'Ocean',
    color: '#1b4965',
    colorAlt: '#163c54',
    food: 1,
    production: 0,
    gold: 1,
    movement: '항해 기술 필요',
    description: '동해 심해와 외해 영역입니다. 원양 항해와 해상 교역로로 활용됩니다.',
  },
  COAST: {
    id: 'COAST',
    nameKo: '연안',
    nameEn: 'Coast',
    color: '#2e7d96',
    colorAlt: '#3891a6',
    food: 1,
    production: 0,
    gold: 2,
    movement: '이동력 1 (해상)',
    description: '서해·남해 대륙붕과 해안선 인접 얕은 바다입니다. 어업과 항구 건설에 유리합니다.',
  },
  GRASSLAND: {
    id: 'GRASSLAND',
    nameKo: '초원',
    nameEn: 'Grassland',
    color: '#6ca347',
    colorAlt: '#78b04f',
    food: 2,
    production: 0,
    gold: 0,
    movement: '이동력 1',
    description: '비옥한 저지대 평야와 강 유역입니다. 높은 식량 산출로 도시 성장에 최적화되어 있습니다.',
  },
  PLAINS: {
    id: 'PLAINS',
    nameKo: '평원',
    nameEn: 'Plains',
    color: '#a3a847',
    colorAlt: '#b0b352',
    food: 1,
    production: 1,
    gold: 0,
    movement: '이동력 1',
    description: '완만한 내륙 대지와 분지 지형입니다. 식량과 생산력의 균형이 뛰어납니다.',
  },
  HILLS: {
    id: 'HILLS',
    nameKo: '언덕',
    nameEn: 'Hills',
    color: '#8f9148',
    colorAlt: '#828741',
    food: 0,
    production: 2,
    gold: 0,
    movement: '이동력 2 · 방어 +3',
    description: '중산간 구릉 지대입니다. 높은 생산력과 방어 보너스를 제공합니다.',
  },
  MOUNTAIN: {
    id: 'MOUNTAIN',
    nameKo: '산악',
    nameEn: 'Mountain',
    color: '#73766c',
    colorAlt: '#82857b',
    food: 0,
    production: 0,
    gold: 0,
    movement: '통행 불가 · 캠퍼스/성지 인접 보너스',
    description: '태백·소백산맥과 한라산 등 험준한 고산 지대입니다. 자연 방벽 역할을 합니다.',
  },
};

export const TERRAIN_ORDER: TerrainType[] = [
  'MOUNTAIN',
  'HILLS',
  'PLAINS',
  'GRASSLAND',
  'COAST',
  'OCEAN',
];

export type ViewMode = '3d' | 'topdown';
