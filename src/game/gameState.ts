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

export type CityVisibility = 'owned' | 'frontier' | 'locked_sea' | 'fogged';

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
