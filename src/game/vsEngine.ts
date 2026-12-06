import { getCityTrait } from '../data/cityTraits';
import { CityMeta } from '../types';
import {
  CityVisibility,
  ConquestCostInfo,
  GameEngine,
  SmartMissionHint,
  TurnYieldInfo,
} from './gameState';
import {
  clearSavedVsGame,
  loadSavedVsGame,
  SavedVsState,
  saveVsGameToStorage,
  VsDifficulty,
} from './saveManager';
import {
  EMPIRE_COLOR_PRESETS,
  EmpireColorPreset,
  SEA_ROUTES,
  TECH_TREE,
  TechId,
} from './seaRoutes';

export interface AiGeneralProfile {
  id: VsDifficulty;
  emoji: string;
  name: string;
  badge: string;
  desc: string;
  aiBaseEpPerTurn: number;
  aiEpPerCity: number;
  maxExpansionsPerTurn: number;
  attackChance: number; // chance to challenge a border city when touching player
  duelCostDiscount: number; // multiplier on player duel EP cost
  preferredColorId: string;
}

export const AI_GENERALS: Record<VsDifficulty, AiGeneralProfile> = {
  turtle: {
    id: 'turtle',
    emoji: '🐢',
    name: '거북이 장군',
    badge: '쉬움 · 입문 추천',
    desc: '천천히 중립 도시를 넓히며 먼저 공격하지 않아요. 초등 저학년에게 딱 좋아요!',
    aiBaseEpPerTurn: 12,
    aiEpPerCity: 2.0,
    maxExpansionsPerTurn: 1,
    attackChance: 0.08,
    duelCostDiscount: 0.9,
    preferredColorId: 'emerald',
  },
  tiger: {
    id: 'tiger',
    emoji: '🐯',
    name: '호랑이 장군',
    badge: '보통 · 표준 대결',
    desc: '매 턴 부지런히 영토를 넓히고 국경이 닿으면 가끔 지리 결투를 걸어와요!',
    aiBaseEpPerTurn: 18,
    aiEpPerCity: 2.9,
    maxExpansionsPerTurn: 2,
    attackChance: 0.35,
    duelCostDiscount: 1.0,
    preferredColorId: 'crimson',
  },
  eagle: {
    id: 'eagle',
    emoji: '🦅',
    name: '독수리 장군',
    badge: '어려움 · 박사 도전',
    desc: '빠르게 요충지를 선점하고 적극적으로 국경을 압박하는 최강 라이벌이에요!',
    aiBaseEpPerTurn: 25,
    aiEpPerCity: 3.6,
    maxExpansionsPerTurn: 3,
    attackChance: 0.55,
    duelCostDiscount: 1.05,
    preferredColorId: 'purple',
  },
};

export const VS_TARGET_PRESETS = [
  { count: 30, emoji: '⚡', label: '빠른 대결', sub: '먼저 30곳 차지 (약 10분)' },
  { count: 50, emoji: '🏆', label: '표준 대결', sub: '먼저 50곳 차지 (추천!)' },
  { count: 85, emoji: '👑', label: '대통일전', sub: '한반도 과반수 85곳 차지' },
] as const;

export interface VsConquestOutcome {
  city: CityMeta;
  wasAiOwned: boolean;
  wasAiCapital: boolean;
  epSpent: number;
  bonusGold: number;
  bonusStars: number;
  winner: 'player' | 'ai' | null;
  winReason: 'target_cities' | 'capital_capture' | null;
}

export interface AiChallengeEvent {
  targetCity: CityMeta;
  general: AiGeneralProfile;
}

export interface VsTurnOutcome {
  playerYields: TurnYieldInfo;
  aiExpandedCities: CityMeta[];
  pendingChallenge: AiChallengeEvent | null;
  winner: 'player' | 'ai' | null;
  winReason: 'target_cities' | 'capital_capture' | null;
}

// Major mainland hub candidates for fair opposite AI capitals
const AI_HUB_CANDIDATES: string[] = [
  '서울특별시_서울특별시',
  '부산광역시_부산광역시',
  '대구광역시_대구광역시',
  '광주광역시_광주광역시',
  '대전광역시_대전광역시',
  '인천광역시_인천광역시',
  '강원특별자치도_강릉시',
  '강원특별자치도_춘천시',
  '전라남도_목포시',
  '전라남도_여수시',
  '경상북도_포항시',
  '경상북도_안동시',
  '경상남도_창원시',
  '전북특별자치도_전주시',
  '충청북도_청주시',
];

function hexDist(a: CityMeta, b: CityMeta): number {
  const dq = a.centerQ - b.centerQ;
  const dr = a.centerR - b.centerR;
  const ds = -dq - dr;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

export class VsEngine {
  private readonly base: GameEngine;
  private state: SavedVsState | null = null;

  constructor(base: GameEngine) {
    this.base = base;
    this.state = loadSavedVsGame();
  }

  public getState(): SavedVsState | null {
    return this.state;
  }

  public getGeneral(): AiGeneralProfile {
    return AI_GENERALS[this.state?.difficulty ?? 'tiger'];
  }

  public getPlayerEmpireColor(): EmpireColorPreset {
    const id = this.state?.empireColorId || 'blue';
    return EMPIRE_COLOR_PRESETS.find((p) => p.id === id) || EMPIRE_COLOR_PRESETS[1];
  }

  public getAiEmpireColor(): EmpireColorPreset {
    const id = this.state?.aiColorId || 'crimson';
    return EMPIRE_COLOR_PRESETS.find((p) => p.id === id) || EMPIRE_COLOR_PRESETS[3];
  }

  public pickContrastingAiColor(playerColorId: string, difficulty: VsDifficulty): string {
    const pref = AI_GENERALS[difficulty].preferredColorId;
    if (pref !== playerColorId) return pref;
    const fallbacks = ['crimson', 'purple', 'blue', 'emerald', 'gold'];
    return fallbacks.find((id) => id !== playerColorId) ?? 'crimson';
  }

  public pickOppositeAiCapital(playerCapitalId: string): string {
    const pCity = this.base.cityMap.get(playerCapitalId);
    if (!pCity) return '부산광역시_부산광역시';

    let bestId = '부산광역시_부산광역시';
    let bestDist = -1;

    for (const candId of AI_HUB_CANDIDATES) {
      if (candId === playerCapitalId) continue;
      const c = this.base.cityMap.get(candId);
      if (!c) continue;
      const dist = hexDist(c, pCity);
      if (dist > bestDist) {
        bestDist = dist;
        bestId = candId;
      }
    }
    return bestId;
  }

  public startNewMatch(opts: {
    playerName: string;
    empireColorId: string;
    playerCapitalId: string;
    difficulty: VsDifficulty;
    targetCities: number;
  }): SavedVsState {
    const aiCapitalId = this.pickOppositeAiCapital(opts.playerCapitalId);
    const aiColorId = this.pickContrastingAiColor(opts.empireColorId, opts.difficulty);

    const unlockedTechs: TechId[] = [];
    if (
      opts.playerCapitalId === '제주특별자치도_제주시' ||
      opts.playerCapitalId === '제주특별자치도_서귀포시'
    ) {
      unlockedTechs.push('sailing');
    } else if (opts.playerCapitalId === '경상북도_울릉군') {
      unlockedTechs.push('sailing', 'deepSea');
    }

    const aiUnlockedTechs: TechId[] = [];

    this.state = {
      version: 1,
      playerName: opts.playerName.trim() || '지리 탐험가',
      empireColorId: opts.empireColorId,
      aiColorId,
      difficulty: opts.difficulty,
      targetCities: opts.targetCities,
      playerCapitalId: opts.playerCapitalId,
      aiCapitalId,
      turn: 1,
      ep: 34,
      gold: 25,
      stars: 0,
      aiEp: 14,
      playerCityIds: [opts.playerCapitalId],
      aiCityIds: [aiCapitalId],
      unlockedTechs,
      aiUnlockedTechs,
      quizCorrectCount: 0,
      quizTotalCount: 0,
      duelsWon: 0,
      defensesWon: 0,
      winner: null,
      winReason: null,
      updatedAt: new Date().toISOString(),
    };

    this.base.recordSharedDiscovery(opts.playerCapitalId, false);
    this.persist();
    return this.state;
  }

  public resetMatch(): void {
    this.state = null;
    clearSavedVsGame();
  }

  public hasTech(techId: TechId): boolean {
    return this.state?.unlockedTechs.includes(techId) ?? false;
  }

  public getAvailableTechCount(): number {
    if (!this.state || this.state.winner) return 0;
    let count = 0;
    for (const tech of TECH_TREE) {
      if (this.hasTech(tech.id)) continue;
      if (tech.requires && !this.hasTech(tech.requires)) continue;
      if (this.state.gold >= tech.costGold) count++;
    }
    return count;
  }

  public unlockTech(techId: TechId): boolean {
    if (!this.state) return false;
    const tech = TECH_TREE.find((t) => t.id === techId);
    if (!tech) return false;
    if (this.hasTech(techId)) return false;
    if (tech.requires && !this.hasTech(tech.requires)) return false;
    if (this.state.gold < tech.costGold) return false;

    this.state.gold -= tech.costGold;
    this.state.unlockedTechs.push(techId);
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  public getTurnYields(): TurnYieldInfo {
    if (!this.state) return { epPerTurn: 0, goldPerTurn: 0 };
    let ep = 16;
    let gold = 12;

    for (const id of this.state.playerCityIds) {
      const city = this.base.cityMap.get(id);
      if (!city) continue;
      const trait = getCityTrait(id);
      ep += city.tier === 1 ? 5 : city.tier === 2 ? 3.5 : 2.5;
      gold += city.tier === 1 ? 5 : city.tier === 2 ? 3.5 : 2.5;
      if (trait.bonusKind === 'ep') ep += trait.bonusAmount;
      if (trait.bonusKind === 'gold') gold += trait.bonusAmount;
    }

    if (this.hasTech('mountain')) ep += 4;
    if (this.hasTech('deepSea')) gold += 5;
    if (this.hasTech('ktx')) {
      ep *= 1.25;
      gold *= 1.25;
    }

    return {
      epPerTurn: Math.round(ep),
      goldPerTurn: Math.round(gold),
    };
  }

  public getCityVisibilityMap(): Map<string, CityVisibility> {
    const map = new Map<string, CityVisibility>();
    if (!this.state) {
      for (const c of this.base.cities) map.set(c.id, 'owned');
      return map;
    }

    const playerOwned = new Set(this.state.playerCityIds);
    const aiOwned = new Set(this.state.aiCityIds);
    const frontier = new Set<string>();
    const aiFrontier = new Set<string>();
    const lockedSea = new Set<string>();

    for (const id of playerOwned) {
      for (const nb of this.base.landAdjacency.get(id) || []) {
        if (playerOwned.has(nb)) continue;
        if (aiOwned.has(nb)) {
          aiFrontier.add(nb);
        } else {
          frontier.add(nb);
        }
      }
      for (const route of SEA_ROUTES) {
        const other =
          route.from === id ? route.to : route.to === id ? route.from : null;
        if (!other || playerOwned.has(other)) continue;
        if (this.hasTech(route.requiredTech)) {
          if (aiOwned.has(other)) aiFrontier.add(other);
          else frontier.add(other);
        } else if (!aiOwned.has(other)) {
          lockedSea.add(other);
        }
      }
    }

    for (const c of this.base.cities) {
      if (playerOwned.has(c.id)) map.set(c.id, 'owned');
      else if (aiFrontier.has(c.id)) map.set(c.id, 'ai_frontier');
      else if (aiOwned.has(c.id)) map.set(c.id, 'ai_owned');
      else if (frontier.has(c.id)) map.set(c.id, 'frontier');
      else if (lockedSea.has(c.id)) map.set(c.id, 'locked_sea');
      else map.set(c.id, 'fogged');
    }

    return map;
  }

  public getConquestCost(cityId: string): ConquestCostInfo {
    const city = this.base.cityMap.get(cityId);
    const isMountainous = this.base.mountainousCities.has(cityId);
    const hasMountainPenalty = isMountainous && !this.hasTech('mountain');

    let baseEp = city ? (city.tier === 1 ? 26 : city.tier === 2 ? 20 : 16) : 18;
    if (hasMountainPenalty) baseEp += 6;
    if (this.hasTech('ktx') && city && city.tier <= 2) baseEp -= 4;

    const isAiCity = this.state?.aiCityIds.includes(cityId) ?? false;
    const isAiCap = this.state?.aiCapitalId === cityId;
    if (isAiCity) {
      const mult = this.getGeneral().duelCostDiscount;
      baseEp = Math.round((baseEp + (isAiCap ? 8 : 4)) * mult);
    }

    const quizEp = Math.max(8, Math.round(baseEp * 0.65));

    let lockedByTech: TechId | null = null;
    if (this.state) {
      const owned = new Set(this.state.playerCityIds);
      const hasLandLink = Array.from(this.base.landAdjacency.get(cityId) || []).some((nb) =>
        owned.has(nb)
      );
      if (!hasLandLink) {
        for (const route of SEA_ROUTES) {
          const touchesCity = route.from === cityId || route.to === cityId;
          const other = route.from === cityId ? route.to : route.to === cityId ? route.from : null;
          if (touchesCity && other && owned.has(other)) {
            if (!this.hasTech(route.requiredTech)) {
              lockedByTech = route.requiredTech;
            } else {
              lockedByTech = null;
              break;
            }
          }
        }
      }
    }

    return {
      baseEp,
      quizEp,
      isMountainous,
      hasMountainPenalty,
      lockedByTech,
    };
  }

  public needsNextTurnForEp(): boolean {
    if (!this.state || this.state.winner) return false;
    const visMap = this.getCityVisibilityMap();
    let minCost = Infinity;
    for (const [id, vis] of visMap.entries()) {
      if (vis !== 'frontier' && vis !== 'ai_frontier') continue;
      const cost = this.getConquestCost(id);
      if (cost.quizEp < minCost) minCost = cost.quizEp;
    }
    return minCost !== Infinity && this.state.ep < minCost;
  }

  public getSmartMissionHint(): SmartMissionHint | null {
    if (!this.state) return null;
    const gen = this.getGeneral();

    if (this.state.winner === 'player') {
      return {
        emoji: '🏆',
        text: `축하해요! ${gen.emoji} ${gen.name}을(를) 이기고 한반도 대결에서 승리했어요!`,
      };
    }
    if (this.state.winner === 'ai') {
      return {
        emoji: '🔥',
        text: `${gen.emoji} ${gen.name}이(가) 먼저 목표를 달성했어요! 다시 도전해 복수전을 펼쳐 볼까요?`,
      };
    }

    const visMap = this.getCityVisibilityMap();
    const aiFrontierIds: string[] = [];
    const frontierIds: string[] = [];
    for (const [id, vis] of visMap.entries()) {
      if (vis === 'ai_frontier') aiFrontierIds.push(id);
      else if (vis === 'frontier') frontierIds.push(id);
    }

    // 1. AI Capital is reachable!
    if (aiFrontierIds.includes(this.state.aiCapitalId)) {
      const cap = this.base.cityMap.get(this.state.aiCapitalId);
      return {
        emoji: '🏴',
        text: `역전 찬스! ${gen.emoji} ${gen.name}의 수도(${cap?.shortName ?? '적 수도'})에 닿았어요! 2연속 퀴즈로 단번에 승리하세요!`,
        actionLabel: '적 수도 결전 ⚔️',
        actionType: 'fly_city',
        targetCityId: this.state.aiCapitalId,
      };
    }

    // 2. Low EP -> Next Turn
    if (this.needsNextTurnForEp()) {
      return {
        emoji: '⚡',
        text: `개척력이 부족해요! [다음 턴]을 눌러 에너지를 모으면 ${gen.emoji} ${gen.name}도 땅을 넓혀요!`,
        actionLabel: '다음 턴 진행 ▶️',
        actionType: 'next_turn',
      };
    }

    // 3. Border clash available
    if (aiFrontierIds.length > 0) {
      const target = this.base.cityMap.get(aiFrontierIds[0]);
      return {
        emoji: '⚔️',
        text: `국경이 맞닿았어요! ${gen.emoji} ${gen.name}의 땅 '${target?.shortName ?? ''}'을 눌러 지리 결투로 빼앗아 보세요!`,
        actionLabel: '결투하러 가기 ⚔️',
        actionType: 'fly_city',
        targetCityId: aiFrontierIds[0],
      };
    }

    // 4. First turn guide
    if (this.state.playerCityIds.length === 1 && frontierIds.length > 0) {
      const sample = this.base.cityMap.get(frontierIds[0]);
      return {
        emoji: '🏁',
        text: `${gen.emoji} ${gen.name}과(와) ${this.state.targetCities}곳 선점 대결! 이웃 도시(${sample?.shortName ?? ''})부터 빠르게 넓혀 보세요!`,
        actionLabel: '첫 땅 개척 👉',
        actionType: 'fly_city',
        targetCityId: frontierIds[0],
      };
    }

    // 5. General expansion towards AI
    if (frontierIds.length > 0) {
      const aiCap = this.base.cityMap.get(this.state.aiCapitalId);
      let bestId = frontierIds[0];
      if (aiCap) {
        let bestD = Infinity;
        for (const fid of frontierIds) {
          const fc = this.base.cityMap.get(fid);
          if (!fc) continue;
          const d = hexDist(fc, aiCap);
          if (d < bestD) {
            bestD = d;
            bestId = fid;
          }
        }
      }
      const pick = this.base.cityMap.get(bestId);
      const remain = Math.max(0, this.state.targetCities - this.state.playerCityIds.length);
      return {
        emoji: '🧭',
        text: `목표까지 ${remain}곳 남았어요! '${pick?.shortName ?? ''}' 방향으로 영토를 넓혀 ${gen.name}을(를) 앞서가 보세요!`,
        actionLabel: `${pick?.shortName ?? '도시'}로 이동 👉`,
        actionType: 'fly_city',
        targetCityId: bestId,
      };
    }

    return {
      emoji: '⛵',
      text: '바닷길 기술이 필요해요! [기술 연구]에서 항해 기술을 배워 보세요!',
      actionLabel: '기술 연구 🔬',
      actionType: 'open_tech',
    };
  }

  /**
   * Neutral city conquest (same gentle quiz bonus system as solo mode)
   */
  public conquerNeutralCity(
    cityId: string,
    mode: 'quiz_no_hint' | 'quiz_with_hint' | 'normal'
  ): VsConquestOutcome | null {
    if (!this.state || this.state.winner) return null;
    if (this.state.playerCityIds.includes(cityId) || this.state.aiCityIds.includes(cityId)) {
      return null;
    }

    const city = this.base.cityMap.get(cityId);
    if (!city) return null;
    const cost = this.getConquestCost(cityId);
    if (cost.lockedByTech) return null;

    const epSpent = mode === 'normal' ? cost.baseEp : cost.quizEp;
    if (this.state.ep < epSpent) return null;

    this.state.ep -= epSpent;
    this.state.playerCityIds.push(cityId);
    this.state.quizTotalCount += 1;

    let bonusGold = 0;
    let bonusStars = 1;
    if (mode === 'quiz_no_hint') {
      this.state.quizCorrectCount += 1;
      bonusGold = 15;
      bonusStars = 3;
    } else if (mode === 'quiz_with_hint') {
      this.state.quizCorrectCount += 1;
      bonusGold = 8;
      bonusStars = 2;
    }

    this.state.gold += bonusGold;
    this.state.stars += bonusStars;
    this.base.recordSharedDiscovery(cityId, mode !== 'normal');

    this.checkTargetWinner();
    this.state.updatedAt = new Date().toISOString();
    this.persist();

    return {
      city,
      wasAiOwned: false,
      wasAiCapital: false,
      epSpent,
      bonusGold,
      bonusStars,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  /**
   * Border Geography Duel against an adjacent AI city (or 2-stage Boss Duel on AI Capital)
   */
  public resolvePlayerDuel(cityId: string, playerWon: boolean): VsConquestOutcome | null {
    if (!this.state || this.state.winner) return null;
    if (!this.state.aiCityIds.includes(cityId)) return null;

    const city = this.base.cityMap.get(cityId);
    if (!city) return null;
    const cost = this.getConquestCost(cityId);
    const isAiCapital = cityId === this.state.aiCapitalId;

    this.state.quizTotalCount += isAiCapital ? 2 : 1;

    if (!playerWon) {
      // Gentle skirmish penalty on failed duel
      const penalty = Math.min(this.state.ep, 5);
      this.state.ep -= penalty;
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return null;
    }

    const epSpent = Math.min(this.state.ep, cost.quizEp);
    this.state.ep -= epSpent;
    this.state.aiCityIds = this.state.aiCityIds.filter((id) => id !== cityId);
    this.state.playerCityIds.push(cityId);
    this.state.quizCorrectCount += isAiCapital ? 2 : 1;
    this.state.duelsWon += 1;

    const bonusGold = isAiCapital ? 50 : 20;
    const bonusStars = isAiCapital ? 10 : 4;
    this.state.gold += bonusGold;
    this.state.stars += bonusStars;
    this.base.recordSharedDiscovery(cityId, true);

    if (isAiCapital) {
      this.state.winner = 'player';
      this.state.winReason = 'capital_capture';
    } else {
      this.checkTargetWinner();
    }

    this.state.updatedAt = new Date().toISOString();
    this.persist();

    return {
      city,
      wasAiOwned: true,
      wasAiCapital: isAiCapital,
      epSpent,
      bonusGold,
      bonusStars,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  /**
   * Advances 1 turn: harvests player yields, executes AI expansion, and optionally triggers
   * a fair 1-question Player Defense Quiz if the AI challenges a player border city.
   */
  public nextTurn(): VsTurnOutcome | null {
    if (!this.state || this.state.winner) return null;

    const playerYields = this.getTurnYields();
    this.state.turn += 1;
    this.state.ep += playerYields.epPerTurn;
    this.state.gold += playerYields.goldPerTurn;

    const gen = this.getGeneral();
    const aiEpGain = Math.round(
      gen.aiBaseEpPerTurn + this.state.aiCityIds.length * gen.aiEpPerCity
    );
    this.state.aiEp += aiEpGain;

    // Auto-unlock AI sailing on later turns if coastal
    if (this.state.turn >= 8 && !this.state.aiUnlockedTechs.includes('sailing')) {
      this.state.aiUnlockedTechs.push('sailing');
    }

    const aiExpandedCities: CityMeta[] = [];
    const playerSet = new Set(this.state.playerCityIds);
    const aiSet = new Set(this.state.aiCityIds);
    const playerCap = this.base.cityMap.get(this.state.playerCapitalId);

    // 1. AI expands into neutral adjacent cities
    for (let step = 0; step < gen.maxExpansionsPerTurn; step++) {
      if (this.state.winner) break;
      const candidates = this.getAiNeutralCandidates(aiSet, playerSet);
      if (candidates.length === 0) break;

      // Score candidates: prefer major hubs + slightly towards map center / player
      candidates.sort((a, b) => {
        const ca = this.base.cityMap.get(a);
        const cb = this.base.cityMap.get(b);
        if (!ca || !cb) return 0;
        const scoreA =
          (4 - ca.tier) * 2.2 -
          (playerCap ? hexDist(ca, playerCap) * 0.08 : 0) +
          Math.random() * 2.4;
        const scoreB =
          (4 - cb.tier) * 2.2 -
          (playerCap ? hexDist(cb, playerCap) * 0.08 : 0) +
          Math.random() * 2.4;
        return scoreB - scoreA;
      });

      const pickId = candidates[0];
      const pickCity = this.base.cityMap.get(pickId);
      if (!pickCity) break;
      const aiCost = pickCity.tier === 1 ? 20 : pickCity.tier === 2 ? 16 : 13;
      if (this.state.aiEp < aiCost) break;

      this.state.aiEp -= aiCost;
      this.state.aiCityIds.push(pickId);
      aiSet.add(pickId);
      aiExpandedCities.push(pickCity);

      this.checkTargetWinner();
    }

    // 2. If match not over, check if AI touches any non-capital player border city to challenge
    let pendingChallenge: AiChallengeEvent | null = null;
    if (!this.state.winner && this.state.aiEp >= 14) {
      const borderPlayerCities: CityMeta[] = [];
      for (const aiId of aiSet) {
        for (const nb of this.base.landAdjacency.get(aiId) || []) {
          if (!playerSet.has(nb)) continue;
          // Protect player capital unless it is the very last city
          if (nb === this.state.playerCapitalId && this.state.playerCityIds.length > 1) {
            continue;
          }
          const c = this.base.cityMap.get(nb);
          if (c && !borderPlayerCities.some((x) => x.id === c.id)) {
            borderPlayerCities.push(c);
          }
        }
      }

      if (borderPlayerCities.length > 0 && Math.random() < gen.attackChance) {
        const target =
          borderPlayerCities[Math.floor(Math.random() * borderPlayerCities.length)];
        this.state.aiEp = Math.max(0, this.state.aiEp - 14);
        pendingChallenge = { targetCity: target, general: gen };
      }
    }

    this.state.updatedAt = new Date().toISOString();
    this.persist();

    return {
      playerYields,
      aiExpandedCities,
      pendingChallenge,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  /**
   * Resolves the Player Defense Quiz when AI attacks a player border city.
   */
  public resolveDefenseQuiz(
    cityId: string,
    defended: boolean
  ): {
    defended: boolean;
    bonusGold: number;
    bonusStars: number;
    winner: 'player' | 'ai' | null;
    winReason: 'target_cities' | 'capital_capture' | null;
  } {
    if (!this.state) {
      return { defended: true, bonusGold: 0, bonusStars: 0, winner: null, winReason: null };
    }

    this.state.quizTotalCount += 1;
    if (defended) {
      this.state.quizCorrectCount += 1;
      this.state.defensesWon += 1;
      this.state.gold += 15;
      this.state.stars += 2;
      this.base.recordSharedDiscovery(cityId, true);
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return {
        defended: true,
        bonusGold: 15,
        bonusStars: 2,
        winner: this.state.winner,
        winReason: this.state.winReason,
      };
    }

    // Defense failed -> city transfers to AI
    this.state.playerCityIds = this.state.playerCityIds.filter((id) => id !== cityId);
    if (!this.state.aiCityIds.includes(cityId)) {
      this.state.aiCityIds.push(cityId);
    }

    if (cityId === this.state.playerCapitalId || this.state.playerCityIds.length === 0) {
      this.state.winner = 'ai';
      this.state.winReason = 'capital_capture';
    } else {
      this.checkTargetWinner();
    }

    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return {
      defended: false,
      bonusGold: 0,
      bonusStars: 0,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  private getAiNeutralCandidates(aiSet: Set<string>, playerSet: Set<string>): string[] {
    const out = new Set<string>();
    const hasSailing = this.state?.aiUnlockedTechs.includes('sailing') ?? false;
    for (const id of aiSet) {
      for (const nb of this.base.landAdjacency.get(id) || []) {
        if (!aiSet.has(nb) && !playerSet.has(nb)) out.add(nb);
      }
      if (hasSailing) {
        for (const route of SEA_ROUTES) {
          if (route.requiredTech !== 'sailing') continue;
          const other =
            route.from === id ? route.to : route.to === id ? route.from : null;
          if (other && !aiSet.has(other) && !playerSet.has(other)) out.add(other);
        }
      }
    }
    return Array.from(out);
  }

  private checkTargetWinner(): void {
    if (!this.state || this.state.winner) return;
    if (this.state.playerCityIds.length >= this.state.targetCities) {
      this.state.winner = 'player';
      this.state.winReason = 'target_cities';
    } else if (this.state.aiCityIds.length >= this.state.targetCities) {
      this.state.winner = 'ai';
      this.state.winReason = 'target_cities';
    }
  }

  private persist(): void {
    if (this.state) saveVsGameToStorage(this.state);
  }
}
