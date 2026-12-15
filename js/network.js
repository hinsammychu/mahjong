(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  function generateUid() {
    const stored = sessionStorage.getItem('hkmj_uid');
    if (stored) return stored;
    const uid = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    sessionStorage.setItem('hkmj_uid', uid);
    return uid;
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'HK';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  // Strip undefined recursively before Firebase writes
  function sanitizeForFirebase(obj) {
    if (obj === undefined) return null;
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      return obj.map((v) => sanitizeForFirebase(v));
    }
    const out = {};
    for (const k of Object.keys(obj)) {
      const val = obj[k];
      if (val !== undefined) {
        out[k] = sanitizeForFirebase(val);
      }
    }
    return out;
  }

  // Normalize Firebase snapshots (Firebase omits empty arrays!)
  function normalizePublicState(ps) {
    if (!ps) return null;
    const players = [0, 1, 2, 3].map((i) => {
      const p = (ps.players && ps.players[i]) || {};
      return {
        ...p,
        seat: i,
        melds: Array.isArray(p.melds) ? p.melds.map((m) => ({ ...m, tiles: m.tiles || [] })) : [],
        flowers: Array.isArray(p.flowers) ? p.flowers : [],
        discards: Array.isArray(p.discards) ? p.discards : []
      };
    });
    const roundResult = ps.roundResult
      ? {
          ...ps.roundResult,
          winners: Array.isArray(ps.roundResult.winners)
            ? ps.roundResult.winners.map((w) => ({
                ...w,
                hand: w.hand || [],
                melds: (w.melds || []).map((m) => ({ ...m, tiles: m.tiles || [] })),
                flowers: w.flowers || [],
                items: w.items || []
              }))
            : [],
          deltas: ps.roundResult.deltas || [0, 0, 0, 0],
          allHands: Array.isArray(ps.roundResult.allHands)
            ? ps.roundResult.allHands.map((h) => ({
                ...h,
                hand: h.hand || [],
                melds: (h.melds || []).map((m) => ({ ...m, tiles: m.tiles || [] })),
                flowers: h.flowers || []
              }))
            : []
        }
      : null;

    return {
      ...ps,
      settings: { ...HKMJ.DEFAULT_SETTINGS, ...(ps.settings || {}) },
      players,
      doraIndicators: Array.isArray(ps.doraIndicators) ? ps.doraIndicators : [],
      skillEvents: Array.isArray(ps.skillEvents) ? ps.skillEvents : [],
      pendingClaimSeats: Array.isArray(ps.pendingClaimSeats) ? ps.pendingClaimSeats : [],
      roundResult,
      matchResult: ps.matchResult || null
    };
  }

  function normalizePrivateHand(ph) {
    if (!ph) return null;
    const to = ph.turnOptions
      ? {
          ...ph.turnOptions,
          ankans: Array.isArray(ph.turnOptions.ankans) ? ph.turnOptions.ankans : [],
          kakans: Array.isArray(ph.turnOptions.kakans) ? ph.turnOptions.kakans : [],
          riichiDiscards: Array.isArray(ph.turnOptions.riichiDiscards) ? ph.turnOptions.riichiDiscards : [],
          tenpaiMap: ph.turnOptions.tenpaiMap || {}
        }
      : null;

    const co = ph.claimOptions
      ? {
          ...ph.claimOptions,
          chowOptions: Array.isArray(ph.claimOptions.chowOptions)
            ? ph.claimOptions.chowOptions.map((o) => ({ ...o, useTiles: o.useTiles || [] }))
            : []
        }
      : null;

    const sdc = ph.skillDrawChoice
      ? {
          ...ph.skillDrawChoice,
          options: Array.isArray(ph.skillDrawChoice.options) ? ph.skillDrawChoice.options : []
        }
      : null;

    return {
      hand: Array.isArray(ph.hand) ? ph.hand : [],
      lastDrawnTile: ph.lastDrawnTile || null,
      skillHighlightCodes: Array.isArray(ph.skillHighlightCodes) ? ph.skillHighlightCodes : [],
      dangerInfo: Array.isArray(ph.dangerInfo) ? ph.dangerInfo : [],
      isFuriten: !!ph.isFuriten,
      selfWinBonusFan: ph.selfWinBonusFan || 0,
      currentWaits: Array.isArray(ph.currentWaits) ? ph.currentWaits : [],
      turnOptions: to,
      claimOptions: co,
      skillDrawChoice: sdc
    };
  }

  class NetworkManager {
    constructor(callbacks) {
      this.cb = callbacks || {};
      this.uid = generateUid();
      this.db = null;
      this.firebaseReady = false;
      this.firebaseError = null;

      this.mode = null; // 'online' | 'offline'
      this.roomCode = null;
      this.mySeat = 0;
      this.isHost = false;

      this.roomMeta = null;
      this.seats = null;
      this.publicState = null;
      this.privateHand = null;

      // Authoritative engine (used by offline mode OR online Host)
      this.engine = null;
      this._aiTimer = null;
      this._listeners = [];
      this._processedActionIds = new Set();

      this._initFirebase();
    }

    _initFirebase() {
      try {
        if (typeof root.firebase !== 'undefined' && root.firebase.database) {
          if (!root.firebase.apps || root.firebase.apps.length === 0) {
            root.firebase.initializeApp(HKMJ.FIREBASE_CONFIG);
          }
          this.db = root.firebase.database();
          this.firebaseReady = true;
        } else {
          this.firebaseError = 'Firebase SDK 未載入，僅可使用單機模式。';
        }
      } catch (err) {
        this.firebaseError = err && err.message ? err.message : 'Firebase 初始化失敗';
        this.firebaseReady = false;
      }
    }

    isOnlineAvailable() {
      return this.firebaseReady && !!this.db;
    }

    _clearAITimer() {
      if (this._aiTimer) {
        clearTimeout(this._aiTimer);
        this._aiTimer = null;
      }
    }

    _detachListeners() {
      for (const { ref, event, fn } of this._listeners) {
        try {
          ref.off(event, fn);
        } catch (_) {}
      }
      this._listeners = [];
    }

    _listen(ref, event, fn) {
      ref.on(event, fn, (err) => {
        if (this.cb.onError) {
          this.cb.onError(this._formatFirebaseError(err));
        }
      });
      this._listeners.push({ ref, event, fn });
    }

    _formatFirebaseError(err) {
      const msg = (err && err.message) || String(err);
      if (msg.toLowerCase().includes('permission_denied') || msg.toLowerCase().includes('permission denied')) {
        return 'Firebase Realtime Database 權限不足（PERMISSION_DENIED）。請於 Firebase Console 確認 Realtime Database 規則允許讀寫 /rooms，或直接使用「單機快速對戰」模式。';
      }
      return '連線錯誤：' + msg;
    }

    // ==================== OFFLINE SOLO MODE ====================

    startOfflineGame(playerName, characterId, settings) {
      this.leaveRoom();
      this.mode = 'offline';
      this.roomCode = 'LOCAL';
      this.mySeat = 0;
      this.isHost = true;

      const finalSettings = { ...HKMJ.DEFAULT_SETTINGS, ...(settings || {}) };
      // Randomly pick 3 distinct AI characters from the full roster for normal matches!
      const otherChars = shuffleArray(HKMJ.CHARACTERS.filter((c) => c.id !== characterId));
      const aiChars = [otherChars[0], otherChars[1], otherChars[2]];

      const seatConfigs = [
        { seat: 0, uid: this.uid, name: playerName || '雀神玩家', isAI: false, characterId },
        { seat: 1, uid: 'ai_1', name: `${aiChars[0].name} (電腦)`, isAI: true, characterId: aiChars[0].id },
        { seat: 2, uid: 'ai_2', name: `${aiChars[1].name} (電腦)`, isAI: true, characterId: aiChars[1].id },
        { seat: 3, uid: 'ai_3', name: `${aiChars[2].name} (電腦)`, isAI: true, characterId: aiChars[2].id }
      ];

      this.seats = seatConfigs.map((s) => ({ ...s, ready: true, connected: true }));
      this.roomMeta = {
        code: 'LOCAL',
        hostUid: this.uid,
        status: 'playing',
        settings: finalSettings
      };

      this.engine = new HKMJ.GameEngine(finalSettings, seatConfigs);
      this.engine.startRound();
      this._syncLocalState();
      this._scheduleHostAutomation();
    }

    startStoryGame(playerName, characterId, stageId, baseSettings) {
      this.leaveRoom();
      this.mode = 'offline';
      this.roomCode = 'STORY';
      this.mySeat = 0;
      this.isHost = true;

      const stage = HKMJ.getStoryStage(stageId);
      const finalSettings = {
        ...HKMJ.DEFAULT_SETTINGS,
        ...(baseSettings || {}),
        mode: 'skill',
        matchLength: 'hanchan',
        storyStageId: stage.id
      };

      const oppChars = stage.opponents.map((id) => HKMJ.getCharacter(id));
      const seatConfigs = [
        { seat: 0, uid: this.uid, name: playerName || '挑戰者', isAI: false, characterId },
        ...oppChars.map((ch, idx) => ({
          seat: idx + 1,
          uid: `story_ai_${idx + 1}`,
          name: ch.name,
          isAI: true,
          characterId: ch.id
        }))
      ];

      this.seats = seatConfigs.map((s) => ({ ...s, ready: true, connected: true }));
      this.roomMeta = {
        code: 'STORY',
        hostUid: this.uid,
        status: 'playing',
        settings: finalSettings
      };

      this.engine = new HKMJ.GameEngine(finalSettings, seatConfigs);
      this.engine.startRound();
      this._syncLocalState();
      this._scheduleHostAutomation();
    }

    _syncLocalState() {
      if (!this.engine) return;
      const exported = this.engine.exportState();
      this.publicState = normalizePublicState(exported.publicState);
      this.privateHand = normalizePrivateHand(exported.privateHands[this.mySeat]);
      if (this.cb.onGameUpdate) {
        this.cb.onGameUpdate(this.publicState, this.privateHand);
      }
    }

    // ==================== ONLINE FIREBASE RTDB ROOMS ====================

    async listOpenRooms() {
      if (!this.isOnlineAvailable()) return [];
      try {
        const snap = await this.db.ref('rooms').limitToLast(20).once('value');
        const val = snap.val();
        if (!val) return [];
        const cutoff = Date.now() - 2 * 60 * 60 * 1000;
        const rooms = [];
        for (const code of Object.keys(val)) {
          const r = val[code];
          if (!r || !r.meta) continue;
          if (r.meta.status !== 'lobby') continue;
          if ((r.meta.createdAt || 0) < cutoff) continue;
          const seats = r.seats || [];
          const humanCount = Object.values(seats).filter((s) => s && !s.isAI && s.uid).length;
          if (humanCount === 0) continue;
          rooms.push({
            code,
            hostName: (seats[0] && seats[0].name) || '房主',
            humanCount,
            settings: { ...HKMJ.DEFAULT_SETTINGS, ...(r.meta.settings || {}) },
            createdAt: r.meta.createdAt
          });
        }
        return rooms.sort((a, b) => b.createdAt - a.createdAt);
      } catch (err) {
        throw new Error(this._formatFirebaseError(err));
      }
    }

    async createRoom(playerName, characterId, settings) {
      if (!this.isOnlineAvailable()) {
        throw new Error(this.firebaseError || '無法連接 Firebase 伺服器');
      }
      this.leaveRoom();

      const code = generateRoomCode();
      const finalSettings = { ...HKMJ.DEFAULT_SETTINGS, ...(settings || {}) };
      const otherChars = shuffleArray(HKMJ.CHARACTERS.filter((c) => c.id !== characterId));

      const seats = [
        {
          seat: 0,
          uid: this.uid,
          name: playerName || '房主',
          isAI: false,
          characterId: characterId || 'jade',
          ready: true,
          connected: true
        },
        {
          seat: 1,
          uid: null,
          name: '等待加入...',
          isAI: false,
          characterId: otherChars[0].id,
          ready: false,
          connected: false
        },
        {
          seat: 2,
          uid: null,
          name: '等待加入...',
          isAI: false,
          characterId: otherChars[1].id,
          ready: false,
          connected: false
        },
        {
          seat: 3,
          uid: null,
          name: '等待加入...',
          isAI: false,
          characterId: otherChars[2].id,
          ready: false,
          connected: false
        }
      ];

      const roomData = sanitizeForFirebase({
        meta: {
          code,
          hostUid: this.uid,
          createdAt: Date.now(),
          status: 'lobby',
          settings: finalSettings
        },
        seats
      });

      try {
        await this.db.ref(`rooms/${code}`).set(roomData);
      } catch (err) {
        throw new Error(this._formatFirebaseError(err));
      }

      this.mode = 'online';
      this.roomCode = code;
      this.mySeat = 0;
      this.isHost = true;
      this.roomMeta = roomData.meta;
      this.seats = seats;

      this._attachOnlineListeners(code, 0, true);
      return code;
    }

    async joinRoom(rawCode, playerName, characterId) {
      if (!this.isOnlineAvailable()) {
        throw new Error(this.firebaseError || '無法連接 Firebase 伺服器');
      }
      const code = String(rawCode || '').trim().toUpperCase();
      if (!code) throw new Error('請輸入有效房間號碼');

      this.leaveRoom();

      const roomRef = this.db.ref(`rooms/${code}`);
      let snap;
      try {
        snap = await roomRef.once('value');
      } catch (err) {
        throw new Error(this._formatFirebaseError(err));
      }

      const room = snap.val();
      if (!room || !room.meta) {
        throw new Error(`找不到房間「${code}」，請檢查房號是否正確。`);
      }

      const seatsArr = [0, 1, 2, 3].map((i) => (room.seats && room.seats[i]) || { seat: i });
      // Check if we already occupy a seat (reconnecting!)
      let seatIdx = seatsArr.findIndex((s) => s.uid === this.uid);

      if (seatIdx === -1) {
        if (room.meta.status !== 'lobby') {
          throw new Error('該房間的牌局已經開始，無法中途加入。');
        }
        // Try claiming an open seat atomically
        let claimedSeat = -1;
        for (let i = 0; i < 4; i++) {
          const seatRef = roomRef.child(`seats/${i}`);
          const tx = await seatRef.transaction((curr) => {
            if (!curr || (!curr.uid && !curr.isAI)) {
              return sanitizeForFirebase({
                seat: i,
                uid: this.uid,
                name: playerName || `玩家${i + 1}`,
                isAI: false,
                characterId: characterId || HKMJ.CHARACTERS[i].id,
                ready: true,
                connected: true
              });
            }
            return; // abort
          });
          if (tx.committed) {
            claimedSeat = i;
            break;
          }
        }
        if (claimedSeat === -1) {
          throw new Error('房間已滿（最多 4 人同時遊玩），請另開新房。');
        }
        seatIdx = claimedSeat;
      } else {
        // Reconnect presence
        await roomRef.child(`seats/${seatIdx}/connected`).set(true);
      }

      this.mode = 'online';
      this.roomCode = code;
      this.mySeat = seatIdx;
      this.isHost = room.meta.hostUid === this.uid;
      this.roomMeta = room.meta;
      this.seats = seatsArr;

      this._attachOnlineListeners(code, seatIdx, this.isHost);
      return { code, seat: seatIdx };
    }

    _attachOnlineListeners(code, seatIdx, isHost) {
      this._detachListeners();
      this._processedActionIds.clear();
      const roomRef = this.db.ref(`rooms/${code}`);

      // Presence hook
      const myConnRef = roomRef.child(`seats/${seatIdx}/connected`);
      myConnRef.set(true).catch(() => {});
      myConnRef.onDisconnect().set(false).catch(() => {});

      // Listen meta & seats
      this._listen(roomRef.child('meta'), 'value', (snap) => {
        const meta = snap.val();
        if (!meta) return;
        this.roomMeta = {
          ...meta,
          settings: { ...HKMJ.DEFAULT_SETTINGS, ...(meta.settings || {}) }
        };
        this.isHost = meta.hostUid === this.uid;
        if (this.cb.onRoomUpdate) {
          this.cb.onRoomUpdate(this.roomMeta, this.seats, this.mySeat, this.isHost);
        }
      });

      this._listen(roomRef.child('seats'), 'value', (snap) => {
        const raw = snap.val() || [];
        this.seats = [0, 1, 2, 3].map((i) => ({
          seat: i,
          uid: null,
          name: '等待加入...',
          isAI: false,
          characterId: HKMJ.CHARACTERS[i].id,
          ready: false,
          connected: false,
          ...(raw[i] || {})
        }));
        if (this.cb.onRoomUpdate) {
          this.cb.onRoomUpdate(this.roomMeta, this.seats, this.mySeat, this.isHost);
        }
      });

      // Listen publicState
      this._listen(roomRef.child('publicState'), 'value', (snap) => {
        const val = snap.val();
        if (!val) return;
        this.publicState = normalizePublicState(val);
        if (this.cb.onGameUpdate) {
          this.cb.onGameUpdate(this.publicState, this.privateHand);
        }
      });

      // Listen own privateHand
      this._listen(roomRef.child(`privateHands/${seatIdx}`), 'value', (snap) => {
        const val = snap.val();
        if (!val) return;
        this.privateHand = normalizePrivateHand(val);
        if (this.cb.onGameUpdate && this.publicState) {
          this.cb.onGameUpdate(this.publicState, this.privateHand);
        }
      });

      // If Host, listen for incoming player actions
      if (isHost) {
        this._listen(roomRef.child('actions'), 'child_added', (snap) => {
          const actionId = snap.key;
          const act = snap.val();
          if (!act || this._processedActionIds.has(actionId)) return;
          this._processedActionIds.add(actionId);
          // Remove processed action from queue
          snap.ref.remove().catch(() => {});
          this._handleHostAction(act);
        });
      }
    }

    async updateMyCharacter(characterId) {
      if (this.mode !== 'online' || !this.roomCode) return;
      await this.db.ref(`rooms/${this.roomCode}/seats/${this.mySeat}/characterId`).set(characterId);
    }

    async updateRoomSettings(patch) {
      if (this.mode !== 'online' || !this.isHost || !this.roomCode) return;
      const next = { ...(this.roomMeta.settings || HKMJ.DEFAULT_SETTINGS), ...patch };
      await this.db.ref(`rooms/${this.roomCode}/meta/settings`).set(sanitizeForFirebase(next));
    }

    async toggleSeatAI(seatIdx) {
      if (this.mode !== 'online' || !this.isHost || !this.roomCode || seatIdx === 0) return;
      const curr = this.seats[seatIdx];
      if (!curr) return;
      // Don't overwrite a connected human player
      if (curr.uid && !curr.isAI && curr.connected) return;
      const ch = HKMJ.getCharacter(curr.characterId);
      const nextSeat = curr.isAI
        ? {
            seat: seatIdx,
            uid: null,
            name: '等待加入...',
            isAI: false,
            characterId: ch.id,
            ready: false,
            connected: false
          }
        : {
            seat: seatIdx,
            uid: `ai_${seatIdx}`,
            name: `${ch.name} (電腦)`,
            isAI: true,
            characterId: ch.id,
            ready: true,
            connected: true
          };
      await this.db.ref(`rooms/${this.roomCode}/seats/${seatIdx}`).set(sanitizeForFirebase(nextSeat));
    }

    async hostStartOnlineGame() {
      if (this.mode !== 'online' || !this.isHost || !this.roomCode) return;
      // Auto-fill any empty open seats with randomly chosen distinct AI bots
      const usedChars = new Set(this.seats.filter((s) => s.uid && !s.isAI).map((s) => s.characterId));
      const availablePool = shuffleArray(HKMJ.CHARACTERS.filter((c) => !usedChars.has(c.id)));
      const finalSeats = this.seats.map((s, idx) => {
        if (s.uid && !s.isAI) return s;
        let charId = s.isAI && !usedChars.has(s.characterId) ? s.characterId : (availablePool.shift()?.id || s.characterId);
        usedChars.add(charId);
        const ch = HKMJ.getCharacter(charId);
        return {
          seat: idx,
          uid: `ai_${idx}`,
          name: `${ch.name} (電腦)`,
          isAI: true,
          characterId: charId,
          ready: true,
          connected: true
        };
      });

      const settings = { ...HKMJ.DEFAULT_SETTINGS, ...(this.roomMeta.settings || {}) };
      this.engine = new HKMJ.GameEngine(settings, finalSeats);
      this.engine.startRound();

      const exported = this.engine.exportState();
      const updates = {};
      updates[`rooms/${this.roomCode}/seats`] = sanitizeForFirebase(finalSeats);
      updates[`rooms/${this.roomCode}/meta/status`] = 'playing';
      updates[`rooms/${this.roomCode}/actions`] = null;
      updates[`rooms/${this.roomCode}/publicState`] = sanitizeForFirebase(exported.publicState);
      updates[`rooms/${this.roomCode}/privateHands`] = sanitizeForFirebase(exported.privateHands);

      await this.db.ref().update(updates);
      this._scheduleHostAutomation();
    }

    async _pushOnlineEngineState() {
      if (this.mode !== 'online' || !this.isHost || !this.engine || !this.roomCode) return;
      const exported = this.engine.exportState();
      const updates = {};
      updates[`rooms/${this.roomCode}/publicState`] = sanitizeForFirebase(exported.publicState);
      updates[`rooms/${this.roomCode}/privateHands`] = sanitizeForFirebase(exported.privateHands);
      await this.db.ref().update(updates).catch((err) => {
        if (this.cb.onError) this.cb.onError(this._formatFirebaseError(err));
      });
    }

    // ==================== UNIFIED PLAYER ACTIONS ====================

    sendAction(type, payload = {}) {
      const act = {
        seat: this.mySeat,
        uid: this.uid,
        type,
        ...payload,
        ts: Date.now()
      };

      if (this.mode === 'offline' || this.isHost) {
        this._handleHostAction(act);
      } else if (this.mode === 'online' && this.roomCode) {
        this.db.ref(`rooms/${this.roomCode}/actions`).push(sanitizeForFirebase(act)).catch((err) => {
          if (this.cb.onError) this.cb.onError(this._formatFirebaseError(err));
        });
      }
    }

    _handleHostAction(act) {
      if (!this.engine) return;
      const seat = Number(act.seat);
      const player = this.engine.players[seat];
      if (!player) return;

      // Verify ownership for online non-AI seats
      if (this.mode === 'online' && !player.isAI && act.uid !== player.uid && act.uid !== this.uid) {
        return;
      }

      let changed = false;
      if (act.type === 'next_round') {
        if (this.engine.phase === 'round_end') {
          this.engine.advanceNextRound();
          changed = true;
        }
      } else if (
        (this.engine.phase === 'playing' || this.engine.phase === 'skill_draw_choice') &&
        this.engine.turnSeat === seat
      ) {
        const res = this.engine.performTurnAction(seat, act);
        changed = res.ok;
      } else if (this.engine.phase === 'claim_window' || this.engine.phase === 'robbing_kong') {
        const res = this.engine.submitClaimResponse(seat, act);
        changed = res.ok;
      }

      if (changed) {
        this._clearAITimer();
        if (this.mode === 'offline') {
          this._syncLocalState();
        } else {
          this._pushOnlineEngineState();
        }
        this._scheduleHostAutomation();
      }
    }

    _scheduleHostAutomation() {
      this._clearAITimer();
      if (!this.engine) return;

      const phase = this.engine.phase;
      if (phase === 'round_end' || phase === 'match_end' || phase === 'game_over') return;

      // Case 1: Claim Window -> respond automatically for any pending AI seats!
      if (phase === 'claim_window' || phase === 'robbing_kong') {
        const pendingAISeats = Object.keys(this.engine.pendingClaims)
          .map(Number)
          .filter((s) => this.engine.players[s].isAI && this.engine.pendingClaims[s].response === null);

        if (pendingAISeats.length > 0) {
          this._aiTimer = setTimeout(() => {
            if (!this.engine || (this.engine.phase !== 'claim_window' && this.engine.phase !== 'robbing_kong')) return;
            for (const s of pendingAISeats) {
              const entry = this.engine.pendingClaims[s];
              if (!entry || entry.response) continue;
              const aiAct = HKMJ.chooseAIClaimAction(this.engine, s, entry.options);
              this.engine.submitClaimResponse(s, aiAct);
              if (this.engine.phase !== 'claim_window' && this.engine.phase !== 'robbing_kong') break;
            }
            if (this.mode === 'offline') {
              this._syncLocalState();
            } else {
              this._pushOnlineEngineState();
            }
            this._scheduleHostAutomation();
          }, 460);
        }
        return;
      }

      // Case 2: Skill Draw Choice phase -> AI picks 1 of 2 wall tiles automatically!
      if (phase === 'skill_draw_choice') {
        const currSeat = this.engine.turnSeat;
        const currPlayer = this.engine.players[currSeat];
        if (currPlayer.isAI) {
          this._aiTimer = setTimeout(() => {
            if (!this.engine || this.engine.phase !== 'skill_draw_choice' || this.engine.turnSeat !== currSeat) return;
            const aiAct = HKMJ.chooseAISkillPickDraw(this.engine, currSeat);
            this.engine.performTurnAction(currSeat, aiAct);
            if (this.mode === 'offline') {
              this._syncLocalState();
            } else {
              this._pushOnlineEngineState();
            }
            this._scheduleHostAutomation();
          }, 520);
        }
        return;
      }

      // Case 3: Playing phase -> AI turn OR auto-discard for human in Riichi who cannot Tsumo!
      if (phase === 'playing') {
        const currSeat = this.engine.turnSeat;
        const currPlayer = this.engine.players[currSeat];
        if (currPlayer.isAI) {
          this._aiTimer = setTimeout(() => {
            if (!this.engine || this.engine.phase !== 'playing' || this.engine.turnSeat !== currSeat) return;
            const aiAct = HKMJ.chooseAITurnAction(this.engine, currSeat);
            this.engine.performTurnAction(currSeat, aiAct);
            if (this.mode === 'offline') {
              this._syncLocalState();
            } else {
              this._pushOnlineEngineState();
            }
            this._scheduleHostAutomation();
          }, 680);
        } else if (currPlayer.riichi) {
          const opts = this.engine.getTurnOptions(currSeat);
          if (!opts.canTsumo) {
            // Smooth automatic discard after short pause when player is locked in Riichi
            this._aiTimer = setTimeout(() => {
              if (!this.engine || this.engine.phase !== 'playing' || this.engine.turnSeat !== currSeat) return;
              this.engine.performTurnAction(currSeat, {
                type: 'discard',
                tile: currPlayer.hand[currPlayer.hand.length - 1]
              });
              if (this.mode === 'offline') {
                this._syncLocalState();
              } else {
                this._pushOnlineEngineState();
              }
              this._scheduleHostAutomation();
            }, 820);
          }
        }
      }
    }

    // Host can let AI take over for a disconnected human player
    toggleAITakeover(seatIdx) {
      if (!this.isHost || !this.engine || !this.engine.players[seatIdx]) return;
      if (seatIdx === this.mySeat) return;
      const p = this.engine.players[seatIdx];
      p.isAI = !p.isAI;
      if (this.mode === 'offline') {
        this._syncLocalState();
      } else {
        this._pushOnlineEngineState();
      }
      this._scheduleHostAutomation();
    }

    leaveRoom() {
      this._clearAITimer();
      if (this.mode === 'online' && this.roomCode && this.db) {
        const seatRef = this.db.ref(`rooms/${this.roomCode}/seats/${this.mySeat}`);
        if (this.roomMeta && this.roomMeta.status === 'lobby' && !this.isHost) {
          // Free up seat in lobby
          seatRef.set(
            sanitizeForFirebase({
              seat: this.mySeat,
              uid: null,
              name: '等待加入...',
              isAI: false,
              characterId: HKMJ.CHARACTERS[this.mySeat].id,
              ready: false,
              connected: false
            })
          ).catch(() => {});
        } else {
          seatRef.child('connected').set(false).catch(() => {});
        }
      }
      this._detachListeners();
      this.mode = null;
      this.roomCode = null;
      this.engine = null;
      this.roomMeta = null;
      this.seats = null;
      this.publicState = null;
      this.privateHand = null;
    }
  }

  HKMJ.NetworkManager = NetworkManager;
})(typeof window !== 'undefined' ? window : globalThis);
