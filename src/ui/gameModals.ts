import { getCityTrait } from '../data/cityTraits';
import { ConquestOutcome, GameEngine } from '../game/gameState';
import { generateCityQuiz } from '../game/quizEngine';
import { exportSaveAsJson, parseImportedSave } from '../game/saveManager';
import {
  EMPIRE_COLOR_PRESETS,
  RECOMMENDED_STARTERS,
  TECH_TREE,
  TechId,
} from '../game/seaRoutes';
import { CityMeta } from '../types';

export interface ModalCallbacks {
  onStartOrResume: (capitalId: string) => void;
  onGameStateChanged: () => void;
  onConquestComplete: (outcome: ConquestOutcome) => void;
  onFlyToCity: (cityId: string) => void;
}

export class GameModals {
  private overlay: HTMLDivElement;
  private toastContainer: HTMLDivElement;
  private engine: GameEngine;
  private callbacks: ModalCallbacks;

  constructor(engine: GameEngine, callbacks: ModalCallbacks) {
    this.engine = engine;
    this.callbacks = callbacks;

    this.overlay = document.createElement('div');
    this.overlay.id = 'game-modal-overlay';
    this.overlay.className = 'modal-overlay hidden';
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay && this.engine.getState()) {
        this.close();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.overlay.classList.contains('hidden') && this.engine.getState()) {
        this.close();
      }
    });
    document.body.appendChild(this.overlay);

    this.toastContainer = document.createElement('div');
    this.toastContainer.id = 'toast-container';
    document.body.appendChild(this.toastContainer);
  }

  public close(): void {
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

  public openStartModal(allowDismiss = false): void {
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
            <div class="modal-kicker">ATLAS CIVIL · 한국 지리 문명 정복 게임</div>
            <h2 class="modal-title">대한민국 지리 탐험을 시작해요!</h2>
          </div>
          ${allowDismiss && saved ? '<button class="modal-close" type="button" aria-label="닫기">✕</button>' : ''}
        </div>

        ${
          saved
            ? `
          <div class="resume-banner">
            <div>
              <div class="resume-title">▶️ 저장된 게임 이어하기</div>
              <div class="resume-meta">
                <strong>${saved.playerName}</strong> · 턴 ${saved.turn} · 정복 ${saved.ownedCityIds.length}/${this.engine.cities.length} 도시 · ⭐ ${saved.stars}
              </div>
            </div>
            <button id="btn-resume-game" class="game-btn game-btn--gold" type="button">이어하기</button>
          </div>
        `
            : ''
        }

        <div class="start-section">
          <div class="section-label">1. 탐험가 이름 & 문명 색상 고르기</div>
          <div class="start-row">
            <input id="input-player-name" class="modal-input" type="text" maxlength="14" value="${saved?.playerName || '지리 탐험가'}" placeholder="이름을 입력하세요" />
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
          <div class="section-label">2. 첫 시작 수도 선택 (전국 167개 시·군 중 어디든 가능!)</div>
          <div class="starter-selected">선택된 수도: <strong id="selected-capital-label">${capitalLabel}</strong></div>
          <div class="starter-search-wrap">
            <input id="starter-city-search" class="modal-input" type="search" placeholder="우리 동네 이름으로 검색 (예: 강릉, 경주, 성남, 해남, 제주...)" autocomplete="off" />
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
          <div class="save-io-group">
            <button id="btn-export-save" class="civ-btn" type="button">📤 세이브 백업(.json)</button>
            <label class="civ-btn file-btn">
              📥 세이브 불러오기
              <input id="input-import-save" type="file" accept="application/json" hidden />
            </label>
          </div>
          <button id="btn-start-new" class="game-btn game-btn--primary" type="button">🏰 이 도시에서 새 게임 시작!</button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');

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
      this.showToast('📤 세이브 백업 완료', 'JSON 파일이 다운로드되었어요!', 'info');
    });

    const importInput = this.overlay.querySelector('#input-import-save') as HTMLInputElement;
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      const bundle = parseImportedSave(text);
      if (!bundle) {
        this.showToast('불러오기 실패', '올바른 Atlas Civil 세이브 파일이 아니에요.', 'info');
        return;
      }
      this.engine.restoreImportedBundle(bundle.game, bundle.pokedex);
      this.callbacks.onGameStateChanged();
      this.showToast('📥 세이브 불러오기 성공!', '저장된 지리 탐험 기록을 복원했어요.', 'success');
      if (bundle.game) {
        this.close();
        this.callbacks.onStartOrResume(bundle.game.capitalId);
      }
    });

    this.overlay.querySelector('#btn-start-new')?.addEventListener('click', () => {
      const nameInput = this.overlay.querySelector('#input-player-name') as HTMLInputElement;
      const st = this.engine.startNewGame(nameInput.value, selectedColorId, selectedCapitalId);
      this.close();
      this.callbacks.onStartOrResume(st.capitalId);
      const tr = getCityTrait(selectedCapitalId);
      this.showToast(
        `${tr.emoji} 새 문명이 탄생했어요!`,
        `주변 빛나는 인접 도시를 클릭해 지리 퀴즈로 영토를 넓혀보세요.`,
        'gold'
      );
    });
  }

  public openConquestModal(city: CityMeta): void {
    const state = this.engine.getState();
    if (!state) return;

    const trait = getCityTrait(city.id);
    const cost = this.engine.getConquestCost(city.id);
    const cityFullName =
      city.province === city.name ? city.name : `${city.province} ${city.name}`;

    // Locked by sea tech? Guide player straight to Tech Tree
    if (cost.lockedByTech) {
      const tech = TECH_TREE.find((t) => t.id === cost.lockedByTech);
      this.overlay.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">⛵ 바다 건너 탐험 안내</div>
              <h2 class="modal-title">${trait.emoji} ${cityFullName}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>
          <p class="modal-lead">
            <strong>${city.name}</strong>은(는) 바다를 건너야 갈 수 있는 섬 지역이에요!<br/>
            먼저 <strong>${tech?.emoji} ${tech?.name}</strong> 기술을 연구하면 바닷길이 열려요.
          </p>
          <div class="hint-card">
            <div class="hint-card-title">💡 미리 보는 지리 상식</div>
            <p>${tech?.geoLesson || ''}</p>
          </div>
          <div class="modal-footer">
            <button id="btn-goto-tech" class="game-btn game-btn--gold" type="button">🔬 기술 연구 열기</button>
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

    const quiz = generateCityQuiz(city, this.engine.cities);
    let usedHint = false;
    let answered = false;
    let isCorrectAnswer = false;

    const renderActionFooter = () => {
      const st = this.engine.getState();
      if (!st) return '';
      if (!answered) {
        return `<div class="quiz-foot-tip">퀴즈를 맞히면 개척력이 <strong>${cost.baseEp}🌟 → ${cost.quizEp}🌟 (50% 할인!)</strong>으로 줄어요!</div>`;
      }
      const neededEp = isCorrectAnswer ? cost.quizEp : cost.baseEp;
      const canAfford = st.ep >= neededEp;
      const canConvert = st.gold >= 15;

      return `
        <div class="conquest-actions">
          ${
            canAfford
              ? `<button id="btn-confirm-conquer" class="game-btn game-btn--primary" type="button">
                  🚩 ${isCorrectAnswer ? '반값 할인 정복!' : '일반 개척으로 영토 편입'} (-${neededEp} 🌟)
                </button>`
              : `<div class="ep-shortage">
                  <span>개척력이 ${neededEp - st.ep}🌟 부족해요 (현재 ${st.ep}🌟)</span>
                  ${
                    canConvert
                      ? '<button id="btn-gold-boost" class="game-btn game-btn--gold" type="button">🪙 황금 15 → 🌟 개척력 +15 지원</button>'
                      : '<button id="btn-close-need-turn" class="civ-btn" type="button">닫고 다음 턴 수확하기</button>'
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
            <div class="modal-kicker">🧭 새 도시 탐험 & 지리 퀴즈</div>
            <h2 class="modal-title">${cityFullName}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="cost-strip">
          <span>기본 비용: <strong>${cost.baseEp} 🌟</strong></span>
          <span>퀴즈 정답 할인: <strong class="text-mint">${cost.quizEp} 🌟 (50% OFF)</strong></span>
          <span>내 개척력: <strong>${state.ep} 🌟</strong></span>
        </div>

        ${
          cost.hasMountainPenalty
            ? '<div class="mountain-warn">⛰️ 산악 비중이 높은 고산 지대예요! <strong>산악 개척술</strong>을 연구하면 비용이 크게 줄어듭니다.</div>'
            : ''
        }

        <div class="hint-toggle-row">
          <button id="btn-show-hint" class="civ-btn" type="button">💡 잘 모르겠어요! 지리 힌트 카드 먼저 보기</button>
          <span class="hint-note">노힌트 정답 시 황금 +15🪙 보너스!</span>
        </div>

        <div id="hint-card-box" class="hint-card hidden">
          <div class="hint-card-title">${trait.emoji} ${city.name} — ${trait.nickname}</div>
          <div class="hint-specialty">대표 키워드: ${trait.specialty}</div>
          <p>${trait.story}</p>
        </div>

        <div class="quiz-prompt">${quiz.prompt}</div>

        <div class="quiz-options" id="quiz-options">
          ${quiz.options
            .map(
              (opt, idx) => `
            <button type="button" class="quiz-option" data-idx="${idx}">
              <div class="quiz-opt-main">${opt.label}</div>
              <div class="quiz-opt-sub">${opt.sublabel}</div>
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
      hintBox.classList.remove('hidden');
      hintBtn.disabled = true;
      hintBtn.textContent = '📖 지리 힌트 카드를 확인했어요!';
    });

    const feedbackEl = this.overlay.querySelector('#quiz-feedback') as HTMLDivElement;
    const footerEl = this.overlay.querySelector('#quiz-footer') as HTMLDivElement;

    this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const idx = Number((btn as HTMLElement).dataset.idx);
        const picked = quiz.options[idx];
        isCorrectAnswer = picked.isCorrect;

        this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
          (b as HTMLButtonElement).disabled = true;
          if (quiz.options[i].isCorrect) b.classList.add('correct');
          else if (i === idx) b.classList.add('wrong');
        });

        hintBox.classList.remove('hidden');
        feedbackEl.classList.remove('hidden');
        feedbackEl.className = `quiz-feedback ${isCorrectAnswer ? 'quiz-feedback--ok' : 'quiz-feedback--miss'}`;
        feedbackEl.innerHTML = isCorrectAnswer
          ? `<strong>🎉 정답이에요! (${usedHint ? '황금 +8🪙 · 별 +2⭐' : '노힌트 대성공! 황금 +15🪙 · 별 +3⭐'})</strong><p>${quiz.explanation}</p>`
          : `<strong>💡 아쉽지만 좋은 공부였어요!</strong><p>${quiz.explanation}</p>`;

        footerEl.innerHTML = renderActionFooter();
        bindFooterEvents();
      });
    });
  }

  public openTechModal(): void {
    const state = this.engine.getState();
    if (!state) return;

    const renderBody = () => {
      const st = this.engine.getState()!;
      return `
        <div class="modal-card modal-card--wide">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">🔬 지리 · 교통 문명 기술 연구</div>
              <h2 class="modal-title">보유 황금: 🪙 ${st.gold}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="tech-grid">
            ${TECH_TREE.map((tech) => {
              const unlocked = this.engine.hasTech(tech.id);
              const reqMet = !tech.requires || this.engine.hasTech(tech.requires);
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
                  <div class="tech-effect">${tech.effectSummary}</div>
                  <p class="tech-lesson">${tech.geoLesson}</p>
                  <div class="tech-action">
                    ${
                      unlocked
                        ? '<span class="tech-done-badge">✓ 연구 완료</span>'
                        : !reqMet
                          ? `<span class="tech-lock-badge">🔒 선행 필요: ${reqDef?.name}</span>`
                          : `<button type="button" class="game-btn ${canBuy ? 'game-btn--gold' : ''}" data-tech="${tech.id}" ${canBuy ? '' : 'disabled'}>
                              🪙 ${tech.costGold} 황금으로 연구하기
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
          if (this.engine.unlockTech(tid)) {
            const def = TECH_TREE.find((t) => t.id === tid);
            this.callbacks.onGameStateChanged();
            this.showToast(`${def?.emoji} ${def?.name} 연구 완료!`, def?.effectSummary || '', 'gold');
            mount();
          }
        });
      });
    };

    mount();
  }

  public openPokedexModal(): void {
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
              <h2 class="modal-title">수집한 도시: ${discovered.size} / ${this.engine.cities.length} (${pct}%)</h2>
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
                      <div class="dex-story">아직 탐험하지 않은 도시예요. 지도에서 개척해 카드를 열어보세요!</div>
                    </div>
                  `;
                }
                return `
                  <div class="dex-card">
                    <div class="dex-card-head">
                      <span class="dex-emoji">${tr.emoji}</span>
                      <div>
                        <div class="dex-name">${c.name}</div>
                        <div class="dex-prov">${c.province}</div>
                      </div>
                      <button type="button" class="dex-fly-btn" data-fly="${c.id}" title="지도에서 위치 보기">📍</button>
                    </div>
                    <div class="dex-nick">${tr.nickname}</div>
                    <div class="dex-spec">${tr.specialty}</div>
                    <p class="dex-story">${tr.story}</p>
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
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.fly;
          if (cid) {
            this.close();
            this.callbacks.onFlyToCity(cid);
          }
        });
      });
    };

    mount();
  }
}
