(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  const $ = (id) => document.getElementById(id);

  // ==================== UI STATE ====================
  const ui = {
    screen: 'home',
    selectedRuleset: localStorage.getItem('hkmj_ruleset') || 'hk',
    selectedMode: localStorage.getItem('hkmj_mode') || 'skill',
    selectedCharId: localStorage.getItem('hkmj_char') || 'seer',
    playerName: localStorage.getItem('hkmj_name') || '雀神玩家',
    selectedStoryId: localStorage.getItem('hkmj_story_sel') || 'ch1',
    clearedStages: JSON.parse(localStorage.getItem('hkmj_story_cleared') || '[]'),
    storyUnlockAll: localStorage.getItem('hkmj_story_unlock_all') === 'true',
    charFilter: 'all',
    guideTab: 'skills',
    selectedTileId: null,
    riichiPickingMode: false,
    swapPickingMode: false,
    chowPickingMode: false,
    lastShownBannerSeq: 0,
    lastShownSkillSeq: 0,
    lastDiscardSeq: 0,
    lastRevealedRoundKey: null,
    winRevealActive: false,
    winRevealTimers: [],
    noticeTimer: null,
    publicState: null,
    privateHand: null
  };

  let net = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showNotice(msg, isError = false, duration = 4200) {
    const bar = $('notice-bar');
    bar.textContent = msg;
    bar.classList.toggle('error', isError);
    bar.classList.remove('hidden');
    if (ui.noticeTimer) clearTimeout(ui.noticeTimer);
    ui.noticeTimer = setTimeout(() => bar.classList.add('hidden'), duration);
  }

  function showScreen(name) {
    ui.screen = name;
    ['home', 'mode', 'characters', 'play', 'story', 'lobby', 'game'].forEach((s) => {
      const el = $(`screen-${s}`);
      if (el) el.classList.toggle('hidden', s !== name);
    });
    if (name !== 'game') {
      clearWinRevealOverlay();
      $('skill-toast-stack').innerHTML = '';
      $('callout-layer').innerHTML = '';
      $('skill-pick-overlay').classList.add('hidden');
      $('modal-result').classList.add('hidden');
      $('modal-match-end').classList.add('hidden');
    }
    if (name === 'home') renderHomeScreen();
    if (name === 'mode') renderModePage();
    if (name === 'characters') renderCharactersPage();
    if (name === 'play') renderPlayPage();
    if (name === 'story') renderStoryPage();
  }

  function isStageUnlocked(idx) {
    if (ui.storyUnlockAll || idx === 0) return true;
    const prev = HKMJ.STORY_STAGES[idx - 1];
    return prev && ui.clearedStages.includes(prev.id);
  }

  function markStageCleared(stageId) {
    if (!stageId) return;
    if (!ui.clearedStages.includes(stageId)) {
      ui.clearedStages.push(stageId);
      localStorage.setItem('hkmj_story_cleared', JSON.stringify(ui.clearedStages));
    }
  }

  // ==================== SCREEN 4B: STORY MODE CAMPAIGN ====================
  function renderStoryPage() {
    const isJP = ui.selectedRuleset === 'jp';
    $('btn-story-ruleset').textContent = isJP ? '🇯🇵 日本麻雀（點此切換）' : '🇭🇰 香港麻雀（點此切換）';
    $('btn-story-unlock-all').textContent = ui.storyUnlockAll ? '🔓 已解鎖全部章節' : '🔒 自由解鎖全部章節';
    $('story-progress-pill').textContent = `通關 ${ui.clearedStages.length}/${HKMJ.STORY_STAGES.length}`;

    $('story-stages-list').innerHTML = HKMJ.STORY_STAGES.map((st, idx) => {
      const unlocked = isStageUnlocked(idx);
      const cleared = ui.clearedStages.includes(st.id);
      const selected = st.id === ui.selectedStoryId;
      const oppImgs = st.opponents
        .map((id) => {
          const ch = HKMJ.getCharacter(id);
          return `<img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" class="${ch.isBoss ? 'boss-ring' : ''}" title="${escapeHtml(ch.name)}" />`;
        })
        .join('');
      const statusPill = cleared
        ? `<span class="pill pill-jade">✓ 已通關</span>`
        : !unlocked
        ? `<span class="pill">🔒 未解鎖</span>`
        : st.isBossStage
        ? `<span class="pill pill-crimson">⚔️ BOSS</span>`
        : `<span class="pill pill-gold">可挑戰</span>`;

      return `
        <button type="button" class="story-stage-item ${st.isBossStage ? 'is-boss' : ''} ${selected ? 'selected' : ''} ${
        !unlocked ? 'locked' : ''
      }" data-stage="${st.id}" ${!unlocked ? 'disabled' : ''}>
          <div style="min-width:0;">
            <div style="display:flex; align-items:center; gap:7px;">
              <strong style="font-size:15px; color:${st.isBossStage ? '#fdba74' : '#fff'};">${escapeHtml(st.chapter)}・${escapeHtml(st.title)}</strong>
              ${statusPill}
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">${escapeHtml(st.subtitle)}</div>
          </div>
          <div class="story-mini-avatars">${oppImgs}</div>
        </button>
      `;
    }).join('');

    $('story-stages-list').querySelectorAll('.story-stage-item:not(.locked)').forEach((btn) => {
      btn.onclick = () => {
        HKMJ.audio.playSelect();
        ui.selectedStoryId = btn.dataset.stage;
        localStorage.setItem('hkmj_story_sel', ui.selectedStoryId);
        renderStoryPage();
      };
    });

    const st = HKMJ.getStoryStage(ui.selectedStoryId);
    const myChar = HKMJ.getCharacter(ui.selectedCharId);
    const bossChar = st.bossId ? HKMJ.getCharacter(st.bossId) : null;

    const oppsHtml = st.opponents
      .map((id) => {
        const ch = HKMJ.getCharacter(id);
        return `
          <div class="story-opp-card ${ch.isBoss ? 'boss-card' : ''}">
            <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent};" />
            <div style="font-weight:900; font-size:13.5px;">${escapeHtml(ch.name)}</div>
            <div style="font-size:11px; color:${ch.accent};">${escapeHtml(ch.title)}</div>
            <span class="pill ${ch.isBoss ? 'pill-crimson' : 'pill-gold'}" style="font-size:10.5px;">${escapeHtml(ch.skillTag)}</span>
          </div>
        `;
      })
      .join('');

    const bossBoxHtml = bossChar
      ? `
        <div style="padding:12px 14px; border-radius:14px; background:linear-gradient(135deg, rgba(127,29,29,0.45), rgba(30,10,45,0.65)); border:1.5px solid ${bossChar.accent};">
          <div style="font-weight:900; font-size:14px; color:#fde047;">🔥 魔王專屬能力：${escapeHtml(bossChar.name)}・《${escapeHtml(bossChar.skillName)}》</div>
          <div style="font-size:12.8px; color:#f1f5f9; margin-top:4px; line-height:1.55;">${escapeHtml(bossChar.skillDesc)}</div>
        </div>`
      : '';

    $('story-stage-brief').innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
        <div>
          <span class="pill ${st.isBossStage ? 'pill-crimson' : 'pill-gold'}">${escapeHtml(st.chapter)}・東南兩圈半庄</span>
          <h3 style="font-family:var(--font-serif); font-size:24px; color:var(--gold-bright); margin-top:6px;">${escapeHtml(st.title)}</h3>
        </div>
        <span class="pill ${isJP ? 'pill-cyan' : 'pill-jade'}">${isJP ? '🇯🇵 日本麻雀' : '🇭🇰 香港麻雀'}</span>
      </div>
      <div style="font-size:13px; color:#d1fae5; padding:9px 12px; border-radius:10px; background:rgba(16,185,129,0.14); border:1px solid rgba(52,211,153,0.35);">
        🎯 <strong>過關條件：</strong>${escapeHtml(st.winConditionText)}
      </div>
      <div>
        <div class="form-label">本關對戰對手（技能全開）</div>
        <div class="story-opp-grid">${oppsHtml}</div>
      </div>
      ${bossBoxHtml}
      <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; border-radius:12px; background:rgba(0,0,0,0.28); border:1px solid rgba(255,255,255,0.1);">
        <div style="display:flex; align-items:center; gap:10px;">
          <img src="${myChar.avatar}" alt="${escapeHtml(myChar.name)}" style="width:42px; height:42px; border-radius:10px; border:1.8px solid ${myChar.accent};" />
          <div>
            <div style="font-size:13px; font-weight:800;">你的出戰主角：${escapeHtml(myChar.name)}</div>
            <div style="font-size:11.5px; color:${myChar.accent};">《${escapeHtml(myChar.skillName)}》・${escapeHtml(myChar.skillTag)}</div>
          </div>
        </div>
        <button id="btn-story-pick-char" class="btn btn-sm">更換主角</button>
      </div>
      <button id="btn-story-launch" class="btn btn-gold" style="padding:14px 20px; font-size:16.5px;">⚔️ 開始本章東南半庄對決</button>
    `;

    $('btn-story-pick-char').onclick = () => showScreen('characters');
    $('btn-story-launch').onclick = () => openStoryIntroModal(st);
  }

  function openStoryIntroModal(stage) {
    const modal = $('modal-story-intro');
    const card = $('modal-story-intro-card');
    const linesHtml = (stage.introDialogue || [])
      .map((line) => {
        const ch = HKMJ.getCharacter(line.speaker);
        return `
          <div class="dialogue-line" style="border-color:${ch.accent}66;">
            <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent};" />
            <div>
              <div style="font-weight:900; font-size:14.5px; color:${ch.accent};">${escapeHtml(ch.name)}（${escapeHtml(ch.title)}）</div>
              <div style="font-size:13.8px; color:#f8fafc; margin-top:4px; line-height:1.55;">「${escapeHtml(line.text)}」</div>
            </div>
          </div>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="result-header">
        <div>
          <span class="pill ${stage.isBossStage ? 'pill-crimson' : 'pill-gold'}">${escapeHtml(stage.chapter)}・東南兩圈半庄</span>
          <h2 class="result-banner-title" style="font-size:24px; margin-top:6px;">${escapeHtml(stage.title)}</h2>
        </div>
        <button id="btn-cancel-story-intro" class="btn btn-sm">取消</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px; margin-top:16px;">${linesHtml}</div>
      <div style="margin-top:18px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <span style="font-size:12.5px; color:#a7f3d0;">🎯 ${escapeHtml(stage.winConditionText)}</span>
        <button id="btn-confirm-story-start" class="btn btn-gold" style="padding:12px 28px; font-size:16px;">⚔️ 進入牌枱開戰！</button>
      </div>
    `;
    modal.classList.remove('hidden');

    $('btn-cancel-story-intro').onclick = () => modal.classList.add('hidden');
    $('btn-confirm-story-start').onclick = () => {
      modal.classList.add('hidden');
      savePrefs();
      ui.selectedTileId = null;
      ui.lastShownBannerSeq = 0;
      ui.lastShownSkillSeq = 0;
      ui.lastDiscardSeq = 0;
      ui.lastRevealedRoundKey = null;
      clearWinRevealOverlay();
      net.startStoryGame(ui.playerName, ui.selectedCharId, stage.id, getConfiguredSettings());
    };
  }

  function renderMatchEndModal(ps) {
    const mr = ps.matchResult;
    if (!mr) return;
    $('modal-result').classList.add('hidden');
    const modal = $('modal-match-end');
    const card = $('modal-match-end-card');
    modal.classList.remove('hidden');

    const isJP = ps.settings.ruleset === 'jp';
    const scoreUnit = isJP ? '點' : '分';
    const stage = mr.storyStageId ? HKMJ.getStoryStage(mr.storyStageId) : null;
    if (stage && mr.cleared) markStageCleared(stage.id);

    const stageIdx = stage ? HKMJ.STORY_STAGES.findIndex((s) => s.id === stage.id) : -1;
    const nextStage = stageIdx >= 0 && stageIdx < HKMJ.STORY_STAGES.length - 1 ? HKMJ.STORY_STAGES[stageIdx + 1] : null;

    const rowsHtml = mr.standings
      .map((r) => {
        const ch = HKMJ.getCharacter(r.characterId);
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '4';
        return `
          <tr style="${r.seat === 0 ? 'background:rgba(234,179,8,0.12);' : ''}">
            <td style="font-size:17px; font-weight:900;">${medal} 第${r.rank}名</td>
            <td>
              <div style="display:flex; align-items:center; gap:9px;">
                <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="width:36px; height:36px; border-radius:9px; border:1.5px solid ${ch.accent};" />
                <div>
                  <strong>${escapeHtml(r.name)}${r.seat === 0 ? ' (你)' : ''}</strong>
                  ${ch.isBoss ? '<span class="plate-boss-tag" style="margin-left:5px;">BOSS</span>' : ''}
                </div>
              </div>
            </td>
            <td style="font-family:'Courier New',monospace; font-weight:900; color:var(--gold-bright); font-size:16px;">${r.score.toLocaleString()} ${scoreUnit}</td>
          </tr>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="result-header">
        <div>
          <h2 class="result-banner-title">${mr.cleared ? '🏆 東南半庄・討伐通關！' : '💀 東南半庄・挑戰未竟'}</h2>
          <p style="font-size:14px; color:#e2e8f0; margin-top:5px;">${escapeHtml(mr.summaryText)}</p>
        </div>
        <span class="pill ${mr.cleared ? 'pill-jade' : 'pill-crimson'}">最終第 ${mr.playerRank} 名</span>
      </div>
      <table class="scores-table">
        <thead><tr><th>名次</th><th>參賽角色</th><th>最終總分</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="margin-top:20px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <button id="btn-match-to-story" class="btn">🗺️ 返回劇情章節</button>
        <div style="display:flex; gap:10px;">
          <button id="btn-match-retry" class="btn">↻ 再戰本章</button>
          ${mr.cleared && nextStage ? `<button id="btn-match-next-stage" class="btn btn-gold">▶ 挑戰${escapeHtml(nextStage.chapter)}</button>` : ''}
        </div>
      </div>
    `;

    $('btn-match-to-story').onclick = () => {
      modal.classList.add('hidden');
      net.leaveRoom();
      showScreen('story');
    };
    $('btn-match-retry').onclick = () => {
      modal.classList.add('hidden');
      if (stage) openStoryIntroModal(stage);
    };
    if ($('btn-match-next-stage') && nextStage) {
      $('btn-match-next-stage').onclick = () => {
        modal.classList.add('hidden');
        ui.selectedStoryId = nextStage.id;
        localStorage.setItem('hkmj_story_sel', nextStage.id);
        openStoryIntroModal(nextStage);
      };
    }
  }

  function getConfiguredSettings() {
    const isJP = ui.selectedRuleset === 'jp';
    return {
      ruleset: ui.selectedRuleset,
      mode: ui.selectedMode,
      minFan: isJP ? 1 : Number($('select-min-fan').value),
      maxFan: Number($('select-max-fan').value),
      flowers: isJP ? false : $('select-flowers').value === 'true',
      redFives: $('select-red-fives').value === 'true',
      startingScore: isJP ? 25000 : 1000
    };
  }

  function savePrefs() {
    const inputEl = $('input-player-name');
    if (inputEl && inputEl.value.trim()) {
      ui.playerName = inputEl.value.trim();
    }
    localStorage.setItem('hkmj_name', ui.playerName);
    localStorage.setItem('hkmj_char', ui.selectedCharId);
    localStorage.setItem('hkmj_ruleset', ui.selectedRuleset);
    localStorage.setItem('hkmj_mode', ui.selectedMode);
  }

  // ==================== SCREEN 1: CLEAN MAIN MENU ====================
  function renderHomeScreen() {
    const ch = HKMJ.getCharacter(ui.selectedCharId);
    const s = getConfiguredSettings();
    const isJP = s.ruleset === 'jp';

    $('topbar-avatar').src = ch.avatar;
    $('topbar-name').textContent = ui.playerName;

    const card = $('home-hero-card');
    card.style.setProperty('--hero-accent', ch.accent);
    card.style.setProperty('--hero-soft', ch.accentSoft);
    const typePillClass = ch.skillType === 'active' ? 'pill-arcane' : 'pill-gold';

    card.innerHTML = `
      <div style="width:100%; display:flex; align-items:center; justify-content:space-between;">
        <span class="pill ${typePillClass}">${escapeHtml(ch.skillTypeLabel)}</span>
        <span style="font-size:11.5px; color:var(--text-muted);">點擊切換主角 ▸</span>
      </div>
      <div class="hero-portrait-frame">
        <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" />
      </div>
      <div>
        <div class="hero-char-title">${escapeHtml(ch.title)}</div>
        <div class="hero-char-name">${escapeHtml(ch.name)}</div>
      </div>
      <span class="pill" style="border-color:${ch.accent}; background:${ch.accentSoft}; color:#fff; font-size:12.5px;">
        ${ch.skillType === 'active' ? '🔮' : '⚡'} 《${escapeHtml(ch.skillName)}》・${escapeHtml(ch.skillTag)}
      </span>
      <div class="hero-char-quote">${escapeHtml(ch.quote)}</div>
    `;

    $('home-active-summary').innerHTML = `
      <span class="pill ${isJP ? 'pill-cyan' : 'pill-gold'}">${isJP ? '🇯🇵 日本麻雀（立直麻將）' : '🇭🇰 香港麻雀（港式十三張）'}</span>
      <span class="pill ${s.mode === 'skill' ? 'pill-arcane' : 'pill-jade'}">${s.mode === 'skill' ? '⚡ 幻想技能模式' : '🀄 標準競技模式'}</span>
      <span class="pill">${isJP ? (s.redFives ? '赤寶牌開・25,000點' : '無赤寶・25,000點') : `${s.minFan}翻起糊・${s.maxFan}翻封頂`}</span>
    `;
  }

  // ==================== SCREEN 2: MODE & RULES SUB-PAGE ====================
  function renderModePage() {
    const isJP = ui.selectedRuleset === 'jp';
    $('rule-btn-hk').classList.toggle('active', !isJP);
    $('rule-btn-jp').classList.toggle('active', isJP);
    $('mode-btn-skill').classList.toggle('active', ui.selectedMode === 'skill');
    $('mode-btn-classic').classList.toggle('active', ui.selectedMode === 'classic');
    $('hk-options-row').classList.toggle('hidden', isJP);
    $('jp-options-row').classList.toggle('hidden', !isJP);
  }

  // ==================== SCREEN 3: FANTASY CHARACTERS SUB-PAGE ====================
  function renderCharactersPage() {
    const list = HKMJ.CHARACTERS.filter((ch) => {
      if (ui.charFilter === 'active') return ch.skillType === 'active';
      if (ui.charFilter === 'passive') return ch.skillType !== 'active';
      return true;
    });

    $('char-gallery-grid').innerHTML = list
      .map((ch) => {
        const sel = ch.id === ui.selectedCharId ? 'selected' : '';
        const pillCls = ch.skillType === 'active' ? 'pill-arcane' : 'pill-gold';
        return `
          <div class="char-card ${sel}" data-char="${ch.id}" style="--char-accent:${ch.accent}; --char-soft:${ch.accentSoft};">
            <img class="char-card-portrait" src="${ch.avatar}" alt="${escapeHtml(ch.name)}" />
            <div class="char-meta-name">${escapeHtml(ch.name)}</div>
            <div class="char-meta-title">${escapeHtml(ch.title)}</div>
            <span class="char-skill-tag">${escapeHtml(ch.skillTag)}</span>
            <span class="pill ${pillCls}" style="font-size:10.5px; padding:1px 7px;">${ch.skillType === 'active' ? '🔮 主動技' : '⚡ 被動技'}</span>
          </div>
        `;
      })
      .join('');

    $('char-gallery-grid').querySelectorAll('.char-card').forEach((card) => {
      card.onclick = () => {
        HKMJ.audio.playSelect();
        ui.selectedCharId = card.dataset.char;
        savePrefs();
        renderCharactersPage();
      };
    });

    const ch = HKMJ.getCharacter(ui.selectedCharId);
    const pillCls = ch.skillType === 'active' ? 'pill-arcane' : 'pill-gold';
    $('char-spotlight-panel').innerHTML = `
      <span class="pill ${pillCls}" style="font-size:12.5px;">${escapeHtml(ch.skillTypeLabel)}</span>
      <img class="spotlight-img" src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent};" />
      <div>
        <div style="font-size:13px; color:${ch.accent}; font-weight:800; letter-spacing:2px;">${escapeHtml(ch.title)}</div>
        <div style="font-family:var(--font-serif); font-size:28px; font-weight:900; margin-top:2px;">${escapeHtml(ch.name)}</div>
      </div>
      <div class="spotlight-skill-box" style="border-color:${ch.accent}66;">
        <div style="font-weight:900; font-size:15px; color:var(--gold-bright); margin-bottom:6px;">
          ${ch.skillType === 'active' ? '🔮' : '⚡'} 專屬技能：《${escapeHtml(ch.skillName)}》
        </div>
        <div style="font-size:13.5px; color:#e2e8f0; line-height:1.6;">${escapeHtml(ch.skillDesc)}</div>
      </div>
      <div style="font-size:12.5px; color:var(--text-muted); font-style:italic;">${escapeHtml(ch.quote)}</div>
      <div style="width:100%; display:flex; gap:10px; margin-top:4px;">
        <button id="btn-spotlight-confirm" class="btn btn-gold" style="flex:1;">✓ 已設為出戰主角・前往對戰</button>
      </div>
    `;
    $('btn-spotlight-confirm').onclick = () => showScreen('play');
  }

  // ==================== SCREEN 4: PLAY & ROOMS SUB-PAGE ====================
  function renderPlayPage() {
    const ch = HKMJ.getCharacter(ui.selectedCharId);
    const s = getConfiguredSettings();
    const isJP = s.ruleset === 'jp';
    $('input-player-name').value = ui.playerName;

    $('play-loadout-banner').innerHTML = `
      <div style="display:flex; align-items:center; gap:12px;">
        <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="width:52px; height:52px; border-radius:13px; border:2px solid ${ch.accent};" />
        <div>
          <div style="font-weight:900; font-size:15.5px;">目前出戰：${escapeHtml(ch.name)}（${escapeHtml(ch.title)}）</div>
          <div style="font-size:12.5px; color:${ch.accent}; margin-top:2px;">
            ${ch.skillType === 'active' ? '🔮' : '⚡'} 《${escapeHtml(ch.skillName)}》— ${escapeHtml(ch.skillTag)}
          </div>
        </div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <span class="pill ${isJP ? 'pill-cyan' : 'pill-gold'}">${isJP ? '🇯🇵 日本麻雀' : '🇭🇰 香港麻雀'}</span>
        <span class="pill ${s.mode === 'skill' ? 'pill-arcane' : 'pill-jade'}">${s.mode === 'skill' ? '⚡ 技能模式' : '🀄 標準模式'}</span>
        <span class="pill">${isJP ? '1飜縛り・赤寶牌' : `${s.minFan}翻起糊・${s.maxFan}翻封頂`}</span>
      </div>
    `;

    if (net && net.isOnlineAvailable()) {
      refreshOpenRooms().catch(() => {});
    }
  }

  // ==================== GUIDE MODAL (3 TABS) ====================
  function renderGuideContent() {
    const tab = ui.guideTab;
    if (tab === 'skills') {
      const renderItem = (c) => `
        <div class="guide-item" style="display:flex; gap:10px; align-items:center; border-color:${c.accent}55;">
          <img src="${c.avatar}" alt="${c.name}" style="width:54px; height:54px; border-radius:11px; border:1.8px solid ${c.accent}; flex-shrink:0; object-fit:cover;" />
          <div>
            <div class="guide-item-head" style="justify-content:flex-start;">
              <span>${c.name}</span>
              <span class="pill ${c.isBoss ? 'pill-crimson' : c.skillType === 'active' ? 'pill-arcane' : 'pill-gold'}" style="font-size:10.5px;">《${c.skillName}》</span>
            </div>
            <div class="guide-item-desc">${c.skillDesc}</div>
          </div>
        </div>`;
      $('guide-content').innerHTML = `
        <div class="guide-list">${HKMJ.CHARACTERS.map(renderItem).join('')}</div>
        <h3 style="margin-top:18px; color:#fdba74; font-size:15.5px;">⚔️ 劇情模式・三大強力魔王 Boss</h3>
        <div class="guide-list">${HKMJ.BOSS_CHARACTERS.map(renderItem).join('')}</div>
      `;
    } else if (tab === 'hk') {
      const hkHtml = HKMJ.FAN_GUIDE.map(
        (f) => `
        <div class="guide-item">
          <div class="guide-item-head"><span>${f.name}</span><span class="pill pill-gold">${f.fan}</span></div>
          <div class="guide-item-desc">${f.desc}</div>
        </div>`
      ).join('');
      $('guide-content').innerHTML = `
        <div class="guide-list">${hkHtml}</div>
        <div style="margin-top:14px; padding:12px 14px; border-radius:12px; background:rgba(234,179,8,0.1); border:1px solid rgba(250,204,21,0.3); font-size:12.8px; color:#fef9c3; line-height:1.55;">
          <strong>香港麻雀計分：</strong>3翻（出銃16／自摸每家8）｜4翻（32／16）｜5翻（48／24）｜6翻（64／32）｜7翻（96／48）｜8翻滿糊（128／64）｜10翻爆棚（256／128）｜13翻例牌（384／192）。
        </div>
      `;
    } else {
      const jpHtml = HKMJ.JP_YAKU_GUIDE.map(
        (f) => `
        <div class="guide-item">
          <div class="guide-item-head"><span>${f.name}</span><span class="pill pill-cyan">${f.fan}</span></div>
          <div class="guide-item-desc">${f.desc}</div>
        </div>`
      ).join('');
      $('guide-content').innerHTML = `
        <div class="guide-list">${jpHtml}</div>
        <div style="margin-top:14px; padding:12px 14px; border-radius:12px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.35); font-size:12.8px; color:#e0f2fe; line-height:1.55;">
          <strong>日本麻雀計分（起始 25,000 點）：</strong>滿貫（5飜：子家8,000／親家12,000）｜跳滿（6-7飜：12,000／18,000）｜倍滿（8-10飜：16,000／24,000）｜三倍滿（11-12飜：24,000／36,000）｜役滿（13+飜：32,000／48,000）。寶牌與赤寶牌不能代替 1 飜正式役種。
        </div>
      `;
    }
  }

  // ==================== ROOM LOBBY RENDERER ====================
  function renderLobby(meta, seats, mySeat, isHost) {
    if (!meta || !seats) return;
    if (meta.status === 'playing') {
      showScreen('game');
      return;
    }
    showScreen('lobby');
    $('lobby-room-code').textContent = meta.code;

    const s = meta.settings || HKMJ.DEFAULT_SETTINGS;
    const isJP = s.ruleset === 'jp';

    if (isHost) {
      $('lobby-settings-bar').innerHTML = `
        <span class="pill pill-gold">房主設定</span>
        <select id="lobby-set-ruleset" class="select-input" style="width:auto; padding:5px 10px; font-size:13px;">
          <option value="hk" ${!isJP ? 'selected' : ''}>🇭🇰 香港麻雀</option>
          <option value="jp" ${isJP ? 'selected' : ''}>🇯🇵 日本麻雀</option>
        </select>
        <select id="lobby-set-mode" class="select-input" style="width:auto; padding:5px 10px; font-size:13px;">
          <option value="skill" ${s.mode === 'skill' ? 'selected' : ''}>⚡ 技能模式</option>
          <option value="classic" ${s.mode === 'classic' ? 'selected' : ''}>🀄 標準競技</option>
        </select>
        ${
          !isJP
            ? `<select id="lobby-set-minfan" class="select-input" style="width:auto; padding:5px 10px; font-size:13px;">
                <option value="3" ${s.minFan === 3 ? 'selected' : ''}>3 翻起糊</option>
                <option value="1" ${s.minFan === 1 ? 'selected' : ''}>1 翻起糊</option>
                <option value="0" ${s.minFan === 0 ? 'selected' : ''}>0 翻雞糊</option>
              </select>
              <select id="lobby-set-maxfan" class="select-input" style="width:auto; padding:5px 10px; font-size:13px;">
                <option value="8" ${s.maxFan === 8 ? 'selected' : ''}>8 翻封頂</option>
                <option value="10" ${s.maxFan === 10 ? 'selected' : ''}>10 翻封頂</option>
                <option value="13" ${s.maxFan === 13 ? 'selected' : ''}>13 翻封頂</option>
              </select>`
            : `<span class="pill pill-cyan">136張・赤寶牌・25,000點</span>`
        }
      `;
      $('lobby-set-ruleset').onchange = (e) => {
        const nextRs = e.target.value;
        net.updateRoomSettings({
          ruleset: nextRs,
          flowers: nextRs === 'hk',
          minFan: nextRs === 'jp' ? 1 : 3,
          startingScore: nextRs === 'jp' ? 25000 : 1000
        });
      };
      $('lobby-set-mode').onchange = (e) => net.updateRoomSettings({ mode: e.target.value });
      if ($('lobby-set-minfan')) $('lobby-set-minfan').onchange = (e) => net.updateRoomSettings({ minFan: Number(e.target.value) });
      if ($('lobby-set-maxfan')) $('lobby-set-maxfan').onchange = (e) => net.updateRoomSettings({ maxFan: Number(e.target.value) });
    } else {
      $('lobby-settings-bar').innerHTML = `
        <span class="pill ${isJP ? 'pill-cyan' : 'pill-gold'}">${isJP ? '🇯🇵 日本麻雀' : '🇭🇰 香港麻雀'}</span>
        <span class="pill pill-arcane">${s.mode === 'skill' ? '⚡ 技能模式' : '🀄 標準競技'}</span>
        <span class="pill">${isJP ? '1飜縛り・赤寶牌・25,000點' : `${s.minFan}翻起糊・${s.maxFan}翻封頂`}</span>
      `;
    }

    $('lobby-seats-grid').innerHTML = seats
      .map((seatObj, idx) => {
        const ch = HKMJ.getCharacter(seatObj.characterId);
        const isMe = idx === mySeat;
        const isEmpty = !seatObj.uid;
        const wind = HKMJ.WIND_LABELS[idx];

        let statusBadge = '';
        if (idx === 0) statusBadge = `<span class="pill pill-gold">👑 房主</span>`;
        else if (seatObj.isAI) statusBadge = `<span class="pill pill-cyan">🤖 電腦 AI</span>`;
        else if (seatObj.uid) statusBadge = `<span class="pill pill-jade">● 已加入</span>`;
        else statusBadge = `<span class="pill">空位</span>`;

        let aiToggleBtn = '';
        if (isHost && idx > 0 && (!seatObj.uid || seatObj.isAI || !seatObj.connected)) {
          aiToggleBtn = `<button class="btn btn-sm lobby-toggle-ai" data-seat="${idx}" style="margin-top:4px;">${
            seatObj.isAI ? '改為等待玩家' : '+ 加入電腦 AI'
          }</button>`;
        }

        return `
          <div class="seat-lobby-card ${isMe ? 'is-me' : ''} ${isEmpty ? 'is-empty' : ''}">
            <div class="seat-wind-tag">${wind}</div>
            <img class="seat-lobby-avatar" src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent}; opacity:${isEmpty ? 0.35 : 1};" />
            <div class="seat-lobby-name">${escapeHtml(seatObj.name)}${isMe ? ' (你)' : ''}</div>
            <div style="font-size:12px; color:${ch.accent}; font-weight:700;">${escapeHtml(ch.name)}・《${escapeHtml(ch.skillName)}》</div>
            ${statusBadge}
            ${aiToggleBtn}
          </div>
        `;
      })
      .join('');

    $('lobby-seats-grid').querySelectorAll('.lobby-toggle-ai').forEach((btn) => {
      btn.onclick = () => net.toggleSeatAI(Number(btn.dataset.seat));
    });

    const myCharId = (seats[mySeat] && seats[mySeat].characterId) || ui.selectedCharId;
    $('lobby-char-picker').innerHTML = HKMJ.CHARACTERS.map((ch) => {
      const sel = ch.id === myCharId ? 'selected' : '';
      return `
        <div class="lobby-char-mini ${sel}" data-char="${ch.id}" style="--char-accent:${ch.accent}; --char-soft:${ch.accentSoft};">
          <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" />
          <div style="font-weight:800; font-size:12.5px;">${escapeHtml(ch.name)}</div>
          <div style="font-size:10.5px; color:var(--gold-bright);">${escapeHtml(ch.skillTag)}</div>
        </div>
      `;
    }).join('');

    $('lobby-char-picker').querySelectorAll('.lobby-char-mini').forEach((item) => {
      item.onclick = () => {
        HKMJ.audio.playSelect();
        ui.selectedCharId = item.dataset.char;
        savePrefs();
        net.updateMyCharacter(ui.selectedCharId);
      };
    });

    if (isHost) {
      $('lobby-start-wrap').innerHTML = `
        <span style="font-size:12.5px; color:var(--text-muted);">未滿 4 人的空位會自動補上電腦 AI</span>
        <button id="btn-host-start" class="btn btn-gold" style="padding:12px 28px; font-size:16px;">▶ 開始對局</button>
      `;
      $('btn-host-start').onclick = async () => {
        $('btn-host-start').disabled = true;
        try {
          await net.hostStartOnlineGame();
        } catch (err) {
          showNotice(err.message, true);
          $('btn-host-start').disabled = false;
        }
      };
    } else {
      $('lobby-start-wrap').innerHTML = `<span class="pill pill-gold" style="padding:8px 16px; font-size:14px;">⏳ 等待房主開始對局...</span>`;
    }
  }

  // ==================== 3D MAHJONG GAME TABLE RENDERER ====================

  function countVisibleTileCodes(ps, ph) {
    const seen = {};
    const bump = (t) => {
      const c = HKMJ.tileCode(t);
      seen[c] = (seen[c] || 0) + 1;
    };
    if (ph && ph.hand) ph.hand.forEach(bump);
    if (ps) {
      (ps.doraIndicators || []).forEach(bump);
      for (const p of ps.players || []) {
        (p.discards || []).forEach((d) => bump(d.tile));
        (p.melds || []).forEach((m) => (m.tiles || []).forEach(bump));
      }
    }
    return seen;
  }

  function clearWinRevealOverlay() {
    for (const tid of ui.winRevealTimers) clearTimeout(tid);
    ui.winRevealTimers = [];
    ui.winRevealActive = false;
    const ov = $('win-reveal-overlay');
    if (ov) {
      ov.classList.add('hidden');
      ov.className = 'win-reveal-overlay hidden';
      ov.innerHTML = '';
    }
  }

  function getWinEffectTier(winner, resType, ruleset) {
    const isJP = ruleset === 'jp';
    const isTsumo = resType === 'tsumo';
    const fan = Number(winner && winner.fan) || 0;
    const rawFan = Number(winner && winner.rawFan) || fan;
    const isYakuman = !!(winner && winner.isYakuman);
    const items = (winner && winner.items) || [];
    const isEightFlowers = items.some((it) => it.name && it.name.includes('八仙過海'));

    if (isJP) {
      if (isYakuman || fan >= 13 || rawFan >= 13) {
        return {
          tier: 4,
          kicker: '✦ 役満降臨・天界神域 ✦',
          headline: isYakuman ? '役滿！！' : '累計役滿！！',
          rankLabel: isYakuman ? '役滿・YAKUMAN' : `累計役滿・${fan} 飜`,
          particleCount: 64,
          colors: ['#fef08a', '#facc15', '#38bdf8', '#f472b6', '#ffffff'],
          duration: 4200
        };
      }
      if (fan >= 8) {
        const isSanbai = fan >= 11;
        return {
          tier: 3,
          kicker: '⚡ 紫電一閃・超凡大役 ⚡',
          headline: isSanbai ? '三倍滿！' : '倍滿！',
          rankLabel: isSanbai ? `三倍滿・${fan} 飜` : `倍滿・${fan} 飜`,
          particleCount: 44,
          colors: ['#e879f9', '#c084fc', '#facc15', '#f472b6', '#ffffff'],
          duration: 3900
        };
      }
      if (fan >= 5) {
        const isHane = fan >= 6;
        return {
          tier: 2,
          kicker: '🔥 烈焰滿貫・一擊必殺 🔥',
          headline: isHane ? '跳滿！' : '滿貫！',
          rankLabel: isHane ? `跳滿・${fan} 飜` : `滿貫・${fan} 飜`,
          particleCount: 30,
          colors: ['#fb923c', '#facc15', '#ef4444', '#fef08a'],
          duration: 3500
        };
      }
      return {
        tier: 1,
        kicker: '✨ 和了成立・勝負已分 ✨',
        headline: isTsumo ? 'ツモ・自摸！' : 'ロン・榮和！',
        rankLabel: `${fan} 飜・和了`,
        particleCount: 18,
        colors: ['#34d399', '#fde047', '#a7f3d0'],
        duration: 3200
      };
    }

    // Hong Kong Mahjong tiers
    if (isYakuman || isEightFlowers || fan >= 10 || rawFan >= 10) {
      return {
        tier: 4,
        kicker: '✦ 至尊例牌・神域降臨 ✦',
        headline: isEightFlowers ? '八仙過海！！' : '例牌爆棚！！',
        rankLabel: `${fan} 翻・至尊例牌`,
        particleCount: 64,
        colors: ['#fef08a', '#facc15', '#38bdf8', '#f472b6', '#ffffff'],
        duration: 4200
      };
    }
    if (fan >= 8) {
      return {
        tier: 3,
        kicker: '⚡ 滿糊爆棚・雷霆萬鈞 ⚡',
        headline: '滿糊爆棚！',
        rankLabel: `${fan} 翻・滿糊`,
        particleCount: 44,
        colors: ['#c084fc', '#facc15', '#ec4899', '#fef08a'],
        duration: 3900
      };
    }
    if (fan >= 5) {
      return {
        tier: 2,
        kicker: '🔥 熾炎大牌・氣勢如虹 🔥',
        headline: isTsumo ? '大牌自摸！' : '大牌食糊！',
        rankLabel: `${fan} 翻・大牌`,
        particleCount: 30,
        colors: ['#fb923c', '#facc15', '#ef4444', '#fef08a'],
        duration: 3500
      };
    }
    return {
      tier: 1,
      kicker: '✨ 翡翠吉兆・順風和牌 ✨',
      headline: isTsumo ? '自摸食糊！' : '食糊！',
      rankLabel: `${fan} 翻・食糊`,
      particleCount: 18,
      colors: ['#34d399', '#fde047', '#a7f3d0'],
      duration: 3200
    };
  }

  function buildWinParticlesHTML(count, colors, tier) {
    const parts = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const dist = 160 + Math.random() * (220 + tier * 70);
      const tx = Math.round(Math.cos(angle) * dist);
      const ty = Math.round(Math.sin(angle) * dist);
      const sz = Math.round(6 + Math.random() * (4 + tier * 2));
      const dur = (1.15 + Math.random() * 1.1).toFixed(2);
      const delay = (Math.random() * 0.48).toFixed(2);
      const rot = Math.round((Math.random() - 0.5) * 540);
      const col = colors[i % colors.length];
      const isPetal = tier >= 3 && i % 3 === 0;
      parts.push(
        `<span class="win-spark ${isPetal ? 'petal' : ''}" style="--x:50%;--y:48%;--tx:${tx}px;--ty:${ty}px;--sz:${sz}px;--dur:${dur}s;--delay:${delay}s;--rot:${rot}deg;--col:${col};"></span>`
      );
    }
    return parts.join('');
  }

  function playWinRevealCinematic(ps, onComplete) {
    const res = ps && ps.roundResult;
    if (!res || !res.winners || res.winners.length === 0) {
      if (onComplete) onComplete();
      return;
    }

    clearWinRevealOverlay();
    ui.winRevealActive = true;

    const ruleset = res.ruleset || (ps.settings && ps.settings.ruleset) || 'hk';
    const isJP = ruleset === 'jp';
    const showRed = isJP && (!ps.settings || ps.settings.redFives !== false);
    const unit = isJP ? '飜' : '翻';

    // Pick highest-fan winner as lead showcase
    const lead = res.winners.reduce((best, w) => ((w.fan || 0) > (best.fan || 0) ? w : best), res.winners[0]);
    const ch = HKMJ.getCharacter(lead.characterId);
    const tierInfo = getWinEffectTier(lead, res.type, ruleset);

    // Prepare hand copy excluding winningTile for dramatic separate slam
    const handCopy = (lead.hand || []).slice();
    const winIdx = handCopy.indexOf(lead.winningTile);
    if (winIdx !== -1) handCopy.splice(winIdx, 1);

    const flipStart = 0.24;
    const flipStep = 0.048;
    const flipTilesHtml = handCopy
      .map((t, idx) => {
        const delay = (flipStart + idx * flipStep).toFixed(3);
        return `
          <div class="reveal-tile-3d">
            <div class="reveal-tile-flipper" style="--flip-delay:${delay}s;">
              <div class="reveal-face-front">${HKMJ.renderTileHTML(t, { size: 'md', showRedFive: showRed })}</div>
              <div class="reveal-face-back">${HKMJ.renderTileHTML('', { back: true, size: 'md' })}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const slamDelaySec = flipStart + handCopy.length * flipStep + 0.16;
    const winBadge = res.type === 'tsumo' ? '自摸' : isJP ? '榮和' : '食糊';
    const winningTileHtml = lead.winningTile
      ? `
        <div class="reveal-winning-slot" style="--slam-delay:${slamDelaySec.toFixed(3)}s;">
          <div class="win-impact-ring"></div>
          ${HKMJ.renderTileHTML(lead.winningTile, {
            size: 'lg',
            showRedFive: showRed,
            className: 'tile-latest-discard',
            badge: winBadge,
            badgeClass: 'badge-danger'
          })}
        </div>
      `
      : '';

    const meldsHtml =
      (lead.melds || []).length > 0
        ? `<div class="reveal-melds-divider">${lead.melds.map((m) => renderMeldHTML(m, 'sm', showRed)).join('')}</div>`
        : '';

    const flowersHtml =
      !isJP && (lead.flowers || []).length > 0
        ? `<div class="reveal-melds-divider">${lead.flowers.map((f) => HKMJ.renderTileHTML(f, { size: 'xs' })).join('')}</div>`
        : '';

    const yakuStart = slamDelaySec + 0.22;
    const yakuHtml = (lead.items || [])
      .slice(0, 8)
      .map((it, idx) => {
        const d = (yakuStart + idx * 0.07).toFixed(3);
        return `<span class="reveal-yaku-chip ${it.isDora ? 'dora' : ''}" style="--chip-delay:${d}s;">${escapeHtml(it.name)} +${it.fan}${unit}</span>`;
      })
      .join('');

    const multiNote = res.winners.length > 1 ? `（一炮多響・共 ${res.winners.length} 家勝出）` : '';
    const subText =
      res.type === 'tsumo'
        ? `${lead.name}（${ch.title}・${ch.name}）自摸勝出！`
        : `${lead.name}（${ch.title}・${ch.name}）${isJP ? '榮和' : '食糊'} ${res.loserName || ''}${multiNote}`;

    const overlay = $('win-reveal-overlay');
    overlay.className = `win-reveal-overlay win-tier-${tierInfo.tier}`;
    overlay.innerHTML = `
      <div class="win-vfx-flash"></div>
      <div class="win-vfx-rays"></div>
      ${tierInfo.tier >= 3 ? '<div class="win-vfx-ring"></div>' : ''}
      ${tierInfo.tier >= 4 ? '<div class="win-vfx-ring ring-inner"></div>' : ''}
      <div class="win-shockwave"></div>
      ${tierInfo.tier >= 3 ? '<div class="win-shockwave wave-2"></div>' : ''}
      ${tierInfo.tier >= 2 ? '<div class="win-slash-beam"></div>' : ''}
      <div class="win-particles">${buildWinParticlesHTML(tierInfo.particleCount, tierInfo.colors, tierInfo.tier)}</div>

      <div class="win-reveal-stage">
        <div class="win-reveal-header">
          <div class="win-reveal-hero">
            <div class="win-reveal-portrait-wrap" style="--char-accent:${ch.accent};">
              <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" />
            </div>
            <div>
              <div class="win-tier-kicker">${escapeHtml(tierInfo.kicker)}</div>
              <div class="win-reveal-headline">${escapeHtml(tierInfo.headline)}</div>
              <div class="win-reveal-sub">${escapeHtml(subText)}</div>
            </div>
          </div>

          <div class="win-fan-badge-box">
            <div class="win-fan-big">${lead.fan} ${unit}</div>
            <div class="win-fan-rank">${escapeHtml(tierInfo.rankLabel)}</div>
          </div>
        </div>

        <div class="win-reveal-hand-tray">
          ${flipTilesHtml}
          ${winningTileHtml}
          ${meldsHtml}
          ${flowersHtml}
        </div>

        <div class="win-reveal-yaku-bar">${yakuHtml}</div>

        <div class="win-reveal-footer">
          <span>🀄 開牌演出中・點擊任意處立即進入結算</span>
          <button type="button" id="btn-skip-win-reveal" class="btn btn-sm btn-gold">查看詳細結算 →</button>
        </div>
      </div>
    `;

    // Synchronized tiered win audio + sequential tile-flip clicks + winning tile slam!
    HKMJ.audio.playWinFanfare(tierInfo.tier);

    for (let i = 0; i < handCopy.length; i += 2) {
      const ms = Math.round((flipStart + i * flipStep) * 1000);
      ui.winRevealTimers.push(setTimeout(() => HKMJ.audio.playTileFlip(i), ms));
    }
    if (lead.winningTile) {
      ui.winRevealTimers.push(
        setTimeout(() => HKMJ.audio.playTileSlam(tierInfo.tier), Math.round((slamDelaySec + 0.1) * 1000))
      );
    }

    let finished = false;
    const finishReveal = () => {
      if (finished) return;
      finished = true;
      clearWinRevealOverlay();
      if (onComplete) onComplete();
    };

    overlay.onclick = finishReveal;
    const skipBtn = $('btn-skip-win-reveal');
    if (skipBtn) {
      skipBtn.onclick = (e) => {
        e.stopPropagation();
        finishReveal();
      };
    }

    const totalMs = Math.max(tierInfo.duration, Math.round((yakuStart + Math.min((lead.items || []).length, 6) * 0.07 + 1.55) * 1000));
    ui.winRevealTimers.push(setTimeout(finishReveal, totalMs));
  }

  function showCalloutBanner(ev, ruleset = 'hk') {
    if (!ev || !ev.text) return;
    const isJP = ruleset === 'jp';
    const type = ev.type;

    // Play authentic ruleset voice (HK Cantonese Tone 3 or Japanese)
    if (type === 'hu' || type === 'tsumo') {
      const voiceKey = type === 'tsumo' ? 'tsumo' : 'hu';
      HKMJ.audio.playVoiceCall(voiceKey, ruleset);
      // Note: tiered win fanfare + full-screen 開牌 cinematic handles win spectacle;
      // only show quick banner here if roundResult is not triggering the cinematic.
      if (ui.publicState && ui.publicState.roundResult && (ui.publicState.roundResult.winners || []).length > 0) {
        return;
      }
      HKMJ.audio.playWinFanfare(1);
    } else if (type === 'riichi') {
      const isDouble = ev.text.includes('雙立直');
      HKMJ.audio.playCall('riichi');
      HKMJ.audio.playVoiceCall(isDouble ? 'double_riichi' : 'riichi', ruleset);
    } else if (type === 'skill') {
      HKMJ.audio.playCall('skill');
    } else if (type === 'pong') {
      HKMJ.audio.playCall('pong');
      HKMJ.audio.playVoiceCall('pong', ruleset);
    } else if (type === 'kong') {
      HKMJ.audio.playCall('kong');
      HKMJ.audio.playVoiceCall('kong', ruleset);
    } else if (type === 'chow') {
      HKMJ.audio.playCall('chow');
      HKMJ.audio.playVoiceCall('chow', ruleset);
    } else if (type === 'flower') {
      HKMJ.audio.playCall('flower');
      if (!isJP) HKMJ.audio.playVoiceCall('flower', 'hk');
    }

    const jpSubMap = {
      chow: 'チー',
      pong: 'ポン',
      kong: 'カン',
      riichi: ev.text.includes('雙立直') ? 'ダブルリーチ' : 'リーチ',
      hu: 'ロン',
      tsumo: 'ツモ'
    };
    const subLabel = isJP && jpSubMap[type] ? `<div style="font-size:15px; letter-spacing:3px; color:#fef08a; opacity:0.92; margin-top:2px;">${jpSubMap[type]}</div>` : '';

    const layer = $('callout-layer');
    layer.innerHTML = `<div class="callout-banner" style="text-align:center;">${escapeHtml(ev.text)}${subLabel}</div>`;
    setTimeout(() => {
      if (layer.firstChild) layer.innerHTML = '';
    }, 950);
  }

  function showSkillToast(sk) {
    const stack = $('skill-toast-stack');
    const ch = HKMJ.getCharacter(sk.characterId);
    const toast = document.createElement('div');
    toast.className = 'skill-toast';
    toast.style.setProperty('--toast-accent', ch.accent);
    toast.innerHTML = `
      <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" />
      <div>
        <div class="skill-toast-title">${ch.skillType === 'active' ? '🔮' : '⚡'} ${escapeHtml(ch.name)}・《${escapeHtml(sk.skillName)}》</div>
        <div class="skill-toast-msg">${escapeHtml(sk.message)}</div>
      </div>
    `;
    stack.appendChild(toast);
    if (ch.skillId === 'riichi_sense') HKMJ.audio.playDangerPulse();
    setTimeout(() => {
      toast.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(30px)';
      setTimeout(() => toast.remove(), 380);
    }, 4600);
  }

  function renderMeldHTML(meld, size = 'xs', showRed = false) {
    const tilesHtml = (meld.tiles || [])
      .map((t, idx) => {
        const isHiddenAnkan = meld.type === 'ankan' && (idx === 0 || idx === 3);
        return HKMJ.renderTileHTML(t, { size, back: isHiddenAnkan, showRedFive: showRed });
      })
      .join('');
    return `<div class="meld-group">${tilesHtml}</div>`;
  }

  function renderOpponentSeat(containerId, player, isTurn, isDealer, orientation, settings) {
    const el = $(containerId);
    const ch = HKMJ.getCharacter(player.characterId);
    const isJP = settings.ruleset === 'jp';
    const showRed = isJP && settings.redFives !== false;
    const scoreUnit = isJP ? '點' : '分';
    const windLabel = HKMJ.WIND_LABELS[player.seatWind] || '東';

    const skillMiniText =
      settings.mode === 'skill'
        ? ch.skillType === 'active'
          ? `🔮${ch.skillName} ${player.skillCharges ?? 0}/${player.skillMaxCharges ?? ch.maxCharges}`
          : `⚡${ch.skillTag}`
        : '';

    const isOnlineDisconnected =
      net.mode === 'online' &&
      net.isHost &&
      !player.isAI &&
      net.seats &&
      net.seats[player.seat] &&
      net.seats[player.seat].connected === false;

    const plateHtml = `
      <div class="player-plate ${isTurn ? 'active-turn' : ''} ${player.riichi ? 'is-riichi' : ''} ${ch.isBoss ? 'is-boss' : ''}">
        <img class="plate-avatar" src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent}; object-fit:cover;" />
        <div class="plate-info">
          <div class="plate-row">
            <span class="plate-wind">${windLabel}</span>
            <span class="plate-name">${escapeHtml(player.name)}</span>
            ${ch.isBoss ? '<span class="plate-boss-tag">BOSS</span>' : ''}
            ${isDealer ? `<span class="plate-dealer">${isJP ? '親' : '莊'}</span>` : ''}
            ${player.riichi ? '<span class="plate-riichi-tag">立直</span>' : ''}
          </div>
          <div class="plate-row">
            <span class="plate-score">${player.score.toLocaleString()} ${scoreUnit}</span>
            ${skillMiniText ? `<span class="plate-skill-mini" title="${escapeHtml(ch.skillDesc)}">${escapeHtml(skillMiniText)}</span>` : ''}
            ${
              isOnlineDisconnected
                ? `<button class="btn btn-sm btn-takeover" data-seat="${player.seat}" style="padding:1px 6px; font-size:10px;">AI代打</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const backsCount = Math.min(player.handCount || 0, 14);
    const backsHtml =
      orientation === 'top'
        ? `<div class="opp-hand-backs">${Array.from({ length: backsCount }, () =>
            HKMJ.renderTileHTML('', { back: true, size: 'xs' })
          ).join('')}</div>`
        : `<div class="opp-hand-backs vertical">${Array.from({ length: Math.min(backsCount, 13) }, () =>
            `<div class="mj-tile tile-back tile-back-side"><div class="tile-back-inner"></div></div>`
          ).join('')}</div>`;

    const meldsHtml =
      player.melds && player.melds.length > 0
        ? `<div class="opp-melds-row">${player.melds.map((m) => renderMeldHTML(m, 'xs', showRed)).join('')}</div>`
        : '';

    const flowersHtml =
      !isJP && player.flowers && player.flowers.length > 0
        ? `<div class="opp-flowers-row">${player.flowers.map((f) => HKMJ.renderTileHTML(f, { size: 'xs' })).join('')}</div>`
        : '';

    if (orientation === 'top') {
      el.innerHTML = `<div class="opp-row-wrap">${plateHtml}${flowersHtml}${meldsHtml}</div>${backsHtml}`;
    } else {
      el.innerHTML = `
        ${plateHtml}
        <div style="display:flex; align-items:center; gap:6px; flex-direction:${orientation === 'left' ? 'row' : 'row-reverse'};">
          ${backsHtml}
          <div style="display:flex; flex-direction:column; gap:4px; align-items:${orientation === 'left' ? 'flex-start' : 'flex-end'};">
            ${flowersHtml}
            ${meldsHtml}
          </div>
        </div>
      `;
    }

    el.querySelectorAll('.btn-takeover').forEach((btn) => {
      btn.onclick = () => net.toggleAITakeover(Number(btn.dataset.seat));
    });
  }

  function renderRiver(containerId, player, lastDiscard, showRed) {
    const el = $(containerId);
    const discards = player.discards || [];
    el.innerHTML = discards
      .map((d, idx) => {
        const isLatest =
          lastDiscard &&
          lastDiscard.seat === player.seat &&
          idx === discards.length - 1 &&
          !d.claimed;
        const classes = [];
        if (d.riichi) classes.push('tile-riichi-sideways');
        if (isLatest) classes.push('tile-latest-discard');
        if (d.claimed) classes.push('tile-claimed');
        return HKMJ.renderTileHTML(d.tile, { size: 'sm', className: classes.join(' '), showRedFive: showRed });
      })
      .join('');
  }

  function renderCenterCompass(ps, mySeat) {
    const isJP = ps.settings.ruleset === 'jp';
    const showRed = isJP && ps.settings.redFives !== false;
    const roundWindName = HKMJ.WIND_FULL_LABELS[ps.roundWind] || '東風';
    const honbaText = ps.honba > 0 ? (isJP ? `・${ps.honba}本場` : `・連${ps.honba}`) : '';
    const relTurn = (ps.turnSeat - mySeat + 4) % 4;
    const turnName = ps.players[ps.turnSeat] ? ps.players[ps.turnSeat].name : '';

    const phaseNote =
      ps.phase === 'claim_window'
        ? isJP
          ? '等待鳴牌／榮和...'
          : '等待吃碰槓糊...'
        : ps.phase === 'robbing_kong'
        ? '搶槓判定中...'
        : ps.phase === 'skill_draw_choice'
        ? ps.turnSeat === mySeat
          ? '✨ 雙星預視擇牌中'
          : `${turnName} 占卜摸牌中`
        : ps.turnSeat === mySeat
        ? '輪到你出牌！'
        : `${turnName} 思考中`;

    let doraHtml = '';
    if (isJP && ps.doraIndicators && ps.doraIndicators.length > 0) {
      const tilesHtml = ps.doraIndicators
        .map((ind) => {
          const doraName = HKMJ.TILE_NAME(HKMJ.getDoraFromIndicator(ind));
          return HKMJ.renderTileHTML(ind, {
            size: 'xs',
            showRedFive: showRed,
            title: `寶牌指示牌：${HKMJ.TILE_NAME(ind, showRed)} → 寶牌為【${doraName}】`
          });
        })
        .join('');
      doraHtml = `<div class="compass-dora-row"><span class="compass-dora-label">寶牌</span>${tilesHtml}</div>`;
    }

    const potHtml =
      isJP && ps.riichiPot > 0
        ? `<span style="color:#fca5a5; font-size:11.5px;">供託 ${ps.riichiPot}</span>`
        : '';

    const windBadge =
      ps.settings.matchLength === 'hanchan'
        ? `${HKMJ.WIND_LABELS[ps.roundWind]}${ps.dealerSeat + 1}局・半庄${honbaText}`
        : `${roundWindName} 第${ps.roundNumber}局${honbaText}`;

    $('center-compass').innerHTML = `
      <div class="compass-dir compass-dir-bottom ${relTurn === 0 ? 'active' : ''}"></div>
      <div class="compass-dir compass-dir-right ${relTurn === 1 ? 'active' : ''}"></div>
      <div class="compass-dir compass-dir-top ${relTurn === 2 ? 'active' : ''}"></div>
      <div class="compass-dir compass-dir-left ${relTurn === 3 ? 'active' : ''}"></div>
      <div class="compass-wind-badge">${windBadge}</div>
      <div class="compass-wall">牌山餘 <span>${ps.wallRemaining}</span> 張 ${potHtml}</div>
      ${doraHtml}
      <div class="compass-turn-text">${escapeHtml(phaseNote)}</div>
    `;
  }

  // Render 月詠玲《雙星預視》Floating Pick-2 Overlay
  function renderSkillDrawChoiceOverlay(ps, ph) {
    const el = $('skill-pick-overlay');
    if (ps.phase !== 'skill_draw_choice' || !ph || !ph.skillDrawChoice || ph.skillDrawChoice.options.length < 2) {
      el.classList.add('hidden');
      return;
    }

    const isJP = ps.settings.ruleset === 'jp';
    const showRed = isJP && ps.settings.redFives !== false;
    const { options, charges, maxCharges } = ph.skillDrawChoice;
    const myPlayer = ps.players[net.mySeat];
    const minReq = isJP ? 1 : ps.settings.minFan;

    // Evaluate quick hint for each candidate tile (can Tsumo or improves to Tenpai!)
    const ctx = {
      ruleset: ps.settings.ruleset,
      melds: myPlayer.melds,
      flowers: myPlayer.flowers,
      seatWind: myPlayer.seatWind,
      roundWind: ps.roundWind,
      isRiichi: myPlayer.riichi,
      flowersEnabled: !isJP && ps.settings.flowers,
      doraIndicators: ps.doraIndicators || [],
      redFives: showRed,
      selfWinBonusFan: ph.selfWinBonusFan || 0,
      minFan: minReq,
      maxFan: ps.settings.maxFan
    };

    const cardsHtml = options
      .map((tile, idx) => {
        let hintBadge = '';
        if (!isJP && HKMJ.isFlower(tile)) {
          hintBadge = `<span class="pill pill-jade">🌸 花牌（自動補摸）</span>`;
        } else {
          const testHand = [...(ph.hand || []), tile];
          const winEv = HKMJ.evaluateWin({ ...ctx, handTiles: testHand, winningTile: tile, isTsumo: true });
          if (HKMJ.meetsWinRequirement(winEv, ps.settings.ruleset, minReq)) {
            hintBadge = `<span class="pill pill-crimson">🎉 可立即自摸（${winEv.fan}${isJP ? '飜' : '翻'}）！</span>`;
          } else {
            const tenpaiMap = HKMJ.findTenpaiDiscards(testHand, myPlayer.melds, ctx);
            if (Object.keys(tenpaiMap).length > 0) {
              hintBadge = `<span class="pill pill-gold">🎯 入手即聽牌！</span>`;
            }
          }
        }
        return `
          <button type="button" class="skill-pick-card" data-idx="${idx}">
            ${HKMJ.renderTileHTML(tile, { size: 'lg', showRedFive: showRed })}
            <div style="font-weight:900; font-size:16px; color:#fff;">${escapeHtml(HKMJ.TILE_NAME(tile, showRed))}</div>
            ${hintBadge || `<span style="font-size:12px; color:var(--text-muted);">點擊選擇此牌</span>`}
          </button>
        `;
      })
      .join('');

    el.innerHTML = `
      <div style="text-align:center;">
        <div style="font-family:var(--font-serif); font-size:21px; font-weight:900; color:#7dd3fc;">
          🔮 月詠玲・《雙星預視》摸牌二選一
        </div>
        <div style="font-size:12.5px; color:var(--text-muted); margin-top:4px;">
          兩張牌已隨機洗位！任選 1 張入手，另一張歸還牌山（本局剩餘 <strong style="color:#fef08a;">${charges}/${maxCharges}</strong> 次）
        </div>
      </div>
      <div class="skill-pick-choices">${cardsHtml}</div>
      <button id="btn-skip-pick2" class="btn btn-sm">不使用技能（隨機摸取牌山首張，不消耗次數）</button>
    `;
    el.classList.remove('hidden');

    el.querySelectorAll('.skill-pick-card').forEach((btn) => {
      btn.onclick = () => {
        HKMJ.audio.playCall('skill');
        net.sendAction('skill_pick_draw', { index: Number(btn.dataset.idx), useSkill: true });
      };
    });
    $('btn-skip-pick2').onclick = () => {
      HKMJ.audio.playSelect();
      net.sendAction('skill_pick_draw', { index: 0, useSkill: false });
    };
  }

  function renderSelfArea(ps, ph, mySeat) {
    const me = ps.players[mySeat];
    const ch = HKMJ.getCharacter(me.characterId);
    const isJP = ps.settings.ruleset === 'jp';
    const showRed = isJP && ps.settings.redFives !== false;
    const unit = isJP ? '飜' : '翻';
    const scoreUnit = isJP ? '點' : '分';
    const windLabel = HKMJ.WIND_LABELS[me.seatWind] || '東';
    const isMyTurn = ps.phase === 'playing' && ps.turnSeat === mySeat;
    const turnOpts = ph && ph.turnOptions;
    const claimOpts = ph && ph.claimOptions;
    const visibleCounts = countVisibleTileCodes(ps, ph);

    const meldsHtml = (me.melds || []).map((m) => renderMeldHTML(m, 'sm', showRed)).join('');
    const flowersHtml = !isJP ? (me.flowers || []).map((f) => HKMJ.renderTileHTML(f, { size: 'sm' })).join('') : '';

    const skillBadgeText =
      ps.settings.mode === 'skill'
        ? ch.skillType === 'active'
          ? `🔮《${ch.skillName}》餘 ${me.skillCharges ?? 0}/${me.skillMaxCharges ?? ch.maxCharges} 次`
          : `⚡《${ch.skillName}》`
        : '';

    $('my-status-strip').innerHTML = `
      <div class="my-left-group">
        <div class="player-plate ${isMyTurn ? 'active-turn' : ''} ${me.riichi ? 'is-riichi' : ''}">
          <img class="plate-avatar" src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="border-color:${ch.accent};" />
          <div class="plate-info">
            <div class="plate-row">
              <span class="plate-wind">${windLabel}</span>
              <span class="plate-name">${escapeHtml(me.name)} (你)</span>
              ${ps.dealerSeat === mySeat ? `<span class="plate-dealer">${isJP ? '親' : '莊'}</span>` : ''}
              ${me.riichi ? '<span class="plate-riichi-tag">立直中</span>' : ''}
              ${isJP && ph && ph.isFuriten ? '<span class="plate-riichi-tag" style="background:#b91c1c;">振聽</span>' : ''}
            </div>
            <div class="plate-row">
              <span class="plate-score">${me.score.toLocaleString()} ${scoreUnit}</span>
              ${skillBadgeText ? `<span class="plate-skill-mini" title="${escapeHtml(ch.skillDesc)}">${escapeHtml(skillBadgeText)}</span>` : ''}
            </div>
          </div>
        </div>
        ${flowersHtml ? `<div class="opp-flowers-row" title="已摸花牌">${flowersHtml}</div>` : ''}
      </div>
      <div class="my-right-group">
        ${meldsHtml ? `<div class="opp-melds-row">${meldsHtml}</div>` : ''}
      </div>
    `;

    // Floating Info Bar: Danger Sense + Active Skill Prompts + Tenpai Helper
    const infoParts = [];
    const dangerInfo = (ph && ph.dangerInfo) || [];
    const dangerCodes = new Set(dangerInfo.map((d) => d.code));

    if (dangerInfo.length > 0) {
      const namesStr = dangerInfo.map((d) => HKMJ.TILE_NAME(d.code)).join('、');
      const oppStr = [...new Set(dangerInfo.flatMap((d) => d.opponents))].join('、');
      infoParts.push(`
        <div class="danger-sense-banner">
          <span>👁️【第六感・立直預警】手牌中的「${escapeHtml(namesStr)}」是 ${escapeHtml(oppStr)} 的立直食糊牌！切勿打出！</span>
        </div>
      `);
    }

    if (isJP && ph && ph.isFuriten) {
      infoParts.push(`<div class="tenpai-tip-box" style="border-color:#f87171; color:#fecaca;">⚠️ <strong>振聽狀態</strong>：你的聽牌曾出現在自己牌河中，無法榮和對手出牌（仍可自摸）。</div>`);
    }

    if (ui.swapPickingMode) {
      infoParts.push(`
        <div class="tenpai-tip-box" style="border-color:#e879f9; color:#f5d0fe;">
          <span>🔮 <strong>虛空置換</strong>：請點擊手牌任意 1 張牌，與牌池中的隨機牌交換（不結束回合）！</span>
        </div>
      `);
    } else if (ui.riichiPickingMode) {
      infoParts.push(`
        <div class="tenpai-tip-box" style="border-color:#f59e0b;">
          <span>🔥 <strong>立直模式</strong>：請點擊亮起金光的牌打出以宣告立直${isJP ? '（供託 1,000 點・+1飜）' : '（+1翻）'}！</span>
        </div>
      `);
    } else if (isMyTurn && ui.selectedTileId && turnOpts && turnOpts.tenpaiMap) {
      const selCode = HKMJ.tileCode(ui.selectedTileId);
      const waits = turnOpts.tenpaiMap[selCode];
      if (waits && waits.length > 0) {
        const chips = waits
          .map((w) => {
            const rem = Math.max(0, 4 - (visibleCounts[w.code] || 0));
            const ok = w.meetsAnyMin;
            const fanTxt = w.noYakuDiscard
              ? '無役(需立直/自摸)'
              : ok
              ? `${w.discardFan || w.tsumoFan}${unit}`
              : `僅${w.discardFan}${unit}`;
            return `<span class="wait-chip ${ok ? '' : 'under-min'}">${HKMJ.TILE_NAME(w.code)}・${fanTxt}・餘${rem}</span>`;
          })
          .join('');
        infoParts.push(`<div class="tenpai-tip-box"><span>🎯 打「${HKMJ.TILE_NAME(ui.selectedTileId, showRed)}」聽牌：</span>${chips}</div>`);
      }
    } else if (ph && ph.currentWaits && ph.currentWaits.length > 0) {
      const chips = ph.currentWaits
        .map((w) => {
          const rem = Math.max(0, 4 - (visibleCounts[w.code] || 0));
          const ok = w.meetsAnyMin;
          const fanTxt = w.noYakuDiscard ? '無役' : `${w.discardFan || w.tsumoFan}${unit}`;
          return `<span class="wait-chip ${ok ? '' : 'under-min'}">${HKMJ.TILE_NAME(w.code)}・${fanTxt}・餘${rem}</span>`;
        })
        .join('');
      infoParts.push(`<div class="tenpai-tip-box"><span>🎯 聽牌中：</span>${chips}</div>`);
    }

    if (turnOpts && turnOpts.tsumoUnderMin) {
      const msg = isJP
        ? '⚠️ 目前無正式役種（1飜縛り），寶牌不能代替役種。'
        : `⚠️ 目前牌型僅 ${turnOpts.tsumoUnderMin.fan} 翻，未達 ${ps.settings.minFan} 翻起糊要求。`;
      infoParts.push(`<div class="tenpai-tip-box" style="border-color:#f87171; color:#fecaca;">${msg}</div>`);
    } else if (claimOpts && claimOpts.huUnderMin) {
      const msg = claimOpts.huUnderMin.furiten
        ? '⚠️ 振聽中，無法榮和對手棄牌（請等待自摸）。'
        : isJP
        ? '⚠️ 此牌型無正式役種（1飜縛り），無法榮和。'
        : `⚠️ 若食此牌僅 ${claimOpts.huUnderMin.fan} 翻，未達 ${ps.settings.minFan} 翻起糊要求。`;
      infoParts.push(`<div class="tenpai-tip-box" style="border-color:#f87171; color:#fecaca;">${msg}</div>`);
    }

    $('info-floating-bar').innerHTML = infoParts.join('');

    // Floating Action Dock
    const dock = $('action-dock');
    const btns = [];

    if (isMyTurn && turnOpts) {
      if (ui.swapPickingMode) {
        btns.push(`<button class="act-btn act-pass" data-act="cancel_swap">取消換牌</button>`);
      } else if (ui.riichiPickingMode) {
        btns.push(`<button class="act-btn act-pass" data-act="cancel_riichi">取消立直</button>`);
      } else {
        if (turnOpts.canTsumo) {
          btns.push(`<button class="act-btn act-hu" data-act="tsumo">自摸 (${turnOpts.tsumoEval.fan}${unit})</button>`);
        }
        if (turnOpts.canSkillSwap) {
          btns.push(
            `<button class="act-btn act-skill" data-act="start_swap">🔮 虛空置換 (${turnOpts.skillCharges}/${turnOpts.skillMaxCharges})</button>`
          );
        }
        if (turnOpts.canRiichi) {
          btns.push(`<button class="act-btn act-riichi" data-act="start_riichi">立直</button>`);
        }
        for (const code of turnOpts.ankans || []) {
          btns.push(`<button class="act-btn act-kong" data-act="ankan" data-code="${code}">暗槓・${HKMJ.TILE_NAME(code)}</button>`);
        }
        for (const code of turnOpts.kakans || []) {
          btns.push(`<button class="act-btn act-kong" data-act="kakan" data-code="${code}">加槓・${HKMJ.TILE_NAME(code)}</button>`);
        }
      }
    } else if ((ps.phase === 'claim_window' || ps.phase === 'robbing_kong') && claimOpts) {
      const chowWord = isJP ? '吃' : '上';
      const huWord = isJP ? '榮和' : '食糊';
      if (ui.chowPickingMode && claimOpts.chowOptions.length > 1) {
        for (let i = 0; i < claimOpts.chowOptions.length; i++) {
          const opt = claimOpts.chowOptions[i];
          btns.push(`<button class="act-btn act-chow" data-act="chow_pick" data-idx="${i}" style="font-size:15px;">${chowWord} ${escapeHtml(opt.label)}</button>`);
        }
        btns.push(`<button class="act-btn act-pass" data-act="cancel_chow">返回</button>`);
      } else {
        if (claimOpts.canHu) {
          btns.push(`<button class="act-btn act-hu" data-act="hu">${huWord} (${claimOpts.huEval.fan}${unit})</button>`);
        }
        if (claimOpts.canKong) {
          btns.push(`<button class="act-btn act-kong" data-act="kong">槓</button>`);
        }
        if (claimOpts.canPong) {
          btns.push(`<button class="act-btn act-pong" data-act="pong">碰</button>`);
        }
        if (claimOpts.chowOptions && claimOpts.chowOptions.length > 0) {
          btns.push(`<button class="act-btn act-chow" data-act="chow">${chowWord}</button>`);
        }
        btns.push(`<button class="act-btn act-pass" data-act="pass">過</button>`);
      }
    }

    if (btns.length > 0) {
      dock.innerHTML = btns.join('');
      dock.classList.remove('hidden');
      dock.querySelectorAll('.act-btn').forEach((btn) => {
        btn.onclick = () => handleActionDockClick(btn, turnOpts, claimOpts);
      });
    } else {
      dock.innerHTML = '';
      dock.classList.add('hidden');
    }

    // Hand Rack
    const hand = (ph && ph.hand) || [];
    const lastDrawn = ph && ph.lastDrawnTile;
    const riichiValidCodes = new Set(
      ui.riichiPickingMode && turnOpts && turnOpts.riichiDiscards
        ? turnOpts.riichiDiscards.map((r) => r.code)
        : []
    );
    const showSkillGlow = ps.settings.mode === 'skill' && me.discards.length === 0;
    const skillHighlightSet = new Set(showSkillGlow ? (ph && ph.skillHighlightCodes) || [] : []);

    let orderedHand = hand.slice();
    let separatedTileId = null;
    if (isMyTurn && lastDrawn && orderedHand.includes(lastDrawn)) {
      const idx = orderedHand.indexOf(lastDrawn);
      orderedHand.splice(idx, 1);
      orderedHand = HKMJ.sortTiles(orderedHand);
      orderedHand.push(lastDrawn);
      separatedTileId = lastDrawn;
    } else {
      orderedHand = HKMJ.sortTiles(orderedHand);
    }

    const rack = $('my-hand-rack');
    rack.innerHTML = orderedHand
      .map((tileId) => {
        const code = HKMJ.tileCode(tileId);
        const classes = [];
        let badge = '';
        let badgeClass = '';

        if (tileId === separatedTileId) classes.push('drawn-gap');
        if (tileId === ui.selectedTileId) classes.push('selected');

        const isDanger = dangerCodes.has(code);
        if (ui.swapPickingMode) {
          classes.push('swap-candidate');
          badge = '換';
          badgeClass = 'badge-arcane';
        } else if (isDanger) {
          classes.push('tile-danger');
          badge = '危';
          badgeClass = 'badge-danger';
        } else if (ui.riichiPickingMode) {
          if (riichiValidCodes.has(code)) {
            classes.push('riichi-valid');
            badge = '立直';
            badgeClass = 'badge-tenpai';
          } else {
            classes.push('tile-dimmed');
          }
        } else if (isMyTurn && turnOpts && turnOpts.tenpaiMap && turnOpts.tenpaiMap[code]) {
          if (turnOpts.tenpaiMap[code].some((w) => w.meetsAnyMin)) {
            badge = '聽';
            badgeClass = 'badge-tenpai';
          }
        } else if (skillHighlightSet.has(code)) {
          classes.push('tile-skill-glow');
          badge = '技';
        }

        if (isMyTurn && me.riichi && tileId !== separatedTileId) {
          classes.push('tile-dimmed');
        }

        const dangerTip = isDanger
          ? `【危險銃牌】${HKMJ.TILE_NAME(tileId, showRed)} 是對手的立直食糊牌！`
          : HKMJ.TILE_NAME(tileId, showRed);

        return HKMJ.renderTileHTML(tileId, {
          tileId,
          showRedFive: showRed,
          className: classes.join(' '),
          badge,
          badgeClass,
          title: dangerTip
        });
      })
      .join('');

    rack.querySelectorAll('.mj-tile').forEach((tileEl) => {
      const tileId = tileEl.dataset.tile;
      tileEl.addEventListener('click', () => handleHandTileClick(tileId, isMyTurn, me, turnOpts, riichiValidCodes));
      tileEl.addEventListener('dblclick', () => handleHandTileDoubleClick(tileId, isMyTurn, me, riichiValidCodes));
    });
  }

  function handleActionDockClick(btn, turnOpts, claimOpts) {
    const act = btn.dataset.act;
    if (act === 'tsumo') {
      net.sendAction('tsumo');
    } else if (act === 'start_swap') {
      HKMJ.audio.playSelect();
      ui.swapPickingMode = true;
      ui.riichiPickingMode = false;
      ui.selectedTileId = null;
      renderGameTable();
    } else if (act === 'cancel_swap') {
      ui.swapPickingMode = false;
      renderGameTable();
    } else if (act === 'start_riichi') {
      HKMJ.audio.playSelect();
      ui.riichiPickingMode = true;
      ui.swapPickingMode = false;
      ui.selectedTileId = null;
      renderGameTable();
    } else if (act === 'cancel_riichi') {
      ui.riichiPickingMode = false;
      renderGameTable();
    } else if (act === 'ankan') {
      net.sendAction('ankan', { code: btn.dataset.code });
    } else if (act === 'kakan') {
      net.sendAction('kakan', { code: btn.dataset.code });
    } else if (act === 'hu') {
      net.sendAction('hu');
    } else if (act === 'kong') {
      net.sendAction('kong');
    } else if (act === 'pong') {
      net.sendAction('pong');
    } else if (act === 'chow') {
      if (claimOpts && claimOpts.chowOptions.length === 1) {
        net.sendAction('chow', { useTiles: claimOpts.chowOptions[0].useTiles });
      } else if (claimOpts && claimOpts.chowOptions.length > 1) {
        ui.chowPickingMode = true;
        renderGameTable();
      }
    } else if (act === 'chow_pick') {
      const opt = claimOpts && claimOpts.chowOptions[Number(btn.dataset.idx)];
      if (opt) {
        ui.chowPickingMode = false;
        net.sendAction('chow', { useTiles: opt.useTiles });
      }
    } else if (act === 'cancel_chow') {
      ui.chowPickingMode = false;
      renderGameTable();
    } else if (act === 'pass') {
      ui.chowPickingMode = false;
      net.sendAction('pass');
    }
  }

  function handleHandTileClick(tileId, isMyTurn, me, turnOpts, riichiValidCodes) {
    if (!isMyTurn) {
      HKMJ.audio.playSelect();
      ui.selectedTileId = ui.selectedTileId === tileId ? null : tileId;
      renderGameTable();
      return;
    }

    if (ui.swapPickingMode) {
      ui.swapPickingMode = false;
      ui.selectedTileId = null;
      HKMJ.audio.playCall('skill');
      net.sendAction('skill_swap', { tile: tileId });
      return;
    }

    const code = HKMJ.tileCode(tileId);
    if (ui.riichiPickingMode) {
      if (!riichiValidCodes.has(code)) {
        showNotice('打出此牌未能聽牌（或未達起和要求），請選擇亮金光的牌立直！', false, 2400);
        return;
      }
      ui.riichiPickingMode = false;
      ui.selectedTileId = null;
      HKMJ.audio.playDiscard();
      net.sendAction('riichi', { tile: tileId });
      return;
    }

    if (me.riichi && ui.privateHand && tileId !== ui.privateHand.lastDrawnTile) {
      showNotice('立直中無法更換手牌，只能打出剛摸入的牌！', false, 2000);
      return;
    }

    if (ui.selectedTileId === tileId) {
      ui.selectedTileId = null;
      HKMJ.audio.playDiscard();
      net.sendAction('discard', { tile: tileId });
    } else {
      HKMJ.audio.playSelect();
      ui.selectedTileId = tileId;
      renderGameTable();
    }
  }

  function handleHandTileDoubleClick(tileId, isMyTurn, me, riichiValidCodes) {
    if (!isMyTurn || ui.swapPickingMode) return;
    const code = HKMJ.tileCode(tileId);
    if (ui.riichiPickingMode) {
      if (riichiValidCodes.has(code)) {
        ui.riichiPickingMode = false;
        ui.selectedTileId = null;
        HKMJ.audio.playDiscard();
        net.sendAction('riichi', { tile: tileId });
      }
      return;
    }
    if (me.riichi && ui.privateHand && tileId !== ui.privateHand.lastDrawnTile) return;
    ui.selectedTileId = null;
    HKMJ.audio.playDiscard();
    net.sendAction('discard', { tile: tileId });
  }

  // ==================== ROUND RESULT MODAL ====================
  function renderResultModal(ps) {
    const res = ps.roundResult;
    if (!res) return;
    const isJP = ps.settings.ruleset === 'jp';
    const showRed = isJP && ps.settings.redFives !== false;
    const unit = isJP ? '飜' : '翻';
    const scoreUnit = isJP ? '點' : '分';
    const modal = $('modal-result');
    const card = $('modal-result-card');
    modal.classList.remove('hidden');

    const title =
      res.type === 'draw'
        ? '🍃 流局（荒牌）'
        : res.type === 'tsumo'
        ? '🎉 自摸和牌！'
        : res.winners.length > 1
        ? '🔥 一炮多響！'
        : isJP
        ? '🎊 榮和！'
        : '🎊 食糊！';

    const sub =
      res.type === 'draw'
        ? isJP
          ? '牌山摸盡，已依聽牌／不聽罰符結算點數。'
          : '牌山已摸盡，本局和局，莊家連莊。'
        : res.type === 'tsumo'
        ? `由 ${res.winners[0].name} 自摸勝出，三家各付！`
        : `出銃玩家：${res.loserName}`;

    // JP Dora & Ura-Dora display strip
    let jpDoraStrip = '';
    if (isJP && (res.doraIndicators || []).length > 0) {
      const doraTiles = res.doraIndicators.map((t) => HKMJ.renderTileHTML(t, { size: 'xs', showRedFive: showRed })).join('');
      const uraTiles =
        (res.uraDoraIndicators || []).length > 0
          ? `<span style="margin-left:14px; color:#f0abfc; font-weight:800; font-size:12.5px;">裡寶牌指示：</span>` +
            res.uraDoraIndicators.map((t) => HKMJ.renderTileHTML(t, { size: 'xs', showRedFive: showRed })).join('')
          : '';
      jpDoraStrip = `
        <div style="margin-top:12px; display:flex; align-items:center; gap:5px; flex-wrap:wrap; padding:8px 12px; border-radius:10px; background:rgba(0,0,0,0.28);">
          <span style="color:var(--gold-bright); font-weight:800; font-size:12.5px;">寶牌指示：</span>
          ${doraTiles}
          ${uraTiles}
        </div>
      `;
    }

    const winnersHtml = (res.winners || [])
      .map((w) => {
        const ch = HKMJ.getCharacter(w.characterId);
        const handCopy = (w.hand || []).slice();
        const winIdx = handCopy.indexOf(w.winningTile);
        if (winIdx !== -1) handCopy.splice(winIdx, 1);

        const tilesHtml =
          handCopy.map((t) => HKMJ.renderTileHTML(t, { size: 'md', showRedFive: showRed })).join('') +
          (w.winningTile
            ? `<div style="margin-left:10px;">${HKMJ.renderTileHTML(w.winningTile, {
                size: 'md',
                showRedFive: showRed,
                className: 'tile-latest-discard',
                badge: '和',
                badgeClass: 'badge-danger'
              })}</div>`
            : '') +
          (w.melds || []).map((m) => `<div style="margin-left:8px;">${renderMeldHTML(m, 'sm', showRed)}</div>`).join('') +
          (!isJP && w.flowers && w.flowers.length
            ? `<div style="margin-left:8px; display:flex; gap:2px;">${w.flowers
                .map((f) => HKMJ.renderTileHTML(f, { size: 'xs' }))
                .join('')}</div>`
            : '');

        const fanChips = (w.items || [])
          .map((it) => `<span class="fan-item-chip ${it.isDora ? 'dora' : ''}">${escapeHtml(it.name)} +${it.fan}${unit}</span>`)
          .join('');

        return `
          <div class="winner-block">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
              <div style="display:flex; align-items:center; gap:10px;">
                <img src="${ch.avatar}" alt="${escapeHtml(ch.name)}" style="width:48px; height:48px; border-radius:12px; border:2px solid ${ch.accent};" />
                <div>
                  <div style="font-weight:900; font-size:17px;">${escapeHtml(w.name)}</div>
                  <div style="font-size:12px; color:${ch.accent};">${escapeHtml(ch.title)}・${escapeHtml(ch.name)}</div>
                </div>
              </div>
              <div style="text-align:right;">
                <div style="font-family:var(--font-serif); font-size:26px; font-weight:900; color:var(--gold-bright);">
                  ${w.fan} ${unit} ${w.capped ? '<span style="font-size:14px;">(封頂)</span>' : ''}
                </div>
                <div style="font-size:12.5px; color:#a7f3d0;">${escapeHtml(w.payoutLabel)}</div>
              </div>
            </div>
            <div class="winner-tiles-row">${tilesHtml}</div>
            <div class="fan-items-grid">${fanChips}</div>
          </div>
        `;
      })
      .join('');

    const scoresRows = ps.players
      .map((p, idx) => {
        const d = (res.deltas && res.deltas[idx]) || 0;
        const dCls = d > 0 ? 'delta-pos' : d < 0 ? 'delta-neg' : '';
        const dStr = d > 0 ? `+${d.toLocaleString()}` : `${d.toLocaleString()}`;
        return `
          <tr>
            <td><strong>${escapeHtml(p.name)}</strong> ${idx === ps.dealerSeat ? `<span class="plate-dealer">${isJP ? '親' : '莊'}</span>` : ''}</td>
            <td>${HKMJ.WIND_LABELS[p.seatWind]}風</td>
            <td class="${dCls}">${dStr}</td>
            <td style="font-family:'Courier New',monospace; font-weight:900; color:var(--gold-bright);">${p.score.toLocaleString()} ${scoreUnit}</td>
          </tr>
        `;
      })
      .join('');

    const nextBtnLabel = res.willEndHanchan ? '🏆 查看東南半庄最終結算' : '▶ 開始下一局';
    const nextBtnHtml =
      net.mode === 'offline' || net.isHost
        ? `<button id="btn-next-round" class="btn btn-gold" style="padding:12px 28px; font-size:16px;">${nextBtnLabel}</button>`
        : `<span class="pill pill-gold" style="padding:9px 18px;">⏳ 等待房主開始下一局...</span>`;

    card.innerHTML = `
      <div class="result-header">
        <div>
          <h2 class="result-banner-title">${title}</h2>
          <p style="font-size:13.5px; color:var(--text-muted); margin-top:4px;">${escapeHtml(sub)}</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          ${(res.winners || []).length > 0 ? '<button id="btn-replay-reveal" class="btn btn-sm">🎬 重播開牌動畫</button>' : ''}
          <span class="pill pill-gold">${res.dealerRetained ? '莊家連莊' : '莊家輪轉'}</span>
        </div>
      </div>
      ${jpDoraStrip}
      ${winnersHtml}
      <table class="scores-table">
        <thead><tr><th>玩家</th><th>門風</th><th>本局得失</th><th>總計</th></tr></thead>
        <tbody>${scoresRows}</tbody>
      </table>
      <div style="margin-top:20px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <button id="btn-result-leave" class="btn">返回主選單</button>
        ${nextBtnHtml}
      </div>
    `;

    const replayBtn = $('btn-replay-reveal');
    if (replayBtn) {
      replayBtn.onclick = () => {
        modal.classList.add('hidden');
        const ruleset = res.ruleset || ps.settings.ruleset || 'hk';
        HKMJ.audio.playVoiceCall(res.type === 'tsumo' ? 'tsumo' : 'hu', ruleset);
        playWinRevealCinematic(ps, () => {
          if (ui.publicState && ui.publicState.phase === 'round_end') {
            renderResultModal(ui.publicState);
          }
        });
      };
    }

    $('btn-result-leave').onclick = () => {
      modal.classList.add('hidden');
      net.leaveRoom();
      showScreen('home');
    };
    const nextBtn = $('btn-next-round');
    if (nextBtn) {
      nextBtn.onclick = () => {
        modal.classList.add('hidden');
        net.sendAction('next_round');
      };
    }
  }

  // ==================== MAIN GAME UPDATE HANDLER ====================
  function renderGameTable() {
    const ps = ui.publicState;
    const ph = ui.privateHand;
    if (!ps) return;

    showScreen('game');
    const isJP = ps.settings.ruleset === 'jp';
    const showRed = isJP && ps.settings.redFives !== false;
    const unit = isJP ? '飜' : '翻';

    const storyStage = ps.settings.storyStageId ? HKMJ.getStoryStage(ps.settings.storyStageId) : null;
    $('hud-room-badge').textContent = storyStage
      ? `📖 ${storyStage.chapter}・${storyStage.title}`
      : net.mode === 'online'
      ? `房號 ${net.roomCode}`
      : '單機對戰';
    $('hud-ruleset-badge').textContent = isJP ? '🇯🇵 日本麻雀' : '🇭🇰 香港麻雀';
    $('hud-mode-badge').textContent = storyStage
      ? '⚔️ 劇情半庄'
      : ps.settings.mode === 'skill'
      ? '⚡ 技能模式'
      : '🀄 標準競技';
    $('hud-rule-badge').textContent = isJP
      ? `1飜縛り${showRed ? '・赤寶牌' : ''}`
      : `${ps.settings.minFan}翻起糊・${ps.settings.maxFan}翻封頂${ps.settings.flowers ? '・含花' : '・無花'}`;

    const auraBadge = $('hud-aura-badge');
    if (ph && ph.selfWinBonusFan > 0) {
      auraBadge.textContent = `✨ 聖詠加冕：自己食糊 +${ph.selfWinBonusFan}${unit}`;
      auraBadge.classList.remove('hidden');
    } else {
      auraBadge.classList.add('hidden');
    }

    const mySeat = net.mySeat;
    const rightSeat = (mySeat + 1) % 4;
    const topSeat = (mySeat + 2) % 4;
    const leftSeat = (mySeat + 3) % 4;

    if (ps.phase !== 'playing' || ps.turnSeat !== mySeat) {
      ui.riichiPickingMode = false;
      ui.swapPickingMode = false;
    }
    if (ps.phase !== 'claim_window' && ps.phase !== 'robbing_kong') {
      ui.chowPickingMode = false;
    }

    if (ps.lastDiscard && ps.lastDiscard.seq > ui.lastDiscardSeq) {
      ui.lastDiscardSeq = ps.lastDiscard.seq;
      if (ps.lastDiscard.seat !== mySeat) HKMJ.audio.playDiscard();
    }

    if (ps.bannerEvent && ps.bannerEvent.seq > ui.lastShownBannerSeq) {
      ui.lastShownBannerSeq = ps.bannerEvent.seq;
      showCalloutBanner(ps.bannerEvent, ps.settings.ruleset);
    }

    updateAudioButtons();

    for (const sk of ps.skillEvents || []) {
      if (sk.seq > ui.lastShownSkillSeq) {
        ui.lastShownSkillSeq = sk.seq;
        const ch = HKMJ.getCharacter(sk.characterId);
        if (ch.skillId !== 'riichi_sense' || sk.seat === mySeat) {
          showSkillToast(sk);
        }
      }
    }

    renderOpponentSeat('seat-top', ps.players[topSeat], ps.turnSeat === topSeat, ps.dealerSeat === topSeat, 'top', ps.settings);
    renderOpponentSeat('seat-left', ps.players[leftSeat], ps.turnSeat === leftSeat, ps.dealerSeat === leftSeat, 'left', ps.settings);
    renderOpponentSeat('seat-right', ps.players[rightSeat], ps.turnSeat === rightSeat, ps.dealerSeat === rightSeat, 'right', ps.settings);

    renderRiver('river-top', ps.players[topSeat], ps.lastDiscard, showRed);
    renderRiver('river-left', ps.players[leftSeat], ps.lastDiscard, showRed);
    renderRiver('river-right', ps.players[rightSeat], ps.lastDiscard, showRed);
    renderRiver('river-bottom', ps.players[mySeat], ps.lastDiscard, showRed);

    renderCenterCompass(ps, mySeat);
    renderSelfArea(ps, ph, mySeat);
    renderSkillDrawChoiceOverlay(ps, ph);

    if (ps.phase === 'match_end' && ps.matchResult) {
      clearWinRevealOverlay();
      renderMatchEndModal(ps);
    } else if (ps.phase === 'round_end' && ps.roundResult) {
      $('modal-match-end').classList.add('hidden');
      const res = ps.roundResult;
      const roundKey = `${ps.roundNumber}_${res.type}_${(res.winners || []).map((w) => w.seat).join('-')}`;
      const hasWinners = (res.winners || []).length > 0;
      if (hasWinners && ui.lastRevealedRoundKey !== roundKey) {
        ui.lastRevealedRoundKey = roundKey;
        $('modal-result').classList.add('hidden');
        playWinRevealCinematic(ps, () => {
          if (ui.publicState && ui.publicState.phase === 'round_end') {
            renderResultModal(ui.publicState);
          }
        });
      } else if (!ui.winRevealActive) {
        renderResultModal(ps);
      }
    } else {
      clearWinRevealOverlay();
      $('modal-result').classList.add('hidden');
      $('modal-match-end').classList.add('hidden');
    }
  }

  // ==================== OPEN ROOMS LIST & JOIN ====================
  async function refreshOpenRooms() {
    const listEl = $('open-rooms-list');
    listEl.innerHTML = `<div style="font-size:12.5px; color:var(--text-muted); padding:6px 0;">正在搜尋公開房間...</div>`;
    try {
      const rooms = await net.listOpenRooms();
      if (rooms.length === 0) {
        listEl.innerHTML = `<div style="font-size:12.5px; color:var(--text-muted); padding:6px 0;">暫時未有等待中的公開房間，歡迎立即開新房！</div>`;
        return;
      }
      listEl.innerHTML = rooms
        .map(
          (r) => `
          <div class="room-list-item">
            <div>
              <strong style="color:var(--gold-bright); letter-spacing:1px;">${escapeHtml(r.code)}</strong>
              <span style="margin-left:8px;">${escapeHtml(r.hostName)}</span>
              <span class="pill" style="margin-left:6px; font-size:11px;">${r.settings.ruleset === 'jp' ? '🇯🇵日式' : '🇭🇰港式'}・${
                r.settings.mode === 'skill' ? '⚡技能' : '🀄標準'
              }</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:12px; color:#6ee7b7;">${r.humanCount}/4 人</span>
              <button class="btn btn-sm btn-gold btn-quick-join" data-code="${escapeHtml(r.code)}">加入</button>
            </div>
          </div>`
        )
        .join('');

      listEl.querySelectorAll('.btn-quick-join').forEach((btn) => {
        btn.onclick = () => joinRoomFlow(btn.dataset.code);
      });
    } catch (err) {
      listEl.innerHTML = `<div style="font-size:12px; color:#fca5a5; padding:6px 0;">${escapeHtml(err.message)}</div>`;
    }
  }

  async function joinRoomFlow(code) {
    savePrefs();
    try {
      await net.joinRoom(code, ui.playerName, ui.selectedCharId);
      showNotice(`成功加入房間 ${code.toUpperCase()}！`);
    } catch (err) {
      showNotice(err.message, true, 5200);
    }
  }

  function updateAudioButtons() {
    const mText = HKMJ.audio.muted ? '🔇 音效：關' : '🔊 音效：開';
    const activeRuleset =
      ui.screen === 'game' && ui.publicState && ui.publicState.settings
        ? ui.publicState.settings.ruleset
        : ui.selectedRuleset;
    const langTag = activeRuleset === 'jp' ? '日語語音' : '廣東話';
    const homeVText = HKMJ.audio.voiceEnabled ? '🗣️ 語音：開' : '🔇 語音：關';
    const gameVText = HKMJ.audio.voiceEnabled ? `🗣️ ${langTag}：開` : `🔇 ${langTag}：關`;
    $('btn-home-mute').textContent = mText;
    $('btn-game-mute').textContent = mText;
    $('btn-home-voice').textContent = homeVText;
    $('btn-home-voice').title = '香港麻雀使用廣東話（第三聲「上」「糊」），日本麻雀使用日語喊牌';
    $('btn-game-voice').textContent = gameVText;
  }

  // ==================== BOOTSTRAP ====================
  function init() {
    net = new HKMJ.NetworkManager({
      onRoomUpdate: (meta, seats, mySeat, isHost) => {
        renderLobby(meta, seats, mySeat, isHost);
      },
      onGameUpdate: (ps, ph) => {
        ui.publicState = ps;
        ui.privateHand = ph;
        renderGameTable();
      },
      onError: (msg) => {
        showNotice(msg, true, 6000);
      }
    });

    if (!net.isOnlineAvailable()) {
      const p = $('firebase-status-pill');
      p.textContent = '● 離線模式';
      p.className = 'pill pill-crimson';
    }

    $('input-player-name').value = ui.playerName;
    updateAudioButtons();
    renderHomeScreen();
    renderGuideContent();

    // Main Menu Navigation
    $('nav-go-play').onclick = () => { HKMJ.audio.playSelect(); showScreen('play'); };
    $('nav-go-story').onclick = () => { HKMJ.audio.playSelect(); showScreen('story'); };
    $('nav-go-mode').onclick = () => { HKMJ.audio.playSelect(); showScreen('mode'); };
    $('nav-go-characters').onclick = () => { HKMJ.audio.playSelect(); showScreen('characters'); };
    $('home-hero-card').onclick = () => { HKMJ.audio.playSelect(); showScreen('characters'); };
    $('nav-open-guide').onclick = () => { HKMJ.audio.playSelect(); $('modal-guide').classList.remove('hidden'); };

    $('btn-story-ruleset').onclick = () => {
      HKMJ.audio.playSelect();
      ui.selectedRuleset = ui.selectedRuleset === 'jp' ? 'hk' : 'jp';
      savePrefs();
      renderStoryPage();
    };
    $('btn-story-unlock-all').onclick = () => {
      HKMJ.audio.playSelect();
      ui.storyUnlockAll = !ui.storyUnlockAll;
      localStorage.setItem('hkmj_story_unlock_all', String(ui.storyUnlockAll));
      renderStoryPage();
    };

    $('btn-edit-name').onclick = () => {
      const next = prompt('請輸入你的玩家暱稱（最多 12 字）：', ui.playerName);
      if (next && next.trim()) {
        ui.playerName = next.trim().slice(0, 12);
        $('input-player-name').value = ui.playerName;
        savePrefs();
        renderHomeScreen();
      }
    };

    // Sub-page back buttons & quick links
    document.querySelectorAll('.btn-back-home').forEach((btn) => {
      btn.onclick = () => { HKMJ.audio.playSelect(); savePrefs(); showScreen('home'); };
    });
    $('btn-mode-to-play').onclick = () => { HKMJ.audio.playSelect(); savePrefs(); showScreen('play'); };
    $('btn-char-to-play').onclick = () => { HKMJ.audio.playSelect(); savePrefs(); showScreen('play'); };
    $('btn-play-edit-mode').onclick = () => { HKMJ.audio.playSelect(); showScreen('mode'); };
    $('btn-play-edit-char').onclick = () => { HKMJ.audio.playSelect(); showScreen('characters'); };

    // Mode & Rules sub-page controls
    $('rule-btn-hk').onclick = () => { HKMJ.audio.playSelect(); ui.selectedRuleset = 'hk'; savePrefs(); renderModePage(); };
    $('rule-btn-jp').onclick = () => { HKMJ.audio.playSelect(); ui.selectedRuleset = 'jp'; savePrefs(); renderModePage(); };
    $('mode-btn-skill').onclick = () => { HKMJ.audio.playSelect(); ui.selectedMode = 'skill'; savePrefs(); renderModePage(); };
    $('mode-btn-classic').onclick = () => { HKMJ.audio.playSelect(); ui.selectedMode = 'classic'; savePrefs(); renderModePage(); };

    // Character filter tabs
    $('char-filter-tabs').querySelectorAll('.filter-tab').forEach((tab) => {
      tab.onclick = () => {
        HKMJ.audio.playSelect();
        ui.charFilter = tab.dataset.filter;
        $('char-filter-tabs').querySelectorAll('.filter-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderCharactersPage();
      };
    });

    // Guide tabs
    $('guide-tabs').querySelectorAll('.filter-tab').forEach((tab) => {
      tab.onclick = () => {
        ui.guideTab = tab.dataset.tab;
        $('guide-tabs').querySelectorAll('.filter-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderGuideContent();
      };
    });
    $('btn-game-guide').onclick = () => $('modal-guide').classList.remove('hidden');
    $('btn-close-guide').onclick = () => $('modal-guide').classList.add('hidden');
    $('modal-guide').addEventListener('click', (e) => {
      if (e.target === $('modal-guide')) $('modal-guide').classList.add('hidden');
    });

    // Play & Rooms Actions
    $('btn-start-solo').onclick = () => {
      savePrefs();
      ui.selectedTileId = null;
      ui.lastShownBannerSeq = 0;
      ui.lastShownSkillSeq = 0;
      ui.lastDiscardSeq = 0;
      ui.lastRevealedRoundKey = null;
      clearWinRevealOverlay();
      net.startOfflineGame(ui.playerName, ui.selectedCharId, getConfiguredSettings());
    };

    $('btn-create-room').onclick = async () => {
      savePrefs();
      const btn = $('btn-create-room');
      btn.disabled = true;
      btn.textContent = '正在建立房間...';
      try {
        ui.lastShownBannerSeq = 0;
        ui.lastShownSkillSeq = 0;
        ui.lastDiscardSeq = 0;
        ui.lastRevealedRoundKey = null;
        clearWinRevealOverlay();
        const code = await net.createRoom(ui.playerName, ui.selectedCharId, getConfiguredSettings());
        showNotice(`房間 ${code} 建立成功！快分享房號給朋友吧！`);
      } catch (err) {
        showNotice(err.message, true, 6500);
      } finally {
        btn.disabled = false;
        btn.textContent = '🏠 建立多人房間（最多 4 人連線）';
      }
    };

    $('btn-join-room').onclick = () => joinRoomFlow($('input-room-code').value);
    $('input-room-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinRoomFlow($('input-room-code').value);
    });
    $('btn-refresh-rooms').onclick = () => refreshOpenRooms();

    // Lobby buttons
    $('btn-copy-code').onclick = () => {
      if (!net.roomCode) return;
      navigator.clipboard?.writeText(net.roomCode).then(() => showNotice(`已複製房號：${net.roomCode}`)).catch(() => showNotice(`房號：${net.roomCode}`));
    };
    $('btn-copy-link').onclick = () => {
      if (!net.roomCode) return;
      const url = `${location.origin}${location.pathname}?room=${net.roomCode}`;
      navigator.clipboard?.writeText(url).then(() => showNotice('已複製房間邀請連結！')).catch(() => showNotice(url));
    };
    $('btn-leave-lobby').onclick = () => {
      net.leaveRoom();
      showScreen('home');
    };

    // Audio toggles
    const toggleMute = () => { HKMJ.audio.muted = !HKMJ.audio.muted; updateAudioButtons(); };
    const toggleVoice = () => { HKMJ.audio.voiceEnabled = !HKMJ.audio.voiceEnabled; updateAudioButtons(); };
    $('btn-home-mute').onclick = toggleMute;
    $('btn-game-mute').onclick = toggleMute;
    $('btn-home-voice').onclick = toggleVoice;
    $('btn-game-voice').onclick = toggleVoice;

    $('btn-game-leave').onclick = () => {
      if (confirm('確定要離開目前牌局並返回主選單嗎？')) {
        clearWinRevealOverlay();
        $('modal-result').classList.add('hidden');
        $('skill-pick-overlay').classList.add('hidden');
        net.leaveRoom();
        showScreen('home');
      }
    };

    // Expose win reveal helpers for inspection / replay
    HKMJ.getWinEffectTier = getWinEffectTier;
    HKMJ.playWinRevealCinematic = playWinRevealCinematic;

    // Enter/Space shortcut to discard selected tile
    root.addEventListener('keydown', (e) => {
      if (ui.screen !== 'game') return;
      if ((e.key === 'Enter' || e.key === ' ') && ui.selectedTileId && ui.publicState) {
        const ps = ui.publicState;
        if (ps.phase === 'playing' && ps.turnSeat === net.mySeat && !ui.riichiPickingMode && !ui.swapPickingMode) {
          e.preventDefault();
          const tileId = ui.selectedTileId;
          const me = ps.players[net.mySeat];
          if (me.riichi && ui.privateHand && tileId !== ui.privateHand.lastDrawnTile) return;
          ui.selectedTileId = null;
          HKMJ.audio.playDiscard();
          net.sendAction('discard', { tile: tileId });
        }
      }
    });

    // Direct invite link (?room=CODE) jumps right into Play sub-page with code prefilled!
    const params = new URLSearchParams(location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      $('input-room-code').value = inviteCode.toUpperCase();
      showScreen('play');
      showNotice(`偵測到邀請房號 ${inviteCode.toUpperCase()}，輸入暱稱後按「加入房間」即可入座！`, false, 5500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
