import { getCityTrait } from '../data/cityTraits';
import { HEX_EDGE_NEIGHBORS } from '../hex/hexGeometry';
import { CityMeta, HexMapPayload, HexTile } from '../types';
import {
  loadPokedex,
  loadSavedGame,
  PermanentPokedex,
  SavedGameState,
  saveGameToStorage,
  savePokedex,
} from './saveManager';
import {
  EMPIRE_COLOR_PRESETS,
  EmpireColorPreset,
  SEA_ROUTES,
  TECH_TREE,
  TechId,
} from './seaRoutes';

export type CityVisibility =
  | 'owned'
  | 'frontier'
  | 'locked_sea'
  | 'fogged'
  | 'ai_owned'
  | 'ai_frontier';

export interface ConquestCostInfo {
  baseEp: number;
  quizEp: number;
  isMountainous: boolean;
  hasMountainPenalty: boolean;
  lockedByTech: TechId | null;
}

export interface TurnYieldInfo {
  epPerTurn: number;
  goldPerTurn: number;
}

export interface ConquestOutcome {
  city: CityMeta;
  epSpent: number;
  bonusGold: number;
  bonusStars: number;
  newlyMasteredProvince: string | null;
  isNationalVictory: boolean;
}

export interface SmartMissionHint {
  emoji: string;
  text: string;
  actionLabel?: string;
  actionType?: 'fly_city' | 'next_turn' | 'open_tech';
  targetCityId?: string;
}

export class GameEngine {
  public readonly cities: CityMeta[];
  public readonly cityMap: Map<string, CityMeta>;
  public readonly provincesMap: Map<string, string[]>;
  public readonly landAdjacency: Map<string, Set<string>>;
  public readonly mountainousCities: Set<string>;

  private state: SavedGameState | null = null;
  private pokedex: PermanentPokedex;

  constructor(payload: HexMapPayload) {
    this.cities = payload.cities;
    this.cityMap = new Map(payload.cities.map((c) => [c.id, c]));
    this.provincesMap = new Map();
    this.landAdjacency = new Map(payload.cities.map((c) => [c.id, new Set()]));
    this.mountainousCities = new Set();

    for (const c of payload.cities) {
      if (!this.provincesMap.has(c.province)) {
        this.provincesMap.set(c.province, []);
      }
      this.provincesMap.get(c.province)!.push(c.id);
    }

    const tileMap = new Map<string, HexTile>();
    const cityMountainCounts = new Map<string, number>();
    for (const t of payload.tiles) {
      tileMap.set(`${t.q},${t.r}`, t);
      if (t.c && t.t === 'MOUNTAIN') {
        cityMountainCounts.set(t.c, (cityMountainCounts.get(t.c) || 0) + 1);
      }
    }

    for (const c of payload.cities) {
      const mCount = cityMountainCounts.get(c.id) || 0;
      if (mCount / Math.max(1, c.tileCount) >= 0.4 && c.tileCount >= 3) {
        this.mountainousCities.add(c.id);
      }
    }

    for (const t of payload.tiles) {
      if (!t.c) continue;
      for (const [dq, dr] of HEX_EDGE_NEIGHBORS) {
        const nb = tileMap.get(`${t.q + dq},${t.r + dr}`);
        if (nb && nb.c && nb.c !== t.c) {
          this.landAdjacency.get(t.c)?.add(nb.c);
        }
      }
    }

    this.state = loadSavedGame();
    this.pokedex = loadPokedex();
  }

  public getState(): SavedGameState | null {
    return this.state;
  }

  public getPokedex(): PermanentPokedex {
    return this.pokedex;
  }

  public getEmpireColor(): EmpireColorPreset {
    const id = this.state?.empireColorId || 'gold';
    return EMPIRE_COLOR_PRESETS.find((p) => p.id === id) || EMPIRE_COLOR_PRESETS[0];
  }

  public startNewGame(playerName: string, empireColorId: string, capitalId: string): SavedGameState {
    const unlockedTechs: TechId[] = [];
    // Maritime starter perk so starting on Jeju or Ulleung never soft-locks
    if (capitalId === '제주특별자치도_제주시' || capitalId === '제주특별자치도_서귀포시') {
      unlockedTechs.push('sailing');
    } else if (capitalId === '경상북도_울릉군') {
      unlockedTechs.push('sailing', 'deepSea');
    }

    const masteredProvinces: string[] = [];
    const cap = this.cityMap.get(capitalId);
    if (cap) {
      const provCities = this.provincesMap.get(cap.province) || [];
      if (provCities.length === 1) {
        masteredProvinces.push(cap.province);
      }
    }

    this.state = {
      version: 1,
      playerName: playerName.trim() || '지리 탐험가',
      empireColorId,
      capitalId,
      turn: 1,
      ep: 32,
      gold: 25,
      stars: 0,
      ownedCityIds: [capitalId],
      unlockedTechs,
      masteredProvinces,
      quizCorrectCount: 0,
      quizTotalCount: 0,
      updatedAt: new Date().toISOString(),
    };

    this.recordDiscovery(capitalId, false, masteredProvinces[0] ?? null);
    this.persist();
    return this.state;
  }

  public restoreImportedBundle(game: SavedGameState | null, pokedex: PermanentPokedex): void {
    this.pokedex = pokedex;
    savePokedex(this.pokedex);
    if (game) {
      this.state = game;
      this.persist();
    }
  }

  public hasTech(techId: TechId): boolean {
    return this.state?.unlockedTechs.includes(techId) ?? false;
  }

  public getAvailableTechCount(): number {
    if (!this.state) return 0;
    let count = 0;
    for (const tech of TECH_TREE) {
      if (this.hasTech(tech.id)) continue;
      if (tech.requires && !this.hasTech(tech.requires)) continue;
      if (this.state.gold >= tech.costGold) count++;
    }
    return count;
  }

  public needsNextTurnForEp(): boolean {
    if (!this.state) return false;
    const visMap = this.getCityVisibilityMap();
    let minQuizCost = Infinity;
    for (const [id, vis] of visMap.entries()) {
      if (vis !== 'frontier') continue;
      const cost = this.getConquestCost(id);
      if (cost.quizEp < minQuizCost) minQuizCost = cost.quizEp;
    }
    return minQuizCost !== Infinity && this.state.ep < minQuizCost;
  }

  public getSmartMissionHint(): SmartMissionHint | null {
    if (!this.state) return null;
    if (this.state.ownedCityIds.length >= this.cities.length) {
      return {
        emoji: '👑',
        text: '대한민국 167개 시·군을 모두 정복했어요! 이제 지리 도감에서 모든 도시 이야기를 감상해 보세요!',
      };
    }

    const visMap = this.getCityVisibilityMap();
    const frontierIds: string[] = [];
    for (const [id, vis] of visMap.entries()) {
      if (vis === 'frontier') frontierIds.push(id);
    }

    // 1. First conquest tutorial mission
    if (this.state.ownedCityIds.length === 1 && frontierIds.length > 0) {
      const sample = this.cityMap.get(frontierIds[0]);
      return {
        emoji: '🎯',
        text: `첫 미션: 반짝이는 이웃 도시(${sample?.shortName ?? '이웃 도시'})를 눌러 지리 퀴즈를 풀어 보세요!`,
        actionLabel: '이웃 도시로 가기 👉',
        actionType: 'fly_city',
        targetCityId: frontierIds[0],
      };
    }

    // 2. Low EP -> gently guide to Next Turn
    if (this.needsNextTurnForEp()) {
      return {
        emoji: '⚡',
        text: '개척력이 부족해요! 반짝이는 [다음 턴] 버튼을 눌러 새 에너지를 모아 볼까요?',
        actionLabel: '다음 턴 수확 ▶️',
        actionType: 'next_turn',
      };
    }

    // 3. Affordable tech available
    if (this.getAvailableTechCount() > 0) {
      const firstTech = TECH_TREE.find(
        (t) =>
          !this.hasTech(t.id) &&
          (!t.requires || this.hasTech(t.requires)) &&
          this.state!.gold >= t.costGold
      );
      if (firstTech) {
        return {
          emoji: firstTech.emoji,
          text: `황금이 모였어요! [기술 연구]에서 '${firstTech.name}'을 배울 수 있어요!`,
          actionLabel: '기술 배우기 🔬',
          actionType: 'open_tech',
        };
      }
    }

    // 4. Close to mastering a province (1~3 cities left & at least 1 is frontier)
    const ownedSet = new Set(this.state.ownedCityIds);
    for (const [prov, ids] of this.provincesMap.entries()) {
      if (this.state.masteredProvinces.includes(prov)) continue;
      const remaining = ids.filter((id) => !ownedSet.has(id));
      if (remaining.length > 0 && remaining.length <= 3) {
        const reachable = remaining.find((id) => visMap.get(id) === 'frontier');
        if (reachable) {
          const shortProv = prov.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
          return {
            emoji: '🏅',
            text: `${shortProv} 마스터까지 딱 ${remaining.length}곳 남았어요! 모두 모으면 큰 보너스를 받아요!`,
            actionLabel: '남은 도시 보기 👉',
            actionType: 'fly_city',
            targetCityId: reachable,
          };
        }
      }
    }

    // 5. General frontier exploration
    if (frontierIds.length > 0) {
      const pick = this.cityMap.get(frontierIds[0]);
      return {
        emoji: '🧭',
        text: `지금 도전할 수 있는 이웃 도시가 ${frontierIds.length}곳 있어요! '${pick?.shortName ?? ''}'부터 탐험해 볼까요?`,
        actionLabel: `${pick?.shortName ?? '도시'}로 이동 👉`,
        actionType: 'fly_city',
        targetCityId: frontierIds[0],
      };
    }

    return {
      emoji: '⛵',
      text: '바다 건너 섬 도시로 가려면 [기술 연구]에서 항해 기술을 배워 보세요!',
      actionLabel: '기술 연구 열기 🔬',
      actionType: 'open_tech',
    };
  }

  public getCityVisibilityMap(): Map<string, CityVisibility> {
    const map = new Map<string, CityVisibility>();
    if (!this.state) {
      for (const c of this.cities) map.set(c.id, 'owned');
      return map;
    }

    const owned = new Set(this.state.ownedCityIds);
    const frontier = new Set<string>();
    const lockedSea = new Set<string>();

    for (const id of owned) {
      // Land neighbors
      for (const nb of this.landAdjacency.get(id) || []) {
        if (!owned.has(nb)) frontier.add(nb);
      }
      // Sea routes
      for (const route of SEA_ROUTES) {
        const other =
          route.from === id ? route.to : route.to === id ? route.from : null;
        if (!other || owned.has(other)) continue;
        if (this.hasTech(route.requiredTech)) {
          frontier.add(other);
        } else {
          lockedSea.add(other);
        }
      }
    }

    for (const c of this.cities) {
      if (owned.has(c.id)) map.set(c.id, 'owned');
      else if (frontier.has(c.id)) map.set(c.id, 'frontier');
      else if (lockedSea.has(c.id)) map.set(c.id, 'locked_sea');
      else map.set(c.id, 'fogged');
    }
    return map;
  }

  public getLockedSeaTech(cityId: string): TechId | null {
    if (!this.state) return null;
    const owned = new Set(this.state.ownedCityIds);
    // If already reachable by land, no sea tech needed
    for (const id of owned) {
      if (this.landAdjacency.get(id)?.has(cityId)) return null;
    }
    let needed: TechId | null = null;
    for (const route of SEA_ROUTES) {
      const other =
        route.from === cityId ? route.to : route.to === cityId ? route.from : null;
      if (other && owned.has(other)) {
        if (this.hasTech(route.requiredTech)) return null;
        needed = route.requiredTech;
      }
    }
    return needed;
  }

  public getConquestCost(cityId: string): ConquestCostInfo {
    const city = this.cityMap.get(cityId);
    const tierBase = city?.tier === 1 ? 36 : city?.tier === 2 ? 26 : 18;
    const isMountainous = this.mountainousCities.has(cityId);
    const hasMountainPenalty = isMountainous && !this.hasTech('mountain');

    let baseEp = tierBase;
    if (hasMountainPenalty) baseEp = Math.round(baseEp * 1.45);
    if (city?.tier === 1 && this.hasTech('ktx')) baseEp = Math.round(baseEp * 0.8);

    const quizEp = Math.max(6, Math.round(baseEp * 0.5));
    const lockedByTech = this.getLockedSeaTech(cityId);

    return {
      baseEp,
      quizEp,
      isMountainous,
      hasMountainPenalty,
      lockedByTech,
    };
  }

  public getTurnYields(): TurnYieldInfo {
    if (!this.state) return { epPerTurn: 0, goldPerTurn: 0 };

    let ep = 10; // capital base
    let gold = 6;

    for (const id of this.state.ownedCityIds) {
      const city = this.cityMap.get(id);
      const trait = getCityTrait(id);
      ep += city?.tier === 1 ? 4 : city?.tier === 2 ? 3 : 2;
      gold += city?.tier === 1 ? 4 : city?.tier === 2 ? 2 : 1;

      if (trait.bonusKind === 'ep') ep += trait.bonusAmount;
      else gold += trait.bonusAmount;
    }

    if (this.hasTech('mountain')) ep += 4;
    if (this.hasTech('deepSea')) gold += 5;

    // Mastered province passive bonus
    ep += this.state.masteredProvinces.length * 3;
    gold += this.state.masteredProvinces.length * 3;

    if (this.hasTech('ktx')) {
      ep = Math.round(ep * 1.25);
      gold = Math.round(gold * 1.25);
    }

    return { epPerTurn: ep, goldPerTurn: gold };
  }

  public nextTurn(): TurnYieldInfo {
    if (!this.state) return { epPerTurn: 0, goldPerTurn: 0 };
    const yields = this.getTurnYields();
    this.state.turn += 1;
    this.state.ep += yields.epPerTurn;
    this.state.gold += yields.goldPerTurn;
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return yields;
  }

  public convertGoldToEp(goldCost = 15, epGain = 15): boolean {
    if (!this.state || this.state.gold < goldCost) return false;
    this.state.gold -= goldCost;
    this.state.ep += epGain;
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  public unlockTech(techId: TechId): boolean {
    if (!this.state) return false;
    const def = TECH_TREE.find((t) => t.id === techId);
    if (!def) return false;
    if (this.hasTech(techId)) return false;
    if (def.requires && !this.hasTech(def.requires)) return false;
    if (this.state.gold < def.costGold) return false;

    this.state.gold -= def.costGold;
    this.state.unlockedTechs.push(techId);
    this.state.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  public conquerCity(
    cityId: string,
    mode: 'quiz_no_hint' | 'quiz_with_hint' | 'normal'
  ): ConquestOutcome | null {
    if (!this.state) return null;
    if (this.state.ownedCityIds.includes(cityId)) return null;

    const city = this.cityMap.get(cityId);
    if (!city) return null;

    const cost = this.getConquestCost(cityId);
    if (cost.lockedByTech) return null;

    const epSpent = mode === 'normal' ? cost.baseEp : cost.quizEp;
    if (this.state.ep < epSpent) return null;

    this.state.ep -= epSpent;
    this.state.ownedCityIds.push(cityId);

    let bonusGold = 0;
    let bonusStars = 0;
    this.state.quizTotalCount += 1;

    if (mode === 'quiz_no_hint') {
      this.state.quizCorrectCount += 1;
      bonusGold = 15;
      bonusStars = 3;
    } else if (mode === 'quiz_with_hint') {
      this.state.quizCorrectCount += 1;
      bonusGold = 8;
      bonusStars = 2;
    } else {
      bonusStars = 1;
    }

    this.state.gold += bonusGold;
    this.state.stars += bonusStars;

    // Check Province Mastery
    let newlyMasteredProvince: string | null = null;
    const provCities = this.provincesMap.get(city.province) || [];
    const ownedSet = new Set(this.state.ownedCityIds);
    if (
      !this.state.masteredProvinces.includes(city.province) &&
      provCities.length > 0 &&
      provCities.every((id) => ownedSet.has(id))
    ) {
      this.state.masteredProvinces.push(city.province);
      this.state.ep += 35;
      this.state.gold += 35;
      this.state.stars += 5;
      newlyMasteredProvince = city.province;
    }

    const isNationalVictory = this.state.ownedCityIds.length >= this.cities.length;
    this.state.updatedAt = new Date().toISOString();

    this.recordDiscovery(cityId, mode !== 'normal', newlyMasteredProvince);
    this.persist();

    return {
      city,
      epSpent,
      bonusGold,
      bonusStars,
      newlyMasteredProvince,
      isNationalVictory,
    };
  }

  public recordSharedDiscovery(cityId: string, solvedQuiz: boolean): void {
    this.recordDiscovery(cityId, solvedQuiz, null);
  }

  private recordDiscovery(
    cityId: string,
    solvedQuiz: boolean,
    masteredProvince: string | null
  ): void {
    if (!this.pokedex.discoveredCityIds.includes(cityId)) {
      this.pokedex.discoveredCityIds.push(cityId);
    }
    if (solvedQuiz && !this.pokedex.solvedQuizCityIds.includes(cityId)) {
      this.pokedex.solvedQuizCityIds.push(cityId);
    }
    if (masteredProvince && !this.pokedex.masteredProvinces.includes(masteredProvince)) {
      this.pokedex.masteredProvinces.push(masteredProvince);
    }
    savePokedex(this.pokedex);
  }

  private persist(): void {
    if (this.state) saveGameToStorage(this.state);
  }
}
