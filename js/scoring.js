(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  function tilesToCounts(tiles) {
    const counts = new Int8Array(34);
    for (let i = 0; i < tiles.length; i++) {
      const idx = HKMJ.KIND_INDEX[HKMJ.tileCode(tiles[i])];
      if (idx !== undefined && idx < 34) {
        counts[idx]++;
      }
    }
    return counts;
  }

  function idxToSuit(idx) {
    if (idx < 9) return 0; // m
    if (idx < 18) return 1; // p
    if (idx < 27) return 2; // s
    return 3; // honor
  }

  function idxIsTerminal(idx) {
    return idx < 27 && (idx % 9 === 0 || idx % 9 === 8);
  }

  function idxIsHonor(idx) {
    return idx >= 27 && idx < 34;
  }

  function idxIsWind(idx) {
    return idx >= 27 && idx <= 30;
  }

  function idxIsDragon(idx) {
    return idx >= 31 && idx <= 33;
  }

  function findSets(counts, neededSets, startIdx, currentSets, results) {
    if (neededSets === 0) {
      results.push(currentSets.slice());
      return;
    }
    let i = startIdx;
    while (i < 34 && counts[i] === 0) i++;
    if (i >= 34) return;

    if (counts[i] >= 3) {
      counts[i] -= 3;
      currentSets.push({ type: 'tri', tiles: [i, i, i], concealed: true });
      findSets(counts, neededSets - 1, i, currentSets, results);
      currentSets.pop();
      counts[i] += 3;
    }

    if (i < 27 && (i % 9) <= 6 && counts[i] >= 1 && counts[i + 1] >= 1 && counts[i + 2] >= 1) {
      counts[i]--;
      counts[i + 1]--;
      counts[i + 2]--;
      currentSets.push({ type: 'seq', tiles: [i, i + 1, i + 2], concealed: true });
      findSets(counts, neededSets - 1, i, currentSets, results);
      currentSets.pop();
      counts[i]++;
      counts[i + 1]++;
      counts[i + 2]++;
    }
  }

  function findAllStandardDecompositions(counts, neededSets) {
    const decompositions = [];
    for (let p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        const setLists = [];
        findSets(counts, neededSets, 0, [], setLists);
        for (const sets of setLists) {
          decompositions.push({ pair: p, sets });
        }
        counts[p] += 2;
      }
    }
    return decompositions;
  }

  function isThirteenOrphans(counts, melds) {
    if (melds.length > 0) return false;
    const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    let hasPair = false;
    let total = 0;
    for (let i = 0; i < 34; i++) total += counts[i];
    if (total !== 14) return false;
    for (const idx of orphans) {
      if (counts[idx] === 0) return false;
      if (counts[idx] === 2) hasPair = true;
      else if (counts[idx] !== 1) return false;
    }
    return hasPair;
  }

  function isSevenPairs(counts, melds, strictDistinct = false) {
    if (melds.length > 0) return false;
    let pairs = 0;
    let total = 0;
    for (let i = 0; i < 34; i++) {
      total += counts[i];
      if (counts[i] === 2) pairs += 1;
      else if (!strictDistinct && counts[i] === 4) pairs += 2;
      else if (counts[i] !== 0) return false;
    }
    return total === 14 && pairs === 7;
  }

  function isNineGates(counts, melds) {
    if (melds.length > 0) return false;
    let suit = -1;
    let total = 0;
    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        if (i >= 27) return false;
        const s = Math.floor(i / 9);
        if (suit === -1) suit = s;
        else if (suit !== s) return false;
        total += counts[i];
      }
    }
    if (total !== 14 || suit === -1) return false;
    const base = suit * 9;
    const req = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    let extra = 0;
    for (let k = 0; k < 9; k++) {
      const diff = counts[base + k] - req[k];
      if (diff < 0) return false;
      extra += diff;
    }
    return extra === 1;
  }

  function convertMeldToSet(meld) {
    const idxs = meld.tiles.map((t) => HKMJ.KIND_INDEX[HKMJ.tileCode(t)]).sort((a, b) => a - b);
    const isKong = meld.type === 'kong' || meld.type === 'ankan' || meld.type === 'kakan';
    const isSeq = meld.type === 'chow';
    return {
      type: isSeq ? 'seq' : isKong ? 'kong' : 'tri',
      tiles: idxs,
      concealed: meld.type === 'ankan',
      meldType: meld.type
    };
  }

  // ==================== HONG KONG SCORING ====================

  function scoreFlowers(flowers, seatWind, flowersEnabled) {
    const items = [];
    if (!flowersEnabled) return items;
    const codes = new Set((flowers || []).map(HKMJ.tileCode));
    if (codes.size === 0) {
      items.push({ name: '無花', fan: 1 });
      return items;
    }
    const seasons = HKMJ.SEASONS;
    const plants = HKMJ.PLANTS;
    const hasAllSeasons = seasons.every((c) => codes.has(c));
    const hasAllPlants = plants.every((c) => codes.has(c));

    if (hasAllSeasons && hasAllPlants) {
      items.push({ name: '八仙過海', fan: 8 });
      return items;
    }

    if (hasAllSeasons) {
      items.push({ name: '一台花（四季）', fan: 2 });
    } else if (codes.has(seasons[seatWind])) {
      items.push({ name: `正花（${HKMJ.TILE_NAME(seasons[seatWind])}）`, fan: 1 });
    }

    if (hasAllPlants) {
      items.push({ name: '一台花（四君子）', fan: 2 });
    } else if (codes.has(plants[seatWind])) {
      items.push({ name: `正花（${HKMJ.TILE_NAME(plants[seatWind])}）`, fan: 1 });
    }

    return items;
  }

  function scoreHKSituational(params, items) {
    if (params.isRiichi) {
      items.push({ name: '立直', fan: 1 });
      if (params.isIppatsu) {
        items.push({ name: '一發', fan: 1 });
      }
    }
    if (params.isRinshan) {
      items.push({ name: params.rinshanType === 'flower' ? '花上食糊' : '槓上開花', fan: 1 });
    }
    if (params.isRobbingKong) {
      items.push({ name: '搶槓', fan: 1 });
    }
    if (params.isLastTile) {
      items.push({ name: params.isTsumo ? '海底撈月' : '河底撈魚', fan: 1 });
    }
    if (params.selfWinBonusFan > 0) {
      items.push({ name: '聖詠加冕（星璃專屬）', fan: params.selfWinBonusFan });
    }
  }

  function finalizeHKScore(items, maxFan = 10) {
    const rawFan = items.reduce((sum, it) => sum + it.fan, 0);
    const fan = Math.min(rawFan, maxFan);
    return {
      isWin: true,
      ruleset: 'hk',
      rawFan,
      fan,
      yakuFan: fan,
      doraFan: 0,
      isYakuman: rawFan >= 13,
      capped: rawFan > maxFan,
      items
    };
  }

  function scoreHKSevenPairs(counts, params) {
    const items = [];
    const suitsUsed = new Set();
    let hasHonor = false;
    let allTermOrHonor = true;
    let allHonors = true;
    let allTerminals = true;

    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        if (idxIsHonor(i)) {
          hasHonor = true;
          allTerminals = false;
        } else {
          allHonors = false;
          suitsUsed.add(idxToSuit(i));
          if (!idxIsTerminal(i)) {
            allTermOrHonor = false;
            allTerminals = false;
          }
        }
      }
    }

    if (params.isTenhou) items.push({ name: '天糊', fan: 13 });
    else if (params.isChiihou) items.push({ name: '地糊', fan: 13 });

    items.push({ name: '七對子', fan: 4 });

    if (allHonors) {
      items.push({ name: '字一色', fan: 10 });
    } else if (allTerminals) {
      items.push({ name: '清么九', fan: 10 });
    } else {
      if (allTermOrHonor) items.push({ name: '混么九', fan: 4 });
      if (suitsUsed.size === 1 && !hasHonor) items.push({ name: '清一色', fan: 7 });
      else if (suitsUsed.size === 1 && hasHonor) items.push({ name: '混一色', fan: 3 });
    }

    if (params.isTsumo) items.push({ name: '自摸', fan: 1 });
    scoreHKSituational(params, items);
    items.push(...scoreFlowers(params.flowers, params.seatWind, params.flowersEnabled));

    return finalizeHKScore(items, params.maxFan);
  }

  function scoreHKStandard(decomp, meldSets, params) {
    const items = [];
    const allSets = [...meldSets, ...decomp.sets];
    const pairIdx = decomp.pair;
    const winIdx = params.winningTile ? HKMJ.KIND_INDEX[HKMJ.tileCode(params.winningTile)] : -1;

    const allTileIdxs = [pairIdx, pairIdx];
    for (const s of allSets) {
      for (const t of s.tiles) allTileIdxs.push(t);
    }

    const suitsUsed = new Set();
    let hasHonor = false;
    let allHonors = true;
    let allTerminals = true;
    let allTermOrHonor = true;

    for (const idx of allTileIdxs) {
      if (idxIsHonor(idx)) {
        hasHonor = true;
        allTerminals = false;
      } else {
        allHonors = false;
        suitsUsed.add(idxToSuit(idx));
        if (!idxIsTerminal(idx)) {
          allTerminals = false;
          allTermOrHonor = false;
        }
      }
    }

    const isMenzen = meldSets.every((m) => m.concealed);
    const numOpenMelds = meldSets.filter((m) => !m.concealed).length;
    const numKongs = allSets.filter((s) => s.type === 'kong').length;
    const allTripletsOrKongs = allSets.every((s) => s.type === 'tri' || s.type === 'kong');
    const allSequences = allSets.every((s) => s.type === 'seq');

    let concealedTriCount = 0;
    let discardCompletedTriplet = false;
    for (const s of allSets) {
      if (s.type === 'tri' || s.type === 'kong') {
        if (s.concealed) {
          if (!params.isTsumo && !discardCompletedTriplet && s.type === 'tri' && s.tiles[0] === winIdx && pairIdx !== winIdx) {
            discardCompletedTriplet = true;
          } else {
            concealedTriCount++;
          }
        }
      }
    }
    const isKanKanHu = isMenzen && allTripletsOrKongs && concealedTriCount === 4;

    let windTriCount = 0;
    let dragonTriCount = 0;
    const triKinds = new Set();
    for (const s of allSets) {
      if (s.type === 'tri' || s.type === 'kong') {
        const k = s.tiles[0];
        triKinds.add(k);
        if (idxIsWind(k)) windTriCount++;
        if (idxIsDragon(k)) dragonTriCount++;
      }
    }
    const pairIsWind = idxIsWind(pairIdx);
    const pairIsDragon = idxIsDragon(pairIdx);

    const isBigFourWinds = windTriCount === 4;
    const isSmallFourWinds = windTriCount === 3 && pairIsWind;
    const isBigThreeDragons = dragonTriCount === 3;
    const isSmallThreeDragons = dragonTriCount === 2 && pairIsDragon;
    const isEighteenArhats = numKongs === 4;

    if (params.isTenhou) items.push({ name: '天糊', fan: 13 });
    else if (params.isChiihou) items.push({ name: '地糊', fan: 13 });

    if (isBigFourWinds) items.push({ name: '大四喜', fan: 13 });
    else if (isSmallFourWinds) items.push({ name: '小四喜', fan: 6 });

    if (isEighteenArhats) items.push({ name: '十八羅漢', fan: 13 });

    if (isBigThreeDragons) items.push({ name: '大三元', fan: 8 });
    else if (isSmallThreeDragons) items.push({ name: '小三元', fan: 5 });

    if (allHonors) {
      items.push({ name: '字一色', fan: 10 });
    } else if (allTerminals) {
      items.push({ name: '清么九', fan: 10 });
    } else if (params._isNineGates) {
      items.push({ name: '九蓮寶燈', fan: 10 });
    } else {
      if (allTermOrHonor) items.push({ name: '混么九', fan: 4 });
      if (suitsUsed.size === 1 && !hasHonor) items.push({ name: '清一色', fan: 7 });
      else if (suitsUsed.size === 1 && hasHonor) items.push({ name: '混一色', fan: 3 });
    }

    if (isKanKanHu) {
      items.push({ name: '坎坎糊（四暗刻）', fan: 8 });
    } else if (allTripletsOrKongs && !allHonors && !allTerminals && !allTermOrHonor && !isBigFourWinds && !isEighteenArhats) {
      items.push({ name: '對對糊', fan: 3 });
    }

    if (allSequences) {
      items.push({ name: '平糊', fan: 1 });
    }

    // Bonus HK new-style sequence patterns (supports Boss 3 三色同順 / 一盃口 in HK mode too!)
    const hkSeqStarts = new Set(allSets.filter((s) => s.type === 'seq').map((s) => s.tiles[0]));
    for (let n = 0; n <= 6; n++) {
      if (hkSeqStarts.has(n) && hkSeqStarts.has(9 + n) && hkSeqStarts.has(18 + n)) {
        items.push({ name: '三色同順', fan: 2 });
        break;
      }
    }
    if (isMenzen) {
      const hkSeqCnt = {};
      for (const s of decomp.sets) {
        if (s.type === 'seq') hkSeqCnt[s.tiles[0]] = (hkSeqCnt[s.tiles[0]] || 0) + 1;
      }
      if (Object.values(hkSeqCnt).some((c) => c >= 2)) {
        items.push({ name: '一盃口', fan: 1 });
      }
    }

    if (!isBigThreeDragons && !isSmallThreeDragons) {
      if (triKinds.has(31)) items.push({ name: '紅中', fan: 1 });
      if (triKinds.has(32)) items.push({ name: '發財', fan: 1 });
      if (triKinds.has(33)) items.push({ name: '白板', fan: 1 });
    }

    if (!isBigFourWinds && !isSmallFourWinds) {
      const roundWindIdx = 27 + (params.roundWind || 0);
      const seatWindIdx = 27 + (params.seatWind || 0);
      const windNames = ['東', '南', '西', '北'];
      if (triKinds.has(roundWindIdx) && roundWindIdx === seatWindIdx) {
        items.push({ name: `雙番${windNames[params.seatWind]}`, fan: 2 });
      } else {
        if (triKinds.has(roundWindIdx)) items.push({ name: `圈風${windNames[params.roundWind]}`, fan: 1 });
        if (triKinds.has(seatWindIdx)) items.push({ name: `門風${windNames[params.seatWind]}`, fan: 1 });
      }
    }

    if (isMenzen && !isKanKanHu && !params._isNineGates) {
      items.push({ name: '門前清', fan: 1 });
    }
    if (params.isTsumo) {
      items.push({ name: '自摸', fan: 1 });
    }
    if (numOpenMelds === 4 && !params.isTsumo && pairIdx === winIdx) {
      items.push({ name: '全求人', fan: 2 });
    }

    scoreHKSituational(params, items);
    items.push(...scoreFlowers(params.flowers, params.seatWind, params.flowersEnabled));

    return finalizeHKScore(items, params.maxFan);
  }

  // ==================== JAPANESE RIICHI MAHJONG SCORING ====================

  function countJapanDora(handTiles, melds, params) {
    const allTiles = [...(handTiles || [])];
    for (const m of melds || []) {
      for (const t of m.tiles || []) allTiles.push(t);
    }

    const doraItems = [];
    const indicators = params.doraIndicators || [];
    let doraCount = 0;
    for (const ind of indicators) {
      const targetCode = HKMJ.getDoraFromIndicator(ind);
      for (const t of allTiles) {
        if (HKMJ.tileCode(t) === targetCode) doraCount++;
      }
    }
    if (doraCount > 0) doraItems.push({ name: '寶牌', fan: doraCount, isDora: true });

    if (params.redFives !== false) {
      let akaCount = 0;
      for (const t of allTiles) {
        if (HKMJ.isRedFive(t)) akaCount++;
      }
      if (akaCount > 0) doraItems.push({ name: '赤寶牌', fan: akaCount, isDora: true });
    }

    if (params.isRiichi && params.includeUraDora && Array.isArray(params.uraDoraIndicators)) {
      let uraCount = 0;
      for (const ind of params.uraDoraIndicators) {
        const targetCode = HKMJ.getDoraFromIndicator(ind);
        for (const t of allTiles) {
          if (HKMJ.tileCode(t) === targetCode) uraCount++;
        }
      }
      if (uraCount > 0) doraItems.push({ name: '裡寶牌', fan: uraCount, isDora: true });
    }

    return doraItems;
  }

  function scoreJapanSituational(params, items, isMenzen) {
    if (params.isDoubleRiichi) {
      items.push({ name: '雙立直', fan: 2 });
    } else if (params.isRiichi) {
      items.push({ name: '立直', fan: 1 });
    }
    if (params.isRiichi && params.isIppatsu) {
      items.push({ name: '一發', fan: 1 });
    }
    if (isMenzen && params.isTsumo) {
      items.push({ name: '門前清自摸和', fan: 1 });
    }
    if (params.isRinshan) {
      items.push({ name: '嶺上開花', fan: 1 });
    }
    if (params.isRobbingKong) {
      items.push({ name: '搶槓', fan: 1 });
    }
    if (params.isLastTile) {
      items.push({ name: params.isTsumo ? '海底摸月' : '河底撈魚', fan: 1 });
    }
  }

  function finalizeJapanScore(yakuItems, handTiles, melds, params, isYakuman = false) {
    const yakuFan = yakuItems.reduce((s, it) => s + it.fan, 0);
    const items = yakuItems.slice();

    // Japanese Mahjong strictly requires at least 1 real Yaku (1飜縛り)!
    if (yakuFan === 0 && !isYakuman) {
      return {
        isWin: true,
        ruleset: 'jp',
        rawFan: 0,
        fan: 0,
        yakuFan: 0,
        doraFan: 0,
        isYakuman: false,
        capped: false,
        noYaku: true,
        items: []
      };
    }

    let doraFan = 0;
    if (!isYakuman) {
      const doraItems = countJapanDora(handTiles, melds, params);
      doraFan = doraItems.reduce((s, it) => s + it.fan, 0);
      items.push(...doraItems);
    }

    if (params.selfWinBonusFan > 0) {
      items.push({ name: '聖詠加冕（星璃專屬）', fan: params.selfWinBonusFan });
    }

    const totalHan = items.reduce((s, it) => s + it.fan, 0);
    return {
      isWin: true,
      ruleset: 'jp',
      rawFan: totalHan,
      fan: totalHan,
      yakuFan,
      doraFan,
      isYakuman: isYakuman || totalHan >= 13,
      capped: false,
      noYaku: false,
      items
    };
  }

  function scoreJapanSevenPairs(counts, params) {
    const items = [];
    if (params.isTenhou) return finalizeJapanScore([{ name: '天和', fan: 13 }], params.handTiles, params.melds, params, true);
    if (params.isChiihou) return finalizeJapanScore([{ name: '地和', fan: 13 }], params.handTiles, params.melds, params, true);

    const suitsUsed = new Set();
    let hasHonor = false;
    let hasTerm = false;
    let allHonors = true;
    let allTermOrHonor = true;

    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        if (idxIsHonor(i)) {
          hasHonor = true;
        } else {
          allHonors = false;
          suitsUsed.add(idxToSuit(i));
          if (idxIsTerminal(i)) hasTerm = true;
          else allTermOrHonor = false;
        }
      }
    }

    if (allHonors) {
      return finalizeJapanScore([{ name: '字一色', fan: 13 }], params.handTiles, params.melds, params, true);
    }

    items.push({ name: '七對子', fan: 2 });
    if (!hasHonor && !hasTerm) items.push({ name: '斷么九', fan: 1 });
    if (allTermOrHonor) items.push({ name: '混老頭', fan: 2 });
    if (suitsUsed.size === 1 && !hasHonor) items.push({ name: '清一色', fan: 6 });
    else if (suitsUsed.size === 1 && hasHonor) items.push({ name: '混一色', fan: 3 });

    scoreJapanSituational(params, items, true);
    return finalizeJapanScore(items, params.handTiles, params.melds, params, false);
  }

  function scoreJapanStandard(decomp, meldSets, params) {
    const allSets = [...meldSets, ...decomp.sets];
    const pairIdx = decomp.pair;
    const winIdx = params.winningTile ? HKMJ.KIND_INDEX[HKMJ.tileCode(params.winningTile)] : -1;
    const isMenzen = meldSets.every((m) => m.concealed);

    const allTileIdxs = [pairIdx, pairIdx];
    for (const s of allSets) {
      for (const t of s.tiles) allTileIdxs.push(t);
    }

    const suitsUsed = new Set();
    let hasHonor = false;
    let hasTerm = false;
    let allHonors = true;
    let allTerminals = true;
    let allTermOrHonor = true;

    for (const idx of allTileIdxs) {
      if (idxIsHonor(idx)) {
        hasHonor = true;
        allTerminals = false;
      } else {
        allHonors = false;
        suitsUsed.add(idxToSuit(idx));
        if (idxIsTerminal(idx)) hasTerm = true;
        else {
          allTerminals = false;
          allTermOrHonor = false;
        }
      }
    }

    const numKongs = allSets.filter((s) => s.type === 'kong').length;
    const allTripletsOrKongs = allSets.every((s) => s.type === 'tri' || s.type === 'kong');
    const allSequences = allSets.every((s) => s.type === 'seq');

    // Concealed triplet count
    let concealedTriCount = 0;
    let discardCompletedTriplet = false;
    for (const s of allSets) {
      if (s.type === 'tri' || s.type === 'kong') {
        if (s.concealed) {
          if (!params.isTsumo && !discardCompletedTriplet && s.type === 'tri' && s.tiles[0] === winIdx && pairIdx !== winIdx) {
            discardCompletedTriplet = true;
          } else {
            concealedTriCount++;
          }
        }
      }
    }

    let windTriCount = 0;
    let dragonTriCount = 0;
    const triKinds = new Set();
    for (const s of allSets) {
      if (s.type === 'tri' || s.type === 'kong') {
        const k = s.tiles[0];
        triKinds.add(k);
        if (idxIsWind(k)) windTriCount++;
        if (idxIsDragon(k)) dragonTriCount++;
      }
    }

    // Check Yakuman hands first!
    const yakumans = [];
    if (params.isTenhou) yakumans.push({ name: '天和', fan: 13 });
    else if (params.isChiihou) yakumans.push({ name: '地和', fan: 13 });
    if (isMenzen && concealedTriCount === 4) yakumans.push({ name: '四暗刻', fan: 13 });
    if (dragonTriCount === 3) yakumans.push({ name: '大三元', fan: 13 });
    if (windTriCount === 4) yakumans.push({ name: '大四喜', fan: 13 });
    else if (windTriCount === 3 && idxIsWind(pairIdx)) yakumans.push({ name: '小四喜', fan: 13 });
    if (allHonors) yakumans.push({ name: '字一色', fan: 13 });
    if (allTerminals) yakumans.push({ name: '清老頭', fan: 13 });
    if (params._isNineGates) yakumans.push({ name: '九蓮寶燈', fan: 13 });
    if (numKongs === 4) yakumans.push({ name: '四槓子', fan: 13 });

    if (yakumans.length > 0) {
      return finalizeJapanScore(yakumans, params.handTiles, params.melds, params, true);
    }

    // Standard Japanese Yaku
    const items = [];
    scoreJapanSituational(params, items, isMenzen);

    // 斷么九 (Tanyao)
    if (!hasHonor && !hasTerm) {
      items.push({ name: '斷么九', fan: 1 });
    }

    // 平和 (Pinfu: menzen, all sequences, non-value pair, ryanmen wait)
    const roundWindIdx = 27 + (params.roundWind || 0);
    const seatWindIdx = 27 + (params.seatWind || 0);
    const pairIsValue = idxIsDragon(pairIdx) || pairIdx === roundWindIdx || pairIdx === seatWindIdx;
    if (isMenzen && allSequences && !pairIsValue) {
      const hasRyanmen = decomp.sets.some((s) => {
        if (s.type !== 'seq') return false;
        const [a, , c] = s.tiles;
        const aNum = (a % 9) + 1;
        const cNum = (c % 9) + 1;
        return (winIdx === a && cNum < 9) || (winIdx === c && aNum > 1);
      });
      if (hasRyanmen) {
        items.push({ name: '平和', fan: 1 });
      }
    }

    // 一盃口 / 二盃口 (Menzen identical sequences)
    if (isMenzen) {
      const seqCounts = {};
      for (const s of decomp.sets) {
        if (s.type === 'seq') {
          const key = s.tiles[0];
          seqCounts[key] = (seqCounts[key] || 0) + 1;
        }
      }
      let identicalPairs = 0;
      for (const k in seqCounts) {
        identicalPairs += Math.floor(seqCounts[k] / 2);
      }
      if (identicalPairs >= 2) items.push({ name: '二盃口', fan: 3 });
      else if (identicalPairs === 1) items.push({ name: '一盃口', fan: 1 });
    }

    // 役牌 (Dragons + Round Wind + Seat Wind)
    if (triKinds.has(31)) items.push({ name: '役牌・中', fan: 1 });
    if (triKinds.has(32)) items.push({ name: '役牌・發', fan: 1 });
    if (triKinds.has(33)) items.push({ name: '役牌・白', fan: 1 });
    const windNames = ['東', '南', '西', '北'];
    if (triKinds.has(roundWindIdx) && roundWindIdx === seatWindIdx) {
      items.push({ name: `連風牌・${windNames[params.seatWind]}`, fan: 2 });
    } else {
      if (triKinds.has(roundWindIdx)) items.push({ name: `場風・${windNames[params.roundWind]}`, fan: 1 });
      if (triKinds.has(seatWindIdx)) items.push({ name: `自風・${windNames[params.seatWind]}`, fan: 1 });
    }

    // 小三元 (stacks with 2 dragon triplets)
    if (dragonTriCount === 2 && idxIsDragon(pairIdx)) {
      items.push({ name: '小三元', fan: 2 });
    }

    // 對對和 / 三暗刻 / 三槓子
    if (allTripletsOrKongs) items.push({ name: '對對和', fan: 2 });
    if (concealedTriCount === 3) items.push({ name: '三暗刻', fan: 2 });
    if (numKongs === 3) items.push({ name: '三槓子', fan: 2 });

    // 一氣通貫 (Pure Straight: 123+456+789 in one suit)
    const seqStartSet = new Set(allSets.filter((s) => s.type === 'seq').map((s) => s.tiles[0]));
    for (let suit = 0; suit < 3; suit++) {
      const b = suit * 9;
      if (seqStartSet.has(b) && seqStartSet.has(b + 3) && seqStartSet.has(b + 6)) {
        items.push({ name: '一氣通貫', fan: isMenzen ? 2 : 1 });
        break;
      }
    }

    // 三色同順 (Mixed Triple Sequence)
    for (let n = 0; n <= 6; n++) {
      if (seqStartSet.has(n) && seqStartSet.has(9 + n) && seqStartSet.has(18 + n)) {
        items.push({ name: '三色同順', fan: isMenzen ? 2 : 1 });
        break;
      }
    }

    // 三色同刻 (Triple Triplets)
    for (let n = 0; n <= 8; n++) {
      if (triKinds.has(n) && triKinds.has(9 + n) && triKinds.has(18 + n)) {
        items.push({ name: '三色同刻', fan: 2 });
        break;
      }
    }

    // 混老頭 / 純全帶么九 / 混全帶么九
    if (allTermOrHonor) {
      items.push({ name: '混老頭', fan: 2 });
    } else {
      const everyGroupHasTerm =
        idxIsTerminal(pairIdx) && allSets.every((s) => s.tiles.some(idxIsTerminal));
      const everyGroupHasTermOrHonor =
        (idxIsTerminal(pairIdx) || idxIsHonor(pairIdx)) &&
        allSets.every((s) => s.tiles.some((t) => idxIsTerminal(t) || idxIsHonor(t)));
      if (everyGroupHasTerm) {
        items.push({ name: '純全帶么九', fan: isMenzen ? 3 : 2 });
      } else if (everyGroupHasTermOrHonor) {
        items.push({ name: '混全帶么九', fan: isMenzen ? 2 : 1 });
      }
    }

    // 清一色 / 混一色
    if (suitsUsed.size === 1 && !hasHonor) {
      items.push({ name: '清一色', fan: isMenzen ? 6 : 5 });
    } else if (suitsUsed.size === 1 && hasHonor) {
      items.push({ name: '混一色', fan: isMenzen ? 3 : 2 });
    }

    return finalizeJapanScore(items, params.handTiles, params.melds, params, false);
  }

  // ==================== UNIFIED ENTRY POINT ====================

  HKMJ.evaluateWin = function (params) {
    const ruleset = params.ruleset || 'hk';
    const maxFan = params.maxFan ?? 10;
    const melds = params.melds || [];
    const flowers = params.flowers || [];

    // HK special instant win: All 8 flowers
    if (ruleset === 'hk' && params.flowersEnabled && flowers.length === 8 && params.checkEightFlowers) {
      const items = [{ name: '八仙過海', fan: 8 }];
      if (params.selfWinBonusFan > 0) {
        items.push({ name: '聖詠加冕（星璃專屬）', fan: params.selfWinBonusFan });
      }
      return { ...finalizeHKScore(items, maxFan), pattern: 'eight_flowers' };
    }

    const handTiles = params.handTiles || [];
    const expectedConcealed = 14 - melds.length * 3;
    if (handTiles.length !== expectedConcealed) {
      return { isWin: false, fan: 0, rawFan: 0, yakuFan: 0, items: [] };
    }

    const counts = tilesToCounts(handTiles);
    let best = null;

    const pickBetter = (cand) => {
      if (!cand) return;
      if (!best) {
        best = cand;
        return;
      }
      // Prefer valid-yaku hand over noYaku hand, then higher fan
      if (best.noYaku && !cand.noYaku) {
        best = cand;
        return;
      }
      if (!best.noYaku && cand.noYaku) return;
      if (cand.rawFan > best.rawFan) best = cand;
    };

    // 1. Thirteen Orphans / 國士無雙
    if (isThirteenOrphans(counts, melds)) {
      if (ruleset === 'jp') {
        pickBetter({
          ...finalizeJapanScore([{ name: '國士無雙', fan: 13 }], handTiles, melds, params, true),
          pattern: 'thirteen_orphans'
        });
      } else {
        const items = [{ name: '十三么', fan: 13 }];
        if (params.isTenhou) items.unshift({ name: '天糊', fan: 13 });
        else if (params.isChiihou) items.unshift({ name: '地糊', fan: 13 });
        pickBetter({ ...finalizeHKScore(items, maxFan), pattern: 'thirteen_orphans' });
      }
    }

    // 2. Seven Pairs / 七對子
    if (isSevenPairs(counts, melds, ruleset === 'jp')) {
      const sp =
        ruleset === 'jp'
          ? { ...scoreJapanSevenPairs(counts, params), pattern: 'seven_pairs' }
          : { ...scoreHKSevenPairs(counts, params), pattern: 'seven_pairs' };
      pickBetter(sp);
    }

    // 3. Standard 4 sets + 1 pair
    const neededSets = 4 - melds.length;
    const meldSets = melds.map(convertMeldToSet);
    const decomps = findAllStandardDecompositions(counts, neededSets);
    const nineGates = isNineGates(counts, melds);

    if (decomps.length > 0) {
      const pWithNG = nineGates ? { ...params, _isNineGates: true } : params;
      for (const d of decomps) {
        const res =
          ruleset === 'jp'
            ? { ...scoreJapanStandard(d, meldSets, pWithNG), pattern: 'standard', decomp: d }
            : { ...scoreHKStandard(d, meldSets, pWithNG), pattern: 'standard', decomp: d };
        pickBetter(res);
      }
    }

    if (!best) {
      return { isWin: false, fan: 0, rawFan: 0, yakuFan: 0, items: [] };
    }
    return best;
  };

  HKMJ.canFormWinningPattern = function (handTiles, melds, ruleset = 'hk') {
    const expectedConcealed = 14 - (melds ? melds.length : 0) * 3;
    if (handTiles.length !== expectedConcealed) return false;
    const counts = tilesToCounts(handTiles);
    if (isThirteenOrphans(counts, melds || [])) return true;
    if (isSevenPairs(counts, melds || [], ruleset === 'jp')) return true;
    const neededSets = 4 - (melds ? melds.length : 0);
    return findAllStandardDecompositions(counts, neededSets).length > 0;
  };

  HKMJ.meetsWinRequirement = function (evalRes, ruleset = 'hk', minFan = 3) {
    if (!evalRes || !evalRes.isWin) return false;
    if (ruleset === 'jp') {
      return !evalRes.noYaku && (evalRes.yakuFan >= 1 || evalRes.isYakuman);
    }
    return evalRes.fan >= minFan;
  };

  HKMJ.findWaits = function (hand13, melds, context) {
    const ruleset = context.ruleset || 'hk';
    const minFan = ruleset === 'jp' ? 1 : (context.minFan ?? 3);
    const maxFan = context.maxFan ?? 10;
    const ownCounts = tilesToCounts(hand13);
    for (const m of melds || []) {
      for (const t of m.tiles) {
        const idx = HKMJ.KIND_INDEX[HKMJ.tileCode(t)];
        if (idx !== undefined && idx < 34) ownCounts[idx]++;
      }
    }

    const waits = [];
    for (let i = 0; i < 34; i++) {
      if (ownCounts[i] >= 4) continue;
      const code = HKMJ.TILE_KINDS[i];
      const testHand = [...hand13, `${code}#9`];
      if (!HKMJ.canFormWinningPattern(testHand, melds, ruleset)) continue;

      const baseParams = {
        ruleset,
        handTiles: testHand,
        winningTile: `${code}#9`,
        melds: melds || [],
        flowers: context.flowers || [],
        seatWind: context.seatWind ?? 0,
        roundWind: context.roundWind ?? 0,
        isRiichi: !!context.isRiichi,
        isDoubleRiichi: !!context.isDoubleRiichi,
        isIppatsu: !!context.isIppatsu,
        isRinshan: false,
        isRobbingKong: false,
        isLastTile: false,
        flowersEnabled: ruleset === 'hk' && context.flowersEnabled !== false,
        doraIndicators: context.doraIndicators || [],
        redFives: context.redFives !== false,
        selfWinBonusFan: context.selfWinBonusFan || 0,
        maxFan
      };

      const discardEval = HKMJ.evaluateWin({ ...baseParams, isTsumo: false });
      const tsumoEval = HKMJ.evaluateWin({ ...baseParams, isTsumo: true });

      const okDiscard = HKMJ.meetsWinRequirement(discardEval, ruleset, minFan);
      const okTsumo = HKMJ.meetsWinRequirement(tsumoEval, ruleset, minFan);

      waits.push({
        code,
        discardFan: discardEval.fan,
        tsumoFan: tsumoEval.fan,
        discardRawFan: discardEval.rawFan,
        tsumoRawFan: tsumoEval.rawFan,
        meetsMinDiscard: okDiscard,
        meetsMinTsumo: okTsumo,
        meetsAnyMin: okDiscard || okTsumo,
        noYakuDiscard: !!discardEval.noYaku,
        itemsDiscard: discardEval.items,
        itemsTsumo: tsumoEval.items
      });
    }
    return waits;
  };

  HKMJ.findTenpaiDiscards = function (hand14, melds, context) {
    const result = {};
    const seen = new Set();
    for (let i = 0; i < hand14.length; i++) {
      const code = HKMJ.tileCode(hand14[i]);
      if (seen.has(code)) continue;
      seen.add(code);
      const remaining = hand14.slice(0, i).concat(hand14.slice(i + 1));
      const waits = HKMJ.findWaits(remaining, melds, context);
      if (waits.length > 0) {
        result[code] = waits;
      }
    }
    return result;
  };

  HKMJ.calculateShanten = function (handTiles, meldsCount = 0) {
    const counts = tilesToCounts(handTiles);

    let sevenPairsShanten = 99;
    if (meldsCount === 0) {
      let pairs = 0;
      let kinds = 0;
      for (let i = 0; i < 34; i++) {
        if (counts[i] >= 2) pairs++;
        if (counts[i] >= 1) kinds++;
      }
      sevenPairsShanten = 6 - pairs + Math.max(0, 7 - kinds);
    }

    let bestStandard = 8 - meldsCount * 2;
    const maxSets = 4 - meldsCount;

    function searchStandard(idx, sets, taatsu, hasPair) {
      const effectiveTaatsu = Math.min(taatsu, maxSets - sets);
      const shanten = (maxSets - sets) * 2 - effectiveTaatsu - (hasPair ? 1 : 0);
      if (shanten < bestStandard) bestStandard = shanten;
      if (bestStandard <= -1) return;

      while (idx < 34 && counts[idx] === 0) idx++;
      if (idx >= 34) return;
      if (sets >= maxSets && hasPair) return;

      if (counts[idx] >= 3 && sets < maxSets) {
        counts[idx] -= 3;
        searchStandard(idx, sets + 1, taatsu, hasPair);
        counts[idx] += 3;
      }

      if (idx < 27 && (idx % 9) <= 6 && sets < maxSets && counts[idx] >= 1 && counts[idx + 1] >= 1 && counts[idx + 2] >= 1) {
        counts[idx]--;
        counts[idx + 1]--;
        counts[idx + 2]--;
        searchStandard(idx, sets + 1, taatsu, hasPair);
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
      }

      if (counts[idx] >= 2) {
        counts[idx] -= 2;
        if (!hasPair) searchStandard(idx, sets, taatsu, true);
        if (sets + taatsu < maxSets) searchStandard(idx, sets, taatsu + 1, hasPair);
        counts[idx] += 2;
      }

      if (idx < 27 && sets + taatsu < maxSets) {
        if ((idx % 9) <= 7 && counts[idx] >= 1 && counts[idx + 1] >= 1) {
          counts[idx]--;
          counts[idx + 1]--;
          searchStandard(idx, sets, taatsu + 1, hasPair);
          counts[idx]++;
          counts[idx + 1]++;
        }
        if ((idx % 9) <= 6 && counts[idx] >= 1 && counts[idx + 2] >= 1) {
          counts[idx]--;
          counts[idx + 2]--;
          searchStandard(idx, sets, taatsu + 1, hasPair);
          counts[idx]++;
          counts[idx + 2]++;
        }
      }

      searchStandard(idx + 1, sets, taatsu, hasPair);
    }

    searchStandard(0, 0, 0, false);
    return Math.min(bestStandard, sevenPairsShanten);
  };
})(typeof window !== 'undefined' ? window : globalThis);
