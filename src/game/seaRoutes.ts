export type TechId = 'mountain' | 'sailing' | 'deepSea' | 'ktx';

export interface TechDef {
  id: TechId;
  emoji: string;
  name: string;
  subtitle: string;
  costGold: number;
  requires?: TechId;
  effectSummary: string;
  geoLesson: string;
}

export const TECH_TREE: TechDef[] = [
  {
    id: 'mountain',
    emoji: '⛰️',
    name: '산악 터널 기술',
    subtitle: '높은 산맥에 고개와 터널 뚫기',
    costGold: 35,
    effectSummary: '산이 많은 도시 개척 비용 할인 · 매 턴 개척력 +4',
    geoLesson: '태백산맥과 소백산맥처럼 험준한 산지를 편하게 넘기 위해 우리나라는 멋진 고갯길과 터널을 뚫었어요!',
  },
  {
    id: 'sailing',
    emoji: '⛵',
    name: '연안 여객선',
    subtitle: '서·남해와 제주도 바닷길 열기',
    costGold: 45,
    effectSummary: '목포·완도·여수·부산 ↔ 제주도 바닷길 열림 · 인천 섬 직항',
    geoLesson: '서해와 남해는 섬이 많고 수심이 얕아 오래전부터 배를 타고 제주도와 여러 섬을 오갔어요!',
  },
  {
    id: 'deepSea',
    emoji: '🚢',
    name: '동해 큰배 항해',
    subtitle: '울릉도와 독도까지 바닷길 열기',
    costGold: 60,
    requires: 'sailing',
    effectSummary: '강릉·동해·울진·포항 ↔ 울릉도·독도 항로 열림 · 매 턴 황금 +5',
    geoLesson: '동해는 수심이 매우 깊고 파도가 세서 튼튼한 큰 배로 울릉도와 독도까지 항해해요!',
  },
  {
    id: 'ktx',
    emoji: '🚄',
    name: 'KTX 고속열차',
    subtitle: '전국을 반나절 만에 달리는 철도',
    costGold: 80,
    effectSummary: '모든 도시의 매 턴 개척력·황금 +25% · 큰 도시 개척 할인',
    geoLesson: '시속 300km 고속철도 덕분에 서울에서 부산·광주·강릉까지 반나절 만에 오갈 수 있게 되었어요!',
  },
];

export interface SeaRoute {
  from: string;
  to: string;
  requiredTech: 'sailing' | 'deepSea';
  label: string;
}

export const SEA_ROUTES: SeaRoute[] = [
  // Coastal ferry routes (연안 항해술)
  { from: '전라남도_목포시', to: '제주특별자치도_제주시', requiredTech: 'sailing', label: '목포 ↔ 제주 항로' },
  { from: '전라남도_완도군', to: '제주특별자치도_제주시', requiredTech: 'sailing', label: '완도 ↔ 제주 항로' },
  { from: '전라남도_여수시', to: '제주특별자치도_제주시', requiredTech: 'sailing', label: '여수 ↔ 제주 항로' },
  { from: '부산광역시_부산광역시', to: '제주특별자치도_제주시', requiredTech: 'sailing', label: '부산 ↔ 제주 항로' },
  { from: '인천광역시_인천광역시', to: '인천광역시_옹진군', requiredTech: 'sailing', label: '인천 ↔ 백령·옹진 항로' },
  { from: '인천광역시_인천광역시', to: '인천광역시_강화군', requiredTech: 'sailing', label: '인천 ↔ 강화 뱃길' },
  { from: '충청남도_보령시', to: '전북특별자치도_군산시', requiredTech: 'sailing', label: '보령 ↔ 군산 서해 항로' },

  // Deep East Sea ferry routes (원양 항해술)
  { from: '강원특별자치도_강릉시', to: '경상북도_울릉군', requiredTech: 'deepSea', label: '강릉 ↔ 울릉·독도 항로' },
  { from: '강원특별자치도_동해시', to: '경상북도_울릉군', requiredTech: 'deepSea', label: '묵호 ↔ 울릉·독도 항로' },
  { from: '경상북도_울진군', to: '경상북도_울릉군', requiredTech: 'deepSea', label: '후포 ↔ 울릉·독도 항로' },
  { from: '경상북도_포항시', to: '경상북도_울릉군', requiredTech: 'deepSea', label: '포항 ↔ 울릉·독도 항로' },
];

export interface EmpireColorPreset {
  id: string;
  name: string;
  fill: string;
  border: string;
}

export const EMPIRE_COLOR_PRESETS: EmpireColorPreset[] = [
  { id: 'gold', name: '황금 신라', fill: '#e0a938', border: '#ffe082' },
  { id: 'blue', name: '청룡 바다', fill: '#2f8ae0', border: '#82ccff' },
  { id: 'emerald', name: '비취 고려', fill: '#2ea873', border: '#7cf2b9' },
  { id: 'crimson', name: '홍련 조선', fill: '#d9485f', border: '#ff96a6' },
  { id: 'purple', name: '자주 백제', fill: '#935ce0', border: '#cfa8ff' },
];

export interface ExplorerRank {
  title: string;
  emoji: string;
  minStars: number;
}

export const EXPLORER_RANKS: ExplorerRank[] = [
  { minStars: 0, emoji: '🧭', title: '초보 탐험가' },
  { minStars: 12, emoji: '🎒', title: '우리 동네 박사' },
  { minStars: 35, emoji: '🗺️', title: '팔도 유람가' },
  { minStars: 80, emoji: '⛵', title: '한반도 항해사' },
  { minStars: 160, emoji: '📜', title: '대동여지도 계승자' },
  { minStars: 280, emoji: '👑', title: '대한민국 지리 마스터' },
];

export function getExplorerRank(stars: number): ExplorerRank {
  let current = EXPLORER_RANKS[0];
  for (const r of EXPLORER_RANKS) {
    if (stars >= r.minStars) current = r;
  }
  return current;
}

export const RECOMMENDED_STARTERS: string[] = [
  '서울특별시_서울특별시',
  '경기도_수원시',
  '인천광역시_인천광역시',
  '강원특별자치도_춘천시',
  '강원특별자치도_강릉시',
  '대전광역시_대전광역시',
  '충청북도_청주시',
  '전북특별자치도_전주시',
  '광주광역시_광주광역시',
  '경상북도_경주시',
  '부산광역시_부산광역시',
  '제주특별자치도_제주시',
];
