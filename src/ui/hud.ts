import {
  CityMeta,
  HexMapPayload,
  HexTile,
  TERRAIN_CATALOG,
  TERRAIN_ORDER,
  TerrainType,
  ViewMode,
} from '../types';

export interface HudCallbacks {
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
}

function getSeaName(tile: HexTile): string {
  if (tile.lng >= 129.1) return '동해';
  if (tile.lat <= 34.85) return '남해';
  return '서해';
}

export class CivHud {
  private root: HTMLElement;
  private tileCardEl: HTMLElement;
  private statsEl: HTMLElement;
  private searchInput: HTMLInputElement;
  private searchDropdown: HTMLDivElement;
  private callbacks: HudCallbacks;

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
            <p class="civ-subtitle">대한민국 문명 헥사 지형도 <span id="hud-stats"></span></p>
          </div>
        </div>
        <div class="civ-controls">
          <div class="civ-search-wrap">
            <input
              id="city-search-input"
              class="civ-search-input"
              type="search"
              placeholder="도시 검색 (서울, 경주, 울릉...)"
              autocomplete="off"
              aria-label="도시 검색"
            />
            <div id="city-search-dropdown" class="civ-search-dropdown"></div>
          </div>
          <div class="civ-segmented" role="group" aria-label="카메라 시점">
            <button id="btn-view-3d" class="civ-btn active" type="button">3D 입체</button>
            <button id="btn-view-top" class="civ-btn" type="button">전략 뷰</button>
          </div>
          <button id="btn-empire" class="civ-btn" type="button">영토 렌즈</button>
          <button id="btn-borders" class="civ-btn active" type="button">도시 경계</button>
          <button id="btn-labels" class="civ-btn active" type="button">도시명</button>
          <button id="btn-grid" class="civ-btn active" type="button">격자선</button>
          <button id="btn-foliage" class="civ-btn active" type="button">숲</button>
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
        <div class="controls-hint">좌드래그 이동 · 휠 확대(시·군 배너 확장) · 우드래그 회전</div>
      </aside>

      <section id="tile-inspector" class="civ-inspector" aria-live="polite"></section>
    `;

    this.statsEl = this.root.querySelector('#hud-stats') as HTMLElement;
    this.tileCardEl = this.root.querySelector('#tile-inspector') as HTMLElement;
    this.searchInput = this.root.querySelector('#city-search-input') as HTMLInputElement;
    this.searchDropdown = this.root.querySelector('#city-search-dropdown') as HTMLDivElement;

    this.bindButtons();
    this.bindSearch();
    this.renderTileCard();
  }

  private bindButtons(): void {
    const btn3d = this.root.querySelector('#btn-view-3d') as HTMLButtonElement;
    const btnTop = this.root.querySelector('#btn-view-top') as HTMLButtonElement;
    const btnEmpire = this.root.querySelector('#btn-empire') as HTMLButtonElement;
    const btnBorders = this.root.querySelector('#btn-borders') as HTMLButtonElement;
    const btnGrid = this.root.querySelector('#btn-grid') as HTMLButtonElement;
    const btnFoliage = this.root.querySelector('#btn-foliage') as HTMLButtonElement;
    const btnLabels = this.root.querySelector('#btn-labels') as HTMLButtonElement;
    const btnReset = this.root.querySelector('#btn-reset') as HTMLButtonElement;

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

  public setData(meta: HexMapPayload['meta'], cities: CityMeta[]): void {
    this.cities = cities;
    this.statsEl.textContent = `· ${meta.cityCount}개 시·군 · 육지 ${meta.landTiles.toLocaleString()} 타일`;
  }

  public setHoveredTile(tile: HexTile | null): void {
    this.hoveredTile = tile;
    this.renderTileCard();
  }

  public setSelectedTile(tile: HexTile | null): void {
    this.selectedTile = tile;
    this.renderTileCard();
  }

  private renderTileCard(): void {
    const tile = this.hoveredTile ?? this.selectedTile;
    if (!tile) {
      this.tileCardEl.innerHTML = `
        <div class="inspector-empty">
          <div class="civ-panel-heading">도시 · 타일 정보</div>
          <p>지도 위의 육각 타일에 마우스를 올리거나 도시 배너를 클릭하면 해당 시·군의 전체 영토 경계와 지형 정보를 확인할 수 있습니다.</p>
        </div>
      `;
      return;
    }

    const info = TERRAIN_CATALOG[tile.t];
    const city = this.callbacks.resolveCity(tile.c);
    const isPinned = !this.hoveredTile && this.selectedTile === tile;
    const food = info.food;
    const prod = info.production + (tile.f === 1 ? 1 : 0);
    const gold = info.gold;
    const elevText =
      tile.t === 'OCEAN' || tile.t === 'COAST'
        ? `수심 ${Math.abs(tile.e)}m`
        : `해발 ${tile.e.toLocaleString()}m`;

    const yieldBadges: string[] = [];
    if (food > 0) yieldBadges.push(`<span class="yield-pill yield-food">식량 +${food}</span>`);
    if (prod > 0) yieldBadges.push(`<span class="yield-pill yield-prod">생산 +${prod}</span>`);
    if (gold > 0) yieldBadges.push(`<span class="yield-pill yield-gold">골드 +${gold}</span>`);
    if (yieldBadges.length === 0) {
      yieldBadges.push(`<span class="yield-pill yield-none">자연 방벽</span>`);
    }

    let cityStripHtml = '';
    if (city) {
      const summary = this.callbacks.resolveCityTerrainSummary(city.id);
      const parts: string[] = [];
      if (summary.MOUNTAIN > 0) parts.push(`산악 ${summary.MOUNTAIN}`);
      if (summary.HILLS > 0) parts.push(`언덕 ${summary.HILLS}`);
      if (summary.PLAINS > 0) parts.push(`평원 ${summary.PLAINS}`);
      if (summary.GRASSLAND > 0) parts.push(`초원 ${summary.GRASSLAND}`);

      const titleLabel =
        city.province === city.name ? city.name : `${city.province} ${city.name}`;

      cityStripHtml = `
        <div class="city-strip" style="border-left-color:${city.borderColor}">
          <div class="city-strip-top">
            <span class="city-strip-name">
              <span class="city-strip-dot" style="background:${city.borderColor}"></span>
              ${titleLabel}
            </span>
            <span class="city-strip-count">영토 ${city.tileCount}타일</span>
          </div>
          <div class="city-strip-sub">${parts.join(' · ')}</div>
        </div>
      `;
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

      <div class="inspector-yields">${yieldBadges.join('')}</div>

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

      <div class="inspector-move">${info.movement}</div>
      <p class="inspector-desc">${info.description}</p>
    `;
  }
}
