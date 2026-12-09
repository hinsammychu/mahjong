(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  function countSuits(hand, melds) {
    const suitCounts = { m: 0, p: 0, s: 0, h: 0 };
    const addTile = (t) => {
      const s = HKMJ.tileSuit(t);
      if (s) suitCounts[s]++;
      else if (HKMJ.isHonor(t)) suitCounts.h++;
    };
    for (const t of hand) addTile(t);
    for (const m of melds || []) {
      for (const t of m.tiles) addTile(t);
    }
    return suitCounts;
  }

  function tileKeepScore(tile, handCounts, suitCounts, dominantSuit, goingFlush, goingTriplets, seatWind, roundWind, dangerSet, doraCodes, isJP) {
    const code = HKMJ.tileCode(tile);
    let score = 0;
    const c = handCounts[code] || 0;
    const suit = HKMJ.tileSuit(code);
    const num = HKMJ.tileNumber(code);

    if (dangerSet && dangerSet.has(code)) score += 45;
    if (isJP && doraCodes && doraCodes.has(code)) score += 16;
    if (isJP && HKMJ.isRedFive(tile)) score += 18;

    if (c >= 3) score += goingTriplets ? 28 : 20;
    else if (c === 2) score += goingTriplets ? 16 : 10;

    if (!suit) {
      const isDragon = HKMJ.isDragon(code);
      const isSeatWind = code === HKMJ.WINDS[seatWind];
      const isRoundWind = code === HKMJ.WINDS[roundWind];
      const isValueHonor = isDragon || isSeatWind || isRoundWind;

      if (isValueHonor) {
        if (c >= 3) score += 22;
        else if (c === 2) score += 12;
        else score += 3;
      } else {
        if (c >= 3) score += 10;
        else if (c === 2) score += 4;
        else score -= 8;
      }
      if (goingFlush) score += 5;
      return score;
    }

    if (goingFlush) {
      if (suit === dominantSuit) score += 16;
      else score -= 18;
    }

    // In JP mode, simples 2..8 support 斷么九 (Tanyao)!
    if (num >= 3 && num <= 7) score += isJP ? 6 : 4;
    else if (num === 2 || num === 8) score += isJP ? 4 : 2;
    else score -= isJP ? 3 : 1;

    const prev2 = num >= 3 ? (handCounts[`${num - 2}${suit}`] || 0) : 0;
    const prev1 = num >= 2 ? (handCounts[`${num - 1}${suit}`] || 0) : 0;
    const next1 = num <= 8 ? (handCounts[`${num + 1}${suit}`] || 0) : 0;
    const next2 = num <= 7 ? (handCounts[`${num + 2}${suit}`] || 0) : 0;

    if (prev1 && next1) score += 14;
    else if (prev1 || next1) score += 8;
    if (prev2 || next2) score += 4;

    if (goingTriplets && c === 1) score -= 6;
    return score;
  }

  function getHandCounts(hand) {
    const map = {};
    for (const t of hand) {
      const c = HKMJ.tileCode(t);
      map[c] = (map[c] || 0) + 1;
    }
    return map;
  }

  function analyzeStrategy(player, settings) {
    const sc = countSuits(player.hand, player.melds);
    const suits = ['m', 'p', 's'];
    suits.sort((a, b) => sc[b] - sc[a]);
    const dominantSuit = suits[0];
    const dominantTotal = sc[dominantSuit] + sc.h;

    const counts = getHandCounts(player.hand);
    let pairs = 0;
    let triplets = 0;
    for (const k in counts) {
      if (counts[k] >= 3) triplets++;
      else if (counts[k] === 2) pairs++;
    }
    const openTriplets = (player.melds || []).filter((m) => m.type !== 'chow').length;
    const openChows = (player.melds || []).filter((m) => m.type === 'chow').length;
    const charSkill = settings.mode === 'skill' ? HKMJ.getCharacter(player.characterId).skillId : null;

    const goingFlush =
      dominantTotal >= 10 ||
      (dominantTotal >= 8 && sc[dominantSuit] >= 6) ||
      (charSkill === 'six_same_suit' && dominantTotal >= 8);

    const goingTriplets =
      openChows === 0 &&
      (triplets + openTriplets >= 2 ||
        pairs + triplets + openTriplets >= 4 ||
        (charSkill === 'three_pairs' && pairs + triplets >= 3));

    return { sc, dominantSuit, goingFlush, goingTriplets, charSkill };
  }

  /**
   * AI decision for 月詠玲《雙星預視》 (Pick 1 of 2 wall tiles).
   */
  HKMJ.chooseAISkillPickDraw = function (engine, seat) {
    const choice = engine.pendingSkillChoice;
    if (!choice || choice.options.length < 2) {
      return { type: 'skill_pick_draw', index: 0, useSkill: false };
    }
    const p = engine.players[seat];
    const ctx = engine.buildScoringContext(seat);
    const minReq = engine.isJP() ? 1 : engine.settings.minFan;

    const evalOption = (tile) => {
      if (!engine.isJP() && HKMJ.isFlower(tile)) return 50;
      const testHand = [...p.hand, tile];
      // Instant Tsumo check!
      const winEv = HKMJ.evaluateWin({ ...ctx, handTiles: testHand, winningTile: tile, isTsumo: true });
      if (HKMJ.meetsWinRequirement(winEv, engine.settings.ruleset, minReq)) {
        return 1000 + winEv.fan * 20;
      }
      // Best shanten after discarding any tile
      let bestSh = 99;
      for (let i = 0; i < testHand.length; i++) {
        const rem = testHand.slice(0, i).concat(testHand.slice(i + 1));
        const sh = HKMJ.calculateShanten(rem, p.melds.length);
        if (sh < bestSh) bestSh = sh;
      }
      const doraBonus =
        engine.isJP() &&
        (HKMJ.isRedFive(tile) || engine.getDoraIndicators().some((d) => HKMJ.getDoraFromIndicator(d) === HKMJ.tileCode(tile)))
          ? 6
          : 0;
      return (8 - bestSh) * 20 + doraBonus;
    };

    const s0 = evalOption(choice.options[0]);
    const s1 = evalOption(choice.options[1]);

    // If option 1 is strictly better, spend a charge to pick option 1!
    if (s1 > s0 + 2) {
      return { type: 'skill_pick_draw', index: 1, useSkill: true };
    }
    // If option 0 wins immediately, take it without even needing to waste a charge!
    if (s0 >= 1000) {
      return { type: 'skill_pick_draw', index: 0, useSkill: false };
    }
    // Otherwise save charges early or pick option 0
    return { type: 'skill_pick_draw', index: 0, useSkill: false };
  };

  HKMJ.chooseAITurnAction = function (engine, seat) {
    if (engine.phase === 'skill_draw_choice') {
      return HKMJ.chooseAISkillPickDraw(engine, seat);
    }

    const player = engine.players[seat];
    const opts = engine.getTurnOptions(seat);

    if (opts.canTsumo) {
      return { type: 'tsumo' };
    }

    if (player.riichi) {
      return { type: 'discard', tile: player.hand[player.hand.length - 1] };
    }

    // Declare Riichi when concealed and Tenpai!
    if (opts.canRiichi && opts.riichiDiscards && opts.riichiDiscards.length > 0) {
      let bestTile = null;
      let bestWaitScore = -1;
      for (const rd of opts.riichiDiscards) {
        const validWaits = rd.waits.filter((w) => w.meetsAnyMin);
        const wScore = validWaits.reduce((sum, w) => sum + 10 + w.discardFan * 2, 0);
        if (wScore > bestWaitScore) {
          bestWaitScore = wScore;
          bestTile = player.hand.find((t) => HKMJ.tileCode(t) === rd.code);
        }
      }
      if (bestTile) {
        return { type: 'riichi', tile: bestTile };
      }
    }

    if (opts.ankans && opts.ankans.length > 0 && engine.wall.length > 12) {
      return { type: 'ankan', code: opts.ankans[0] };
    }
    if (opts.kakans && opts.kakans.length > 0 && engine.wall.length > 12) {
      return { type: 'kakan', code: opts.kakans[0] };
    }

    const strategy = analyzeStrategy(player, engine.settings);
    const dangerSet = new Set(engine.getDangerTileCodesForSeat(seat));
    const doraCodes = new Set(engine.getDoraIndicators().map(HKMJ.getDoraFromIndicator));
    const handCounts = getHandCounts(player.hand);

    const riichiOpponents = engine.players.filter((p, idx) => idx !== seat && p.riichi);
    const safePool = new Set();
    for (const opp of riichiOpponents) {
      for (const d of opp.discards) safePool.add(HKMJ.tileCode(d.tile));
    }

    const seen = new Set();
    let bestDiscardTile = player.hand[player.hand.length - 1];
    let bestEval = -Infinity;
    let bestShanten = 99;

    const context = engine.buildScoringContext(seat);

    for (let i = 0; i < player.hand.length; i++) {
      const tile = player.hand[i];
      const code = HKMJ.tileCode(tile);
      // Allow red five vs normal five comparison separately in JP mode
      const key = engine.isJP() && HKMJ.isRedFive(tile) ? code + '_red' : code;
      if (seen.has(key)) continue;
      seen.add(key);

      const remaining = player.hand.slice(0, i).concat(player.hand.slice(i + 1));
      const shanten = HKMJ.calculateShanten(remaining, player.melds.length);
      if (shanten < bestShanten) bestShanten = shanten;

      let evalScore = -shanten * 40;

      if (shanten === 0) {
        const waits = HKMJ.findWaits(remaining, player.melds, context);
        const goodWaits = waits.filter((w) => w.meetsAnyMin);
        if (goodWaits.length > 0) {
          evalScore += 35 + goodWaits.length * 14 + goodWaits.reduce((s, w) => s + w.discardFan, 0) * 3;
        } else if (waits.length > 0) {
          evalScore += 6;
        }
      }

      const keepVal = tileKeepScore(
        tile,
        handCounts,
        strategy.sc,
        strategy.dominantSuit,
        strategy.goingFlush,
        strategy.goingTriplets,
        engine.getSeatWind(seat),
        engine.roundWind,
        dangerSet,
        doraCodes,
        engine.isJP()
      );
      evalScore -= keepVal;

      if (riichiOpponents.length > 0 && safePool.has(code)) evalScore += 14;
      if (dangerSet.has(code)) evalScore -= 120;
      evalScore += Math.random() * 1.5;

      if (evalScore > bestEval) {
        bestEval = evalScore;
        bestDiscardTile = tile;
      }
    }

    // Active Skill: 艾莉絲 AI smartly uses《虛空置換》when hand is >=1 shanten and mid-game!
    if (opts.canSkillSwap && bestShanten >= 1 && engine.wall.length > 10 && Math.random() < 0.45) {
      return { type: 'skill_swap', tile: bestDiscardTile };
    }

    return { type: 'discard', tile: bestDiscardTile };
  };

  HKMJ.chooseAIClaimAction = function (engine, seat, options) {
    if (!options) return { type: 'pass' };
    if (options.canHu) return { type: 'hu' };

    const player = engine.players[seat];
    if (player.riichi) return { type: 'pass' };

    const discardTile = engine.lastDiscard.tile;
    const discardCode = HKMJ.tileCode(discardTile);
    const strategy = analyzeStrategy(player, engine.settings);
    const currentShanten = HKMJ.calculateShanten(player.hand, player.melds.length);

    const seatWind = engine.getSeatWind(seat);
    const isValueHonor =
      HKMJ.isDragon(discardCode) ||
      discardCode === HKMJ.WINDS[seatWind] ||
      discardCode === HKMJ.WINDS[engine.roundWind];
    const tileSuit = HKMJ.tileSuit(discardCode);
    const fitsFlush = strategy.goingFlush && (tileSuit === strategy.dominantSuit || HKMJ.isHonor(discardCode));

    // In JP mode, also check if hand is all simples (2..8) for 食斷 (Open Tanyao)
    const allSimplesHand =
      engine.isJP() &&
      !HKMJ.isTerminalOrHonor(discardCode) &&
      player.hand.every((t) => !HKMJ.isTerminalOrHonor(t)) &&
      player.melds.every((m) => m.tiles.every((t) => !HKMJ.isTerminalOrHonor(t)));

    if (options.canKong && (isValueHonor || fitsFlush || strategy.goingTriplets) && engine.wall.length > 12) {
      return { type: 'kong' };
    }

    if (options.canPong) {
      const shouldPong =
        isValueHonor ||
        fitsFlush ||
        strategy.goingTriplets ||
        allSimplesHand ||
        (player.melds.length > 0 && currentShanten <= 2);

      if (shouldPong) {
        const remaining = [];
        let removed = 0;
        for (const t of player.hand) {
          if (HKMJ.tileCode(t) === discardCode && removed < 2) {
            removed++;
          } else {
            remaining.push(t);
          }
        }
        const newShanten = HKMJ.calculateShanten(remaining, player.melds.length + 1);
        if (newShanten <= currentShanten || isValueHonor) {
          return { type: 'pong' };
        }
      }
    }

    if (options.chowOptions && options.chowOptions.length > 0) {
      const hasEnoughFanBase =
        fitsFlush ||
        allSimplesHand ||
        player.melds.some((m) => {
          const c = HKMJ.tileCode(m.tiles[0]);
          return (
            m.type !== 'chow' &&
            (HKMJ.isDragon(c) || c === HKMJ.WINDS[seatWind] || c === HKMJ.WINDS[engine.roundWind])
          );
        }) ||
        (!engine.isJP() && player.flowers.length >= 2);

      if (hasEnoughFanBase && !strategy.goingTriplets) {
        let bestOpt = null;
        let bestShanten = currentShanten;
        for (const opt of options.chowOptions) {
          const rem = player.hand.filter((t) => !opt.useTiles.includes(t));
          const ns = HKMJ.calculateShanten(rem, player.melds.length + 1);
          if (ns < bestShanten) {
            bestShanten = ns;
            bestOpt = opt;
          }
        }
        if (bestOpt) {
          return { type: 'chow', useTiles: bestOpt.useTiles };
        }
      }
    }

    return { type: 'pass' };
  };
})(typeof window !== 'undefined' ? window : globalThis);
