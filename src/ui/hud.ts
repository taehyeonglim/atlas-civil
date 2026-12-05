import {
  HexMapPayload,
  HexTile,
  TERRAIN_CATALOG,
  TERRAIN_ORDER,
  ViewMode,
} from '../types';

export interface HudCallbacks {
  onViewModeChange: (mode: ViewMode) => void;
  onToggleGrid: (visible: boolean) => void;
  onToggleFoliage: (visible: boolean) => void;
  onToggleLabels: (visible: boolean) => void;
  onResetCamera: () => void;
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
  private callbacks: HudCallbacks;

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
            <p class="civ-subtitle">대한민국 남한 문명 헥사 지형도 <span id="hud-stats"></span></p>
          </div>
        </div>
        <div class="civ-controls">
          <div class="civ-segmented" role="group" aria-label="카메라 시점">
            <button id="btn-view-3d" class="civ-btn active" type="button">3D 입체</button>
            <button id="btn-view-top" class="civ-btn" type="button">전략 뷰</button>
          </div>
          <button id="btn-grid" class="civ-btn active" type="button">격자선</button>
          <button id="btn-foliage" class="civ-btn active" type="button">숲</button>
          <button id="btn-labels" class="civ-btn active" type="button">지명</button>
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
        <div class="controls-hint">좌드래그 이동 · 휠 확대/축소 · 우드래그 회전</div>
      </aside>

      <section id="tile-inspector" class="civ-inspector" aria-live="polite"></section>
    `;

    this.statsEl = this.root.querySelector('#hud-stats') as HTMLElement;
    this.tileCardEl = this.root.querySelector('#tile-inspector') as HTMLElement;

    this.bindButtons();
    this.renderTileCard();
  }

  private bindButtons(): void {
    const btn3d = this.root.querySelector('#btn-view-3d') as HTMLButtonElement;
    const btnTop = this.root.querySelector('#btn-view-top') as HTMLButtonElement;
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

  public setMeta(meta: HexMapPayload['meta']): void {
    this.statsEl.textContent = `· 육지 ${meta.landTiles.toLocaleString()} / 총 ${meta.totalTiles.toLocaleString()} 타일`;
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
          <div class="civ-panel-heading">타일 정보</div>
          <p>지도 위의 육각 타일에 마우스를 올리거나 클릭하면 실제 지형·고도·행정구역 정보를 확인할 수 있습니다.</p>
        </div>
      `;
      return;
    }

    const info = TERRAIN_CATALOG[tile.t];
    const isPinned = !this.hoveredTile && this.selectedTile === tile;
    const food = info.food;
    const prod = info.production + (tile.f === 1 ? 1 : 0);
    const gold = info.gold;
    const region = tile.p || `${getSeaName(tile)} 해역`;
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

    this.tileCardEl.innerHTML = `
      <div class="inspector-header">
        <span class="inspector-swatch" style="background:${info.color}"></span>
        <div class="inspector-titles">
          <div class="inspector-name">
            ${info.nameKo}
            <span class="inspector-en">${info.nameEn}</span>
            ${tile.f === 1 ? '<span class="feature-badge">숲</span>' : ''}
            ${isPinned ? '<span class="pin-badge">고정됨</span>' : ''}
          </div>
          <div class="inspector-region">${region}${tile.l ? ` · <strong>${tile.l}</strong>` : ''}</div>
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
