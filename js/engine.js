(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pullFromPool(pool, predicate, count) {
    const picked = [];
    for (let i = pool.length - 1; i >= 0 && picked.length < count; i--) {
      if (predicate(pool[i])) {
        picked.push(pool.splice(i, 1)[0]);
      }
    }
    return picked;
  }

  // Atomically pull exact list of tile codes from pool (returns pulled tiles or null if any missing)
  function pullExactCodes(pool, codes) {
    const needed = {};
    for (const c of codes) needed[c] = (needed[c] || 0) + 1;
    const avail = {};
    for (const t of pool) {
      if (HKMJ.isFlower(t)) continue;
      const c = HKMJ.tileCode(t);
      avail[c] = (avail[c] || 0) + 1;
    }
    for (const c in needed) {
      if ((avail[c] || 0) < needed[c]) return null;
    }
    const pulled = [];
    for (const c of codes) {
      const idx = pool.findIndex((t) => HKMJ.tileCode(t) === c);
      if (idx !== -1) pulled.push(pool.splice(idx, 1)[0]);
    }
    return pulled;
  }

  class GameEngine {
    constructor(settings, seatConfigs) {
      const merged = { ...HKMJ.DEFAULT_SETTINGS, ...(settings || {}) };
      if (merged.ruleset === 'jp') {
        merged.flowers = false;
        merged.minFan = 1;
        merged.startingScore = 25000;
      } else {
        merged.ruleset = 'hk';
        merged.startingScore = merged.startingScore || 1000;
      }
      this.settings = merged;

      this.roundWind = 0; // 0=東, 1=南, 2=西, 3=北
      this.dealerSeat = 0;
      this.roundNumber = 1;
      this.honba = 0;
      this.riichiPot = 0;
      this.actionSeq = 0;

      this.players = [0, 1, 2, 3].map((seat) => {
        const cfg = (seatConfigs && seatConfigs[seat]) || {};
        const charId = cfg.characterId || HKMJ.CHARACTERS[seat % HKMJ.CHARACTERS.length].id;
        return {
          seat,
          uid: cfg.uid || `ai_${seat}`,
          name: cfg.name || HKMJ.AI_NAMES[seat],
          isAI: cfg.isAI !== undefined ? cfg.isAI : seat !== 0,
          characterId: charId,
          score: this.settings.startingScore,
          hand: [],
          melds: [],
          flowers: [],
          discards: [],
          riichi: false,
          doubleRiichi: false,
          ippatsu: false,
          riichiDangerActive: false,
          riichiWaitCodes: [],
          firstTurnUninterrupted: true,
          lastDrawnTile: null,
          skillHighlightCodes: [],
          skillCharges: 0,
          skillMaxCharges: 0
        };
      });

      this.wall = [];
      this.deadWall = [];
      this.doraCount = 1;
      this.phase = 'idle'; // 'playing' | 'skill_draw_choice' | 'claim_window' | 'robbing_kong' | 'round_end' | 'match_end'
      this.turnSeat = 0;
      this.lastDiscard = null;
      this.pendingClaims = {};
      this.pendingKakan = null;
      this.pendingSkillChoice = null; // { seat, type: 'draw_pick_two', options: [tA, tB], firstOnLeft }
      this.lastDrawWasRinshan = false;
      this.rinshanType = null;
      this.skillEvents = [];
      this.bannerEvent = null;
      this.roundResult = null;
      this.matchResult = null;
      this.anyCallMade = false;
    }

    isJP() {
      return this.settings.ruleset === 'jp';
    }

    isHanchan() {
      return this.settings.matchLength === 'hanchan';
    }

    getSeatWind(seat) {
      return (seat - this.dealerSeat + 4) % 4;
    }

    getDoraIndicators() {
      if (!this.isJP() || this.deadWall.length < 5) return [];
      return this.deadWall.slice(0, Math.min(this.doraCount, 5));
    }

    getUraDoraIndicators() {
      if (!this.isJP() || this.deadWall.length < 10) return [];
      return this.deadWall.slice(5, 5 + Math.min(this.doraCount, 5));
    }

    // Updated 星璃 passive: ONLY grants +1 fan/han when THIS seat wins!
    getSelfWinBonusFan(seat) {
      if (this.settings.mode !== 'skill') return 0;
      const sid = HKMJ.getCharacter(this.players[seat].characterId).skillId;
      return sid === 'self_win_plus1' ? 1 : 0;
    }

    buildScoringContext(seat, overrides = {}) {
      const p = this.players[seat];
      return {
        ruleset: this.settings.ruleset,
        melds: p.melds,
        flowers: p.flowers,
        seatWind: this.getSeatWind(seat),
        roundWind: this.roundWind,
        isRiichi: p.riichi,
        isDoubleRiichi: p.doubleRiichi,
        isIppatsu: p.ippatsu,
        flowersEnabled: !this.isJP() && this.settings.flowers,
        doraIndicators: this.getDoraIndicators(),
        uraDoraIndicators: this.getUraDoraIndicators(),
        redFives: this.isJP() && this.settings.redFives !== false,
        selfWinBonusFan: this.getSelfWinBonusFan(seat),
        minFan: this.isJP() ? 1 : this.settings.minFan,
        maxFan: this.settings.maxFan,
        ...overrides
      };
    }

    isFuriten(seat) {
      if (!this.isJP()) return false;
      const p = this.players[seat];
      if (p.hand.length !== 13 - p.melds.length * 3) return false;
      const myDiscardedCodes = new Set(p.discards.map((d) => HKMJ.tileCode(d.tile)));
      if (myDiscardedCodes.size === 0) return false;
      for (const code of myDiscardedCodes) {
        const testHand = [...p.hand, `${code}#9`];
        if (HKMJ.canFormWinningPattern(testHand, p.melds, 'jp')) return true;
      }
      return false;
    }

    startRound() {
      this.actionSeq++;
      this.phase = 'playing';
      this.turnSeat = this.dealerSeat;
      this.lastDiscard = null;
      this.pendingClaims = {};
      this.pendingKakan = null;
      this.pendingSkillChoice = null;
      this.lastDrawWasRinshan = false;
      this.rinshanType = null;
      this.roundResult = null;
      this.skillEvents = [];
      this.bannerEvent = null;
      this.anyCallMade = false;
      this.doraCount = 1;
      this.deadWall = [];

      for (const p of this.players) {
        const ch = HKMJ.getCharacter(p.characterId);
        p.hand = [];
        p.melds = [];
        p.flowers = [];
        p.discards = [];
        p.riichi = false;
        p.doubleRiichi = false;
        p.ippatsu = false;
        p.riichiDangerActive = false;
        p.riichiWaitCodes = [];
        p.firstTurnUninterrupted = true;
        p.lastDrawnTile = null;
        p.skillHighlightCodes = [];
        p.skillMaxCharges = this.settings.mode === 'skill' ? (ch.maxCharges || 0) : 0;
        p.skillCharges = p.skillMaxCharges;
      }

      this._dealWithSkills();

      if (this.settings.mode === 'skill') {
        for (const p of this.players) {
          const ch = HKMJ.getCharacter(p.characterId);
          if (ch.skillId === 'self_win_plus1') {
            this._pushSkillEvent(
              p.seat,
              ch,
              `專屬被動生效：只有自己食糊結算時額外 ＋1 ${this.isJP() ? '飜' : '翻'}！`
            );
          }
        }
      }

      if (!this.isJP() && this.settings.flowers) {
        for (let offset = 0; offset < 4; offset++) {
          const seat = (this.dealerSeat + offset) % 4;
          const eightFlowerWin = this._replaceInitialFlowers(seat);
          if (eightFlowerWin) {
            this._finishRoundEightFlowers(seat);
            return;
          }
          this.players[seat].hand = HKMJ.sortTiles(this.players[seat].hand);
        }
      } else {
        for (const p of this.players) {
          p.hand = HKMJ.sortTiles(p.hand);
        }
      }

      const dealer = this.players[this.dealerSeat];
      dealer.lastDrawnTile = dealer.hand[dealer.hand.length - 1];
    }

    _dealBossInstantRiichi(pool) {
      // Build a guaranteed concealed Pinfu/Menzen Tenpai 13-tile hand (3 sequences + 1 ryanmen wait + 1 non-value pair)
      // Worth 平糊(1)+門清(1)+立直(1)=3翻 in HK AND 立直(1)+雙立直(2)+平和(1) in JP!
      for (let attempt = 0; attempt < 35; attempt++) {
        const codes = [];
        const tempCount = {};
        const suits = shuffleArray(['m', 'p', 's']);

        // 1. Pick 3 sequences
        for (let k = 0; k < 3; k++) {
          const s = suits[k % 3];
          const n = 1 + Math.floor(Math.random() * 7);
          codes.push(`${n}${s}`, `${n + 1}${s}`, `${n + 2}${s}`);
        }
        // 2. Pick a two-sided ryanmen wait (2..7 + next)
        const rs = suits[Math.floor(Math.random() * 3)];
        const rn = 2 + Math.floor(Math.random() * 6); // 2..7 -> e.g. 45 waiting on 3/6
        codes.push(`${rn}${rs}`, `${rn + 1}${rs}`);

        // 3. Pick a suited pair (non-value so Pinfu holds in JP!)
        const ps = suits[Math.floor(Math.random() * 3)];
        const pn = 2 + Math.floor(Math.random() * 7);
        codes.push(`${pn}${ps}`, `${pn}${ps}`);

        // Ensure no single code exceeds 4 copies
        let ok = true;
        for (const c of codes) {
          tempCount[c] = (tempCount[c] || 0) + 1;
          if (tempCount[c] > 4) { ok = false; break; }
        }
        if (!ok) continue;

        const pulled = pullExactCodes(pool, codes);
        if (pulled && pulled.length === 13) {
          return pulled;
        }
      }
      return null;
    }

    _dealBossSanshokuOrIipeikou(pool) {
      const preferSanshoku = Math.random() < 0.5;
      const trySanshoku = () => {
        for (const n of shuffleArray([1, 2, 3, 4, 5, 6, 7])) {
          const codes = [
            `${n}m`, `${n + 1}m`, `${n + 2}m`,
            `${n}p`, `${n + 1}p`, `${n + 2}p`,
            `${n}s`, `${n + 1}s`, `${n + 2}s`
          ];
          const pulled = pullExactCodes(pool, codes);
          if (pulled) return { kind: 'sanshoku', label: `三色同順（${n}${n + 1}${n + 2}萬・筒・索）`, tiles: pulled };
        }
        return null;
      };
      const tryIipeikou = () => {
        const cands = [];
        for (const s of ['m', 'p', 's']) {
          for (let n = 1; n <= 7; n++) cands.push([s, n]);
        }
        for (const [s, n] of shuffleArray(cands)) {
          const codes = [`${n}${s}`, `${n}${s}`, `${n + 1}${s}`, `${n + 1}${s}`, `${n + 2}${s}`, `${n + 2}${s}`];
          const pulled = pullExactCodes(pool, codes);
          if (pulled) {
            const sCn = s === 'm' ? '萬' : s === 'p' ? '筒' : '索';
            return { kind: 'iipeikou', label: `一盃口（${n}${n + 1}${n + 2}${sCn}×2）`, tiles: pulled };
          }
        }
        return null;
      };
      return preferSanshoku ? (trySanshoku() || tryIipeikou()) : (tryIipeikou() || trySanshoku());
    }

    _dealWithSkills() {
      const includeFlowers = !this.isJP() && this.settings.flowers;
      const pool = shuffleArray(HKMJ.createDeck(includeFlowers));
      const reserved = [[], [], [], []];

      if (this.settings.mode === 'skill') {
        // Reserve Boss skills FIRST (especially 13-tile instant Riichi & 9-tile Sanshoku) so even 3-Boss final chapter always succeeds cleanly!
        const allSeats = shuffleArray([0, 1, 2, 3]);
        const priority = (seat) => {
          const sid = HKMJ.getCharacter(this.players[seat].characterId).skillId;
          if (sid === 'boss_instant_riichi') return 0;
          if (sid === 'boss_sanshoku_or_iipeikou') return 1;
          if (sid === 'boss_double_honor_triplets') return 2;
          return 3;
        };
        const dealOrder = allSeats.sort((a, b) => priority(a) - priority(b));

        for (const seat of dealOrder) {
          const p = this.players[seat];
          const ch = HKMJ.getCharacter(p.characterId);
          const seatWind = this.getSeatWind(seat);

          // ===== BOSS SKILLS =====
          if (ch.skillId === 'boss_instant_riichi') {
            const pulled = this._dealBossInstantRiichi(pool);
            if (pulled) {
              reserved[seat].push(...pulled);
              p.skillHighlightCodes = [...new Set(pulled.map(HKMJ.tileCode))];
              this._pushSkillEvent(seat, ch, '【魔王技發動】起手即成門前清天聽手牌，第一巡即可立直！');
            }
          } else if (ch.skillId === 'boss_double_honor_triplets') {
            const counts = {};
            for (const t of pool) {
              if (!HKMJ.isHonor(t)) continue;
              const c = HKMJ.tileCode(t);
              counts[c] = (counts[c] || 0) + 1;
            }
            const preferred = shuffleArray(['C', 'F', 'B', HKMJ.WINDS[seatWind], HKMJ.WINDS[this.roundWind]])
              .concat(shuffleArray(HKMJ.HONORS))
              .filter((c, i, arr) => arr.indexOf(c) === i && (counts[c] || 0) >= 3);
            const chosenPair = preferred.slice(0, 2);
            const pulledAll = [];
            for (const code of chosenPair) {
              pulledAll.push(...pullFromPool(pool, (t) => HKMJ.tileCode(t) === code, 3));
            }
            if (chosenPair.length === 2) {
              reserved[seat].push(...pulledAll);
              p.skillHighlightCodes = chosenPair;
              this._pushSkillEvent(
                seat,
                ch,
                `【魔王技發動】起手兩副字牌刻子：【${HKMJ.TILE_NAME(chosenPair[0])}×3】與【${HKMJ.TILE_NAME(chosenPair[1])}×3】！`
              );
            }
          } else if (ch.skillId === 'boss_sanshoku_or_iipeikou') {
            const res = this._dealBossSanshokuOrIipeikou(pool);
            if (res) {
              reserved[seat].push(...res.tiles);
              p.skillHighlightCodes = [...new Set(res.tiles.map(HKMJ.tileCode))];
              this._pushSkillEvent(seat, ch, `【最終魔王技發動】起手直接成形${res.label}！`);
            }
          }
          // ===== HERO SKILLS =====
          else if (ch.skillId === 'six_same_suit') {
            const suits = shuffleArray(['m', 'p', 's']);
            for (const suit of suits) {
              const avail = pool.filter((t) => HKMJ.tileSuit(t) === suit);
              if (avail.length >= 6) {
                const picked = pullFromPool(pool, (t) => HKMJ.tileSuit(t) === suit, 6);
                reserved[seat].push(...picked);
                p.skillHighlightCodes = [...new Set(picked.map(HKMJ.tileCode))];
                const suitLabel = suit === 'm' ? '萬子' : suit === 'p' ? '筒子' : '索子';
                this._pushSkillEvent(seat, ch, `起手獲發 6 隻${suitLabel}！`);
                break;
              }
            }
          } else if (ch.skillId === 'three_pairs') {
            const counts = {};
            for (const t of pool) {
              if (HKMJ.isFlower(t)) continue;
              const c = HKMJ.tileCode(t);
              counts[c] = (counts[c] || 0) + 1;
            }
            const eligible = shuffleArray(Object.keys(counts).filter((c) => counts[c] >= 2));
            const chosenCodes = eligible.slice(0, 3);
            for (const code of chosenCodes) {
              reserved[seat].push(...pullFromPool(pool, (t) => HKMJ.tileCode(t) === code, 2));
            }
            if (chosenCodes.length === 3) {
              p.skillHighlightCodes = chosenCodes;
              this._pushSkillEvent(seat, ch, `起手三對成形：${chosenCodes.map(HKMJ.TILE_NAME).join('、')}！`);
            }
          } else if (ch.skillId === 'honor_triplet') {
            const counts = {};
            for (const t of pool) {
              if (!HKMJ.isHonor(t)) continue;
              const c = HKMJ.tileCode(t);
              counts[c] = (counts[c] || 0) + 1;
            }
            const preferred = shuffleArray(['C', 'F', 'B', HKMJ.WINDS[seatWind], HKMJ.WINDS[this.roundWind]])
              .filter((c, i, arr) => arr.indexOf(c) === i && (counts[c] || 0) >= 3);
            const fallback = shuffleArray(HKMJ.HONORS.filter((c) => (counts[c] || 0) >= 3));
            const chosen = preferred[0] || fallback[0];
            if (chosen) {
              reserved[seat].push(...pullFromPool(pool, (t) => HKMJ.tileCode(t) === chosen, 3));
              p.skillHighlightCodes = [chosen];
              this._pushSkillEvent(seat, ch, `起手字牌刻子：三張【${HKMJ.TILE_NAME(chosen)}】！`);
            }
          } else if (ch.skillId === 'seat_flower') {
            if (!this.isJP() && includeFlowers) {
              const targetFlowers = [HKMJ.SEASONS[seatWind], HKMJ.PLANTS[seatWind]];
              const picked = pullFromPool(pool, (t) => targetFlowers.includes(HKMJ.tileCode(t)), 1);
              if (picked.length > 0) {
                reserved[seat].push(...picked);
                this._pushSkillEvent(seat, ch, `起手必得門風正花【${HKMJ.TILE_NAME(picked[0])}】！`);
              }
            } else if (this.isJP() && this.settings.redFives !== false) {
              const picked = pullFromPool(pool, (t) => HKMJ.isRedFive(t), 1);
              if (picked.length > 0) {
                reserved[seat].push(...picked);
                p.skillHighlightCodes = [HKMJ.tileCode(picked[0])];
                this._pushSkillEvent(seat, ch, `起手必含赤寶牌【${HKMJ.TILE_NAME(picked[0], true)}】！`);
              }
            }
          } else if (ch.skillId === 'two_sequences') {
            const candidates = [];
            for (const suit of ['m', 'p', 's']) {
              for (let n = 1; n <= 7; n++) {
                candidates.push([`${n}${suit}`, `${n + 1}${suit}`, `${n + 2}${suit}`]);
              }
            }
            const foundSeqs = [];
            for (const seq of shuffleArray(candidates)) {
              if (foundSeqs.length >= 2) break;
              const pulled = pullExactCodes(pool, seq);
              if (pulled) {
                reserved[seat].push(...pulled);
                foundSeqs.push(seq);
              }
            }
            if (foundSeqs.length > 0) {
              p.skillHighlightCodes = [...new Set(foundSeqs.flat())];
              this._pushSkillEvent(seat, ch, `起手即擁 ${foundSeqs.length} 組完整順子，蓄勢速聽！`);
            }
          }
        }
      }

      const remaining = shuffleArray(pool);
      for (let seat = 0; seat < 4; seat++) {
        const targetSize = seat === this.dealerSeat ? 14 : 13;
        const hand = reserved[seat].slice();
        while (hand.length < targetSize && remaining.length > 0) {
          hand.push(remaining.shift());
        }
        this.players[seat].hand = hand;
      }

      if (this.isJP() && remaining.length >= 14) {
        this.deadWall = remaining.splice(remaining.length - 14, 14);
      }

      this.wall = remaining;
    }

    _pushSkillEvent(seat, ch, message) {
      this.actionSeq++;
      this.skillEvents.push({
        id: `sk_${this.actionSeq}`,
        seat,
        characterId: ch.id,
        characterName: ch.name,
        skillName: ch.skillName,
        accent: ch.accent,
        message,
        seq: this.actionSeq
      });
      if (this.skillEvents.length > 10) {
        this.skillEvents = this.skillEvents.slice(-10);
      }
    }

    _pushBanner(type, seat, text) {
      this.actionSeq++;
      this.bannerEvent = { type, seat, text, seq: this.actionSeq };
    }

    _replaceInitialFlowers(seat) {
      const p = this.players[seat];
      let replaced = true;
      while (replaced) {
        replaced = false;
        for (let i = p.hand.length - 1; i >= 0; i--) {
          if (HKMJ.isFlower(p.hand[i])) {
            const fl = p.hand.splice(i, 1)[0];
            p.flowers.push(fl);
            if (p.flowers.length === 8) return true;
            if (this.wall.length > 0) p.hand.push(this.wall.pop());
            replaced = true;
          }
        }
      }
      return false;
    }

    _drawTailTile() {
      if (this.isJP()) {
        if (this.deadWall.length > 10) {
          const tile = this.deadWall.pop();
          if (this.wall.length > 0) this.deadWall.splice(10, 0, this.wall.pop());
          return tile;
        }
      }
      return this.wall.length > 0 ? this.wall.pop() : null;
    }

    _drawForSeat(seat, fromTail = false, rinshanReason = null) {
      if (!fromTail && this.wall.length === 0) {
        this._finishRoundDraw();
        return false;
      }

      const p = this.players[seat];
      if (p.riichi && p.riichiDangerActive) p.riichiDangerActive = false;

      // Active Skill: 月詠玲《雙星預視》 — RANDOMIZE left/right display order so top tile isn't always on the left!
      const ch = HKMJ.getCharacter(p.characterId);
      if (
        !fromTail &&
        this.settings.mode === 'skill' &&
        ch.skillId === 'draw_pick_two' &&
        !p.riichi &&
        p.skillCharges > 0 &&
        this.wall.length >= 2
      ) {
        const firstOnLeft = Math.random() < 0.5;
        this.turnSeat = seat;
        this.phase = 'skill_draw_choice';
        this.pendingSkillChoice = {
          seat,
          type: 'draw_pick_two',
          options: firstOnLeft ? [this.wall[0], this.wall[1]] : [this.wall[1], this.wall[0]],
          firstOnLeft
        };
        return true;
      }

      const tile = fromTail ? this._drawTailTile() : this.wall.shift();
      if (!tile) {
        this._finishRoundDraw();
        return false;
      }
      return this._completeDrawTile(seat, tile, fromTail, rinshanReason);
    }

    _completeDrawTile(seat, initialTile, isRinshan, rinshanReason) {
      const p = this.players[seat];
      let tile = initialTile;
      let rinshan = isRinshan;
      let rType = rinshanReason;

      while (tile && !this.isJP() && HKMJ.isFlower(tile)) {
        p.flowers.push(tile);
        this._pushBanner('flower', seat, `補花・${HKMJ.TILE_NAME(tile)}`);
        if (p.flowers.length === 8) {
          this._finishRoundEightFlowers(seat);
          return false;
        }
        if (this.wall.length === 0) {
          this._finishRoundDraw();
          return false;
        }
        tile = this.wall.pop();
        rinshan = true;
        rType = 'flower';
      }

      p.hand.push(tile);
      p.lastDrawnTile = tile;
      this.turnSeat = seat;
      this.phase = 'playing';
      this.lastDrawWasRinshan = rinshan;
      this.rinshanType = rType;

      this._checkRiichiSenseAlert(seat);
      return true;
    }

    performSkillPickDraw(seat, index, useSkill = true) {
      if (this.phase !== 'skill_draw_choice' || !this.pendingSkillChoice || this.pendingSkillChoice.seat !== seat) {
        return { ok: false, error: 'Not in draw choice phase' };
      }

      const p = this.players[seat];
      const ch = HKMJ.getCharacter(p.characterId);
      const choice = this.pendingSkillChoice;
      const chosenIdx = index === 1 ? 1 : 0;
      this.pendingSkillChoice = null;

      if (!useSkill || p.skillCharges <= 0 || this.wall.length < 2) {
        // Draw genuine top card of the wall (unrevealed whether it was left or right!)
        const tile = this.wall.shift();
        this._completeDrawTile(seat, tile, false, null);
        return { ok: true };
      }

      const chosenTile = choice.options[chosenIdx];
      const returnedTile = choice.options[1 - chosenIdx];

      // Remove top 2 tiles from wall and shuffle the unchosen tile back into the wall
      this.wall.splice(0, 2);
      const insertPos = Math.floor(Math.random() * (this.wall.length + 1));
      this.wall.splice(insertPos, 0, returnedTile);
      p.skillCharges = Math.max(0, p.skillCharges - 1);

      this._pushSkillEvent(
        seat,
        ch,
        `發動《雙星預視》二選一摸牌（本局剩餘 ${p.skillCharges}/${p.skillMaxCharges} 次）！`
      );
      this._pushBanner('skill', seat, '雙星預視！');
      this._completeDrawTile(seat, chosenTile, false, null);
      return { ok: true };
    }

    performSkillSwap(seat, tileId) {
      if (this.phase !== 'playing' || this.turnSeat !== seat) {
        return { ok: false, error: 'Not your turn' };
      }
      const p = this.players[seat];
      const ch = HKMJ.getCharacter(p.characterId);
      if (this.settings.mode !== 'skill' || ch.skillId !== 'swap_random_wall') {
        return { ok: false, error: 'Character does not have swap skill' };
      }
      if (p.riichi) return { ok: false, error: 'Cannot swap while in Riichi' };
      if (p.skillCharges <= 0) return { ok: false, error: 'No swap charges remaining' };
      if (this.wall.length === 0) return { ok: false, error: 'Wall is empty' };

      const idx = p.hand.indexOf(tileId);
      if (idx === -1) return { ok: false, error: 'Tile not in hand' };

      const outTile = p.hand.splice(idx, 1)[0];
      const randWallIdx = Math.floor(Math.random() * this.wall.length);
      let inTile = this.wall.splice(randWallIdx, 1)[0];

      const returnPos = Math.floor(Math.random() * (this.wall.length + 1));
      this.wall.splice(returnPos, 0, outTile);

      p.skillCharges = Math.max(0, p.skillCharges - 1);
      this._pushSkillEvent(
        seat,
        ch,
        `發動《虛空置換》從牌池換入新牌（本局剩餘 ${p.skillCharges}/${p.skillMaxCharges} 次）！`
      );
      this._pushBanner('skill', seat, '虛空置換！');

      while (inTile && !this.isJP() && HKMJ.isFlower(inTile)) {
        p.flowers.push(inTile);
        this._pushBanner('flower', seat, `補花・${HKMJ.TILE_NAME(inTile)}`);
        if (p.flowers.length === 8) {
          this._finishRoundEightFlowers(seat);
          return { ok: true };
        }
        if (this.wall.length === 0) {
          this._finishRoundDraw();
          return { ok: true };
        }
        inTile = this.wall.pop();
        this.lastDrawWasRinshan = true;
        this.rinshanType = 'flower';
      }

      p.hand.push(inTile);
      p.lastDrawnTile = inTile;
      this._checkRiichiSenseAlert(seat);
      return { ok: true };
    }

    getDangerInfoForSeat(seat) {
      if (this.settings.mode !== 'skill') return [];
      const p = this.players[seat];
      const ch = HKMJ.getCharacter(p.characterId);
      if (ch.skillId !== 'riichi_sense') return [];

      const dangerMap = {};
      for (const opp of this.players) {
        if (opp.seat === seat) continue;
        if (!opp.riichi || !opp.riichiDangerActive) continue;
        const oppWaits = this._computeRiichiDangerWaits(opp.seat);
        for (const code of oppWaits) {
          if (!dangerMap[code]) dangerMap[code] = [];
          if (!dangerMap[code].includes(opp.name)) dangerMap[code].push(opp.name);
        }
      }

      const heldCodes = new Set(p.hand.map(HKMJ.tileCode));
      const results = [];
      for (const code of Object.keys(dangerMap)) {
        if (heldCodes.has(code)) results.push({ code, opponents: dangerMap[code] });
      }
      return results;
    }

    getDangerTileCodesForSeat(seat) {
      return this.getDangerInfoForSeat(seat).map((d) => d.code);
    }

    _computeRiichiDangerWaits(riichiSeat) {
      const opp = this.players[riichiSeat];
      const ctx = this.buildScoringContext(riichiSeat, { isRiichi: true, isIppatsu: opp.ippatsu });
      const waits = HKMJ.findWaits(opp.hand, opp.melds, ctx);
      const valid = waits.filter((w) => w.meetsMinDiscard).map((w) => w.code);
      return valid.length > 0 ? valid : waits.map((w) => w.code);
    }

    _checkRiichiSenseAlert(seat) {
      const danger = this.getDangerInfoForSeat(seat);
      if (danger.length > 0) {
        const ch = HKMJ.getCharacter(this.players[seat].characterId);
        const tileNames = danger.map((d) => HKMJ.TILE_NAME(d.code)).join('、');
        const oppNames = [...new Set(danger.flatMap((d) => d.opponents))].join('、');
        this._pushSkillEvent(seat, ch, `【銃牌警告】手牌中的「${tileNames}」是 ${oppNames} 的立直食糊牌！`);
      }
    }

    getTurnOptions(seat) {
      if (this.phase !== 'playing' || this.turnSeat !== seat) {
        return { isMyTurn: false };
      }

      const p = this.players[seat];
      const ch = HKMJ.getCharacter(p.characterId);
      const isTenhou = seat === this.dealerSeat && !this.anyCallMade && p.discards.length === 0;
      const isChiihou = seat !== this.dealerSeat && !this.anyCallMade && p.discards.length === 0 && p.firstTurnUninterrupted;
      const isLastTile = this.wall.length === 0;

      const tsumoEval = HKMJ.evaluateWin({
        ...this.buildScoringContext(seat),
        handTiles: p.hand,
        winningTile: p.lastDrawnTile,
        isTsumo: true,
        isRinshan: this.lastDrawWasRinshan,
        rinshanType: this.rinshanType,
        isRobbingKong: false,
        isLastTile,
        isTenhou,
        isChiihou,
        includeUraDora: p.riichi
      });
      const minReq = this.isJP() ? 1 : this.settings.minFan;
      const canTsumo = HKMJ.meetsWinRequirement(tsumoEval, this.settings.ruleset, minReq);

      const counts = {};
      for (const t of p.hand) {
        const c = HKMJ.tileCode(t);
        counts[c] = (counts[c] || 0) + 1;
      }
      const ankans = [];
      if (this.wall.length > 0 && !p.riichi && (!this.isJP() || this.doraCount < 5)) {
        for (const c of Object.keys(counts)) {
          if (counts[c] === 4) ankans.push(c);
        }
      }

      const kakans = [];
      if (this.wall.length > 0 && !p.riichi && (!this.isJP() || this.doraCount < 5)) {
        for (const m of p.melds) {
          if (m.type === 'pong') {
            const c = HKMJ.tileCode(m.tiles[0]);
            if ((counts[c] || 0) >= 1) kakans.push(c);
          }
        }
      }

      const ctx = this.buildScoringContext(seat);
      const tenpaiMap = HKMJ.findTenpaiDiscards(p.hand, p.melds, ctx);

      const isMenzen = p.melds.every((m) => m.type === 'ankan');
      const hasRiichiPoints = !this.isJP() || p.score >= 1000;
      const riichiDiscards = [];
      if (!p.riichi && isMenzen && hasRiichiPoints && this.wall.length >= 4) {
        const isDoubleR = this.isJP() && !this.anyCallMade && p.discards.length === 0;
        const riichiCtx = this.buildScoringContext(seat, { isRiichi: true, isDoubleRiichi: isDoubleR });
        const riichiTenpai = HKMJ.findTenpaiDiscards(p.hand, p.melds, riichiCtx);
        for (const code of Object.keys(riichiTenpai)) {
          const waits = riichiTenpai[code];
          if (waits.some((w) => w.meetsAnyMin)) {
            riichiDiscards.push({ code, waits });
          }
        }
      }

      const canSkillSwap =
        this.settings.mode === 'skill' &&
        ch.skillId === 'swap_random_wall' &&
        !p.riichi &&
        p.skillCharges > 0 &&
        this.wall.length > 0;

      return {
        isMyTurn: true,
        canTsumo,
        tsumoEval: canTsumo ? tsumoEval : null,
        tsumoUnderMin: tsumoEval.isWin && !canTsumo ? tsumoEval : null,
        ankans,
        kakans,
        canRiichi: riichiDiscards.length > 0,
        riichiDiscards,
        tenpaiMap,
        mustDiscardDrawn: p.riichi,
        canSkillSwap,
        skillCharges: p.skillCharges,
        skillMaxCharges: p.skillMaxCharges
      };
    }

    performTurnAction(seat, action) {
      if (action.type === 'skill_pick_draw') {
        return this.performSkillPickDraw(seat, action.index, action.useSkill !== false);
      }
      if (this.phase !== 'playing' || this.turnSeat !== seat) {
        return { ok: false, error: 'Not your turn' };
      }
      if (action.type === 'skill_swap') {
        return this.performSkillSwap(seat, action.tile);
      }

      const p = this.players[seat];
      const opts = this.getTurnOptions(seat);

      if (action.type === 'tsumo') {
        if (!opts.canTsumo) return { ok: false, error: 'Cannot tsumo' };
        this._pushBanner('tsumo', seat, '自摸！');
        this._finishRoundWin([{ seat, evalResult: opts.tsumoEval, winningTile: p.lastDrawnTile }], null, true);
        return { ok: true };
      }

      if (action.type === 'ankan') {
        const code = action.code;
        if (!opts.ankans.includes(code)) return { ok: false, error: 'Invalid ankan' };
        const kongTiles = [];
        p.hand = p.hand.filter((t) => {
          if (HKMJ.tileCode(t) === code && kongTiles.length < 4) {
            kongTiles.push(t);
            return false;
          }
          return true;
        });
        p.melds.push({ type: 'ankan', tiles: kongTiles, fromSeat: seat });
        if (this.isJP() && this.doraCount < 5) this.doraCount++;
        this._breakAllIppatsu();
        this.anyCallMade = true;
        this._pushBanner('kong', seat, '暗槓！');
        this._drawForSeat(seat, true, 'kong');
        return { ok: true };
      }

      if (action.type === 'kakan') {
        const code = action.code;
        if (!opts.kakans.includes(code)) return { ok: false, error: 'Invalid kakan' };
        const tileIdx = p.hand.findIndex((t) => HKMJ.tileCode(t) === code);
        if (tileIdx === -1) return { ok: false, error: 'Tile missing' };
        const tile = p.hand.splice(tileIdx, 1)[0];

        const robbers = this._findRobbingKongClaims(seat, tile);
        if (Object.keys(robbers).length > 0) {
          this.pendingKakan = { seat, code, tile };
          this.pendingClaims = robbers;
          this.phase = 'robbing_kong';
          this._pushBanner('kong', seat, '加槓！');
          return { ok: true };
        }

        this._completeKakan(seat, code, tile);
        return { ok: true };
      }

      if (action.type === 'riichi') {
        if (!opts.canRiichi) return { ok: false, error: 'Cannot riichi' };
        const tile = action.tile;
        const code = HKMJ.tileCode(tile);
        const validRd = opts.riichiDiscards.find((rd) => rd.code === code);
        if (!validRd) return { ok: false, error: 'Invalid riichi discard' };

        const idx = p.hand.indexOf(tile);
        if (idx === -1) return { ok: false, error: 'Tile not in hand' };

        const isDoubleR = this.isJP() && !this.anyCallMade && p.discards.length === 0;
        p.riichi = true;
        p.doubleRiichi = isDoubleR;
        p.ippatsu = true;
        p.riichiDangerActive = true;

        if (this.isJP()) {
          p.score -= 1000;
          this.riichiPot += 1000;
        }

        p.hand.splice(idx, 1);
        p.hand = HKMJ.sortTiles(p.hand);
        p.lastDrawnTile = null;
        p.firstTurnUninterrupted = false;
        p.riichiWaitCodes = this._computeRiichiDangerWaits(seat);

        this.actionSeq++;
        p.discards.push({ tile, riichi: true, claimed: false });
        this.lastDiscard = { seat, tile, seq: this.actionSeq, isRiichiDiscard: true };
        this._pushBanner('riichi', seat, isDoubleR ? '雙立直！' : '立直！');

        for (let other = 0; other < 4; other++) {
          if (other !== seat) this._checkRiichiSenseAlert(other);
        }

        this._openClaimWindow(seat, tile);
        return { ok: true };
      }

      if (action.type === 'discard') {
        let tile = action.tile;
        if (p.riichi) tile = p.hand[p.hand.length - 1];
        const idx = p.hand.indexOf(tile);
        if (idx === -1) return { ok: false, error: 'Tile not in hand' };

        if (p.riichi && p.ippatsu) p.ippatsu = false;

        p.hand.splice(idx, 1);
        p.hand = HKMJ.sortTiles(p.hand);
        p.lastDrawnTile = null;
        p.firstTurnUninterrupted = false;

        this.actionSeq++;
        p.discards.push({ tile, riichi: false, claimed: false });
        this.lastDiscard = { seat, tile, seq: this.actionSeq };

        this._openClaimWindow(seat, tile);
        return { ok: true };
      }

      return { ok: false, error: 'Unknown action' };
    }

    _completeKakan(seat, code, tile) {
      const p = this.players[seat];
      const meld = p.melds.find((m) => m.type === 'pong' && HKMJ.tileCode(m.tiles[0]) === code);
      if (meld) {
        meld.type = 'kakan';
        meld.tiles.push(tile);
      }
      if (this.isJP() && this.doraCount < 5) this.doraCount++;
      this._breakAllIppatsu();
      this.anyCallMade = true;
      this._pushBanner('kong', seat, '加槓！');
      this._drawForSeat(seat, true, 'kong');
    }

    _findRobbingKongClaims(kongSeat, tile) {
      const claims = {};
      const minReq = this.isJP() ? 1 : this.settings.minFan;
      for (let offset = 1; offset <= 3; offset++) {
        const s = (kongSeat + offset) % 4;
        if (this.isFuriten(s)) continue;
        const p = this.players[s];
        const evalRes = HKMJ.evaluateWin({
          ...this.buildScoringContext(s),
          handTiles: [...p.hand, tile],
          winningTile: tile,
          isTsumo: false,
          isRobbingKong: true,
          includeUraDora: p.riichi
        });
        if (HKMJ.meetsWinRequirement(evalRes, this.settings.ruleset, minReq)) {
          claims[s] = {
            options: { canHu: true, huEval: evalRes, canKong: false, canPong: false, chowOptions: [] },
            response: null
          };
        }
      }
      return claims;
    }

    _openClaimWindow(discardSeat, tile) {
      const code = HKMJ.tileCode(tile);
      const isLastTile = this.wall.length === 0;
      const minReq = this.isJP() ? 1 : this.settings.minFan;
      const claims = {};

      for (let offset = 1; offset <= 3; offset++) {
        const s = (discardSeat + offset) % 4;
        const p = this.players[s];
        const isNextPlayer = offset === 1;
        const furiten = this.isFuriten(s);

        const isChiihou =
          discardSeat === this.dealerSeat &&
          !this.anyCallMade &&
          this.players[discardSeat].discards.length === 1 &&
          p.discards.length === 0;

        const huEval = HKMJ.evaluateWin({
          ...this.buildScoringContext(s),
          handTiles: [...p.hand, tile],
          winningTile: tile,
          isTsumo: false,
          isLastTile,
          isChiihou: !this.isJP() && isChiihou,
          includeUraDora: p.riichi
        });
        const meetsMin = HKMJ.meetsWinRequirement(huEval, this.settings.ruleset, minReq);
        const canHu = meetsMin && !furiten;

        let canPong = false;
        let canKong = false;
        let chowOptions = [];

        if (!p.riichi && this.wall.length > 0) {
          const sameTiles = p.hand.filter((t) => HKMJ.tileCode(t) === code);
          if (sameTiles.length >= 2) canPong = true;
          if (sameTiles.length >= 3 && (!this.isJP() || this.doraCount < 5)) canKong = true;
          if (isNextPlayer && HKMJ.tileSuit(code)) chowOptions = this._findChowOptions(p.hand, code);
        }

        if (canHu || canPong || canKong || chowOptions.length > 0) {
          claims[s] = {
            options: {
              canHu,
              huEval: canHu ? huEval : null,
              huUnderMin: huEval.isWin && !canHu ? { ...huEval, furiten } : null,
              canKong,
              canPong,
              chowOptions
            },
            response: null
          };
        }
      }

      if (Object.keys(claims).length === 0) {
        this._drawForSeat((discardSeat + 1) % 4, false, null);
        return;
      }

      this.pendingClaims = claims;
      this.phase = 'claim_window';
    }

    _findChowOptions(hand, discardCode) {
      const suit = HKMJ.tileSuit(discardCode);
      const num = HKMJ.tileNumber(discardCode);
      if (!suit) return [];

      const findOne = (n) => hand.find((t) => HKMJ.tileCode(t) === `${n}${suit}`);
      const options = [];
      for (const [a, b] of [[num - 2, num - 1], [num - 1, num + 1], [num + 1, num + 2]]) {
        if (a >= 1 && b <= 9) {
          const tA = findOne(a);
          const tB = findOne(b);
          if (tA && tB) {
            const label = [a, b, num].sort((x, y) => x - y).join('') + (suit === 'm' ? '萬' : suit === 'p' ? '筒' : '索');
            options.push({ useTiles: [tA, tB], label });
          }
        }
      }
      return options;
    }

    submitClaimResponse(seat, action) {
      if (this.phase !== 'claim_window' && this.phase !== 'robbing_kong') {
        return { ok: false, error: 'Not in claim phase' };
      }
      const entry = this.pendingClaims[seat];
      if (!entry || entry.response) return { ok: false, error: 'No pending claim for this seat' };

      const opts = entry.options;
      if (action.type === 'hu' && !opts.canHu) return { ok: false, error: 'Cannot hu' };
      if (action.type === 'kong' && !opts.canKong) return { ok: false, error: 'Cannot kong' };
      if (action.type === 'pong' && !opts.canPong) return { ok: false, error: 'Cannot pong' };
      if (action.type === 'chow') {
        const match = opts.chowOptions.find(
          (o) => action.useTiles && o.useTiles.length === 2 && o.useTiles[0] === action.useTiles[0] && o.useTiles[1] === action.useTiles[1]
        );
        if (!match) return { ok: false, error: 'Invalid chow' };
      }

      entry.response = action;
      if (Object.values(this.pendingClaims).every((c) => c.response !== null)) {
        this._resolveClaims();
      }
      return { ok: true };
    }

    _resolveClaims() {
      const isRobbing = this.phase === 'robbing_kong';
      const claims = this.pendingClaims;
      const sourceSeat = isRobbing ? this.pendingKakan.seat : this.lastDiscard.seat;
      const targetTile = isRobbing ? this.pendingKakan.tile : this.lastDiscard.tile;

      const huWinners = [];
      for (let offset = 1; offset <= 3; offset++) {
        const s = (sourceSeat + offset) % 4;
        if (claims[s] && claims[s].response && claims[s].response.type === 'hu') {
          huWinners.push({ seat: s, evalResult: claims[s].options.huEval, winningTile: targetTile });
        }
      }

      if (huWinners.length > 0) {
        this.pendingClaims = {};
        this.pendingKakan = null;
        if (!isRobbing) {
          const discArr = this.players[sourceSeat].discards;
          if (discArr.length > 0) discArr[discArr.length - 1].claimed = true;
        }
        for (const w of huWinners) this.players[w.seat].hand.push(targetTile);
        this._pushBanner('hu', huWinners[0].seat, isRobbing ? '搶槓！' : huWinners.length > 1 ? '一炮多響！' : this.isJP() ? '榮和！' : '食糊！');
        this._finishRoundWin(huWinners, sourceSeat, false);
        return;
      }

      if (isRobbing) {
        const { seat, code, tile } = this.pendingKakan;
        this.pendingClaims = {};
        this.pendingKakan = null;
        this._completeKakan(seat, code, tile);
        return;
      }

      for (let offset = 1; offset <= 3; offset++) {
        const s = (sourceSeat + offset) % 4;
        const resp = claims[s] && claims[s].response;
        if (resp && (resp.type === 'kong' || resp.type === 'pong')) {
          this.pendingClaims = {};
          const p = this.players[s];
          const code = HKMJ.tileCode(targetTile);
          const need = resp.type === 'kong' ? 3 : 2;
          const used = [];
          p.hand = p.hand.filter((t) => {
            if (HKMJ.tileCode(t) === code && used.length < need) {
              used.push(t);
              return false;
            }
            return true;
          });
          p.melds.push({ type: resp.type, tiles: [...used, targetTile], fromSeat: sourceSeat });

          const discArr = this.players[sourceSeat].discards;
          if (discArr.length > 0) discArr[discArr.length - 1].claimed = true;

          this._breakAllIppatsu();
          this.anyCallMade = true;
          p.firstTurnUninterrupted = false;

          if (resp.type === 'kong') {
            if (this.isJP() && this.doraCount < 5) this.doraCount++;
            this._pushBanner('kong', s, '明槓！');
            this._drawForSeat(s, true, 'kong');
          } else {
            this._pushBanner('pong', s, '碰！');
            this.turnSeat = s;
            this.phase = 'playing';
            this.lastDrawWasRinshan = false;
            p.lastDrawnTile = null;
            this._checkRiichiSenseAlert(s);
          }
          return;
        }
      }

      const nextSeat = (sourceSeat + 1) % 4;
      const nextResp = claims[nextSeat] && claims[nextSeat].response;
      if (nextResp && nextResp.type === 'chow') {
        this.pendingClaims = {};
        const p = this.players[nextSeat];
        const useTiles = nextResp.useTiles;
        p.hand = p.hand.filter((t) => !useTiles.includes(t));
        p.melds.push({ type: 'chow', tiles: HKMJ.sortTiles([...useTiles, targetTile]), fromSeat: sourceSeat });

        const discArr = this.players[sourceSeat].discards;
        if (discArr.length > 0) discArr[discArr.length - 1].claimed = true;

        this._breakAllIppatsu();
        this.anyCallMade = true;
        p.firstTurnUninterrupted = false;
        this._pushBanner('chow', nextSeat, this.isJP() ? '吃！' : '上！');
        this.turnSeat = nextSeat;
        this.phase = 'playing';
        this.lastDrawWasRinshan = false;
        p.lastDrawnTile = null;
        this._checkRiichiSenseAlert(nextSeat);
        return;
      }

      this.pendingClaims = {};
      this._drawForSeat(nextSeat, false, null);
    }

    _breakAllIppatsu() {
      for (const p of this.players) {
        p.ippatsu = false;
        p.firstTurnUninterrupted = false;
      }
    }

    _finishRoundWin(winners, loserSeat, isTsumo) {
      this.phase = 'round_end';
      const deltas = [0, 0, 0, 0];
      const winnerDetails = [];
      let potRemaining = this.riichiPot;

      for (const w of winners) {
        const isDealer = w.seat === this.dealerSeat;
        let payoutLabel = '';

        if (this.isJP()) {
          const jp = HKMJ.getJapanPayout(w.evalResult.fan, isDealer, w.evalResult.isYakuman);
          payoutLabel = jp.label;
          if (isTsumo) {
            for (let s = 0; s < 4; s++) {
              if (s === w.seat) continue;
              const basePay = isDealer
                ? jp.tsumoDealerEach
                : s === this.dealerSeat
                ? jp.tsumoFromDealer
                : jp.tsumoFromNonDealer;
              const pay = basePay + this.honba * 100;
              deltas[s] -= pay;
              deltas[w.seat] += pay;
            }
          } else {
            const pay = jp.ron + this.honba * 300;
            deltas[loserSeat] -= pay;
            deltas[w.seat] += pay;
          }
          if (potRemaining > 0) {
            deltas[w.seat] += potRemaining;
            potRemaining = 0;
          }
        } else {
          const payout = HKMJ.getFanPayout(w.evalResult.fan, this.settings.maxFan);
          payoutLabel = payout.label;
          if (isTsumo) {
            for (let s = 0; s < 4; s++) {
              if (s === w.seat) continue;
              deltas[s] -= payout.tsumoEach;
              deltas[w.seat] += payout.tsumoEach;
            }
          } else {
            deltas[loserSeat] -= payout.discard;
            deltas[w.seat] += payout.discard;
          }
        }

        const winPlayer = this.players[w.seat];
        winnerDetails.push({
          seat: w.seat,
          name: winPlayer.name,
          characterId: winPlayer.characterId,
          hand: HKMJ.sortTiles(winPlayer.hand),
          melds: winPlayer.melds,
          flowers: winPlayer.flowers,
          winningTile: w.winningTile,
          fan: w.evalResult.fan,
          rawFan: w.evalResult.rawFan,
          capped: w.evalResult.capped,
          isYakuman: !!w.evalResult.isYakuman,
          riichi: winPlayer.riichi,
          items: w.evalResult.items,
          payoutLabel
        });
      }

      this.riichiPot = potRemaining;
      for (let s = 0; s < 4; s++) this.players[s].score += deltas[s];

      const dealerWon = winners.some((w) => w.seat === this.dealerSeat);
      const willEndHanchan = this._checkWillEndHanchan(dealerWon);

      this.roundResult = {
        ruleset: this.settings.ruleset,
        type: isTsumo ? 'tsumo' : 'ron',
        winners: winnerDetails,
        loserSeat,
        loserName: loserSeat !== null ? this.players[loserSeat].name : null,
        deltas,
        dealerRetained: dealerWon,
        willEndHanchan,
        doraIndicators: this.getDoraIndicators(),
        uraDoraIndicators: winners.some((w) => this.players[w.seat].riichi) ? this.getUraDoraIndicators() : [],
        allHands: this.players.map((p) => ({
          seat: p.seat,
          name: p.name,
          hand: HKMJ.sortTiles(p.hand),
          melds: p.melds,
          flowers: p.flowers,
          score: p.score
        }))
      };
    }

    _finishRoundEightFlowers(seat) {
      const evalRes = HKMJ.evaluateWin({
        ruleset: 'hk',
        flowers: this.players[seat].flowers,
        flowersEnabled: true,
        checkEightFlowers: true,
        selfWinBonusFan: this.getSelfWinBonusFan(seat),
        maxFan: this.settings.maxFan
      });
      this._pushBanner('tsumo', seat, '八仙過海！');
      this._finishRoundWin([{ seat, evalResult: evalRes, winningTile: this.players[seat].flowers[7] }], null, true);
    }

    _finishRoundDraw() {
      this.phase = 'round_end';
      this._pushBanner('draw', this.turnSeat, '流局');
      const deltas = [0, 0, 0, 0];
      let dealerRetained = true;
      const tenpaiSeats = [];

      if (this.isJP()) {
        for (let s = 0; s < 4; s++) {
          const p = this.players[s];
          const waits = HKMJ.findWaits(p.hand, p.melds, this.buildScoringContext(s));
          if (waits.length > 0) tenpaiSeats.push(s);
        }
        if (tenpaiSeats.length > 0 && tenpaiSeats.length < 4) {
          const gainEach = Math.floor(3000 / tenpaiSeats.length);
          const loseEach = Math.floor(3000 / (4 - tenpaiSeats.length));
          for (let s = 0; s < 4; s++) {
            deltas[s] = tenpaiSeats.includes(s) ? gainEach : -loseEach;
            this.players[s].score += deltas[s];
          }
        }
        dealerRetained = tenpaiSeats.includes(this.dealerSeat);
      }

      const willEndHanchan = this._checkWillEndHanchan(dealerRetained);

      this.roundResult = {
        ruleset: this.settings.ruleset,
        type: 'draw',
        winners: [],
        loserSeat: null,
        deltas,
        tenpaiSeats,
        dealerRetained,
        willEndHanchan,
        doraIndicators: this.getDoraIndicators(),
        uraDoraIndicators: [],
        allHands: this.players.map((p) => ({
          seat: p.seat,
          name: p.name,
          hand: HKMJ.sortTiles(p.hand),
          melds: p.melds,
          flowers: p.flowers,
          score: p.score
        }))
      };
    }

    _checkWillEndHanchan(dealerRetained) {
      if (!this.isHanchan()) return false;
      // In 南4局 (roundWind === 1 && dealerSeat === 3):
      // Ends if dealer does NOT retain OR dealer retains while already in 1st place (agari-yame 和了止め)
      if (this.roundWind >= 1 && this.dealerSeat === 3) {
        if (!dealerRetained) return true;
        const dealerScore = this.players[3].score;
        const isFirst = this.players.every((p, idx) => idx === 3 || dealerScore > p.score);
        if (isFirst) return true;
      }
      return false;
    }

    _buildHanchanResult() {
      const standings = this.players
        .map((p) => {
          const ch = HKMJ.getCharacter(p.characterId);
          return {
            seat: p.seat,
            name: p.name,
            characterId: p.characterId,
            isBoss: !!ch.isBoss,
            score: p.score
          };
        })
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.seat - b.seat))
        .map((row, idx) => ({ ...row, rank: idx + 1 }));

      const myRow = standings.find((r) => r.seat === 0) || standings[0];
      const stage = this.settings.storyStageId ? HKMJ.getStoryStage(this.settings.storyStageId) : null;

      let cleared = myRow.rank === 1;
      let summaryText = `東南兩圈半庄結束！你以 ${myRow.score.toLocaleString()} 獲得第 ${myRow.rank} 名！`;

      if (stage) {
        if (stage.winCondition === 'top2') {
          cleared = myRow.rank <= 2;
        } else if (stage.winCondition === 'beat_boss' && stage.bossId) {
          const bossRow = standings.find((r) => r.characterId === stage.bossId);
          const beatBoss = bossRow ? myRow.score > bossRow.score : true;
          cleared = beatBoss && myRow.rank <= 2;
        } else {
          cleared = myRow.rank === 1;
        }
        summaryText = cleared
          ? stage.victoryText
          : `未能達成過關條件（${stage.winConditionText}），重整旗鼓再戰一局吧！`;
      }

      return {
        storyStageId: this.settings.storyStageId || null,
        ruleset: this.settings.ruleset,
        standings,
        playerRank: myRow.rank,
        cleared,
        summaryText
      };
    }

    advanceNextRound() {
      if (this.phase !== 'round_end') return;
      const retained = this.roundResult && this.roundResult.dealerRetained;

      if (this.roundResult && this.roundResult.willEndHanchan) {
        this.phase = 'match_end';
        this.matchResult = this._buildHanchanResult();
        return;
      }

      if (retained) {
        this.honba++;
      } else {
        this.honba = this.roundResult && this.roundResult.type === 'draw' ? this.honba + 1 : 0;
        this.dealerSeat = (this.dealerSeat + 1) % 4;
        if (this.dealerSeat === 0) {
          this.roundWind = (this.roundWind + 1) % 4;
          if (this.isHanchan() && this.roundWind >= 2) {
            this.phase = 'match_end';
            this.matchResult = this._buildHanchanResult();
            return;
          }
        }
      }
      this.roundNumber++;
      this.startRound();
    }

    exportState() {
      const publicState = {
        actionSeq: this.actionSeq,
        settings: this.settings,
        roundWind: this.roundWind,
        dealerSeat: this.dealerSeat,
        roundNumber: this.roundNumber,
        honba: this.honba,
        riichiPot: this.riichiPot,
        doraIndicators: this.getDoraIndicators(),
        wallRemaining: this.wall.length,
        phase: this.phase,
        turnSeat: this.turnSeat,
        lastDiscard: this.lastDiscard,
        pendingKakan: this.pendingKakan,
        skillEvents: this.skillEvents,
        bannerEvent: this.bannerEvent,
        roundResult: this.roundResult,
        matchResult: this.matchResult,
        pendingClaimSeats: Object.keys(this.pendingClaims)
          .filter((s) => this.pendingClaims[s].response === null)
          .map(Number),
        players: this.players.map((p) => ({
          seat: p.seat,
          uid: p.uid,
          name: p.name,
          isAI: p.isAI,
          characterId: p.characterId,
          seatWind: this.getSeatWind(p.seat),
          score: p.score,
          handCount: p.hand.length,
          melds: p.melds,
          flowers: p.flowers,
          discards: p.discards,
          riichi: p.riichi,
          riichiDangerActive: p.riichiDangerActive,
          skillCharges: p.skillCharges,
          skillMaxCharges: p.skillMaxCharges
        }))
      };

      const privateHands = {};
      for (let seat = 0; seat < 4; seat++) {
        const p = this.players[seat];
        const turnOptions = this.phase === 'playing' && this.turnSeat === seat ? this.getTurnOptions(seat) : null;
        const claimEntry = this.pendingClaims[seat];
        const claimOptions =
          (this.phase === 'claim_window' || this.phase === 'robbing_kong') &&
          claimEntry &&
          claimEntry.response === null
            ? claimEntry.options
            : null;

        // Export ONLY the 2 randomly shuffled options (never reveal which was wall[0]!)
        const skillDrawChoice =
          this.phase === 'skill_draw_choice' && this.pendingSkillChoice && this.pendingSkillChoice.seat === seat
            ? {
                options: this.pendingSkillChoice.options,
                charges: p.skillCharges,
                maxCharges: p.skillMaxCharges
              }
            : null;

        let currentWaits = [];
        if (p.hand.length === 13 - p.melds.length * 3) {
          currentWaits = HKMJ.findWaits(p.hand, p.melds, this.buildScoringContext(seat));
        }

        privateHands[seat] = {
          hand: p.hand,
          lastDrawnTile: p.lastDrawnTile,
          skillHighlightCodes: p.skillHighlightCodes,
          dangerInfo: this.getDangerInfoForSeat(seat),
          isFuriten: this.isFuriten(seat),
          selfWinBonusFan: this.getSelfWinBonusFan(seat),
          currentWaits,
          turnOptions,
          claimOptions,
          skillDrawChoice
        };
      }

      return { publicState, privateHands };
    }
  }

  HKMJ.GameEngine = GameEngine;
})(typeof window !== 'undefined' ? window : globalThis);
