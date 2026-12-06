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
  attackChance: number; // chance to telegraph/challenge a border city when touching player
  fortifyChance: number; // chance per turn for AI to fortify one of its own border cities
  duelCostDiscount: number; // multiplier on player duel EP cost
  startingBonusCities: number; // extra neighbor cities AI starts with
  hardQuiz: boolean; // 4-choice masked quiz + wrong-answer penalty
  capitalBossStages: number; // 2 or 3 consecutive quizzes to capture AI capital
  preferredColorId: string;
}

export const AI_GENERALS: Record<VsDifficulty, AiGeneralProfile> = {
  turtle: {
    id: 'turtle',
    emoji: '🐢',
    name: '거북이 장군',
    badge: '쉬움 · 입문 3지선다',
    desc: '천천히 중립 도시를 넓히며 3지선다 퀴즈로 편하게 연습해요.',
    aiBaseEpPerTurn: 14,
    aiEpPerCity: 2.3,
    maxExpansionsPerTurn: 2,
    attackChance: 0.14,
    fortifyChance: 0.05,
    duelCostDiscount: 0.9,
    startingBonusCities: 0,
    hardQuiz: false,
    capitalBossStages: 2,
    preferredColorId: 'emerald',
  },
  tiger: {
    id: 'tiger',
    emoji: '🐯',
    name: '호랑이 장군',
    badge: '보통 · 4지선다 라이벌',
    desc: '매 턴 2~3곳씩 성실히 확장하고 성벽 방어와 국경 압박을 펼쳐요!',
    aiBaseEpPerTurn: 20,
    aiEpPerCity: 3.1,
    maxExpansionsPerTurn: 3,
    attackChance: 0.45,
    fortifyChance: 0.25,
    duelCostDiscount: 1.05,
    startingBonusCities: 0,
    hardQuiz: true,
    capitalBossStages: 2,
    preferredColorId: 'crimson',
  },
  eagle: {
    id: 'eagle',
    emoji: '🦅',
    name: '독수리 장군',
    badge: '어려움 · 4지선다 맹공',
    desc: '보물 거점과 요충지를 무섭게 선점하며 성벽과 급습으로 몰아붙여요!',
    aiBaseEpPerTurn: 25,
    aiEpPerCity: 3.7,
    maxExpansionsPerTurn: 3,
    attackChance: 0.65,
    fortifyChance: 0.42,
    duelCostDiscount: 1.15,
    startingBonusCities: 1,
    hardQuiz: true,
    capitalBossStages: 2,
    preferredColorId: 'purple',
  },
  dragon: {
    id: 'dragon',
    emoji: '🐉',
    name: '청룡 대장군',
    badge: '전설 · 4지선다 지리 신',
    desc: '2개 도시 선제 출발! 빠른 확장·철벽 수비·수도 3연속 보스전까지 최강 난이도!',
    aiBaseEpPerTurn: 30,
    aiEpPerCity: 4.3,
    maxExpansionsPerTurn: 4,
    attackChance: 0.8,
    fortifyChance: 0.55,
    duelCostDiscount: 1.25,
    startingBonusCities: 1,
    hardQuiz: true,
    capitalBossStages: 3,
    preferredColorId: 'gold',
  },
};

export const VS_TARGET_PRESETS = [
  { count: 30, emoji: '⚡', label: '빠른 대결', sub: '먼저 30곳 차지 (약 10분)' },
  { count: 50, emoji: '🏆', label: '표준 대결', sub: '먼저 50곳 차지 (추천!)' },
  { count: 85, emoji: '👑', label: '대통일전', sub: '한반도 과반수 85곳 차지' },
] as const;

export type VsTacticId = 'express_ep' | 'fortify_city' | 'beacon_freeze';

export interface VsTacticDef {
  id: VsTacticId;
  emoji: string;
  name: string;
  costGold: number;
  summary: string;
  detail: string;
}

export const VS_TACTICS: VsTacticDef[] = [
  {
    id: 'express_ep',
    emoji: '🐎',
    name: '급행 개척단 파견',
    costGold: 55,
    summary: '즉시 ⚡개척력 +16 충전 (쿨타임 2턴)',
    detail: '모은 황금으로 빠른 수레를 보내 긴급 개척력을 보충해요! (2턴마다 1회 사용)',
  },
  {
    id: 'fortify_city',
    emoji: '🛡️',
    name: '철벽 성곽 쌓기',
    costGold: 50,
    summary: '내 도시 1곳 2턴간 철벽 보호',
    detail: 'AI 장군이 노리는(⚠️) 접경 도시에 튼튼한 성벽을 쌓아 2턴 동안 공격을 막아요!',
  },
  {
    id: 'beacon_freeze',
    emoji: '❄️',
    name: '봉화대 교란 작전',
    costGold: 70,
    summary: '다음 1턴 AI 진격 멈춤 (쿨타임 4턴)',
    detail: '짙은 안개와 봉화대 신호로 AI 장군이 다음 1턴 동안 땅을 넓히지 못하게 묶어요!',
  },
];

export interface VsTacticResult {
  ok: boolean;
  tacticId: VsTacticId;
  message: string;
  targetCityId?: string;
}

export interface VsConquestOutcome {
  city: CityMeta;
  wasAiOwned: boolean;
  wasAiCapital: boolean;
  epSpent: number;
  bonusGold: number;
  bonusStars: number;
  treasureRewardText: string | null;
  comboStreak: number;
  comboFeverTriggered: boolean;
  newlyMasteredProvince: string | null;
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
  aiClaimedTreasure: CityMeta | null;
  aiWasFrozen: boolean;
  telegraphedCity: CityMeta | null;
  pendingChallenge: AiChallengeEvent | null;
  aiSpeech: string;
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

type SpeechEvent =
  | 'start'
  | 'expand'
  | 'treasure'
  | 'telegraph'
  | 'frozen'
  | 'defended'
  | 'duel_lost';

function getGeneralSpeech(diff: VsDifficulty, ev: SpeechEvent, cityName?: string): string {
  const c = cityName || '이웃 도시';
  const lines: Record<VsDifficulty, Record<SpeechEvent, string>> = {
    turtle: {
      start: '허허, 천천히 걸어도 결국 거북이가 이기는 법이지~ 🐢',
      expand: `차근차근 ${c}까지 영토를 넓혔단다! 서두르지 말자구~`,
      treasure: `오호! ${c}의 🎁 보물 상자를 내가 먼저 찾았네!`,
      telegraph: `허허, 다음 턴엔 '${c}'에 지리 퀴즈 도전장을 보내볼까나? ⚠️`,
      frozen: '어라, 봉화대 안개 때문에 한 턴 쉬어가야겠군... ❄️',
      defended: `대단한걸! '${c}' 지리를 정말 잘 알고 있구나! 🛡️`,
      duel_lost: `아이고, '${c}'을(를) 빼앗겼네! 그래도 끝까지 가볼 테야!`,
    },
    tiger: {
      start: '어흥! 한반도 최고의 지리 대결, 호랑이 장군이 간다! 🐯',
      expand: `어흥! ${c}은(는) 이제 호랑이 장군님 땅이다!`,
      treasure: `크하하! ${c}의 🎁 보물은 호랑이 장군이 먼저 접수했다!`,
      telegraph: `어흥! 다음 턴엔 네 땅 '${c}'에 정면 승부를 걸겠다! 준비해라! ⚠️`,
      frozen: '크으윽! 봉화대 교란 작전에 걸려 이번 턴은 발이 묶였다! ❄️',
      defended: `꽤 하는군! '${c}'을(를) 지켜내다니 다음엔 더 세게 갈 테다! 🛡️`,
      duel_lost: `으르렁! '${c}'을(를) 빼앗기다니... 곧 반격하겠다!`,
    },
    eagle: {
      start: '하늘 위에서 한반도를 내려다본다. 독수리 장군과 겨뤄볼 테냐! 🦅',
      expand: `날카로운 눈으로 ${c} 요충지를 먼저 선점했다!`,
      treasure: `역시 내가 빨랐다! ${c}의 🎁 보물 유적은 내 차지다!`,
      telegraph: `빈틈 포착! 다음 턴에 '${c}'으로 급습하겠다! 막아보아라! ⚠️`,
      frozen: '치밀한 봉화대 작전이군... 이번 턴은 숨을 고르겠다! ❄️',
      defended: `훌륭한 방어군! '${c}'의 지식을 꿰뚫고 있구나! 🛡️`,
      duel_lost: `흥, '${c}'을(를) 내어주었지만 전쟁은 아직 끝나지 않았다!`,
    },
    dragon: {
      start: '천하를 호령하는 청룡 대장군이다! 4지선다 진검승부를 받아라! 🐉',
      expand: `청룡의 기세로 ${c} 일대를 단숨에 휩쓸었다!`,
      treasure: `하하하! ${c}의 🎁 보물까지 청룡 대장군의 손에 들어왔다!`,
      telegraph: `각오해라! 다음 턴 '${c}'에 천둥 같은 공격을 퍼붓겠다! ⚠️`,
      frozen: '호오, 봉화대로 나를 멈추다니 제법이군! 다음 턴엔 두 배로 갚아주마! ❄️',
      defended: `놀랍구나! '${c}'을(를) 막아내다니 진짜 지리 박사 자격이 있군! 🛡️`,
      duel_lost: `크으윽! '${c}'을(를) 뚫다니... 내 성벽과 본진은 절대 못 넘는다!`,
    },
  };
  return lines[diff][ev];
}

export class VsEngine {
  private readonly base: GameEngine;
  private state: SavedVsState | null = null;

  constructor(base: GameEngine) {
    this.base = base;
    this.state = loadSavedVsGame();
    this.ensureV2Fields();
  }

  private ensureV2Fields(): void {
    if (!this.state) return;
    if (!Array.isArray(this.state.treasureCityIds)) {
      this.state.treasureCityIds = this.pickTreasureCities(
        this.state.playerCapitalId,
        this.state.aiCapitalId,
        new Set([...this.state.playerCityIds, ...this.state.aiCityIds])
      );
    }
    if (!this.state.fortifiedCities || typeof this.state.fortifiedCities !== 'object') {
      this.state.fortifiedCities = {};
    }
    if (!this.state.aiFortifiedCities || typeof this.state.aiFortifiedCities !== 'object') {
      this.state.aiFortifiedCities = {};
    }
    if (typeof this.state.aiFrozenTurns !== 'number') this.state.aiFrozenTurns = 0;
    if (typeof this.state.expressCooldown !== 'number') this.state.expressCooldown = 0;
    if (typeof this.state.freezeCooldown !== 'number') this.state.freezeCooldown = 0;
    if (this.state.telegraphedTargetId === undefined) this.state.telegraphedTargetId = null;
    if (typeof this.state.quizStreak !== 'number') this.state.quizStreak = 0;
    if (!Array.isArray(this.state.claimedProvinces)) this.state.claimedProvinces = [];
    if (!this.state.lastAiLine) {
      this.state.lastAiLine = getGeneralSpeech(this.state.difficulty, 'start');
    }
  }

  private pickTreasureCities(
    pCapId: string,
    aiCapId: string,
    occupied: Set<string>
  ): string[] {
    const pCap = this.base.cityMap.get(pCapId);
    const aiCap = this.base.cityMap.get(aiCapId);
    if (!pCap || !aiCap) return [];

    // Filter mainland neutral cities reasonably between both capitals
    const candidates = this.base.cities.filter((c) => {
      if (occupied.has(c.id)) return false;
      if (c.province === '제주특별자치도' || c.id === '경상북도_울릉군') return false;
      const dP = hexDist(c, pCap);
      const dA = hexDist(c, aiCap);
      return dP >= 4 && dA >= 4;
    });

    // Prefer middle-ground cities where |dP - dA| is small, plus slight randomness
    const scored = candidates
      .map((c) => {
        const dP = hexDist(c, pCap);
        const dA = hexDist(c, aiCap);
        const balance = Math.abs(dP - dA);
        return { city: c, score: -balance * 1.4 + (4 - c.tier) * 0.8 + Math.random() * 5.0 };
      })
      .sort((a, b) => b.score - a.score);

    const chosen: CityMeta[] = [];
    for (const item of scored) {
      if (chosen.length >= 5) break;
      if (chosen.every((other) => hexDist(other, item.city) >= 5)) {
        chosen.push(item.city);
      }
    }
    return chosen.map((c) => c.id);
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
    const genProfile = AI_GENERALS[opts.difficulty];
    const aiStartingCities = [aiCapitalId];
    if (genProfile.startingBonusCities > 0) {
      const neighbors = Array.from(this.base.landAdjacency.get(aiCapitalId) || []).filter(
        (id) => id !== opts.playerCapitalId
      );
      for (const nb of neighbors.slice(0, genProfile.startingBonusCities)) {
        aiStartingCities.push(nb);
      }
    }

    const treasureCityIds = this.pickTreasureCities(
      opts.playerCapitalId,
      aiCapitalId,
      new Set([opts.playerCapitalId, ...aiStartingCities])
    );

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
      ep: 28,
      gold: 20,
      stars: 0,
      aiEp: 18,
      playerCityIds: [opts.playerCapitalId],
      aiCityIds: aiStartingCities,
      unlockedTechs,
      aiUnlockedTechs,
      quizCorrectCount: 0,
      quizTotalCount: 0,
      duelsWon: 0,
      defensesWon: 0,
      winner: null,
      winReason: null,
      treasureCityIds,
      fortifiedCities: {},
      aiFortifiedCities: {},
      aiFrozenTurns: 0,
      expressCooldown: 0,
      freezeCooldown: 0,
      telegraphedTargetId: null,
      quizStreak: 0,
      claimedProvinces: [],
      lastAiLine: getGeneralSpeech(opts.difficulty, 'start'),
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

  public isHardQuizMode(): boolean {
    return this.getGeneral().hardQuiz;
  }

  public isAiCityFortified(cityId: string): boolean {
    return (this.state?.aiFortifiedCities?.[cityId] ?? 0) > 0;
  }

  public getDuelStages(cityId: string): number {
    if (!this.state) return 1;
    if (cityId === this.state.aiCapitalId) {
      return this.getGeneral().capitalBossStages;
    }
    if (this.isAiCityFortified(cityId)) {
      return 2; // Must break through AI's 🛡️ wall with 2 consecutive quizzes!
    }
    return 1;
  }

  public spendHintGold(cost = 8): boolean {
    if (!this.state) return false;
    if (!this.isHardQuizMode()) return true;
    if (this.state.gold < cost) return false;
    this.state.gold -= cost;
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  public applyNeutralQuizWrongPenalty(): number {
    if (!this.state || !this.isHardQuizMode()) return 0;
    this.ensureV2Fields();
    const penalty = Math.min(this.state.ep, 6);
    this.state.ep -= penalty;
    this.state.quizTotalCount += 1;
    this.state.quizStreak = 0;
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return penalty;
  }

  public getAvailableTacticsCount(): number {
    if (!this.state || this.state.winner) return 0;
    let count = 0;
    if (this.state.gold >= 55 && (this.state.expressCooldown ?? 0) === 0) count++;
    if (this.state.gold >= 50 && this.getFortifiablePlayerCities().length > 0) count++;
    if (this.state.gold >= 70 && (this.state.freezeCooldown ?? 0) === 0 && (this.state.aiFrozenTurns ?? 0) === 0) {
      count++;
    }
    return count;
  }

  /**
   * Returns player-owned cities that can be fortified (prioritizing telegraphed / border cities).
   */
  public getFortifiablePlayerCities(): CityMeta[] {
    if (!this.state) return [];
    const fort = this.state.fortifiedCities ?? {};
    const aiSet = new Set(this.state.aiCityIds);
    const teleId = this.state.telegraphedTargetId;

    const borderIds = new Set<string>();
    for (const pid of this.state.playerCityIds) {
      for (const nb of this.base.landAdjacency.get(pid) || []) {
        if (aiSet.has(nb)) {
          borderIds.add(pid);
          break;
        }
      }
    }

    return this.state.playerCityIds
      .filter((id) => (fort[id] ?? 0) <= 0)
      .map((id) => this.base.cityMap.get(id))
      .filter((c): c is CityMeta => Boolean(c))
      .sort((a, b) => {
        if (a.id === teleId) return -1;
        if (b.id === teleId) return 1;
        const aB = borderIds.has(a.id) ? 0 : 1;
        const bB = borderIds.has(b.id) ? 0 : 1;
        if (aB !== bB) return aB - bB;
        return a.tier - b.tier;
      });
  }

  public useTacticalSkill(tacticId: VsTacticId, targetCityId?: string): VsTacticResult {
    if (!this.state || this.state.winner) {
      return { ok: false, tacticId, message: '진행 중인 대결이 없어요.' };
    }
    this.ensureV2Fields();
    const def = VS_TACTICS.find((t) => t.id === tacticId);
    if (!def) return { ok: false, tacticId, message: '알 수 없는 전술이에요.' };
    if (this.state.gold < def.costGold) {
      return { ok: false, tacticId, message: `황금이 부족해요 (필요 💰${def.costGold}).` };
    }

    if (tacticId === 'express_ep') {
      if ((this.state.expressCooldown ?? 0) > 0) {
        return {
          ok: false,
          tacticId,
          message: `급행 개척단 재정비 중이에요 (${this.state.expressCooldown}턴 후 가능).`,
        };
      }
      this.state.gold -= def.costGold;
      this.state.ep += 16;
      this.state.expressCooldown = 2;
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return { ok: true, tacticId, message: '🐎 급행 개척단 도착! ⚡개척력 +16 충전! (2턴 쿨타임)' };
    }

    if (tacticId === 'fortify_city') {
      const candidates = this.getFortifiablePlayerCities();
      const chosenId =
        targetCityId &&
        this.state.playerCityIds.includes(targetCityId) &&
        (this.state.fortifiedCities?.[targetCityId] ?? 0) <= 0
          ? targetCityId
          : candidates[0]?.id;
      if (!chosenId) {
        return { ok: false, tacticId, message: '성벽을 쌓을 도시가 없어요.' };
      }
      const city = this.base.cityMap.get(chosenId);
      this.state.gold -= def.costGold;
      this.state.fortifiedCities![chosenId] = 2;
      if (this.state.telegraphedTargetId === chosenId) {
        this.state.telegraphedTargetId = null;
      }
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return {
        ok: true,
        tacticId,
        targetCityId: chosenId,
        message: `🛡️ ${city?.shortName ?? '도시'}에 철벽 성곽 완성! 2턴 동안 공격을 막아줘요!`,
      };
    }

    if (tacticId === 'beacon_freeze') {
      if ((this.state.freezeCooldown ?? 0) > 0 || (this.state.aiFrozenTurns ?? 0) > 0) {
        return {
          ok: false,
          tacticId,
          message: `봉화대 재정비 중이에요 (${this.state.freezeCooldown}턴 후 가능).`,
        };
      }
      this.state.gold -= def.costGold;
      this.state.aiFrozenTurns = 1;
      this.state.freezeCooldown = 4;
      this.state.telegraphedTargetId = null;
      this.state.lastAiLine = getGeneralSpeech(this.state.difficulty, 'frozen');
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return {
        ok: true,
        tacticId,
        message: `❄️ 봉화대 교란 성공! 다음 턴 ${this.getGeneral().name}의 진격이 멈춰요!`,
      };
    }

    return { ok: false, tacticId, message: '실행할 수 없어요.' };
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
    let ep = 13;
    let gold = 11;

    for (const id of this.state.playerCityIds) {
      const city = this.base.cityMap.get(id);
      if (!city) continue;
      const trait = getCityTrait(id);
      ep += city.tier === 1 ? 4.2 : city.tier === 2 ? 3.0 : 2.1;
      gold += city.tier === 1 ? 4.5 : city.tier === 2 ? 3.2 : 2.3;
      if (trait.bonusKind === 'ep') ep += trait.bonusAmount * 0.75;
      if (trait.bonusKind === 'gold') gold += trait.bonusAmount * 0.8;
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

    const quizEp = Math.max(10, Math.round(baseEp * 0.72));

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
        text: `역전 찬스! ${gen.emoji} ${gen.name}의 수도(${cap?.shortName ?? '적 수도'})에 닿았어요! ${gen.capitalBossStages}연속 퀴즈로 단번에 승리하세요!`,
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

  private claimPlayerTreasure(cityId: string): string | null {
    if (!this.state?.treasureCityIds) return null;
    if (!this.state.treasureCityIds.includes(cityId)) return null;
    this.state.treasureCityIds = this.state.treasureCityIds.filter((id) => id !== cityId);

    // 30% chance to grant a free unresearched tech if available, otherwise huge EP+Gold boost!
    const nextTech = TECH_TREE.find(
      (t) => !this.hasTech(t.id) && (!t.requires || this.hasTech(t.requires))
    );
    if (nextTech && Math.random() < 0.35) {
      this.state.unlockedTechs.push(nextTech.id);
      this.state.stars += 4;
      return `🎁 보물 유적 발견! '${nextTech.emoji} ${nextTech.name}' 무료 습득 (+⭐4)!`;
    }

    this.state.ep += 15;
    this.state.gold += 22;
    this.state.stars += 3;
    return '🎁 보물 유적 발견! ⚡개척력 +15 · 💰황금 +22 · ⭐+3!';
  }

  private checkPlayerProvinceMastery(city: CityMeta): string | null {
    if (!this.state) return null;
    this.ensureV2Fields();
    if (this.state.claimedProvinces!.includes(city.province)) return null;
    const provCities = this.base.provincesMap.get(city.province) || [];
    if (provCities.length < 2) return null; // Only multi-city provinces award regional mastery
    const ownedSet = new Set(this.state.playerCityIds);
    if (provCities.every((id) => ownedSet.has(id))) {
      this.state.claimedProvinces!.push(city.province);
      this.state.ep += 30;
      this.state.gold += 35;
      this.state.stars += 5;
      return city.province;
    }
    return null;
  }

  private applyQuizStreak(solvedQuiz: boolean): { streak: number; fever: boolean } {
    if (!this.state) return { streak: 0, fever: false };
    this.ensureV2Fields();
    if (!solvedQuiz) {
      this.state.quizStreak = 0;
      return { streak: 0, fever: false };
    }
    this.state.quizStreak = (this.state.quizStreak ?? 0) + 1;
    const fever = this.state.quizStreak > 0 && this.state.quizStreak % 3 === 0;
    if (fever) {
      this.state.ep += 10;
      this.state.stars += 3;
    }
    return { streak: this.state.quizStreak, fever };
  }

  /**
   * Neutral city conquest (same gentle quiz bonus system as solo mode + v2.0 treasure, combo & province mastery)
   */
  public conquerNeutralCity(
    cityId: string,
    mode: 'quiz_no_hint' | 'quiz_with_hint' | 'normal'
  ): VsConquestOutcome | null {
    if (!this.state || this.state.winner) return null;
    this.ensureV2Fields();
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
      bonusGold = 6;
      bonusStars = 3;
    } else if (mode === 'quiz_with_hint') {
      this.state.quizCorrectCount += 1;
      bonusGold = 3;
      bonusStars = 2;
    }

    this.state.gold += bonusGold;
    this.state.stars += bonusStars;
    this.base.recordSharedDiscovery(cityId, mode !== 'normal');

    const treasureRewardText = this.claimPlayerTreasure(cityId);
    const { streak, fever } = this.applyQuizStreak(mode !== 'normal');
    const newlyMasteredProvince = this.checkPlayerProvinceMastery(city);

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
      treasureRewardText,
      comboStreak: streak,
      comboFeverTriggered: fever,
      newlyMasteredProvince,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  /**
   * Border Geography Duel against an adjacent AI city (or 2-stage Boss Duel on AI Capital)
   */
  public resolvePlayerDuel(
    cityId: string,
    playerWon: boolean,
    stagesCorrect = 0,
    stagesAttempted = 1
  ): VsConquestOutcome | null {
    if (!this.state || this.state.winner) return null;
    this.ensureV2Fields();
    if (!this.state.aiCityIds.includes(cityId)) return null;

    const city = this.base.cityMap.get(cityId);
    if (!city) return null;
    const cost = this.getConquestCost(cityId);
    const isAiCapital = cityId === this.state.aiCapitalId;

    this.state.quizTotalCount += Math.max(1, stagesAttempted);

    if (!playerWon) {
      this.state.quizCorrectCount += Math.max(0, stagesCorrect);
      // Gentle skirmish penalty on failed duel + reset combo streak
      const penalty = Math.min(this.state.ep, 5);
      this.state.ep -= penalty;
      this.state.quizStreak = 0;
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return null;
    }

    if (this.state.ep < cost.quizEp) return null;
    const epSpent = cost.quizEp;
    this.state.ep -= epSpent;
    this.state.aiCityIds = this.state.aiCityIds.filter((id) => id !== cityId);
    if (this.state.aiFortifiedCities?.[cityId]) {
      delete this.state.aiFortifiedCities[cityId];
    }
    this.state.playerCityIds.push(cityId);
    this.state.quizCorrectCount += Math.max(1, stagesCorrect);
    this.state.duelsWon += 1;

    const bonusGold = isAiCapital ? 40 : 10;
    const bonusStars = isAiCapital ? 10 : 4;
    this.state.gold += bonusGold;
    this.state.stars += bonusStars;
    this.base.recordSharedDiscovery(cityId, true);

    const { streak, fever } = this.applyQuizStreak(true);
    const newlyMasteredProvince = this.checkPlayerProvinceMastery(city);
    this.state.lastAiLine = getGeneralSpeech(this.state.difficulty, 'duel_lost', city.shortName);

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
      treasureRewardText: null,
      comboStreak: streak,
      comboFeverTriggered: fever,
      newlyMasteredProvince,
      winner: this.state.winner,
      winReason: this.state.winReason,
    };
  }

  /**
   * Advances 1 turn: harvests player yields, ticks fortifications/cooldowns, executes AI expansion
   * (racing for treasure hubs!), and resolves telegraphed border challenges fairly.
   */
  public nextTurn(): VsTurnOutcome | null {
    if (!this.state || this.state.winner) return null;
    this.ensureV2Fields();

    const playerYields = this.getTurnYields();
    this.state.turn += 1;
    this.state.ep += playerYields.epPerTurn;
    this.state.gold += playerYields.goldPerTurn;

    // Tick fortification timers (Player & AI) & freeze cooldown
    const nextFort: Record<string, number> = {};
    for (const [cid, turnsLeft] of Object.entries(this.state.fortifiedCities || {})) {
      if (turnsLeft > 1 && this.state.playerCityIds.includes(cid)) {
        nextFort[cid] = turnsLeft - 1;
      }
    }
    this.state.fortifiedCities = nextFort;

    const nextAiFort: Record<string, number> = {};
    for (const [cid, turnsLeft] of Object.entries(this.state.aiFortifiedCities || {})) {
      if (turnsLeft > 1 && this.state.aiCityIds.includes(cid)) {
        nextAiFort[cid] = turnsLeft - 1;
      }
    }
    this.state.aiFortifiedCities = nextAiFort;
    if ((this.state.expressCooldown ?? 0) > 0) {
      this.state.expressCooldown = Math.max(0, (this.state.expressCooldown ?? 0) - 1);
    }
    if ((this.state.freezeCooldown ?? 0) > 0) {
      this.state.freezeCooldown = Math.max(0, (this.state.freezeCooldown ?? 0) - 1);
    }

    const gen = this.getGeneral();

    // If AI was frozen by Beacon Freeze tactic, skip AI expansion & attack this turn!
    if ((this.state.aiFrozenTurns ?? 0) > 0) {
      this.state.aiFrozenTurns = Math.max(0, (this.state.aiFrozenTurns ?? 0) - 1);
      const speech = getGeneralSpeech(this.state.difficulty, 'frozen');
      this.state.lastAiLine = speech;
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return {
        playerYields,
        aiExpandedCities: [],
        aiClaimedTreasure: null,
        aiWasFrozen: true,
        telegraphedCity: null,
        pendingChallenge: null,
        aiSpeech: speech,
        winner: this.state.winner,
        winReason: this.state.winReason,
      };
    }

    const behindGap = Math.max(0, this.state.playerCityIds.length - this.state.aiCityIds.length);
    const comebackBonus = behindGap >= 3 && this.state.difficulty !== 'turtle' ? behindGap * 4 : 0;
    const aiEpGain = Math.round(
      gen.aiBaseEpPerTurn + this.state.aiCityIds.length * gen.aiEpPerCity + comebackBonus
    );
    this.state.aiEp += aiEpGain;

    // Auto-unlock AI sailing on later turns if coastal
    if (this.state.turn >= 6 && !this.state.aiUnlockedTechs.includes('sailing')) {
      this.state.aiUnlockedTechs.push('sailing');
    }

    const aiExpandedCities: CityMeta[] = [];
    let aiClaimedTreasure: CityMeta | null = null;
    const playerSet = new Set(this.state.playerCityIds);
    const aiSet = new Set(this.state.aiCityIds);
    const treasureSet = new Set(this.state.treasureCityIds || []);
    const playerCap = this.base.cityMap.get(this.state.playerCapitalId);

    // 1. AI expands into neutral adjacent cities (dynamic scaling with empire size!)
    const dynamicMaxExp = gen.maxExpansionsPerTurn + Math.floor(this.state.aiCityIds.length / 8);
    for (let step = 0; step < dynamicMaxExp; step++) {
      if (this.state.winner) break;
      const candidates = this.getAiNeutralCandidates(aiSet, playerSet);
      if (candidates.length === 0) break;

      candidates.sort((a, b) => {
        const ca = this.base.cityMap.get(a);
        const cb = this.base.cityMap.get(b);
        if (!ca || !cb) return 0;
        const treasA = treasureSet.has(a) ? 7.5 : 0;
        const treasB = treasureSet.has(b) ? 7.5 : 0;
        const scoreA =
          treasA +
          (4 - ca.tier) * 2.2 -
          (playerCap ? hexDist(ca, playerCap) * 0.08 : 0) +
          Math.random() * 2.2;
        const scoreB =
          treasB +
          (4 - cb.tier) * 2.2 -
          (playerCap ? hexDist(cb, playerCap) * 0.08 : 0) +
          Math.random() * 2.2;
        return scoreB - scoreA;
      });

      const pickId = candidates[0];
      const pickCity = this.base.cityMap.get(pickId);
      if (!pickCity) break;
      const aiCost = pickCity.tier === 1 ? 18 : pickCity.tier === 2 ? 14 : 11;
      if (this.state.aiEp < aiCost) break;

      this.state.aiEp -= aiCost;
      this.state.aiCityIds.push(pickId);
      aiSet.add(pickId);
      aiExpandedCities.push(pickCity);

      if (treasureSet.has(pickId)) {
        treasureSet.delete(pickId);
        this.state.treasureCityIds = (this.state.treasureCityIds || []).filter((id) => id !== pickId);
        this.state.aiEp += 18;
        aiClaimedTreasure = pickCity;
      }

      // Two-way Province Mastery race: if AI completes a multi-city province first, AI claims it!
      if (!this.state.claimedProvinces!.includes(pickCity.province)) {
        const provCities = this.base.provincesMap.get(pickCity.province) || [];
        if (provCities.length >= 2 && provCities.every((id) => aiSet.has(id))) {
          this.state.claimedProvinces!.push(pickCity.province);
          this.state.aiEp += 20;
        }
      }

      this.checkTargetWinner();
    }

    // 1.5 AI Fortifies one of its own exposed border cities (🛡️ requires 2-stage duel to break!)
    if (!this.state.winner && Math.random() < gen.fortifyChance) {
      const exposedAiCities: string[] = [];
      for (const aiId of aiSet) {
        if (aiId === this.state.aiCapitalId) continue;
        if ((this.state.aiFortifiedCities?.[aiId] ?? 0) > 0) continue;
        for (const nb of this.base.landAdjacency.get(aiId) || []) {
          if (playerSet.has(nb)) {
            exposedAiCities.push(aiId);
            break;
          }
        }
      }
      if (exposedAiCities.length > 0) {
        const fortTarget = exposedAiCities[Math.floor(Math.random() * exposedAiCities.length)];
        this.state.aiFortifiedCities![fortTarget] = 2;
      }
    }

    // 2. Telegraphed Attack & Defense Challenge system
    // Collect currently exposed, unfortified player border cities
    const borderPlayerCities: CityMeta[] = [];
    for (const aiId of aiSet) {
      for (const nb of this.base.landAdjacency.get(aiId) || []) {
        if (!playerSet.has(nb)) continue;
        if ((this.state.fortifiedCities?.[nb] ?? 0) > 0) continue; // Protected by 🛡️ Fortification!
        if (nb === this.state.playerCapitalId && this.state.playerCityIds.length > 1) continue;
        const c = this.base.cityMap.get(nb);
        if (c && !borderPlayerCities.some((x) => x.id === c.id)) {
          borderPlayerCities.push(c);
        }
      }
    }

    let pendingChallenge: AiChallengeEvent | null = null;
    let telegraphedCity: CityMeta | null = null;

    if (!this.state.winner) {
      const prevTeleId = this.state.telegraphedTargetId;
      this.state.telegraphedTargetId = null;

      // If AI telegraphed a city last turn and it is STILL exposed & unfortified, execute the challenge now!
      if (prevTeleId && borderPlayerCities.some((c) => c.id === prevTeleId)) {
        const target = this.base.cityMap.get(prevTeleId)!;
        this.state.aiEp = Math.max(0, this.state.aiEp - 12);
        pendingChallenge = { targetCity: target, general: gen };
      } else if (
        borderPlayerCities.length > 0 &&
        this.state.aiEp >= 12 &&
        Math.random() < Math.min(0.85, gen.attackChance + 0.2)
      ) {
        // Telegraph 1 turn ahead so player can fortify (🛡️), counter-duel (⚔️), or prepare!
        const target =
          borderPlayerCities[Math.floor(Math.random() * borderPlayerCities.length)];
        this.state.telegraphedTargetId = target.id;
        telegraphedCity = target;
      }
    }

    let aiSpeech: string;
    if (aiClaimedTreasure) {
      aiSpeech = getGeneralSpeech(this.state.difficulty, 'treasure', aiClaimedTreasure.shortName);
    } else if (telegraphedCity) {
      aiSpeech = getGeneralSpeech(this.state.difficulty, 'telegraph', telegraphedCity.shortName);
    } else if (aiExpandedCities.length > 0) {
      aiSpeech = getGeneralSpeech(
        this.state.difficulty,
        'expand',
        aiExpandedCities.map((c) => c.shortName).join('·')
      );
    } else {
      aiSpeech = this.state.lastAiLine || getGeneralSpeech(this.state.difficulty, 'start');
    }
    this.state.lastAiLine = aiSpeech;

    this.state.updatedAt = new Date().toISOString();
    this.persist();

    return {
      playerYields,
      aiExpandedCities,
      aiClaimedTreasure,
      aiWasFrozen: false,
      telegraphedCity,
      pendingChallenge,
      aiSpeech,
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
    comboStreak: number;
    comboFeverTriggered: boolean;
    winner: 'player' | 'ai' | null;
    winReason: 'target_cities' | 'capital_capture' | null;
  } {
    if (!this.state) {
      return {
        defended: true,
        bonusGold: 0,
        bonusStars: 0,
        comboStreak: 0,
        comboFeverTriggered: false,
        winner: null,
        winReason: null,
      };
    }
    this.ensureV2Fields();
    const city = this.base.cityMap.get(cityId);

    this.state.quizTotalCount += 1;
    if (defended) {
      this.state.quizCorrectCount += 1;
      this.state.defensesWon += 1;
      this.state.gold += 15;
      this.state.stars += 2;
      this.base.recordSharedDiscovery(cityId, true);
      const { streak, fever } = this.applyQuizStreak(true);
      this.state.lastAiLine = getGeneralSpeech(this.state.difficulty, 'defended', city?.shortName);
      this.state.updatedAt = new Date().toISOString();
      this.persist();
      return {
        defended: true,
        bonusGold: 15,
        bonusStars: 2,
        comboStreak: streak,
        comboFeverTriggered: fever,
        winner: this.state.winner,
        winReason: this.state.winReason,
      };
    }

    // Defense failed -> city transfers to AI & reset combo
    this.state.quizStreak = 0;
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
      comboStreak: 0,
      comboFeverTriggered: false,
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
