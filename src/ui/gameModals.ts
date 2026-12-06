import { soundEngine } from '../audio/soundEngine';
import { FALLBACK_MEDIA_URL, getCityMedia, getPrimaryCityPhoto } from '../data/cityMedia';
import { getCityTrait } from '../data/cityTraits';
import { communityStats, CommunityStats } from '../game/communityStats';
import { ConquestOutcome, GameEngine } from '../game/gameState';
import { generateCityQuiz } from '../game/quizEngine';
import { exportSaveAsJson, parseImportedSave, VsDifficulty } from '../game/saveManager';
import {
  EMPIRE_COLOR_PRESETS,
  RECOMMENDED_STARTERS,
  TECH_TREE,
  TechId,
} from '../game/seaRoutes';
import {
  AI_GENERALS,
  AiChallengeEvent,
  VS_TACTICS,
  VS_TARGET_PRESETS,
  VsConquestOutcome,
  VsEngine,
  VsTacticId,
} from '../game/vsEngine';
import { CityMeta, TerrainType } from '../types';

export interface ModalCallbacks {
  onStartOrResume: (capitalId: string) => void;
  onVsStartOrResume: (playerCapitalId: string) => void;
  onGameStateChanged: () => void;
  onConquestComplete: (outcome: ConquestOutcome) => void;
  onVsConquestComplete: (outcome: VsConquestOutcome) => void;
  onFlyToCity: (cityId: string) => void;
  resolveCityTerrainSummary: (cityId: string) => Record<TerrainType, number>;
}

export class GameModals {
  private overlay: HTMLDivElement;
  private toastContainer: HTMLDivElement;
  private engine: GameEngine;
  private vsEngine: VsEngine;
  private callbacks: ModalCallbacks;
  private activeKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private activeStatsUnsub: (() => void) | null = null;
  private canDismissOverlay = true;

  constructor(engine: GameEngine, vsEngine: VsEngine, callbacks: ModalCallbacks) {
    this.engine = engine;
    this.vsEngine = vsEngine;
    this.callbacks = callbacks;

    this.overlay = document.createElement('div');
    this.overlay.id = 'game-modal-overlay';
    this.overlay.className = 'modal-overlay hidden';
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay && this.canDismissOverlay) {
        this.close();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (
        e.key === 'Escape' &&
        !this.overlay.classList.contains('hidden') &&
        this.canDismissOverlay
      ) {
        this.close();
      }
    });
    document.body.appendChild(this.overlay);

    this.toastContainer = document.createElement('div');
    this.toastContainer.id = 'toast-container';
    document.body.appendChild(this.toastContainer);
  }

  private clearKeyHandler(): void {
    if (this.activeKeyHandler) {
      window.removeEventListener('keydown', this.activeKeyHandler);
      this.activeKeyHandler = null;
    }
    if (this.activeStatsUnsub) {
      this.activeStatsUnsub();
      this.activeStatsUnsub = null;
    }
  }

  private bindCommunityBadge(slotId: string): void {
    const render = (st: CommunityStats) => {
      const el = this.overlay.querySelector(`#${slotId}`) as HTMLElement | null;
      if (!el) return;
      if (st.explorers === null) {
        el.classList.add('hidden');
        return;
      }
      const expStr = st.explorers.toLocaleString('ko-KR');
      const conqVal = st.conquests ?? 0;
      const conqStr = conqVal.toLocaleString('ko-KR');
      el.classList.remove('hidden');
      el.innerHTML =
        conqVal > 0
          ? `<span class="community-dot" aria-hidden="true"></span>🌍 지금까지 <strong>${expStr}명</strong>의 탐험가가 <strong>${conqStr}개</strong> 도시를 함께 탐험했어요!`
          : `<span class="community-dot" aria-hidden="true"></span>🌍 지금까지 <strong>${expStr}명</strong>의 탐험가가 우리 땅 탐험을 시작했어요!`;
    };
    this.activeStatsUnsub = communityStats.subscribe(render);
    render(communityStats.getStats());
  }

  public close(): void {
    this.clearKeyHandler();
    this.canDismissOverlay = true;
    soundEngine.setDucked(false);
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
  }

  public showToast(
    title: string,
    body: string,
    variant: 'info' | 'success' | 'gold' = 'info'
  ): void {
    const el = document.createElement('div');
    el.className = `civ-toast civ-toast--${variant}`;
    el.innerHTML = `<div class="civ-toast-title">${title}</div><div class="civ-toast-body">${body}</div>`;
    this.toastContainer.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('fade-out');
      window.setTimeout(() => el.remove(), 350);
    }, 3400);
  }

  public openHelpModal(): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();
    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">❓ 30초 만에 배우는 놀이 방법</div>
            <h2 class="modal-title">우리 땅 문명 탐험대, 이렇게 놀아요!</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="help-steps">
          <div class="help-step-card">
            <div class="help-step-num">1️⃣</div>
            <div class="help-step-title">반짝이는 이웃 도시 누르기</div>
            <p>내 땅 옆에 파랗게 빛나는 <strong>🧭 이웃 도시</strong>를 클릭해 보세요! 아직 안 가본 구름 안개 지역은 가까운 도시를 정복할수록 환하게 열려요.</p>
          </div>
          <div class="help-step-card">
            <div class="help-step-num">2️⃣</div>
            <div class="help-step-title">지리 퀴즈 풀고 반값 정복!</div>
            <p>잘 모르는 도시여도 괜찮아요! <strong>📖 지리 이야기 힌트</strong>를 먼저 읽고 정답을 맞혀도 <strong>⚡ 개척력 반값(50% 할인)</strong>으로 내 땅이 돼요.</p>
          </div>
          <div class="help-step-card">
            <div class="help-step-num">3️⃣</div>
            <div class="help-step-title">다음 턴 · 기술 · 지리 도감!</div>
            <p>개척력이 부족하면 <strong>▶️ 다음 턴</strong>을 눌러 에너지를 모아요. 황금으로 <strong>⛵ 배·⛰️ 터널</strong> 기술을 배우면 제주도와 울릉도·독도까지 갈 수 있어요!</p>
          </div>
          <div class="help-step-card help-step-card--vs">
            <div class="help-step-num">⚔️</div>
            <div class="help-step-title">[AI와 대결] 땅따먹기!</div>
            <p>반대편에서 출발한 <strong>🐢 거북이 · 🐯 호랑이 · 🦅 독수리 장군</strong>과 먼저 목표 도시를 차지해요! 국경이 닿으면 <strong>지리 결투 퀴즈</strong>로 적 땅을 뺏거나, <strong>🏴 적 수도 2연속 퀴즈</strong>로 단번에 역전 승리할 수 있어요!</p>
          </div>
        </div>

        <div class="hint-card">
          <div class="hint-card-title">🕹️ 지도 움직이는 방법</div>
          <p>마우스로 지도를 끌어서 움직이고, 왼쪽의 <strong>➕ 확대 · ➖ 축소 · 🏠 내 수도</strong> 리모컨 버튼을 눌러도 편하게 볼 수 있어요! 게임 기록은 브라우저에 자동으로 저장돼요.</p>
        </div>

        <div class="modal-footer">
          <button id="btn-close-help" class="game-btn game-btn--primary" type="button">알겠어요! 탐험 계속하기 🚀</button>
        </div>
      </div>
    `;
    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#btn-close-help')?.addEventListener('click', () => this.close());
  }

  public openStartModal(allowDismiss = false): void {
    this.clearKeyHandler();
    const saved = this.engine.getState();
    let selectedColorId = saved?.empireColorId || EMPIRE_COLOR_PRESETS[0].id;
    let selectedCapitalId = saved?.capitalId || '서울특별시_서울특별시';

    const capitalMeta = this.engine.cityMap.get(selectedCapitalId);
    const capitalLabel = capitalMeta
      ? `${getCityTrait(capitalMeta.id).emoji} ${capitalMeta.province === capitalMeta.name ? capitalMeta.name : `${capitalMeta.province} ${capitalMeta.name}`}`
      : '🏯 서울특별시';

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🏰 한국 지리 3D 문명 탐험 게임</div>
            <h2 class="modal-title">우리 땅 문명 탐험대를 시작해요!</h2>
          </div>
          ${allowDismiss && saved ? '<button class="modal-close" type="button" aria-label="닫기">✕</button>' : ''}
        </div>

        <div id="community-badge-start" class="community-badge hidden" aria-live="polite"></div>

        ${
          saved
            ? `
          <div class="resume-banner">
            <div>
              <div class="resume-title">▶️ 하던 게임 이어서 하기</div>
              <div class="resume-meta">
                <strong>${saved.playerName}</strong> · ${saved.turn}턴 · 내 땅 ${saved.ownedCityIds.length}/${this.engine.cities.length}곳 · ⭐ 별 ${saved.stars}점
              </div>
            </div>
            <button id="btn-resume-game" class="game-btn game-btn--gold" type="button">이어하기 ▶️</button>
          </div>
        `
            : ''
        }

        <div class="start-section">
          <div class="section-label">1. 탐험가 이름과 내 나라 색깔 고르기</div>
          <div class="start-row">
            <input id="input-player-name" class="modal-input" type="text" maxlength="14" value="${saved?.playerName || '지리 탐험가'}" placeholder="내 이름을 적어 보세요" />
            <div class="color-picker" id="empire-color-picker">
              ${EMPIRE_COLOR_PRESETS.map(
                (p) => `
                <button type="button" class="color-chip ${p.id === selectedColorId ? 'active' : ''}" data-color="${p.id}" title="${p.name}">
                  <span style="background:${p.fill};border-color:${p.border}"></span>
                  ${p.name}
                </button>
              `
              ).join('')}
            </div>
          </div>
        </div>

        <div class="start-section">
          <div class="section-label">2. 처음 출발할 수도 고르기 (우리 동네를 검색해 보세요!)</div>
          <div class="starter-selected">고른 수도: <strong id="selected-capital-label">${capitalLabel}</strong></div>
          <div class="starter-search-wrap">
            <input id="starter-city-search" class="modal-input" type="search" placeholder="도시 이름으로 찾기 (예: 강릉, 경주, 성남, 해남, 제주...)" autocomplete="off" />
            <div id="starter-search-results" class="starter-search-results"></div>
          </div>
          <div class="starter-grid">
            ${RECOMMENDED_STARTERS.map((id) => {
              const c = this.engine.cityMap.get(id);
              if (!c) return '';
              const tr = getCityTrait(id);
              return `
                <button type="button" class="starter-pill ${id === selectedCapitalId ? 'active' : ''}" data-city="${id}">
                  <span>${tr.emoji}</span> ${c.shortName}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="modal-footer modal-footer--split">
          <details class="advanced-save-box">
            <summary>⚙️ 기록 파일 관리 (다른 컴퓨터로 옮길 때)</summary>
            <div class="save-io-group">
              <button id="btn-export-save" class="civ-btn" type="button">📤 기록 파일 저장</button>
              <label class="civ-btn file-btn">
                📥 기록 파일 열기
                <input id="input-import-save" type="file" accept="application/json" hidden />
              </label>
            </div>
          </details>
          <button id="btn-start-new" class="game-btn game-btn--primary" type="button">🏰 이 도시에서 출발하기!</button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.canDismissOverlay = Boolean(allowDismiss && saved);
    this.bindCommunityBadge('community-badge-start');

    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#btn-resume-game')?.addEventListener('click', () => {
      if (saved) {
        this.close();
        this.callbacks.onStartOrResume(saved.capitalId);
      }
    });

    const selectedLabelEl = this.overlay.querySelector('#selected-capital-label') as HTMLElement;
    const setCapital = (cityId: string) => {
      selectedCapitalId = cityId;
      const c = this.engine.cityMap.get(cityId);
      if (c) {
        const tr = getCityTrait(cityId);
        selectedLabelEl.textContent = `${tr.emoji} ${c.province === c.name ? c.name : `${c.province} ${c.name}`} — ${tr.nickname}`;
      }
      this.overlay.querySelectorAll('.starter-pill').forEach((btn) => {
        btn.classList.toggle('active', (btn as HTMLElement).dataset.city === cityId);
      });
    };

    this.overlay.querySelectorAll('.color-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedColorId = (btn as HTMLElement).dataset.color || 'gold';
        this.overlay.querySelectorAll('.color-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlay.querySelectorAll('.starter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.city;
        if (id) setCapital(id);
      });
    });

    const searchInput = this.overlay.querySelector('#starter-city-search') as HTMLInputElement;
    const searchRes = this.overlay.querySelector('#starter-search-results') as HTMLDivElement;
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim();
      if (!q) {
        searchRes.innerHTML = '';
        searchRes.classList.remove('open');
        return;
      }
      const matches = this.engine.cities
        .filter((c) => c.name.includes(q) || c.shortName.includes(q) || c.province.includes(q))
        .slice(0, 6);
      if (matches.length === 0) {
        searchRes.innerHTML = '';
        searchRes.classList.remove('open');
        return;
      }
      searchRes.innerHTML = matches
        .map((c) => {
          const tr = getCityTrait(c.id);
          return `<button type="button" class="search-item" data-city="${c.id}"><span>${tr.emoji}</span><span class="search-name">${c.name}</span><span class="search-prov">${c.province}</span></button>`;
        })
        .join('');
      searchRes.classList.add('open');
      searchRes.querySelectorAll('.search-item').forEach((el) => {
        el.addEventListener('click', () => {
          const cid = (el as HTMLElement).dataset.city;
          if (cid) {
            setCapital(cid);
            searchInput.value = '';
            searchRes.innerHTML = '';
            searchRes.classList.remove('open');
          }
        });
      });
    });

    this.overlay.querySelector('#btn-export-save')?.addEventListener('click', () => {
      exportSaveAsJson(this.engine.getState(), this.engine.getPokedex());
      this.showToast('📤 기록 파일 저장 완료!', '내 컴퓨터에 탐험 기록 파일이 저장되었어요.', 'info');
    });

    const importInput = this.overlay.querySelector('#input-import-save') as HTMLInputElement;
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      const bundle = parseImportedSave(text);
      if (!bundle) {
        this.showToast('불러오기 실패', '올바른 탐험 기록 파일이 아니에요.', 'info');
        return;
      }
      this.engine.restoreImportedBundle(bundle.game, bundle.pokedex);
      this.callbacks.onGameStateChanged();
      this.showToast('📥 기록 불러오기 성공!', '저장해 둔 탐험 기록을 복원했어요.', 'success');
      if (bundle.game) {
        this.close();
        this.callbacks.onStartOrResume(bundle.game.capitalId);
      }
    });

    this.overlay.querySelector('#btn-start-new')?.addEventListener('click', () => {
      const nameInput = this.overlay.querySelector('#input-player-name') as HTMLInputElement;
      const st = this.engine.startNewGame(nameInput.value, selectedColorId, selectedCapitalId);
      soundEngine.playConquer();
      this.close();
      this.callbacks.onStartOrResume(st.capitalId);
      const tr = getCityTrait(selectedCapitalId);
      this.showToast(
        `${tr.emoji} 새 탐험이 시작되었어요!`,
        `주변에 파랗게 빛나는 🧭 이웃 도시를 눌러 첫 퀴즈에 도전해 보세요!`,
        'gold'
      );
    });
  }

  public openConquestModal(city: CityMeta): void {
    this.clearKeyHandler();
    const state = this.engine.getState();
    if (!state) return;
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const trait = getCityTrait(city.id);
    const cost = this.engine.getConquestCost(city.id);
    const cityFullName =
      city.province === city.name ? city.name : `${city.province} ${city.name}`;

    if (cost.lockedByTech) {
      const tech = TECH_TREE.find((t) => t.id === cost.lockedByTech);
      this.overlay.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">⛵ 바다 건너 섬 탐험 안내</div>
              <h2 class="modal-title">${trait.emoji} ${cityFullName}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>
          <p class="modal-lead">
            <strong>${city.name}</strong>은(는) 배를 타고 바다를 건너야 갈 수 있어요!<br/>
            먼저 <strong>${tech?.emoji} ${tech?.name}</strong> 기술을 배우면 멋진 바닷길이 열려요.
          </p>
          <div class="hint-card">
            <div class="hint-card-title">💡 미리 알아두는 지리 상식</div>
            <p>${tech?.geoLesson || ''}</p>
          </div>
          <div class="modal-footer">
            <button id="btn-goto-tech" class="game-btn game-btn--gold" type="button">🔬 기술 연구소 열기</button>
          </div>
        </div>
      `;
      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('#btn-goto-tech')?.addEventListener('click', () => {
        this.openTechModal();
      });
      return;
    }

    const hardMode = this.vsEngine.isHardQuizMode();
    const quiz = generateCityQuiz(city, this.engine.cities, { hardMode });
    let usedHint = false;
    let answered = false;
    let isCorrectAnswer = false;

    const renderActionFooter = () => {
      const st = this.engine.getState();
      if (!st) return '';
      if (!answered) {
        return `<div class="quiz-foot-tip">정답을 맞히면 개척력이 <strong>${cost.baseEp}⚡ → ${cost.quizEp}⚡ (반값 할인!)</strong>으로 줄어들어요!</div>`;
      }
      const neededEp = isCorrectAnswer ? cost.quizEp : cost.baseEp;
      const canAfford = st.ep >= neededEp;
      const canConvert = st.gold >= 15;

      return `
        <div class="conquest-actions">
          ${
            canAfford
              ? `<button id="btn-confirm-conquer" class="game-btn game-btn--primary" type="button">
                  🚩 ${isCorrectAnswer ? '반값 할인으로 내 땅 만들기!' : '일반 개척으로 내 땅 만들기'} (-${neededEp} ⚡)
                </button>`
              : `<div class="ep-shortage">
                  <span>⚡ 개척력이 ${neededEp - st.ep} 부족해요 (지금 ${st.ep}⚡)</span>
                  ${
                    canConvert
                      ? '<button id="btn-gold-boost" class="game-btn game-btn--gold" type="button">💰 황금 15 → ⚡ 개척력 +15 바꾸기</button>'
                      : '<button id="btn-close-need-turn" class="civ-btn" type="button">닫고 [다음 턴]에서 모으기</button>'
                  }
                </div>`
          }
        </div>
      `;
    };

    const bindFooterEvents = () => {
      this.overlay.querySelector('#btn-confirm-conquer')?.addEventListener('click', () => {
        const mode = isCorrectAnswer
          ? usedHint
            ? 'quiz_with_hint'
            : 'quiz_no_hint'
          : 'normal';
        const outcome = this.engine.conquerCity(city.id, mode);
        if (outcome) {
          this.close();
          this.callbacks.onConquestComplete(outcome);
        }
      });

      this.overlay.querySelector('#btn-gold-boost')?.addEventListener('click', () => {
        if (this.engine.convertGoldToEp(15, 15)) {
          soundEngine.playGoldConvert();
          this.callbacks.onGameStateChanged();
          const foot = this.overlay.querySelector('#quiz-footer') as HTMLElement;
          foot.innerHTML = renderActionFooter();
          bindFooterEvents();
        }
      });

      this.overlay.querySelector('#btn-close-need-turn')?.addEventListener('click', () => {
        this.close();
      });
    };

    this.overlay.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🧭 이웃 도시 탐험 & 지리 퀴즈</div>
            <h2 class="modal-title">${cityFullName}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="cost-strip">
          <span>기본 필요: <strong>⚡ ${cost.baseEp}</strong></span>
          <span>퀴즈 맞히면: <strong class="text-mint">⚡ ${cost.quizEp} (반값!)</strong></span>
          <span>내 개척력: <strong>⚡ ${state.ep}</strong></span>
        </div>

        ${
          cost.hasMountainPenalty
            ? '<div class="mountain-warn">⛰️ 높은 산이 많은 지역이에요! <strong>산악 터널 기술</strong>을 배우면 개척력이 훨씬 적게 들어요.</div>'
            : ''
        }

        <div class="hint-toggle-row">
          <button id="btn-show-hint" class="civ-btn hint-cta-btn" type="button">📖 모르겠어요! 지리 이야기 먼저 읽고 풀기</button>
          <span class="hint-note">힌트 없이 맞히면 💰 황금 +15 보너스!</span>
        </div>

        <div id="hint-card-box" class="hint-card hidden">
          <div class="hint-card-title">${trait.emoji} ${city.name} — ${trait.nickname}</div>
          <div class="hint-specialty">✨ 대표 키워드: ${trait.specialty}</div>
          <p>${trait.story}</p>
        </div>

        <div class="quiz-prompt">${quiz.prompt}</div>

        <div class="quiz-options" id="quiz-options">
          ${quiz.options
            .map(
              (opt, idx) => `
            <button type="button" class="quiz-option" data-idx="${idx}">
              <span class="quiz-num">${idx + 1}</span>
              <div class="quiz-opt-body">
                <div class="quiz-opt-main">${opt.label}</div>
                <div class="quiz-opt-sub">${opt.sublabel}</div>
              </div>
            </button>
          `
            )
            .join('')}
        </div>

        <div id="quiz-feedback" class="quiz-feedback hidden"></div>
        <div id="quiz-footer" class="modal-footer">${renderActionFooter()}</div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    const hintBtn = this.overlay.querySelector('#btn-show-hint') as HTMLButtonElement;
    const hintBox = this.overlay.querySelector('#hint-card-box') as HTMLDivElement;
    hintBtn.addEventListener('click', () => {
      usedHint = true;
      soundEngine.playHint();
      hintBox.classList.remove('hidden');
      hintBtn.disabled = true;
      hintBtn.textContent = '📖 지리 이야기를 읽었어요! 이제 정답을 골라 보세요';
    });

    const feedbackEl = this.overlay.querySelector('#quiz-feedback') as HTMLDivElement;
    const footerEl = this.overlay.querySelector('#quiz-footer') as HTMLDivElement;

    const pickOption = (idx: number) => {
      if (answered) return;
      answered = true;
      const picked = quiz.options[idx];
      if (!picked) return;
      isCorrectAnswer = picked.isCorrect;
      if (isCorrectAnswer) soundEngine.playQuizCorrect();
      else soundEngine.playQuizWrong();

      this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
        (b as HTMLButtonElement).disabled = true;
        if (quiz.options[i].isCorrect) b.classList.add('correct');
        else if (i === idx) b.classList.add('wrong');
      });

      hintBox.classList.remove('hidden');
      feedbackEl.classList.remove('hidden');
      feedbackEl.className = `quiz-feedback ${isCorrectAnswer ? 'quiz-feedback--ok' : 'quiz-feedback--miss'}`;
      feedbackEl.innerHTML = isCorrectAnswer
        ? `<strong>🎉 정답이에요! (${usedHint ? '💰 황금 +8 · ⭐ 별 +2' : '노힌트 대성공! 💰 황금 +15 · ⭐ 별 +3'})</strong><p>${quiz.explanation}</p>`
        : `<strong>💡 아쉽지만 좋은 공부였어요!</strong><p>${quiz.explanation}</p>`;

      footerEl.innerHTML = renderActionFooter();
      bindFooterEvents();
    };

    this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        pickOption(Number((btn as HTMLElement).dataset.idx));
      });
    });

    // Keyboard 1 / 2 / 3 quick answer support
    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (answered) return;
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        pickOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }

  public openTechModal(isVs = false): void {
    this.clearKeyHandler();
    const state = isVs ? this.vsEngine.getState() : this.engine.getState();
    if (!state) return;
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const renderBody = () => {
      const st = isVs ? this.vsEngine.getState()! : this.engine.getState()!;
      const hasTech = (tid: TechId) => (isVs ? this.vsEngine.hasTech(tid) : this.engine.hasTech(tid));
      return `
        <div class="modal-card modal-card--wide">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">🔬 지리 · 교통 발명품 연구소 ${isVs ? '(AI 대결)' : ''}</div>
              <h2 class="modal-title">내가 모은 황금: 💰 ${st.gold}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="tech-grid">
            ${TECH_TREE.map((tech) => {
              const unlocked = hasTech(tech.id);
              const reqMet = !tech.requires || hasTech(tech.requires);
              const canBuy = !unlocked && reqMet && st.gold >= tech.costGold;
              const reqDef = tech.requires
                ? TECH_TREE.find((t) => t.id === tech.requires)
                : null;

              return `
                <div class="tech-card ${unlocked ? 'tech-card--done' : ''}">
                  <div class="tech-card-top">
                    <span class="tech-emoji">${tech.emoji}</span>
                    <div>
                      <div class="tech-name">${tech.name}</div>
                      <div class="tech-sub">${tech.subtitle}</div>
                    </div>
                  </div>
                  <div class="tech-effect">✨ ${tech.effectSummary}</div>
                  <p class="tech-lesson">${tech.geoLesson}</p>
                  <div class="tech-action">
                    ${
                      unlocked
                        ? '<span class="tech-done-badge">✓ 이미 배웠어요!</span>'
                        : !reqMet
                          ? `<span class="tech-lock-badge">🔒 먼저 '${reqDef?.name}'을 배워야 해요</span>`
                          : `<button type="button" class="game-btn ${canBuy ? 'game-btn--gold' : ''}" data-tech="${tech.id}" ${canBuy ? '' : 'disabled'}>
                              💰 황금 ${tech.costGold}으로 배우기
                            </button>`
                    }
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    };

    const mount = () => {
      this.overlay.innerHTML = renderBody();
      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll('[data-tech]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tid = (btn as HTMLElement).dataset.tech as TechId;
          const ok = isVs ? this.vsEngine.unlockTech(tid) : this.engine.unlockTech(tid);
          if (ok) {
            const def = TECH_TREE.find((t) => t.id === tid);
            soundEngine.playTechUnlock();
            this.callbacks.onGameStateChanged();
            this.showToast(`${def?.emoji} ${def?.name} 완성!`, def?.effectSummary || '', 'gold');
            mount();
          }
        });
      });
    };

    mount();
  }

  public openPokedexModal(): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();
    const dex = this.engine.getPokedex();
    const discovered = new Set(dex.discoveredCityIds);
    const mastered = new Set(dex.masteredProvinces);
    const provinces = Array.from(this.engine.provincesMap.keys());
    let activeProv = 'ALL';

    const mount = () => {
      const filtered =
        activeProv === 'ALL'
          ? this.engine.cities
          : this.engine.cities.filter((c) => c.province === activeProv);

      const pct = Math.round((discovered.size / this.engine.cities.length) * 100);

      this.overlay.innerHTML = `
        <div class="modal-card modal-card--xl">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">📖 대한민국 지리 도감 & 시·도 마스터 배지</div>
              <h2 class="modal-title">모은 도시 카드: ${discovered.size} / ${this.engine.cities.length}곳 (${pct}%)</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="dex-progress-bar">
            <div class="dex-progress-fill" style="width:${pct}%"></div>
          </div>

          <div class="badge-shelf">
            ${provinces
              .map((p) => {
                const isDone = mastered.has(p);
                const shortP = p.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
                return `<span class="prov-badge ${isDone ? 'prov-badge--done' : ''}" title="${p}">${isDone ? '🏅' : '🔒'} ${shortP}</span>`;
              })
              .join('')}
          </div>

          <div class="dex-tabs">
            <button type="button" class="civ-btn ${activeProv === 'ALL' ? 'active' : ''}" data-prov="ALL">전체 (${this.engine.cities.length})</button>
            ${provinces
              .map((p) => {
                const cnt = this.engine.provincesMap.get(p)?.length || 0;
                const shortP = p.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
                return `<button type="button" class="civ-btn ${activeProv === p ? 'active' : ''}" data-prov="${p}">${shortP} (${cnt})</button>`;
              })
              .join('')}
          </div>

          <div class="dex-grid">
            ${filtered
              .map((c) => {
                const isFound = discovered.has(c.id);
                const tr = getCityTrait(c.id);
                if (!isFound) {
                  return `
                    <div class="dex-card dex-card--locked">
                      <div class="dex-emoji">❓</div>
                      <div class="dex-name">${c.shortName}</div>
                      <div class="dex-prov">${c.province}</div>
                      <div class="dex-story">아직 안 가본 도시예요! 지도에서 개척해 카드를 열어 보세요.</div>
                    </div>
                  `;
                }
                return `
                  <div class="dex-card dex-card--clickable" data-showcase="${c.id}">
                    <div class="dex-thumb-wrap">
                      <img
                        class="dex-thumb"
                        src="${getPrimaryCityPhoto(c.id)?.url || FALLBACK_MEDIA_URL}"
                        alt="${c.name}"
                        loading="lazy"
                        onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'"
                      />
                      <span class="dex-thumb-badge">${tr.emoji} ${getCityMedia(c.id).length}장</span>
                    </div>
                    <div class="dex-card-head">
                      <div>
                        <div class="dex-name">${c.name}</div>
                        <div class="dex-prov">${c.province}</div>
                      </div>
                      <button type="button" class="dex-fly-btn" data-fly="${c.id}" title="지도에서 위치 보기">📍</button>
                    </div>
                    <div class="dex-nick">${tr.nickname}</div>
                    <div class="dex-spec">✨ ${tr.specialty}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll('[data-prov]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeProv = (btn as HTMLElement).dataset.prov || 'ALL';
          mount();
        });
      });
      this.overlay.querySelectorAll('[data-fly]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const cid = (btn as HTMLElement).dataset.fly;
          if (cid) {
            this.close();
            this.callbacks.onFlyToCity(cid);
          }
        });
      });
      this.overlay.querySelectorAll('[data-showcase]').forEach((card) => {
        card.addEventListener('click', () => {
          const cid = (card as HTMLElement).dataset.showcase;
          const city = cid ? this.engine.cityMap.get(cid) : undefined;
          if (city) {
            this.openCityShowcaseModal(city);
          }
        });
      });
    };

    mount();
  }

  /**
   * Photo-first City Showcase Modal ('도시 사진관') shown when re-clicking
   * a conquered city, opening from the bottom-right city card, or clicking a Pokedex card.
   */
  public openCityShowcaseModal(city: CityMeta, navPoolIds?: string[]): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const trait = getCityTrait(city.id);
    const mediaList = getCityMedia(city.id);
    const items =
      mediaList.length > 0
        ? mediaList
        : [
            {
              url: FALLBACK_MEDIA_URL,
              title: `${city.name} 풍경`,
              caption: trait.story,
              credit: 'Atlas Civil Educational Illustration',
              license: 'AI 교육 일러스트',
            },
          ];

    const summary = this.callbacks.resolveCityTerrainSummary(city.id);
    const totalLand = Math.max(
      1,
      summary.MOUNTAIN + summary.HILLS + summary.PLAINS + summary.GRASSLAND
    );
    const pctMtn = Math.round((summary.MOUNTAIN / totalLand) * 100);
    const pctHill = Math.round((summary.HILLS / totalLand) * 100);
    const pctFlat = Math.max(0, 100 - pctMtn - pctHill);

    const specTags = trait.specialty
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);

    const bonusText =
      trait.bonusKind === 'ep'
        ? `⚡ 개척력 +${trait.bonusAmount} / 턴`
        : `💰 황금 +${trait.bonusAmount} / 턴`;

    const pool =
      navPoolIds && navPoolIds.length > 1
        ? navPoolIds
        : this.engine.getState()?.ownedCityIds || this.engine.cities.map((c) => c.id);
    const curPoolIdx = pool.indexOf(city.id);
    const hasNav = pool.length > 1 && curPoolIdx >= 0;
    const prevCityId = hasNav ? pool[(curPoolIdx - 1 + pool.length) % pool.length] : null;
    const nextCityId = hasNav ? pool[(curPoolIdx + 1) % pool.length] : null;
    const prevCity = prevCityId ? this.engine.cityMap.get(prevCityId) : null;
    const nextCity = nextCityId ? this.engine.cityMap.get(nextCityId) : null;

    const fullTitle =
      city.province === city.name ? city.name : `${city.province} ${city.name}`;

    let activeIdx = 0;

    const render = () => {
      const cur = items[activeIdx];
      this.overlay.innerHTML = `
        <div class="modal-card modal-card--wide showcase-modal">
          <div class="modal-header showcase-header">
            <div class="showcase-title-group">
              <span class="showcase-emoji">${trait.emoji}</span>
              <div>
                <div class="modal-kicker">🖼️ 도시 사진관 · ${city.province}</div>
                <h2 class="modal-title">${fullTitle}</h2>
              </div>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="photo-stage">
            <img
              id="showcase-hero-img"
              class="photo-hero"
              src="${cur.url}"
              alt="${cur.title}"
              onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'"
            />
            <div class="photo-overlay-top">
              <span class="photo-tag">📸 ${cur.title}</span>
              <span class="photo-counter">${activeIdx + 1} / ${items.length}</span>
            </div>
            ${
              items.length > 1
                ? `
              <button id="btn-photo-prev" class="photo-nav photo-nav--prev" type="button" aria-label="이전 사진">◀</button>
              <button id="btn-photo-next" class="photo-nav photo-nav--next" type="button" aria-label="다음 사진">▶</button>
            `
                : ''
            }
            <div class="photo-caption-bar">${cur.caption}</div>
          </div>

          ${
            items.length > 1
              ? `
            <div class="photo-filmstrip">
              ${items
                .map(
                  (it, i) => `
                <button type="button" class="film-thumb ${i === activeIdx ? 'active' : ''}" data-photo-idx="${i}">
                  <img src="${it.url}" alt="${it.title}" onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'" />
                  <span>${it.title}</span>
                </button>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }

          <div class="showcase-nickname">✨ "${trait.nickname}"</div>
          <p class="showcase-story">${trait.story}</p>

          <div class="showcase-infographic">
            <div class="info-tile">
              <div class="info-tile-label">🎁 대표 자랑거리</div>
              <div class="spec-chip-list">
                ${specTags.map((t) => `<span class="spec-chip">#${t}</span>`).join('')}
              </div>
            </div>
            <div class="info-tile">
              <div class="info-tile-label">⛰️ 땅의 생김새 (${city.tileCount}칸)</div>
              <div class="terrain-bar" title="높은 산 ${pctMtn}% · 언덕 ${pctHill}% · 들판 ${pctFlat}%">
                ${pctMtn > 0 ? `<span class="tbar-mtn" style="width:${pctMtn}%"></span>` : ''}
                ${pctHill > 0 ? `<span class="tbar-hill" style="width:${pctHill}%"></span>` : ''}
                ${pctFlat > 0 ? `<span class="tbar-flat" style="width:${pctFlat}%"></span>` : ''}
              </div>
              <div class="terrain-bar-legend">
                <span>산 ${pctMtn}%</span>
                <span>언덕 ${pctHill}%</span>
                <span>들판 ${pctFlat}%</span>
              </div>
            </div>
            <div class="info-tile">
              <div class="info-tile-label">🌟 내 도시 보너스</div>
              <div class="info-bonus-val">${bonusText}</div>
            </div>
          </div>

          <div class="photo-credit">
            📷 출처: ${cur.credit} (${cur.license})
            ${
              cur.sourceUrl
                ? ` · <a href="${cur.sourceUrl}" target="_blank" rel="noopener noreferrer">원본 정보 보기</a>`
                : ''
            }
          </div>

          <div class="modal-footer modal-footer--split">
            <div class="showcase-city-nav">
              ${
                prevCity
                  ? `<button id="btn-prev-city" class="civ-btn" type="button">◀ ${prevCity.shortName}</button>`
                  : ''
              }
              ${
                nextCity
                  ? `<button id="btn-next-city" class="civ-btn" type="button">${nextCity.shortName} ▶</button>`
                  : ''
              }
            </div>
            <button id="btn-showcase-close" class="game-btn game-btn--primary" type="button">🗺️ 지도로 돌아가기</button>
          </div>
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('#btn-showcase-close')?.addEventListener('click', () => this.close());

      this.overlay.querySelector('#btn-photo-prev')?.addEventListener('click', () => {
        soundEngine.playClick();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        render();
      });
      this.overlay.querySelector('#btn-photo-next')?.addEventListener('click', () => {
        soundEngine.playClick();
        activeIdx = (activeIdx + 1) % items.length;
        render();
      });
      this.overlay.querySelectorAll('[data-photo-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          soundEngine.playClick();
          activeIdx = Number((btn as HTMLElement).dataset.photoIdx);
          render();
        });
      });

      this.overlay.querySelector('#btn-prev-city')?.addEventListener('click', () => {
        if (prevCity) {
          this.callbacks.onFlyToCity(prevCity.id);
          this.openCityShowcaseModal(prevCity, pool);
        }
      });
      this.overlay.querySelector('#btn-next-city')?.addEventListener('click', () => {
        if (nextCity) {
          this.callbacks.onFlyToCity(nextCity.id);
          this.openCityShowcaseModal(nextCity, pool);
        }
      });
    };

    render();

    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (items.length <= 1) return;
      if (e.key === 'ArrowLeft') {
        soundEngine.playClick();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        render();
      } else if (e.key === 'ArrowRight') {
        soundEngine.playClick();
        activeIdx = (activeIdx + 1) % items.length;
        render();
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }

  /**
   * VS Mode Setup Modal: choose AI General, target city count, starting capital & color.
   */
  public openVsSetupModal(allowClose = true): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const saved = this.vsEngine.getState();
    let selectedDifficulty: VsDifficulty = saved?.difficulty ?? 'tiger';
    let selectedTarget: number = saved?.targetCities ?? 30;
    let selectedColor = saved?.empireColorId ?? 'blue';
    let selectedCapital = saved?.playerCapitalId ?? '서울특별시_서울특별시';

    const starterButtonsHtml = RECOMMENDED_STARTERS.map((cid) => {
      const c = this.engine.cityMap.get(cid);
      if (!c) return '';
      const tr = getCityTrait(cid);
      return `<button type="button" class="starter-chip ${cid === selectedCapital ? 'active' : ''}" data-cap="${cid}">
        <span>${tr.emoji}</span> ${c.shortName}
      </button>`;
    }).join('');

    const allCityOptions = [...this.engine.cities]
      .sort((a, b) => a.province.localeCompare(b.province, 'ko') || a.name.localeCompare(b.name, 'ko'))
      .map(
        (c) =>
          `<option value="${c.id}" ${c.id === selectedCapital ? 'selected' : ''}>${c.province} ${c.name}</option>`
      )
      .join('');

    const updateOppositePreview = () => {
      const oppId = this.vsEngine.pickOppositeAiCapital(selectedCapital);
      const oppCity = this.engine.cityMap.get(oppId);
      const gen = AI_GENERALS[selectedDifficulty];
      const el = this.overlay.querySelector('#vs-opp-preview');
      if (el && oppCity) {
        const pCity = this.engine.cityMap.get(selectedCapital);
        el.innerHTML = `📍 내 수도 <strong>${pCity?.shortName ?? ''}</strong> 출발 ⚔️ 반대편 <strong>${oppCity.province} ${oppCity.name}</strong>에서 ${gen.emoji} <strong>${gen.name}</strong> 동시 출발!`;
      }
    };

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">⚔️ 한반도 땅따먹기 라이벌전</div>
            <h2 class="modal-title">AI 장군과 지리 대결 준비!</h2>
          </div>
          ${allowClose ? '<button class="modal-close" type="button" aria-label="닫기">✕</button>' : ''}
        </div>

        <div id="community-badge-vs" class="community-badge hidden" aria-live="polite"></div>

        ${
          saved && !saved.winner
            ? `
          <div class="resume-banner resume-banner--vs">
            <div>
              <div class="resume-title">⚔️ 진행 중인 AI 대결이 있어요! (${AI_GENERALS[saved.difficulty].emoji} ${AI_GENERALS[saved.difficulty].name})</div>
              <div class="resume-meta">${saved.turn}턴 · 내 땅 <strong>${saved.playerCityIds.length}</strong>곳 vs AI <strong>${saved.aiCityIds.length}</strong>곳 (목표 ${saved.targetCities}곳)</div>
            </div>
            <button id="btn-resume-vs" class="game-btn game-btn--vs" type="button">▶ 대결 이어하기</button>
          </div>
        `
            : ''
        }

        <div class="start-form">
          <label class="form-label">
            1. 대결할 AI 장군을 골라 주세요 (보통 이상은 4지선다 진검승부!)
            <div class="vs-general-grid">
              ${(['turtle', 'tiger', 'eagle', 'dragon'] as VsDifficulty[])
                .map((diff) => {
                  const g = AI_GENERALS[diff];
                  return `
                    <button type="button" class="vs-general-card ${diff === 'dragon' ? 'vs-general-card--legend' : ''} ${diff === selectedDifficulty ? 'active' : ''}" data-diff="${diff}">
                      <div class="vs-general-top">
                        <span class="vs-general-emoji">${g.emoji}</span>
                        <div>
                          <div class="vs-general-name">${g.name}</div>
                          <div class="vs-general-badge">${g.badge}</div>
                        </div>
                      </div>
                      <p class="vs-general-desc">${g.desc}</p>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </label>

          <label class="form-label">
            2. 승리 목표를 골라 주세요 (🏴 적 수도를 함락해도 단번에 승리!)
            <div class="vs-target-grid">
              ${VS_TARGET_PRESETS.map(
                (t) => `
                  <button type="button" class="vs-target-btn ${t.count === selectedTarget ? 'active' : ''}" data-target="${t.count}">
                    <span class="vs-target-title">${t.emoji} ${t.label}</span>
                    <span class="vs-target-sub">${t.sub}</span>
                  </button>
                `
              ).join('')}
            </div>
          </label>

          <label class="form-label">
            3. 내 문명 깃발 색깔
            <div class="color-swatch-row">
              ${EMPIRE_COLOR_PRESETS.map(
                (p) => `
                  <button type="button" class="color-chip ${p.id === selectedColor ? 'active' : ''}" data-color="${p.id}">
                    <span class="color-dot" style="background:${p.fill};border-color:${p.border}"></span>
                    ${p.name}
                  </button>
                `
              ).join('')}
            </div>
          </label>

          <label class="form-label">
            4. 내 시작 거점(수도) 고르기
            <div class="starter-grid">${starterButtonsHtml}</div>
            <select id="vs-capital-select" class="form-select">${allCityOptions}</select>
          </label>

          <div id="vs-opp-preview" class="vs-opp-preview"></div>
        </div>

        <div class="modal-footer">
          <button id="btn-start-new-vs" class="game-btn game-btn--vs" type="button">
            ⚔️ 새 AI 대결 시작하기!
          </button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.bindCommunityBadge('community-badge-vs');
    updateOppositePreview();

    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#btn-resume-vs')?.addEventListener('click', () => {
      if (saved) {
        soundEngine.playBattleHorn();
        this.close();
        this.callbacks.onVsStartOrResume(saved.playerCapitalId);
      }
    });

    this.overlay.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playClick();
        selectedDifficulty = (btn as HTMLElement).dataset.diff as VsDifficulty;
        this.overlay.querySelectorAll('[data-diff]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateOppositePreview();
      });
    });

    this.overlay.querySelectorAll('[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playClick();
        selectedTarget = Number((btn as HTMLElement).dataset.target);
        this.overlay.querySelectorAll('[data-target]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlay.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playClick();
        selectedColor = (btn as HTMLElement).dataset.color || 'blue';
        this.overlay.querySelectorAll('[data-color]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    const selectEl = this.overlay.querySelector('#vs-capital-select') as HTMLSelectElement;
    this.overlay.querySelectorAll('[data-cap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playClick();
        selectedCapital = (btn as HTMLElement).dataset.cap || selectedCapital;
        selectEl.value = selectedCapital;
        this.overlay.querySelectorAll('[data-cap]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateOppositePreview();
      });
    });

    selectEl.addEventListener('change', () => {
      selectedCapital = selectEl.value;
      this.overlay.querySelectorAll('[data-cap]').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.cap === selectedCapital);
      });
      updateOppositePreview();
    });

    this.overlay.querySelector('#btn-start-new-vs')?.addEventListener('click', () => {
      const playerName = this.engine.getState()?.playerName || '지리 탐험가';
      const st = this.vsEngine.startNewMatch({
        playerName,
        empireColorId: selectedColor,
        playerCapitalId: selectedCapital,
        difficulty: selectedDifficulty,
        targetCities: selectedTarget,
      });
      soundEngine.playBattleHorn();
      this.close();
      this.callbacks.onVsStartOrResume(st.playerCapitalId);
      const gen = AI_GENERALS[st.difficulty];
      const aiCap = this.engine.cityMap.get(st.aiCapitalId);
      this.showToast(
        `⚔️ ${gen.emoji} ${gen.name}과(와) 대결 시작!`,
        `반대편 ${aiCap?.shortName ?? ''}에서 AI가 출발했어요! 먼저 ${st.targetCities}곳을 차지하세요!`,
        'gold'
      );
    });
  }

  /**
   * Neutral city conquest modal in VS Mode (same gentle quiz discount system).
   */
  public openVsNeutralConquestModal(city: CityMeta): void {
    this.clearKeyHandler();
    const state = this.vsEngine.getState();
    if (!state || state.winner) return;

    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const cost = this.vsEngine.getConquestCost(city.id);
    const trait = getCityTrait(city.id);

    if (cost.lockedByTech) {
      const tech = TECH_TREE.find((t) => t.id === cost.lockedByTech);
      this.overlay.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">⛵ 바다 건너 섬 지역</div>
              <h2 class="modal-title">${city.province} ${city.name}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>
          <p class="modal-lead">
            <strong>${city.name}</strong>에 가려면 먼저 <strong>${tech?.emoji} ${tech?.name}</strong> 기술을 배워야 해요!
          </p>
          <div class="modal-footer">
            <button id="btn-go-vs-tech" class="game-btn game-btn--gold" type="button">🔬 기술 연구소 열기</button>
            <button class="civ-btn modal-close-btn" type="button">닫기</button>
          </div>
        </div>
      `;
      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('.modal-close-btn')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('#btn-go-vs-tech')?.addEventListener('click', () => {
        this.openTechModal(true);
      });
      return;
    }

    const hardMode = this.vsEngine.isHardQuizMode();
    const quiz = generateCityQuiz(city, this.engine.cities, { hardMode });
    let usedHint = false;
    let answered = false;

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--quiz">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🧭 중립 도시 빠르게 선점하기 · 내 개척력 ⚡ ${state.ep}</div>
            <h2 class="modal-title">${city.province} ${city.name}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="cost-compare-bar">
          <div class="cost-pill cost-pill--quiz">
            <span>🎓 퀴즈 맞히면</span>
            <strong>⚡ ${cost.quizEp}</strong>
            <small>+💰6 ⭐+3</small>
          </div>
          <div class="cost-pill">
            <span>🚩 그냥 개척</span>
            <strong>⚡ ${cost.baseEp}</strong>
            <small>보너스 없음</small>
          </div>
        </div>

        <div class="quiz-box">
          <div class="quiz-prompt">${quiz.prompt}</div>
          <div id="vs-hint-box" class="hint-card hidden">
            <div class="hint-card-title">📖 지리 이야기 힌트</div>
            <p>${trait.story}</p>
          </div>
          <div class="quiz-options">
            ${quiz.options
              .map(
                (opt, idx) => `
                  <button type="button" class="quiz-option" data-idx="${idx}">
                    <span class="quiz-option-num">${idx + 1}</span>
                    <div>
                      <div class="quiz-option-label">${opt.label}</div>
                      <div class="quiz-option-sub">${opt.sublabel}</div>
                    </div>
                  </button>
                `
              )
              .join('')}
          </div>
          <div id="vs-quiz-feedback" class="quiz-feedback hidden"></div>
        </div>

        <div class="modal-footer modal-footer--split">
          <button id="btn-vs-hint" class="civ-btn" type="button" ${hardMode && state.gold < 8 ? 'disabled' : ''}>
            ${hardMode ? '💡 지리 힌트 보기 (💰8)' : '💡 지리 힌트 보기'}
          </button>
          <button id="btn-vs-normal" class="game-btn" type="button" ${state.ep < cost.baseEp ? 'disabled' : ''}>
            🚩 그냥 개척 (⚡${cost.baseEp})
          </button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#btn-vs-hint')?.addEventListener('click', () => {
      if (!this.vsEngine.spendHintGold(8)) return;
      usedHint = true;
      soundEngine.playHint();
      this.callbacks.onGameStateChanged();
      this.overlay.querySelector('#vs-hint-box')?.classList.remove('hidden');
      const btn = this.overlay.querySelector('#btn-vs-hint') as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
    });

    this.overlay.querySelector('#btn-vs-normal')?.addEventListener('click', () => {
      const outcome = this.vsEngine.conquerNeutralCity(city.id, 'normal');
      if (outcome) {
        this.close();
        this.callbacks.onVsConquestComplete(outcome);
      }
    });

    const pickOption = (idx: number) => {
      if (answered) return;
      const opt = quiz.options[idx];
      if (!opt) return;
      answered = true;
      const fb = this.overlay.querySelector('#vs-quiz-feedback') as HTMLElement;
      this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
        (b as HTMLButtonElement).disabled = true;
        if (quiz.options[i].isCorrect) b.classList.add('correct');
        else if (i === idx) b.classList.add('wrong');
      });

      if (opt.isCorrect) {
        soundEngine.playQuizCorrect();
        const canAfford = this.vsEngine.getState()!.ep >= cost.quizEp;
        fb.classList.remove('hidden');
        fb.classList.add('quiz-feedback--ok');
        fb.innerHTML = `
          <div class="quiz-fb-title">🎉 정답이에요! ${quiz.explanation}</div>
          <div class="quiz-fb-actions">
            ${
              canAfford
                ? `<button id="btn-vs-claim" class="game-btn game-btn--gold" type="button">🚩 ⚡${cost.quizEp}으로 내 땅 만들기!</button>`
                : `<span class="quiz-ep-warn">개척력이 조금 부족해요(필요 ⚡${cost.quizEp}). [다음 턴]을 눌러 에너지를 모아 보세요!</span>`
            }
          </div>
        `;
        fb.querySelector('#btn-vs-claim')?.addEventListener('click', () => {
          const outcome = this.vsEngine.conquerNeutralCity(
            city.id,
            usedHint ? 'quiz_with_hint' : 'quiz_no_hint'
          );
          if (outcome) {
            this.close();
            this.callbacks.onVsConquestComplete(outcome);
          }
        });
      } else {
        soundEngine.playQuizWrong();
        const penalty = this.vsEngine.applyNeutralQuizWrongPenalty();
        this.callbacks.onGameStateChanged();
        fb.classList.remove('hidden');
        fb.classList.add('quiz-feedback--err');
        fb.innerHTML = hardMode
          ? `
            <div class="quiz-fb-title">😮 오답이에요! (개척력 ⚡-${penalty} · 콤보 초기화) ${quiz.explanation}</div>
            <div class="quiz-fb-actions">
              <button id="btn-vs-close-wrong" class="civ-btn" type="button">확인 (다시 준비하기)</button>
            </div>
          `
          : `
            <div class="quiz-fb-title">😊 아쉽지만 좋은 공부였어요! ${quiz.explanation}</div>
            <div class="quiz-fb-actions">
              <button id="btn-vs-retry" class="civ-btn" type="button">🔄 다시 도전</button>
            </div>
          `;
        fb.querySelector('#btn-vs-retry')?.addEventListener('click', () => {
          this.openVsNeutralConquestModal(city);
        });
        fb.querySelector('#btn-vs-close-wrong')?.addEventListener('click', () => {
          this.close();
        });
      }
    };

    this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => pickOption(Number((btn as HTMLElement).dataset.idx)));
    });

    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (answered) return;
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        pickOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }

  /**
   * Border Geography Duel Modal:
   * - Regular AI city: 1 Geography Quiz to capture directly from the AI.
   * - AI Capital: 2-stage Boss Geography Duel for an instant dramatic Capital Capture Victory!
   */
  public openVsDuelModal(city: CityMeta): void {
    this.clearKeyHandler();
    const state = this.vsEngine.getState();
    if (!state || state.winner) return;

    soundEngine.setDucked(true);
    soundEngine.playBattleHorn();

    const gen = this.vsEngine.getGeneral();
    const cost = this.vsEngine.getConquestCost(city.id);
    const isAiCapital = city.id === state.aiCapitalId;
    const isAiFortified = this.vsEngine.isAiCityFortified(city.id);
    const hardMode = this.vsEngine.isHardQuizMode();
    const totalStages = this.vsEngine.getDuelStages(city.id);
    let stage = 1;

    const renderStage = () => {
      this.clearKeyHandler();
      const curState = this.vsEngine.getState()!;
      const canAfford = curState.ep >= cost.quizEp;

      // Multi-stage duels pick distinct AI cities for rounds 2+
      const otherAiIds = curState.aiCityIds.filter((id) => id !== city.id);
      const quizCity =
        stage >= 2 && otherAiIds.length > 0
          ? this.engine.cityMap.get(otherAiIds[(stage - 2) % otherAiIds.length]) || city
          : city;
      const quiz = generateCityQuiz(quizCity, this.engine.cities, { hardMode });
      let answered = false;

      this.overlay.innerHTML = `
        <div class="modal-card modal-card--quiz modal-card--duel">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">
                ${
                  isAiCapital
                    ? `🏴 적 수도 최종 결전 (${stage}/${totalStages} 라운드!)`
                    : isAiFortified
                      ? `🛡️ 적 성벽 돌파 결전 (${stage}/${totalStages} 라운드!)`
                      : `⚔️ 국경 지리 결투 vs ${gen.emoji} ${gen.name}`
                }
              </div>
              <h2 class="modal-title">${city.province} ${city.name} 빼앗기!</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="duel-banner ${isAiCapital || isAiFortified ? 'duel-banner--boss' : ''}">
            ${
              isAiCapital
                ? `👑 <strong>역전 찬스!</strong> ${totalStages}문제를 연속으로 맞히면 <strong>${gen.name}의 수도</strong>를 함락하고 단번에 대승리해요!`
                : isAiFortified
                  ? `🛡️ <strong>${gen.name}이(가) 성벽을 쌓은 도시예요!</strong> 2연속 퀴즈를 돌파하면 성벽을 무너뜨리고 점령해요!`
                  : `⚔️ 지리 퀴즈를 맞히면 <strong>⚡ 개척력 ${cost.quizEp}</strong>으로 ${gen.emoji} ${gen.name}의 땅을 바로 빼앗아요!`
            }
          </div>

          ${
            !canAfford
              ? `
            <div class="quiz-feedback quiz-feedback--err">
              <div class="quiz-fb-title">⚡ 개척력이 부족해요! (현재 ⚡${curState.ep} / 필요 ⚡${cost.quizEp})</div>
              <p>먼저 [▶️ 다음 턴]을 눌러 개척력을 모은 뒤 다시 결투를 신청해 보세요!</p>
            </div>
            <div class="modal-footer">
              <button class="civ-btn modal-close-btn" type="button">돌아가기</button>
            </div>
          `
              : `
            <div class="quiz-box">
              <div class="quiz-prompt">${quiz.prompt}</div>
              <div class="quiz-options">
                ${quiz.options
                  .map(
                    (opt, idx) => `
                      <button type="button" class="quiz-option" data-idx="${idx}">
                        <span class="quiz-option-num">${idx + 1}</span>
                        <div>
                          <div class="quiz-option-label">${opt.label}</div>
                          <div class="quiz-option-sub">${opt.sublabel}</div>
                        </div>
                      </button>
                    `
                  )
                  .join('')}
              </div>
              <div id="duel-feedback" class="quiz-feedback hidden"></div>
            </div>
          `
          }
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('.modal-close-btn')?.addEventListener('click', () => this.close());

      if (!canAfford) return;

      const pickOption = (idx: number) => {
        if (answered) return;
        const opt = quiz.options[idx];
        if (!opt) return;
        answered = true;

        const fb = this.overlay.querySelector('#duel-feedback') as HTMLElement;
        this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
          (b as HTMLButtonElement).disabled = true;
          if (quiz.options[i].isCorrect) b.classList.add('correct');
          else if (i === idx) b.classList.add('wrong');
        });

        if (opt.isCorrect) {
          soundEngine.playQuizCorrect();
          if (stage < totalStages) {
            fb.classList.remove('hidden');
            fb.classList.add('quiz-feedback--ok');
            fb.innerHTML = `
              <div class="quiz-fb-title">🔥 ${stage}라운드 돌파! ${quiz.explanation}</div>
              <div class="quiz-fb-actions">
                <button id="btn-next-boss-stage" class="game-btn game-btn--vs" type="button">⚔️ 다음 ${stage + 1}/${totalStages}라운드 도전!</button>
              </div>
            `;
            fb.querySelector('#btn-next-boss-stage')?.addEventListener('click', () => {
              stage += 1;
              renderStage();
            });
          } else {
            const outcome = this.vsEngine.resolvePlayerDuel(
              city.id,
              true,
              totalStages,
              totalStages
            );
            fb.classList.remove('hidden');
            fb.classList.add('quiz-feedback--ok');
            fb.innerHTML = `
              <div class="quiz-fb-title">🎉 결투 대승리! ${quiz.explanation}</div>
              <div class="quiz-fb-actions">
                <button id="btn-finish-duel" class="game-btn game-btn--gold" type="button">
                  ${isAiCapital ? '👑 적 수도 함락! 승리 확인하기' : '🚩 내 땅으로 편입하기!'}
                </button>
              </div>
            `;
            fb.querySelector('#btn-finish-duel')?.addEventListener('click', () => {
              this.close();
              if (outcome) this.callbacks.onVsConquestComplete(outcome);
            });
          }
        } else {
          soundEngine.playQuizWrong();
          this.vsEngine.resolvePlayerDuel(city.id, false, stage - 1, stage);
          this.callbacks.onGameStateChanged();
          fb.classList.remove('hidden');
          fb.classList.add('quiz-feedback--err');
          fb.innerHTML = `
            <div class="quiz-fb-title">🛡️ ${gen.emoji} ${gen.name}이(가) 방어에 성공했어요! (정찰비 ⚡-5)</div>
            <p style="margin:6px 0 0;font-size:13px;">${quiz.explanation}</p>
            <div class="quiz-fb-actions">
              <button id="btn-duel-close" class="civ-btn" type="button">다음 기회에 다시 도전!</button>
            </div>
          `;
          fb.querySelector('#btn-duel-close')?.addEventListener('click', () => this.close());
        }
      };

      this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
        btn.addEventListener('click', () => pickOption(Number((btn as HTMLElement).dataset.idx)));
      });

      this.activeKeyHandler = (e: KeyboardEvent) => {
        if (answered) return;
        if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
          pickOption(Number(e.key) - 1);
        }
      };
      window.addEventListener('keydown', this.activeKeyHandler);
    };

    renderStage();
  }

  /**
   * Fair Player Defense Quiz Modal when AI challenges a player border city on AI's turn.
   */
  public openVsDefenseModal(challenge: AiChallengeEvent, onFinished: () => void): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playBattleHorn();

    const { targetCity, general } = challenge;
    const quiz = generateCityQuiz(targetCity, this.engine.cities, {
      hardMode: this.vsEngine.isHardQuizMode(),
    });
    let answered = false;

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--quiz modal-card--defense">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🛡️ 우리 도시 방어 퀴즈 찬스!</div>
            <h2 class="modal-title">${general.emoji} ${general.name}의 도전! — ${targetCity.name}</h2>
          </div>
        </div>

        <div class="duel-banner duel-banner--defense">
          🛡️ <strong>${general.name}</strong>이(가) 우리 땅 <strong>${targetCity.name}</strong>에 도전장을 보냈어요!
          지리 퀴즈 1문제를 맞히면 완벽하게 지켜내고 <strong>💰+15 · ⭐+2</strong> 보너스까지 받아요!
        </div>

        <div class="quiz-box">
          <div class="quiz-prompt">${quiz.prompt}</div>
          <div class="quiz-options">
            ${quiz.options
              .map(
                (opt, idx) => `
                  <button type="button" class="quiz-option" data-idx="${idx}">
                    <span class="quiz-option-num">${idx + 1}</span>
                    <div>
                      <div class="quiz-option-label">${opt.label}</div>
                      <div class="quiz-option-sub">${opt.sublabel}</div>
                    </div>
                  </button>
                `
              )
              .join('')}
          </div>
          <div id="defense-feedback" class="quiz-feedback hidden"></div>
        </div>

        <div class="modal-footer">
          <button id="btn-defense-yield" class="civ-btn" type="button">🏳️ 이번엔 양보하기</button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.canDismissOverlay = false; // Prevent Esc / backdrop click from bypassing AI attack!

    const conclude = (defended: boolean) => {
      const res = this.vsEngine.resolveDefenseQuiz(targetCity.id, defended);
      this.callbacks.onGameStateChanged();
      if (defended) {
        soundEngine.playDefenseWin();
        this.showToast(
          `🛡️ ${targetCity.name} 완벽 방어 성공!`,
          `보너스 💰+${res.bonusGold} ⭐+${res.bonusStars}을 받았어요!`,
          'success'
        );
        if (res.comboFeverTriggered) {
          soundEngine.playComboFever();
          this.showToast(
            `🔥 ${res.comboStreak}연속 지리 박사 피버!`,
            `보너스 ⚡개척력 +10 · ⭐별 +3 즉시 충전!`,
            'gold'
          );
        }
      } else {
        this.showToast(
          `🚩 ${targetCity.name}을(를) 내어주었어요`,
          `곧바로 반격 지리 결투로 되찾아 올 수 있어요!`,
          'info'
        );
      }
      this.close();
      onFinished();
      if (res.winner) {
        this.openVsResultModal();
      }
    };

    this.overlay.querySelector('#btn-defense-yield')?.addEventListener('click', () => {
      if (!answered) {
        answered = true;
        conclude(false);
      }
    });

    const pickOption = (idx: number) => {
      if (answered) return;
      const opt = quiz.options[idx];
      if (!opt) return;
      answered = true;

      const fb = this.overlay.querySelector('#defense-feedback') as HTMLElement;
      this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
        (b as HTMLButtonElement).disabled = true;
        if (quiz.options[i].isCorrect) b.classList.add('correct');
        else if (i === idx) b.classList.add('wrong');
      });

      if (opt.isCorrect) {
        soundEngine.playDefenseWin();
        fb.classList.remove('hidden');
        fb.classList.add('quiz-feedback--ok');
        fb.innerHTML = `
          <div class="quiz-fb-title">🛡️ 방어 대성공! ${quiz.explanation}</div>
          <div class="quiz-fb-actions">
            <button id="btn-def-ok" class="game-btn game-btn--gold" type="button">🎉 계속 탐험하기!</button>
          </div>
        `;
        fb.querySelector('#btn-def-ok')?.addEventListener('click', () => conclude(true));
      } else {
        soundEngine.playQuizWrong();
        fb.classList.remove('hidden');
        fb.classList.add('quiz-feedback--err');
        fb.innerHTML = `
          <div class="quiz-fb-title">😮 아쉬워요! ${quiz.explanation}</div>
          <div class="quiz-fb-actions">
            <button id="btn-def-fail" class="civ-btn" type="button">확인 (반격 준비하기)</button>
          </div>
        `;
        fb.querySelector('#btn-def-fail')?.addEventListener('click', () => conclude(false));
      }
    };

    this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => pickOption(Number((btn as HTMLElement).dataset.idx)));
    });

    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (answered) return;
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        pickOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }

  /**
   * Celebratory Victory / Encouraging Rematch Modal when a VS match concludes.
   */
  public openVsResultModal(): void {
    this.clearKeyHandler();
    const state = this.vsEngine.getState();
    if (!state || !state.winner) return;

    soundEngine.setDucked(true);
    if (state.winner === 'player') soundEngine.playMasterFanfare();
    else soundEngine.playModalOpen();

    const gen = this.vsEngine.getGeneral();
    const isWin = state.winner === 'player';
    const acc =
      state.quizTotalCount > 0
        ? Math.round((state.quizCorrectCount / state.quizTotalCount) * 100)
        : 100;

    const reasonText =
      state.winReason === 'capital_capture'
        ? isWin
          ? `🏴 ${gen.emoji} ${gen.name}의 수도를 함락하고 극적인 역전 대승리를 거두었어요!`
          : `${gen.emoji} ${gen.name}에게 수도를 내어주었어요. 다시 도전해 설욕해 봐요!`
        : isWin
          ? `🚩 목표인 ${state.targetCities}개 시·군을 ${gen.name}보다 먼저 차지했어요!`
          : `${gen.emoji} ${gen.name}이(가) 먼저 ${state.targetCities}곳을 차지했어요. 다음 판엔 꼭 이길 수 있어요!`;

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">${isWin ? '🏆 한반도 지리 대결 승리!' : '🔥 아쉬운 승부!'}</div>
            <h2 class="modal-title">${isWin ? `축하해요! ${gen.emoji} ${gen.name}을(를) 이겼어요!` : `${gen.emoji} ${gen.name}과(와) 멋진 승부였어요!`}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <p class="modal-lead">${reasonText}</p>

        <div class="vs-result-stats">
          <div class="vs-stat-card">
            <div class="vs-stat-val">🚩 ${state.playerCityIds.length} vs ${state.aiCityIds.length}</div>
            <div class="vs-stat-lbl">최종 영토 (목표 ${state.targetCities}곳)</div>
          </div>
          <div class="vs-stat-card">
            <div class="vs-stat-val">🗓️ ${state.turn}턴</div>
            <div class="vs-stat-lbl">총 진행 턴</div>
          </div>
          <div class="vs-stat-card">
            <div class="vs-stat-val">🎓 ${acc}%</div>
            <div class="vs-stat-lbl">지리 퀴즈 정답률</div>
          </div>
          <div class="vs-stat-card">
            <div class="vs-stat-val">⚔️ ${state.duelsWon}승 · 🛡️ ${state.defensesWon}방어</div>
            <div class="vs-stat-lbl">국경 결투 전적</div>
          </div>
        </div>

        <div class="modal-footer modal-footer--split">
          <button id="btn-vs-rematch" class="game-btn game-btn--vs" type="button">🔄 같은 장군과 재대결</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="btn-vs-change" class="game-btn game-btn--gold" type="button">🦅 다른 장군 도전</button>
            <button class="civ-btn modal-close-btn" type="button">🗺️ 지도 감상하기</button>
          </div>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('.modal-close-btn')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#btn-vs-rematch')?.addEventListener('click', () => {
      const next = this.vsEngine.startNewMatch({
        playerName: state.playerName,
        empireColorId: state.empireColorId,
        playerCapitalId: state.playerCapitalId,
        difficulty: state.difficulty,
        targetCities: state.targetCities,
      });
      soundEngine.playBattleHorn();
      this.close();
      this.callbacks.onVsStartOrResume(next.playerCapitalId);
    });

    this.overlay.querySelector('#btn-vs-change')?.addEventListener('click', () => {
      this.openVsSetupModal(true);
    });
  }

  /**
   * Gold Tactical Skills Modal ('⚡ 전술 작전실'):
   * Lets players spend surplus Gold on Express EP, Border City Fortification (🛡️), or AI Freeze (❄️).
   */
  public openVsTacticsModal(): void {
    this.clearKeyHandler();
    const state = this.vsEngine.getState();
    if (!state || state.winner) return;

    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const mount = () => {
      const st = this.vsEngine.getState();
      if (!st) return;
      const fortCandidates = this.vsEngine.getFortifiablePlayerCities();
      const teleId = st.telegraphedTargetId;
      const defaultFortId = fortCandidates[0]?.id ?? '';
      const expressCd = st.expressCooldown ?? 0;
      const freezeCd = st.freezeCooldown ?? 0;
      const isFrozen = (st.aiFrozenTurns ?? 0) > 0;
      const activeForts = Object.entries(st.fortifiedCities || {}).filter(([, t]) => t > 0);

      this.overlay.innerHTML = `
        <div class="modal-card modal-card--wide">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">⚡ 황금 전술 작전실 · AI와 대결</div>
              <h2 class="modal-title">보유 황금: 💰 ${st.gold} · 개척력: ⚡ ${st.ep}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          ${
            activeForts.length > 0
              ? `<div class="tactic-active-strip">🛡️ 현재 보호 중인 성곽: ${activeForts
                  .map(([cid, t]) => `<strong>${this.engine.cityMap.get(cid)?.shortName ?? cid}</strong>(${t}턴)`)
                  .join(' · ')}</div>`
              : ''
          }

          <div class="tactics-grid">
            ${VS_TACTICS.map((tac) => {
              const enoughGold = st.gold >= tac.costGold;
              const disabledReason =
                tac.id === 'express_ep' && expressCd > 0
                  ? `재사용 대기 중 (${expressCd}턴 남음)`
                  : tac.id === 'fortify_city' && fortCandidates.length === 0
                    ? '성벽을 쌓을 도시가 없어요'
                    : tac.id === 'beacon_freeze' && isFrozen
                      ? '이미 다음 턴 교란이 예약되었어요 ❄️'
                      : tac.id === 'beacon_freeze' && freezeCd > 0
                        ? `재사용 대기 중 (${freezeCd}턴 남음)`
                        : !enoughGold
                          ? `황금 부족 (💰${tac.costGold} 필요)`
                          : null;

              const fortSelectHtml =
                tac.id === 'fortify_city' && fortCandidates.length > 0
                  ? `<select id="tactic-fort-city" class="form-select tactic-select">
                      ${fortCandidates
                        .slice(0, 12)
                        .map(
                          (c) =>
                            `<option value="${c.id}" ${c.id === defaultFortId ? 'selected' : ''}>${
                              c.id === teleId ? '⚠️ [공격 예고] ' : ''
                            }${c.province} ${c.name}</option>`
                        )
                        .join('')}
                     </select>`
                  : '';

              return `
                <div class="tactic-card ${disabledReason ? 'tactic-card--disabled' : ''}">
                  <div class="tactic-head">
                    <span class="tactic-emoji">${tac.emoji}</span>
                    <div>
                      <div class="tactic-name">${tac.name}</div>
                      <div class="tactic-summary">${tac.summary}</div>
                    </div>
                  </div>
                  <p class="tactic-detail">${tac.detail}</p>
                  ${fortSelectHtml}
                  <button
                    type="button"
                    class="game-btn ${disabledReason ? '' : 'game-btn--gold'} tactic-use-btn"
                    data-tactic="${tac.id}"
                    ${disabledReason ? 'disabled' : ''}
                  >
                    ${disabledReason ?? `💰 황금 ${tac.costGold}으로 발동!`}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll('[data-tactic]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tid = (btn as HTMLElement).dataset.tactic as VsTacticId;
          const fortSelect = this.overlay.querySelector('#tactic-fort-city') as HTMLSelectElement | null;
          const res = this.vsEngine.useTacticalSkill(tid, fortSelect?.value);
          if (res.ok) {
            soundEngine.playTacticCast();
            this.callbacks.onGameStateChanged();
            this.showToast('⚡ 전술 작전 발동!', res.message, 'gold');
            if (res.targetCityId) {
              this.callbacks.onFlyToCity(res.targetCityId);
            }
            mount();
          }
        });
      });
    };

    mount();
  }
}
