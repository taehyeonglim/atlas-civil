import { soundEngine } from '../audio/soundEngine';
import { FALLBACK_MEDIA_URL, getCityMedia, getPrimaryCityPhoto } from '../data/cityMedia';
import { getCityTrait } from '../data/cityTraits';
import { CityVisibility, SmartMissionHint, TurnYieldInfo } from '../game/gameState';
import { PermanentPokedex, SavedGameState, SavedVsState } from '../game/saveManager';
import { EmpireColorPreset, getExplorerRank } from '../game/seaRoutes';
import { AiGeneralProfile } from '../game/vsEngine';
import {
  CityMeta,
  HexMapPayload,
  HexTile,
  TERRAIN_CATALOG,
  TERRAIN_ORDER,
  TerrainType,
  ViewMode,
} from '../types';

export type AppMode = 'game' | 'vs' | 'atlas';

export interface HudCallbacks {
  onAppModeChange: (mode: AppMode) => void;
  onNextTurn: () => void;
  onOpenTech: () => void;
  onOpenPokedex: () => void;
  onOpenStartMenu: () => void;
  onOpenVsMenu: () => void;
  onOpenVsTactics: () => void;
  onGoAiCapital: () => void;
  onOpenHelp: () => void;
  onRequestConquerCity: (cityId: string) => void;
  onOpenCityShowcase: (cityId: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onGoCapital: () => void;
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
  isTreasureCity?: (cityId: string | undefined) => boolean;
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
  private missionBarEl: HTMLElement;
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
          <div class="civ-emblem" aria-hidden="true">🏰</div>
          <div>
            <div class="brand-title-row">
              <h1 class="civ-title">우리 땅 문명 탐험대</h1>
              <button id="btn-open-help" class="help-chip" type="button">❓ 놀이 방법</button>
              <div class="sound-menu-wrap">
                <button id="btn-sound-menu" class="help-chip sound-chip" type="button" aria-expanded="false">🔊 소리</button>
                <div id="sound-popover" class="sound-popover hidden" role="dialog" aria-label="소리 설정"></div>
              </div>
            </div>
            <div class="mode-switch" role="group" aria-label="플레이 모드">
              <button id="btn-mode-game" class="mode-pill active" type="button">🎮 정복 게임</button>
              <button id="btn-mode-vs" class="mode-pill mode-pill--vs" type="button">⚔️ AI와 대결</button>
              <button id="btn-mode-atlas" class="mode-pill" type="button">🗺️ 전체 지도 보기</button>
            </div>
          </div>
        </div>

        <div id="game-resource-bar" class="game-bar"></div>

        <div id="atlas-only-tools" class="atlas-tools hidden">
          <div class="civ-search-wrap">
            <input
              id="city-search-input"
              class="civ-search-input"
              type="search"
              placeholder="도시 이름 검색 (서울, 경주, 제주...)"
              autocomplete="off"
              aria-label="도시 검색"
            />
            <div id="city-search-dropdown" class="civ-search-dropdown"></div>
          </div>
          <button id="btn-borders" class="civ-btn active" type="button">도시 경계</button>
          <button id="btn-labels" class="civ-btn active" type="button">도시명</button>
          <button id="btn-grid" class="civ-btn active" type="button">격자</button>
          <button id="btn-foliage" class="civ-btn active" type="button">숲</button>
        </div>
      </header>

      <div id="mission-guide-bar" class="mission-bar hidden" aria-live="polite"></div>

      <div class="map-remote" aria-label="지도 조작 리모컨">
        <button id="btn-zoom-in" class="remote-btn" type="button" title="지도 크게 보기">➕<span>확대</span></button>
        <button id="btn-zoom-out" class="remote-btn" type="button" title="지도 넓게 보기">➖<span>축소</span></button>
        <button id="btn-go-home" class="remote-btn" type="button" title="내 수도로 이동">🏠<span>내 수도</span></button>
        <button id="btn-toggle-view" class="remote-btn" type="button" title="입체 뷰 / 위에서 보기 전환">📐<span>위에서</span></button>
        <button id="btn-empire" class="remote-btn" type="button" title="내 땅 색칠 강조">🎨<span>색칠</span></button>
        <button id="btn-reset" class="remote-btn" type="button" title="처음 화면으로">🔄<span>전체</span></button>
      </div>

      <aside class="civ-legend" aria-label="지형 범례">
        <div class="civ-panel-heading">🗺️ 땅과 바다 모양</div>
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
      </aside>

      <section id="tile-inspector" class="civ-inspector" aria-live="polite"></section>
    `;

    this.gameBarEl = this.root.querySelector('#game-resource-bar') as HTMLElement;
    this.missionBarEl = this.root.querySelector('#mission-guide-bar') as HTMLElement;
    this.atlasToolsEl = this.root.querySelector('#atlas-only-tools') as HTMLElement;
    this.tileCardEl = this.root.querySelector('#tile-inspector') as HTMLElement;
    this.searchInput = this.root.querySelector('#city-search-input') as HTMLInputElement;
    this.searchDropdown = this.root.querySelector('#city-search-dropdown') as HTMLDivElement;

    this.bindButtons();
    this.bindSoundControl();
    this.bindSearch();
    this.bindTopbarOffsetObserver();
    this.renderTileCard();
  }

  private bindButtons(): void {
    const btnModeGame = this.root.querySelector('#btn-mode-game') as HTMLButtonElement;
    const btnModeVs = this.root.querySelector('#btn-mode-vs') as HTMLButtonElement;
    const btnModeAtlas = this.root.querySelector('#btn-mode-atlas') as HTMLButtonElement;
    const btnHelp = this.root.querySelector('#btn-open-help') as HTMLButtonElement;
    const btnZoomIn = this.root.querySelector('#btn-zoom-in') as HTMLButtonElement;
    const btnZoomOut = this.root.querySelector('#btn-zoom-out') as HTMLButtonElement;
    const btnHome = this.root.querySelector('#btn-go-home') as HTMLButtonElement;
    const btnToggleView = this.root.querySelector('#btn-toggle-view') as HTMLButtonElement;
    const btnEmpire = this.root.querySelector('#btn-empire') as HTMLButtonElement;
    const btnBorders = this.root.querySelector('#btn-borders') as HTMLButtonElement;
    const btnGrid = this.root.querySelector('#btn-grid') as HTMLButtonElement;
    const btnFoliage = this.root.querySelector('#btn-foliage') as HTMLButtonElement;
    const btnLabels = this.root.querySelector('#btn-labels') as HTMLButtonElement;
    const btnReset = this.root.querySelector('#btn-reset') as HTMLButtonElement;

    btnHelp.addEventListener('click', () => this.callbacks.onOpenHelp());

    btnModeGame.addEventListener('click', () => {
      this.setAppMode('game');
      this.callbacks.onAppModeChange('game');
    });

    btnModeVs.addEventListener('click', () => {
      this.setAppMode('vs');
      this.callbacks.onAppModeChange('vs');
    });

    btnModeAtlas.addEventListener('click', () => {
      this.setAppMode('atlas');
      this.callbacks.onAppModeChange('atlas');
    });

    btnZoomIn.addEventListener('click', () => this.callbacks.onZoomIn());
    btnZoomOut.addEventListener('click', () => this.callbacks.onZoomOut());
    btnHome.addEventListener('click', () => this.callbacks.onGoCapital());

    btnToggleView.addEventListener('click', () => {
      this.viewMode = this.viewMode === '3d' ? 'topdown' : '3d';
      btnToggleView.classList.toggle('active', this.viewMode === 'topdown');
      btnToggleView.innerHTML =
        this.viewMode === 'topdown'
          ? '📐<span>입체로</span>'
          : '📐<span>위에서</span>';
      this.callbacks.onViewModeChange(this.viewMode);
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
      this.viewMode = '3d';
      btnToggleView.classList.remove('active');
      btnToggleView.innerHTML = '📐<span>위에서</span>';
      this.callbacks.onResetCamera();
    });
  }

  public setAppMode(mode: AppMode): void {
    this.appMode = mode;
    const btnModeGame = this.root.querySelector('#btn-mode-game') as HTMLButtonElement;
    const btnModeVs = this.root.querySelector('#btn-mode-vs') as HTMLButtonElement;
    const btnModeAtlas = this.root.querySelector('#btn-mode-atlas') as HTMLButtonElement;
    btnModeGame.classList.toggle('active', mode === 'game');
    btnModeVs.classList.toggle('active', mode === 'vs');
    btnModeAtlas.classList.toggle('active', mode === 'atlas');
    this.gameBarEl.classList.toggle('hidden', mode === 'atlas');
    this.atlasToolsEl.classList.toggle('hidden', mode !== 'atlas');
    if (mode === 'atlas') {
      this.missionBarEl.classList.add('hidden');
    }
    this.renderTileCard();
  }

  public updateGameBar(
    state: SavedGameState | null,
    yields: TurnYieldInfo,
    pokedex: PermanentPokedex,
    opts: {
      availableTechCount: number;
      needsNextTurn: boolean;
      missionHint: SmartMissionHint | null;
    }
  ): void {
    if (!state) {
      this.gameBarEl.innerHTML = `
        <button id="btn-open-start" class="game-btn game-btn--gold" type="button">🏰 새 탐험 시작하기</button>
      `;
      this.gameBarEl.querySelector('#btn-open-start')?.addEventListener('click', () => {
        this.callbacks.onOpenStartMenu();
      });
      this.missionBarEl.classList.add('hidden');
      return;
    }

    const rank = getExplorerRank(state.stars);
    const totalCities = this.cities.length || 167;

    this.gameBarEl.innerHTML = `
      <div class="res-pills">
        <span class="res-pill res-turn">🗓️ <strong>${state.turn}턴</strong></span>
        <span class="res-pill res-ep">⚡ 개척력 <strong>${state.ep}</strong> <small>+${yields.epPerTurn}</small></span>
        <span class="res-pill res-gold">💰 황금 <strong>${state.gold}</strong> <small>+${yields.goldPerTurn}</small></span>
        <span class="res-pill res-star">${rank.emoji} 별 <strong>${state.stars}</strong> <small>${rank.title}</small></span>
        <span class="res-pill res-cities">🚩 내 땅 <strong>${state.ownedCityIds.length}</strong>/${totalCities}</span>
      </div>
      <div class="game-actions">
        <button id="btn-next-turn" class="game-btn game-btn--gold ${opts.needsNextTurn ? 'pulse-attention' : ''}" type="button">
          ▶️ 다음 턴
        </button>
        <button id="btn-open-tech" class="civ-btn btn-with-badge" type="button">
          🔬 기술 연구
          ${opts.availableTechCount > 0 ? `<span class="notif-badge">${opts.availableTechCount}</span>` : ''}
        </button>
        <button id="btn-open-dex" class="civ-btn" type="button">📖 지리 도감 (${pokedex.discoveredCityIds.length})</button>
        <button id="btn-open-menu" class="civ-btn" type="button">⚙️ 메뉴</button>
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

    // Update real-time Mission Guide Bar
    if (this.appMode === 'game' && opts.missionHint) {
      const m = opts.missionHint;
      this.missionBarEl.classList.remove('hidden', 'mission-bar--vs');
      this.missionBarEl.innerHTML = `
        <span class="mission-text"><strong>${m.emoji}</strong> ${m.text}</span>
        ${
          m.actionLabel
            ? `<button id="btn-mission-action" class="mission-action-btn" type="button">${m.actionLabel}</button>`
            : ''
        }
      `;
      this.missionBarEl.querySelector('#btn-mission-action')?.addEventListener('click', () => {
        if (m.actionType === 'fly_city' && m.targetCityId) {
          this.callbacks.onSelectCityFromSearch(m.targetCityId);
        } else if (m.actionType === 'next_turn') {
          this.callbacks.onNextTurn();
        } else if (m.actionType === 'open_tech') {
          this.callbacks.onOpenTech();
        }
      });
    } else {
      this.missionBarEl.classList.add('hidden');
    }
  }

  public updateVsBar(
    state: SavedVsState | null,
    yields: TurnYieldInfo,
    pokedex: PermanentPokedex,
    opts: {
      general: AiGeneralProfile;
      playerColor: EmpireColorPreset;
      aiColor: EmpireColorPreset;
      availableTechCount: number;
      availableTacticsCount: number;
      needsNextTurn: boolean;
      missionHint: SmartMissionHint | null;
    }
  ): void {
    if (!state) {
      this.gameBarEl.innerHTML = `
        <button id="btn-open-vs-start" class="game-btn game-btn--vs" type="button">⚔️ 새 AI 대결 시작하기</button>
      `;
      this.gameBarEl.querySelector('#btn-open-vs-start')?.addEventListener('click', () => {
        this.callbacks.onOpenVsMenu();
      });
      this.missionBarEl.classList.add('hidden');
      return;
    }

    const pCount = state.playerCityIds.length;
    const aiCount = state.aiCityIds.length;
    const target = state.targetCities;
    const pPct = Math.min(100, Math.round((pCount / target) * 100));
    const aiPct = Math.min(100, Math.round((aiCount / target) * 100));
    const streak = state.quizStreak ?? 0;
    const isFrozen = (state.aiFrozenTurns ?? 0) > 0;
    const teleCity = state.telegraphedTargetId
      ? this.callbacks.resolveCity(state.telegraphedTargetId)
      : null;

    this.gameBarEl.innerHTML = `
      <div class="res-pills">
        <span class="res-pill res-turn">🗓️ <strong>${state.turn}턴</strong></span>
        <span class="res-pill res-ep">⚡ 개척력 <strong>${state.ep}</strong> <small>+${yields.epPerTurn}</small></span>
        <span class="res-pill res-gold">💰 황금 <strong>${state.gold}</strong> <small>+${yields.goldPerTurn}</small></span>
        <span class="res-pill res-vs-score">⚔️ <strong>${pCount}</strong> vs <strong>${aiCount}</strong> <small>목표 ${target}</small></span>
        ${streak >= 1 ? `<span class="res-pill res-combo">🔥 <strong>${streak}연속</strong> <small>${3 - (streak % 3)}회 남음</small></span>` : ''}
      </div>
      <div class="game-actions">
        <button id="btn-next-turn" class="game-btn game-btn--gold ${opts.needsNextTurn ? 'pulse-attention' : ''}" type="button" ${state.winner ? 'disabled' : ''}>
          ▶️ 다음 턴
        </button>
        <button id="btn-open-vs-tactics" class="civ-btn civ-btn--tactics btn-with-badge" type="button" ${state.winner ? 'disabled' : ''}>
          ⚡ 전술 카드
          ${opts.availableTacticsCount > 0 ? `<span class="notif-badge">${opts.availableTacticsCount}</span>` : ''}
        </button>
        <button id="btn-open-tech" class="civ-btn btn-with-badge" type="button">
          🔬 기술
          ${opts.availableTechCount > 0 ? `<span class="notif-badge">${opts.availableTechCount}</span>` : ''}
        </button>
        <button id="btn-open-dex" class="civ-btn" type="button">📖 도감 (${pokedex.discoveredCityIds.length})</button>
        <button id="btn-open-vs-menu" class="civ-btn" type="button">⚙️ 설정</button>
      </div>
    `;

    this.gameBarEl.querySelector('#btn-next-turn')?.addEventListener('click', () => {
      this.callbacks.onNextTurn();
    });
    this.gameBarEl.querySelector('#btn-open-vs-tactics')?.addEventListener('click', () => {
      this.callbacks.onOpenVsTactics();
    });
    this.gameBarEl.querySelector('#btn-open-tech')?.addEventListener('click', () => {
      this.callbacks.onOpenTech();
    });
    this.gameBarEl.querySelector('#btn-open-dex')?.addEventListener('click', () => {
      this.callbacks.onOpenPokedex();
    });
    this.gameBarEl.querySelector('#btn-open-vs-menu')?.addEventListener('click', () => {
      this.callbacks.onOpenVsMenu();
    });

    if (this.appMode === 'vs') {
      const m = opts.missionHint;
      this.missionBarEl.classList.remove('hidden');
      this.missionBarEl.classList.add('mission-bar--vs');
      this.missionBarEl.innerHTML = `
        <div class="vs-tug-row">
          <div class="vs-side vs-side--player">
            <span class="vs-side-label">🚩 내 땅 <strong>${pCount}</strong>/${target}</span>
            <div class="vs-progress-track">
              <div class="vs-progress-fill" style="width:${pPct}%;background:${opts.playerColor.fill}"></div>
            </div>
          </div>
          <span class="vs-bolt" aria-hidden="true">${isFrozen ? '❄️' : '⚡'}</span>
          <div class="vs-side vs-side--ai">
            <div class="vs-progress-track vs-progress-track--rtl">
              <div class="vs-progress-fill" style="width:${aiPct}%;background:${opts.aiColor.fill}"></div>
            </div>
            <span class="vs-side-label">${opts.general.emoji} ${opts.general.name} <strong>${aiCount}</strong>/${target}</span>
          </div>
          <button id="btn-go-ai-cap" class="vs-cap-btn" type="button" title="AI 장군 수도 위치 보기">🏴 적 수도</button>
        </div>
        ${
          state.lastAiLine
            ? `<div class="vs-speech-row">
                 <span class="vs-speech-bubble">${opts.general.emoji} "${state.lastAiLine}"</span>
                 ${
                   teleCity
                     ? `<button id="btn-telegraph-defend" class="vs-warn-btn" type="button">⚠️ ${teleCity.shortName} 성벽 쌓기 🛡️</button>`
                     : ''
                 }
               </div>`
            : ''
        }
        ${
          m
            ? `<div class="vs-hint-row">
                 <span class="mission-text"><strong>${m.emoji}</strong> ${m.text}</span>
                 ${
                   m.actionLabel
                     ? `<button id="btn-mission-action" class="mission-action-btn" type="button">${m.actionLabel}</button>`
                     : ''
                 }
               </div>`
            : ''
        }
      `;

      this.missionBarEl.querySelector('#btn-go-ai-cap')?.addEventListener('click', () => {
        this.callbacks.onGoAiCapital();
      });
      this.missionBarEl.querySelector('#btn-telegraph-defend')?.addEventListener('click', () => {
        this.callbacks.onOpenVsTactics();
      });
      this.missionBarEl.querySelector('#btn-mission-action')?.addEventListener('click', () => {
        if (!m) return;
        if (m.actionType === 'fly_city' && m.targetCityId) {
          this.callbacks.onSelectCityFromSearch(m.targetCityId);
        } else if (m.actionType === 'next_turn') {
          this.callbacks.onNextTurn();
        } else if (m.actionType === 'open_tech') {
          this.callbacks.onOpenTech();
        }
      });
    }
  }

  private bindTopbarOffsetObserver(): void {
    const topbar = this.root.querySelector('.civ-topbar') as HTMLElement | null;
    if (!topbar) return;

    const syncOffsets = () => {
      const topBottom = Math.ceil(topbar.getBoundingClientRect().bottom);
      document.documentElement.style.setProperty('--topbar-bottom', `${topBottom}px`);

      const missionHidden =
        this.missionBarEl.classList.contains('hidden') ||
        this.missionBarEl.getBoundingClientRect().height < 2;
      const missionBottom = missionHidden
        ? topBottom
        : Math.ceil(this.missionBarEl.getBoundingClientRect().bottom);
      document.documentElement.style.setProperty('--hud-top-stack', `${missionBottom}px`);
      document.documentElement.style.setProperty('--toast-top', `${missionBottom + 10}px`);
    };

    const ro = new ResizeObserver(syncOffsets);
    ro.observe(topbar);
    ro.observe(this.missionBarEl);
    window.addEventListener('resize', syncOffsets);
    requestAnimationFrame(syncOffsets);
  }

  private bindSoundControl(): void {
    const btn = this.root.querySelector('#btn-sound-menu') as HTMLButtonElement;
    const popover = this.root.querySelector('#sound-popover') as HTMLDivElement;

    const updateChipLabel = () => {
      const s = soundEngine.getSettings();
      if (!s.bgmEnabled && !s.sfxEnabled) {
        btn.textContent = '🔇 음소거';
      } else if (!s.bgmEnabled) {
        btn.textContent = '🔔 효과음만';
      } else if (!s.sfxEnabled) {
        btn.textContent = '🎵 배경음만';
      } else {
        btn.textContent = '🔊 소리';
      }
    };

    const renderPopover = () => {
      const s = soundEngine.getSettings();
      const allMuted = !s.bgmEnabled && !s.sfxEnabled;
      popover.innerHTML = `
        <div class="sound-pop-title">🎵 소리 · 배경음악 설정</div>
        <div class="sound-row">
          <div class="sound-row-top">
            <span>🎵 배경음악 (국악 모험곡)</span>
            <button id="btn-toggle-bgm" class="sound-toggle ${s.bgmEnabled ? 'on' : ''}" type="button">
              ${s.bgmEnabled ? '켜짐' : '꺼짐'}
            </button>
          </div>
          <input id="range-bgm" class="sound-slider" type="range" min="0" max="100" value="${Math.round(s.bgmVolume * 100)}" ${s.bgmEnabled ? '' : 'disabled'} />
        </div>
        <div class="sound-row">
          <div class="sound-row-top">
            <span>🔔 효과음 (퀴즈 · 정복)</span>
            <button id="btn-toggle-sfx" class="sound-toggle ${s.sfxEnabled ? 'on' : ''}" type="button">
              ${s.sfxEnabled ? '켜짐' : '꺼짐'}
            </button>
          </div>
          <input id="range-sfx" class="sound-slider" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" ${s.sfxEnabled ? '' : 'disabled'} />
        </div>
        <button id="btn-classroom-mute" class="civ-btn sound-quick-btn" type="button">
          ${allMuted ? '🔊 모든 소리 다시 켜기' : '🏫 교실 조용히 모드 (전부 끄기)'}
        </button>
      `;

      popover.querySelector('#btn-toggle-bgm')?.addEventListener('click', () => {
        const cur = soundEngine.getSettings();
        soundEngine.updateSettings({ bgmEnabled: !cur.bgmEnabled });
        soundEngine.playClick();
        updateChipLabel();
        renderPopover();
      });

      popover.querySelector('#btn-toggle-sfx')?.addEventListener('click', () => {
        const cur = soundEngine.getSettings();
        soundEngine.updateSettings({ sfxEnabled: !cur.sfxEnabled });
        if (!cur.sfxEnabled) soundEngine.playClick();
        updateChipLabel();
        renderPopover();
      });

      popover.querySelector('#range-bgm')?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        soundEngine.updateSettings({ bgmVolume: val });
      });

      popover.querySelector('#range-sfx')?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        soundEngine.updateSettings({ sfxVolume: val });
      });

      popover.querySelector('#range-sfx')?.addEventListener('change', () => {
        soundEngine.playClick();
      });

      popover.querySelector('#btn-classroom-mute')?.addEventListener('click', () => {
        if (allMuted) {
          soundEngine.updateSettings({ bgmEnabled: true, sfxEnabled: true });
          soundEngine.playClick();
        } else {
          soundEngine.updateSettings({ bgmEnabled: false, sfxEnabled: false });
        }
        updateChipLabel();
        renderPopover();
      });
    };

    updateChipLabel();

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      soundEngine.unlock();
      soundEngine.playClick();
      const willOpen = popover.classList.contains('hidden');
      if (willOpen) {
        renderPopover();
        popover.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'true');
      } else {
        popover.classList.add('hidden');
        btn.setAttribute('aria-expanded', 'false');
      }
    });

    popover.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.addEventListener('click', (e) => {
      if (!btn.parentElement?.contains(e.target as Node)) {
        popover.classList.add('hidden');
        btn.setAttribute('aria-expanded', 'false');
      }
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
          <div class="civ-panel-heading">🧭 탐험 도우미</div>
          <p>${
            this.appMode === 'vs'
              ? '🧭 이웃 중립 도시를 넓히거나, 국경이 맞닿은 ⚔️ AI 도시를 눌러 지리 결투로 땅을 빼앗아 보세요!'
              : this.appMode === 'game'
                ? '파랗게 반짝이는 🧭 이웃 도시를 눌러 보세요! 지리 퀴즈를 맞히면 개척력 반값으로 내 땅이 돼요.'
                : '지도 위의 땅이나 도시 이름표를 누르면 우리나라 여러 도시의 재미있는 이야기를 볼 수 있어요.'
          }</p>
        </div>
      `;
      return;
    }

    const city = this.callbacks.resolveCity(tile.c);
    const vis = this.callbacks.resolveCityVisibility(tile.c);

    if ((this.appMode === 'game' || this.appMode === 'vs') && city && vis === 'fogged') {
      const isTreasure = this.appMode === 'vs' && Boolean(this.callbacks.isTreasureCity?.(city.id));
      this.tileCardEl.innerHTML = isTreasure
        ? `
          <div class="inspector-empty">
            <div class="civ-panel-heading">🎁 ${city.province} ${city.name} · 보물 유적!</div>
            <p>이 도시에 고대 보물 상자가 숨겨져 있어요! AI 장군보다 먼저 내 영토를 옆까지 넓혀 퀴즈로 점령하면 큰 보너스를 받아요!</p>
          </div>
        `
        : `
          <div class="inspector-empty">
            <div class="civ-panel-heading">🌫️ 아직 안 가본 비밀 지역</div>
            <p>구름 안개 속에 숨겨진 땅이에요! 가까운 이웃 도시부터 하나씩 정복하면 안개가 걷히며 새로운 도시가 나타나요.</p>
          </div>
        `;
      return;
    }

    const info = TERRAIN_CATALOG[tile.t];
    const elevText =
      tile.t === 'OCEAN' || tile.t === 'COAST'
        ? `바다 깊이 ${Math.abs(tile.e)}m`
        : `땅 높이 ${tile.e.toLocaleString()}m`;

    let cityStripHtml = '';
    let cityStoryHtml = '';
    let conquerActionHtml = '';

    if (city) {
      const trait = getCityTrait(city.id);
      const titleLabel =
        city.province === city.name ? city.name : `${city.province} ${city.name}`;
      const showTraitSpoiler = this.appMode === 'atlas' || vis === 'owned';

      const bonusBadge =
        trait.bonusKind === 'ep'
          ? `매 턴 ⚡개척력 +${trait.bonusAmount}`
          : `매 턴 💰황금 +${trait.bonusAmount}`;

      cityStripHtml = `
        <div class="city-strip" style="border-left-color:${city.borderColor}">
          <div class="city-strip-top">
            <span class="city-strip-name">
              <span class="city-strip-emoji">${
                showTraitSpoiler
                  ? trait.emoji
                  : vis === 'ai_frontier'
                    ? '⚔️'
                    : vis === 'ai_owned'
                      ? '🚩'
                      : vis === 'locked_sea'
                        ? '⛵'
                        : '🧭'
              }</span>
              ${titleLabel}
            </span>
            <span class="city-strip-count">${city.tileCount}칸</span>
          </div>
          ${
            showTraitSpoiler
              ? `<div class="city-trait-line">${trait.nickname}</div>
                 <div class="city-strip-sub">✨ ${trait.specialty} · <strong class="bonus-inline">${bonusBadge}</strong></div>`
              : `<div class="city-trait-line">${
                  vis === 'ai_frontier'
                    ? '국경이 맞닿은 AI 장군의 땅이에요! 지리 결투로 빼앗을 수 있어요!'
                    : vis === 'ai_owned'
                      ? 'AI 장군이 점령한 땅이에요. 이웃 도시까지 진격하면 결투할 수 있어요!'
                      : vis === 'locked_sea'
                        ? '바다 건너 섬이에요! 항해 기술을 배우면 갈 수 있어요.'
                        : '바로 도전할 수 있는 이웃 도시예요!'
                }</div>`
          }
        </div>
      `;

      if (showTraitSpoiler) {
        const photo = getPrimaryCityPhoto(city.id);
        const photoCount = getCityMedia(city.id).length;
        cityStoryHtml = `
          ${
            photo
              ? `<button id="btn-inspector-photo" class="inspector-photo-preview" type="button" title="클릭해서 도시 사진관 크게 보기">
                   <img src="${photo.url}" alt="${photo.title}" onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'" />
                   <span class="inspector-photo-badge">🖼️ 사진 ${photoCount}장 크게 보기</span>
                 </button>`
              : ''
          }
          <p class="inspector-story">${trait.story}</p>
        `;
      }

      if (
        (this.appMode === 'game' || this.appMode === 'vs') &&
        (vis === 'frontier' || vis === 'locked_sea' || vis === 'ai_frontier')
      ) {
        conquerActionHtml = `
          <button id="btn-inspector-conquer" class="game-btn ${
            vis === 'ai_frontier' ? 'game-btn--vs' : 'game-btn--primary'
          } inspector-cta" type="button">
            ${
              vis === 'ai_frontier'
                ? `⚔️ ${city.shortName} 지리 결투로 땅 뺏기!`
                : vis === 'locked_sea'
                  ? '⛵ 바닷길 여는 방법 보기'
                  : `🧭 ${city.shortName} 지리 퀴즈 풀고 내 땅 만들기!`
            }
          </button>
        `;
      }
    }

    const regionText = city
      ? tile.l
        ? `${city.shortName} · <strong>${tile.l}</strong>`
        : city.shortName
      : `${getSeaName(tile)} 바다`;

    this.tileCardEl.innerHTML = `
      ${cityStripHtml}
      <div class="inspector-header">
        <span class="inspector-swatch" style="background:${info.color}"></span>
        <div class="inspector-titles">
          <div class="inspector-name">
            ${info.nameKo}
            ${tile.cc === 1 ? '<span class="center-badge">🏛️ 중심 마을</span>' : ''}
            ${tile.f === 1 ? '<span class="feature-badge">🌲 숲</span>' : ''}
          </div>
          <div class="inspector-region">${regionText} · ${elevText}</div>
        </div>
      </div>

      ${cityStoryHtml || `<p class="inspector-desc">${info.description}</p>`}
      ${conquerActionHtml}
    `;

    if (city && conquerActionHtml) {
      this.tileCardEl
        .querySelector('#btn-inspector-conquer')
        ?.addEventListener('click', () => {
          this.callbacks.onRequestConquerCity(city.id);
        });
    }
    if (city) {
      this.tileCardEl
        .querySelector('#btn-inspector-photo')
        ?.addEventListener('click', () => {
          this.callbacks.onOpenCityShowcase(city.id);
        });
    }
  }
}
