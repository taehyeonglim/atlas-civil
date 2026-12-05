import { getCityTrait } from '../data/cityTraits';
import { CityVisibility, TurnYieldInfo } from '../game/gameState';
import { PermanentPokedex, SavedGameState } from '../game/saveManager';
import { getExplorerRank } from '../game/seaRoutes';
import {
  CityMeta,
  HexMapPayload,
  HexTile,
  TERRAIN_CATALOG,
  TERRAIN_ORDER,
  TerrainType,
  ViewMode,
} from '../types';

export type AppMode = 'game' | 'atlas';

export interface HudCallbacks {
  onAppModeChange: (mode: AppMode) => void;
  onNextTurn: () => void;
  onOpenTech: () => void;
  onOpenPokedex: () => void;
  onOpenStartMenu: () => void;
  onRequestConquerCity: (cityId: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleEmpireLens: (enabled: boolean) => void;
  onToggleBorders: (visible: boolean) => void;
  onToggleGrid: (visible: boolean) => void;
  onToggleFoliage: (visible: boolean) => void;
  onToggleLabels: (visible: boolean) => void;
  onResetCamera: () => void;
  onSelectCityFromSearch: (cityId: string) => void;
  resolveCity: (cityId: string | undefined) => CityMeta | null;
  resolveCityTerrainSummary: (cityId: string) => Record<TerrainType, number>;
  resolveCityVisibility: (cityId: string | undefined) => CityVisibility;
}

function getSeaName(tile: HexTile): string {
  if (tile.lng >= 129.1) return '동해';
  if (tile.lat <= 34.85) return '남해';
  return '서해';
}

export class CivHud {
  private root: HTMLElement;
  private tileCardEl: HTMLElement;
  private gameBarEl: HTMLElement;
  private atlasToolsEl: HTMLElement;
  private searchInput: HTMLInputElement;
  private searchDropdown: HTMLDivElement;
  private callbacks: HudCallbacks;

  private appMode: AppMode = 'game';
  private cities: CityMeta[] = [];
  private empireLens = false;
  private bordersVisible = true;
  private gridVisible = true;
  private foliageVisible = true;
  private labelsVisible = true;
  private viewMode: ViewMode = '3d';

  private hoveredTile: HexTile | null = null;
  private selectedTile: HexTile | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    this.root.innerHTML = `
      <header class="civ-topbar">
        <div class="civ-brand">
          <div class="civ-emblem" aria-hidden="true">⬡</div>
          <div>
            <h1 class="civ-title">ATLAS CIVIL</h1>
            <div class="mode-switch" role="group" aria-label="플레이 모드">
              <button id="btn-mode-game" class="mode-pill active" type="button">🎮 정복 게임</button>
              <button id="btn-mode-atlas" class="mode-pill" type="button">🗺️ 자유 지도</button>
            </div>
          </div>
        </div>

        <div id="game-resource-bar" class="game-bar"></div>

        <div class="civ-controls">
          <div id="atlas-only-tools" class="atlas-tools hidden">
            <div class="civ-search-wrap">
              <input
                id="city-search-input"
                class="civ-search-input"
                type="search"
                placeholder="도시 검색 (서울, 경주...)"
                autocomplete="off"
                aria-label="도시 검색"
              />
              <div id="city-search-dropdown" class="civ-search-dropdown"></div>
            </div>
            <button id="btn-borders" class="civ-btn active" type="button">경계</button>
            <button id="btn-labels" class="civ-btn active" type="button">도시명</button>
            <button id="btn-grid" class="civ-btn active" type="button">격자</button>
            <button id="btn-foliage" class="civ-btn active" type="button">숲</button>
          </div>

          <div class="civ-segmented" role="group" aria-label="카메라 시점">
            <button id="btn-view-3d" class="civ-btn active" type="button">3D</button>
            <button id="btn-view-top" class="civ-btn" type="button">전략</button>
          </div>
          <button id="btn-empire" class="civ-btn" type="button">영토색</button>
          <button id="btn-reset" class="civ-btn" type="button">초기화</button>
        </div>
      </header>

      <aside class="civ-legend" aria-label="지형 범례">
        <div class="civ-panel-heading">지형 범례</div>
        <div class="legend-grid">
          ${TERRAIN_ORDER.map((id) => {
            const info = TERRAIN_CATALOG[id];
            return `
              <div class="legend-item">
                <span class="legend-swatch" style="background:${info.color}"></span>
                <span class="legend-name">${info.nameKo}</span>
              </div>
            `;
          }).join('')}
        </div>
        <div class="controls-hint">좌드래그 이동 · 휠 확대 · 우드래그 회전 · 🧭 인접 도시 클릭 정복</div>
      </aside>

      <section id="tile-inspector" class="civ-inspector" aria-live="polite"></section>
    `;

    this.gameBarEl = this.root.querySelector('#game-resource-bar') as HTMLElement;
    this.atlasToolsEl = this.root.querySelector('#atlas-only-tools') as HTMLElement;
    this.tileCardEl = this.root.querySelector('#tile-inspector') as HTMLElement;
    this.searchInput = this.root.querySelector('#city-search-input') as HTMLInputElement;
    this.searchDropdown = this.root.querySelector('#city-search-dropdown') as HTMLDivElement;

    this.bindButtons();
    this.bindSearch();
    this.renderTileCard();
  }

  private bindButtons(): void {
    const btnModeGame = this.root.querySelector('#btn-mode-game') as HTMLButtonElement;
    const btnModeAtlas = this.root.querySelector('#btn-mode-atlas') as HTMLButtonElement;
    const btn3d = this.root.querySelector('#btn-view-3d') as HTMLButtonElement;
    const btnTop = this.root.querySelector('#btn-view-top') as HTMLButtonElement;
    const btnEmpire = this.root.querySelector('#btn-empire') as HTMLButtonElement;
    const btnBorders = this.root.querySelector('#btn-borders') as HTMLButtonElement;
    const btnGrid = this.root.querySelector('#btn-grid') as HTMLButtonElement;
    const btnFoliage = this.root.querySelector('#btn-foliage') as HTMLButtonElement;
    const btnLabels = this.root.querySelector('#btn-labels') as HTMLButtonElement;
    const btnReset = this.root.querySelector('#btn-reset') as HTMLButtonElement;

    btnModeGame.addEventListener('click', () => {
      this.setAppMode('game');
      this.callbacks.onAppModeChange('game');
    });

    btnModeAtlas.addEventListener('click', () => {
      this.setAppMode('atlas');
      this.callbacks.onAppModeChange('atlas');
    });

    btn3d.addEventListener('click', () => {
      this.viewMode = '3d';
      btn3d.classList.add('active');
      btnTop.classList.remove('active');
      this.callbacks.onViewModeChange('3d');
    });

    btnTop.addEventListener('click', () => {
      this.viewMode = 'topdown';
      btnTop.classList.add('active');
      btn3d.classList.remove('active');
      this.callbacks.onViewModeChange('topdown');
    });

    btnEmpire.addEventListener('click', () => {
      this.empireLens = !this.empireLens;
      btnEmpire.classList.toggle('active', this.empireLens);
      this.callbacks.onToggleEmpireLens(this.empireLens);
    });

    btnBorders.addEventListener('click', () => {
      this.bordersVisible = !this.bordersVisible;
      btnBorders.classList.toggle('active', this.bordersVisible);
      this.callbacks.onToggleBorders(this.bordersVisible);
    });

    btnGrid.addEventListener('click', () => {
      this.gridVisible = !this.gridVisible;
      btnGrid.classList.toggle('active', this.gridVisible);
      this.callbacks.onToggleGrid(this.gridVisible);
    });

    btnFoliage.addEventListener('click', () => {
      this.foliageVisible = !this.foliageVisible;
      btnFoliage.classList.toggle('active', this.foliageVisible);
      this.callbacks.onToggleFoliage(this.foliageVisible);
    });

    btnLabels.addEventListener('click', () => {
      this.labelsVisible = !this.labelsVisible;
      btnLabels.classList.toggle('active', this.labelsVisible);
      this.callbacks.onToggleLabels(this.labelsVisible);
    });

    btnReset.addEventListener('click', () => {
      if (this.viewMode !== '3d') {
        this.viewMode = '3d';
        btn3d.classList.add('active');
        btnTop.classList.remove('active');
      }
      this.callbacks.onResetCamera();
    });
  }

  public setAppMode(mode: AppMode): void {
    this.appMode = mode;
    const btnModeGame = this.root.querySelector('#btn-mode-game') as HTMLButtonElement;
    const btnModeAtlas = this.root.querySelector('#btn-mode-atlas') as HTMLButtonElement;
    btnModeGame.classList.toggle('active', mode === 'game');
    btnModeAtlas.classList.toggle('active', mode === 'atlas');
    this.gameBarEl.classList.toggle('hidden', mode !== 'game');
    this.atlasToolsEl.classList.toggle('hidden', mode !== 'atlas');
    this.renderTileCard();
  }

  public updateGameBar(
    state: SavedGameState | null,
    yields: TurnYieldInfo,
    pokedex: PermanentPokedex
  ): void {
    if (!state) {
      this.gameBarEl.innerHTML = `
        <button id="btn-open-start" class="game-btn game-btn--gold" type="button">🏰 게임 시작하기</button>
      `;
      this.gameBarEl.querySelector('#btn-open-start')?.addEventListener('click', () => {
        this.callbacks.onOpenStartMenu();
      });
      return;
    }

    const rank = getExplorerRank(state.stars);
    const totalCities = this.cities.length || 167;

    this.gameBarEl.innerHTML = `
      <div class="res-pills">
        <span class="res-pill res-turn" title="현재 턴">턴 <strong>${state.turn}</strong></span>
        <span class="res-pill res-ep" title="개척력 (매 턴 +${yields.epPerTurn})">🌟 <strong>${state.ep}</strong> <small>+${yields.epPerTurn}</small></span>
        <span class="res-pill res-gold" title="황금 (매 턴 +${yields.goldPerTurn})">🪙 <strong>${state.gold}</strong> <small>+${yields.goldPerTurn}</small></span>
        <span class="res-pill res-star" title="지리 별 & 탐험가 칭호">${rank.emoji} <strong>${state.stars}</strong> <small>${rank.title}</small></span>
        <span class="res-pill res-cities" title="정복한 시·군 수">🚩 <strong>${state.ownedCityIds.length}</strong>/${totalCities}</span>
      </div>
      <div class="game-actions">
        <button id="btn-next-turn" class="game-btn game-btn--gold" type="button">▶️ 다음 턴</button>
        <button id="btn-open-tech" class="civ-btn" type="button">🔬 기술</button>
        <button id="btn-open-dex" class="civ-btn" type="button">📖 도감 (${pokedex.discoveredCityIds.length})</button>
        <button id="btn-open-menu" class="civ-btn" type="button">💾 메뉴</button>
      </div>
    `;

    this.gameBarEl.querySelector('#btn-next-turn')?.addEventListener('click', () => {
      this.callbacks.onNextTurn();
    });
    this.gameBarEl.querySelector('#btn-open-tech')?.addEventListener('click', () => {
      this.callbacks.onOpenTech();
    });
    this.gameBarEl.querySelector('#btn-open-dex')?.addEventListener('click', () => {
      this.callbacks.onOpenPokedex();
    });
    this.gameBarEl.querySelector('#btn-open-menu')?.addEventListener('click', () => {
      this.callbacks.onOpenStartMenu();
    });
  }

  private bindSearch(): void {
    const closeDropdown = () => {
      this.searchDropdown.classList.remove('open');
      this.searchDropdown.innerHTML = '';
    };

    const updateResults = () => {
      const q = this.searchInput.value.trim();
      if (!q) {
        closeDropdown();
        return;
      }
      const matches = this.cities
        .filter(
          (c) =>
            c.shortName.includes(q) ||
            c.name.includes(q) ||
            c.province.includes(q)
        )
        .slice(0, 8);

      if (matches.length === 0) {
        closeDropdown();
        return;
      }

      this.searchDropdown.innerHTML = matches
        .map(
          (c) => `
          <button type="button" class="search-item" data-city-id="${c.id}">
            <span class="search-dot" style="background:${c.borderColor}"></span>
            <span class="search-name">${c.name}</span>
            <span class="search-prov">${c.province === c.name ? '광역' : c.province}</span>
          </button>
        `
        )
        .join('');
      this.searchDropdown.classList.add('open');

      this.searchDropdown.querySelectorAll('.search-item').forEach((el) => {
        el.addEventListener('click', () => {
          const cityId = (el as HTMLElement).dataset.cityId;
          if (cityId) {
            this.callbacks.onSelectCityFromSearch(cityId);
            this.searchInput.value = '';
            closeDropdown();
          }
        });
      });
    };

    this.searchInput.addEventListener('input', updateResults);
    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = this.searchDropdown.querySelector('.search-item') as HTMLElement | null;
        if (first?.dataset.cityId) {
          this.callbacks.onSelectCityFromSearch(first.dataset.cityId);
          this.searchInput.value = '';
          closeDropdown();
        }
      } else if (e.key === 'Escape') {
        closeDropdown();
      }
    });

    document.addEventListener('click', (e) => {
      if (!this.searchInput.parentElement?.contains(e.target as Node)) {
        closeDropdown();
      }
    });
  }

  public setData(_meta: HexMapPayload['meta'], cities: CityMeta[]): void {
    this.cities = cities;
  }

  public setHoveredTile(tile: HexTile | null): void {
    this.hoveredTile = tile;
    this.renderTileCard();
  }

  public setSelectedTile(tile: HexTile | null): void {
    this.selectedTile = tile;
    this.renderTileCard();
  }

  public refreshInspector(): void {
    this.renderTileCard();
  }

  private renderTileCard(): void {
    const tile = this.hoveredTile ?? this.selectedTile;
    if (!tile) {
      this.tileCardEl.innerHTML = `
        <div class="inspector-empty">
          <div class="civ-panel-heading">${this.appMode === 'game' ? '탐험 가이드' : '도시 · 타일 정보'}</div>
          <p>${
            this.appMode === 'game'
              ? '청록색으로 빛나는 🧭 인접 도시를 클릭하면 지리 퀴즈를 풀고 반값(50% 할인)으로 영토를 넓힐 수 있어요!'
              : '지도 위의 육각 타일에 마우스를 올리거나 도시 배너를 클릭하면 해당 시·군의 영토와 지리 정보를 확인할 수 있습니다.'
          }</p>
        </div>
      `;
      return;
    }

    const city = this.callbacks.resolveCity(tile.c);
    const vis = this.callbacks.resolveCityVisibility(tile.c);

    // Hide secret details of fogged tiles in Game Mode
    if (this.appMode === 'game' && city && vis === 'fogged') {
      this.tileCardEl.innerHTML = `
        <div class="inspector-empty">
          <div class="civ-panel-heading">🌫️ 미탐험 지역 (전장의 안개)</div>
          <p>아직 탐험대가 도착하지 않은 곳이에요. 주변의 빛나는 인접 도시를 먼저 정복하면 안개가 걷히며 새로운 도시가 나타나요!</p>
        </div>
      `;
      return;
    }

    const info = TERRAIN_CATALOG[tile.t];
    const isPinned = !this.hoveredTile && this.selectedTile === tile;
    const elevText =
      tile.t === 'OCEAN' || tile.t === 'COAST'
        ? `수심 ${Math.abs(tile.e)}m`
        : `해발 ${tile.e.toLocaleString()}m`;

    let cityStripHtml = '';
    let conquerActionHtml = '';

    if (city) {
      const trait = getCityTrait(city.id);
      const summary = this.callbacks.resolveCityTerrainSummary(city.id);
      const parts: string[] = [];
      if (summary.MOUNTAIN > 0) parts.push(`산악 ${summary.MOUNTAIN}`);
      if (summary.HILLS > 0) parts.push(`언덕 ${summary.HILLS}`);
      if (summary.PLAINS > 0) parts.push(`평원 ${summary.PLAINS}`);
      if (summary.GRASSLAND > 0) parts.push(`초원 ${summary.GRASSLAND}`);

      const titleLabel =
        city.province === city.name ? city.name : `${city.province} ${city.name}`;

      const showTraitSpoiler = this.appMode === 'atlas' || vis === 'owned';

      cityStripHtml = `
        <div class="city-strip" style="border-left-color:${city.borderColor}">
          <div class="city-strip-top">
            <span class="city-strip-name">
              <span>${showTraitSpoiler ? trait.emoji : vis === 'locked_sea' ? '⛵' : '🧭'}</span>
              ${titleLabel}
            </span>
            <span class="city-strip-count">영토 ${city.tileCount}타일</span>
          </div>
          ${
            showTraitSpoiler
              ? `<div class="city-trait-line">${trait.nickname} · ${trait.specialty}</div>`
              : `<div class="city-trait-line">${vis === 'locked_sea' ? '항해 기술 연구 후 바다 건너 개척 가능' : '인접 개척 가능! 클릭해서 지리 퀴즈 도전'}</div>`
          }
          <div class="city-strip-sub">${parts.join(' · ')}</div>
        </div>
      `;

      if (this.appMode === 'game' && (vis === 'frontier' || vis === 'locked_sea')) {
        conquerActionHtml = `
          <button id="btn-inspector-conquer" class="game-btn game-btn--primary inspector-cta" type="button">
            ${vis === 'locked_sea' ? '⛵ 바닷길 열기 안내' : `🧭 ${city.shortName} 지리 퀴즈로 개척하기!`}
          </button>
        `;
      }
    }

    const regionText = city
      ? tile.l
        ? `${city.name} · <strong>${tile.l}</strong>`
        : city.name
      : `${getSeaName(tile)} 해역`;

    this.tileCardEl.innerHTML = `
      ${cityStripHtml}
      <div class="inspector-header">
        <span class="inspector-swatch" style="background:${info.color}"></span>
        <div class="inspector-titles">
          <div class="inspector-name">
            ${info.nameKo}
            <span class="inspector-en">${info.nameEn}</span>
            ${tile.cc === 1 ? '<span class="center-badge">도심</span>' : ''}
            ${tile.f === 1 ? '<span class="feature-badge">숲</span>' : ''}
            ${isPinned ? '<span class="pin-badge">고정됨</span>' : ''}
          </div>
          <div class="inspector-region">${regionText}</div>
        </div>
      </div>

      <div class="inspector-metrics">
        <div>
          <span class="metric-label">고도/수심</span>
          <span class="metric-value">${elevText}</span>
        </div>
        <div>
          <span class="metric-label">헥사 좌표</span>
          <span class="metric-value">(${tile.q}, ${tile.r})</span>
        </div>
        <div>
          <span class="metric-label">위도 · 경도</span>
          <span class="metric-value">${tile.lat.toFixed(2)}°N, ${tile.lng.toFixed(2)}°E</span>
        </div>
      </div>

      ${conquerActionHtml || `<p class="inspector-desc">${info.description}</p>`}
    `;

    if (city && conquerActionHtml) {
      this.tileCardEl
        .querySelector('#btn-inspector-conquer')
        ?.addEventListener('click', () => {
          this.callbacks.onRequestConquerCity(city.id);
        });
    }
  }
}
