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
    nameKo: '큰 바다',
    nameEn: 'Ocean',
    color: '#1b4965',
    colorAlt: '#163c54',
    food: 1,
    production: 0,
    gold: 1,
    movement: '튼튼한 큰 배가 필요해요',
    description: '끝없이 펼쳐진 깊고 푸른 동해와 먼 바다예요! 동해 큰배 기술을 배우면 울릉도와 독도로 갈 수 있어요.',
  },
  COAST: {
    id: 'COAST',
    nameKo: '바닷가',
    nameEn: 'Coast',
    color: '#2e7d96',
    colorAlt: '#3891a6',
    food: 1,
    production: 0,
    gold: 2,
    movement: '배가 드나드는 얕은 바다',
    description: '육지와 가까운 얕은 바다예요! 물고기와 김·전복이 풍부하고 항구 도시가 발달해요.',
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
    movement: '편하게 이동할 수 있어요',
    description: '넓고 기름진 들판과 강가예요! 농사가 아주 잘되어 도시가 쑥쑥 자라나요.',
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
    movement: '편하게 이동할 수 있어요',
    description: '완만하고 넓은 땅이에요! 농사도 짓고 도로와 마을을 세우기 좋은 곳이에요.',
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
    movement: '올록볼록 고갯길',
    description: '낮은 산과 구릉이 이어진 곳이에요! 과수원을 가꾸거나 튼튼한 성을 쌓기 좋아요.',
  },
  MOUNTAIN: {
    id: 'MOUNTAIN',
    nameKo: '높은 산',
    nameEn: 'Mountain',
    color: '#73766c',
    colorAlt: '#82857b',
    food: 0,
    production: 0,
    gold: 0,
    movement: '산악 터널 기술이 있으면 쉬워요',
    description: '구름이 걸리는 높고 험한 산맥이에요! 태백산맥·소백산맥과 한라산이 멋지게 솟아 있어요.',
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
