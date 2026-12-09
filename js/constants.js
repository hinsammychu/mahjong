(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  HKMJ.FIREBASE_CONFIG = {
    apiKey: "AIzaSyCHhCL8P5ICByjhZ60sBjlblbotgfYYL6s",
    authDomain: "p6-equations.firebaseapp.com",
    databaseURL: "https://p6-equations-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "p6-equations",
    storageBucket: "p6-equations.firebasestorage.app",
    messagingSenderId: "590830924261",
    appId: "1:590830924261:web:27ee69de87daa50173bf0c"
  };

  HKMJ.SUITS = ['m', 'p', 's']; // 萬, 筒, 索
  HKMJ.WINDS = ['E', 'S', 'W', 'N']; // 東, 南, 西, 北
  HKMJ.DRAGONS = ['C', 'F', 'B']; // 中, 發, 白
  HKMJ.HONORS = ['E', 'S', 'W', 'N', 'C', 'F', 'B'];
  HKMJ.SEASONS = ['f1', 'f2', 'f3', 'f4']; // 春夏秋冬
  HKMJ.PLANTS = ['f5', 'f6', 'f7', 'f8']; // 梅蘭菊竹
  HKMJ.FLOWERS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8'];

  // 34 standard tile kinds in canonical sort order
  HKMJ.TILE_KINDS = [
    '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m',
    '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
    '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
    'E', 'S', 'W', 'N', 'C', 'F', 'B'
  ];

  HKMJ.ALL_KINDS = [...HKMJ.TILE_KINDS, ...HKMJ.FLOWERS];

  HKMJ.KIND_INDEX = {};
  HKMJ.ALL_KINDS.forEach((k, idx) => {
    HKMJ.KIND_INDEX[k] = idx;
  });

  HKMJ.WIND_LABELS = ['東', '南', '西', '北'];
  HKMJ.WIND_FULL_LABELS = ['東風', '南風', '西風', '北風'];

  const NUM_CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const SUIT_CN = { m: '萬', p: '筒', s: '索' };
  const HONOR_CN = {
    E: '東', S: '南', W: '西', N: '北',
    C: '紅中', F: '發財', B: '白板'
  };
  const FLOWER_CN = {
    f1: '春', f2: '夏', f3: '秋', f4: '冬',
    f5: '梅', f6: '蘭', f7: '菊', f8: '竹'
  };

  HKMJ.TILE_NAME = function (codeOrTile, showRed = false) {
    const c = HKMJ.tileCode(codeOrTile);
    const isRed = showRed && HKMJ.isRedFive(codeOrTile);
    if (HONOR_CN[c]) return HONOR_CN[c];
    if (FLOWER_CN[c]) return FLOWER_CN[c];
    if (c && c.length === 2 && SUIT_CN[c[1]]) {
      const base = NUM_CN[Number(c[0])] + SUIT_CN[c[1]];
      return isRed ? '赤' + base : base;
    }
    return c || '';
  };

  HKMJ.tileCode = function (tile) {
    if (!tile) return '';
    const idx = tile.indexOf('#');
    return idx === -1 ? tile : tile.slice(0, idx);
  };

  // Copy #0 of 5m, 5p, 5s acts as Japanese Aka-Dora (赤寶牌) when JP ruleset + redFives enabled
  HKMJ.isRedFive = function (tile) {
    return tile === '5m#0' || tile === '5p#0' || tile === '5s#0';
  };

  HKMJ.getDoraFromIndicator = function (indicatorTile) {
    const c = HKMJ.tileCode(indicatorTile);
    if (!c) return '';
    if (c.length === 2 && HKMJ.SUITS.includes(c[1])) {
      const n = Number(c[0]);
      const next = n === 9 ? 1 : n + 1;
      return `${next}${c[1]}`;
    }
    const windNext = { E: 'S', S: 'W', W: 'N', N: 'E' };
    if (windNext[c]) return windNext[c];
    // Official Japanese Riichi Mahjong dragon order: 白(B) -> 發(F) -> 中(C) -> 白(B)
    const dragonNext = { B: 'F', F: 'C', C: 'B' };
    if (dragonNext[c]) return dragonNext[c];
    return c;
  };

  HKMJ.isFlower = function (tile) {
    const c = HKMJ.tileCode(tile);
    return c.length === 2 && c[0] === 'f';
  };

  HKMJ.isHonor = function (tile) {
    const c = HKMJ.tileCode(tile);
    return HKMJ.HONORS.includes(c);
  };

  HKMJ.isWind = function (tile) {
    const c = HKMJ.tileCode(tile);
    return HKMJ.WINDS.includes(c);
  };

  HKMJ.isDragon = function (tile) {
    const c = HKMJ.tileCode(tile);
    return HKMJ.DRAGONS.includes(c);
  };

  HKMJ.isTerminal = function (tile) {
    const c = HKMJ.tileCode(tile);
    return c.length === 2 && HKMJ.SUITS.includes(c[1]) && (c[0] === '1' || c[0] === '9');
  };

  HKMJ.isTerminalOrHonor = function (tile) {
    return HKMJ.isTerminal(tile) || HKMJ.isHonor(tile);
  };

  HKMJ.tileSuit = function (tile) {
    const c = HKMJ.tileCode(tile);
    if (c.length === 2 && HKMJ.SUITS.includes(c[1])) return c[1];
    return null;
  };

  HKMJ.tileNumber = function (tile) {
    const c = HKMJ.tileCode(tile);
    if (c.length === 2 && HKMJ.SUITS.includes(c[1])) return Number(c[0]);
    return 0;
  };

  HKMJ.flowerSeatIndex = function (tile) {
    const c = HKMJ.tileCode(tile);
    const num = Number(c.slice(1));
    if (num >= 1 && num <= 4) return num - 1;
    if (num >= 5 && num <= 8) return num - 5;
    return -1;
  };

  HKMJ.sortTiles = function (tiles) {
    return [...tiles].sort((a, b) => {
      const ia = HKMJ.KIND_INDEX[HKMJ.tileCode(a)] ?? 99;
      const ib = HKMJ.KIND_INDEX[HKMJ.tileCode(b)] ?? 99;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b);
    });
  };

  HKMJ.createDeck = function (includeFlowers = true) {
    const deck = [];
    for (const code of HKMJ.TILE_KINDS) {
      for (let copy = 0; copy < 4; copy++) {
        deck.push(`${code}#${copy}`);
      }
    }
    if (includeFlowers) {
      for (const f of HKMJ.FLOWERS) {
        deck.push(`${f}#0`);
      }
    }
    return deck;
  };

  // ==================== HONG KONG PAYMENT TABLE ====================
  HKMJ.FAN_POINTS = {
    0: { discard: 4, tsumoEach: 2, label: '雞糊' },
    1: { discard: 6, tsumoEach: 3, label: '一翻' },
    2: { discard: 10, tsumoEach: 5, label: '二翻' },
    3: { discard: 16, tsumoEach: 8, label: '三翻' },
    4: { discard: 32, tsumoEach: 16, label: '四翻' },
    5: { discard: 48, tsumoEach: 24, label: '五翻' },
    6: { discard: 64, tsumoEach: 32, label: '六翻' },
    7: { discard: 96, tsumoEach: 48, label: '七翻' },
    8: { discard: 128, tsumoEach: 64, label: '八翻・滿糊' },
    9: { discard: 192, tsumoEach: 96, label: '九翻' },
    10: { discard: 256, tsumoEach: 128, label: '十翻・爆棚' },
    11: { discard: 288, tsumoEach: 144, label: '十一翻' },
    12: { discard: 320, tsumoEach: 160, label: '十二翻' },
    13: { discard: 384, tsumoEach: 192, label: '十三翻・例牌滿貫' }
  };

  HKMJ.getFanPayout = function (fan, maxFan = 10) {
    const capped = Math.min(Math.max(0, fan), maxFan);
    return HKMJ.FAN_POINTS[capped] || HKMJ.FAN_POINTS[Math.min(13, maxFan)];
  };

  // ==================== JAPANESE RIICHI PAYMENT TABLE ====================
  HKMJ.getJapanPayout = function (han, isDealer, isYakuman = false) {
    const h = isYakuman ? Math.max(han, 13) : han;
    let tier = '';
    let base = 0;

    if (h >= 13) {
      tier = '役滿';
      base = 8000;
    } else if (h >= 11) {
      tier = '三倍滿';
      base = 6000;
    } else if (h >= 8) {
      tier = '倍滿';
      base = 4000;
    } else if (h >= 6) {
      tier = '跳滿';
      base = 3000;
    } else if (h >= 5) {
      tier = '滿貫';
      base = 2000;
    } else {
      // Standard 30-fu calculation: base = 30 * 2^(2 + han)
      base = Math.min(2000, 30 * Math.pow(2, 2 + Math.max(1, h)));
      tier = base >= 2000 ? '滿貫' : `${h}飜`;
    }

    const ceil100 = (n) => Math.ceil(n / 100) * 100;
    if (isDealer) {
      return {
        label: `親家・${tier}`,
        ron: ceil100(base * 6),
        tsumoDealerEach: ceil100(base * 2),
        tsumoFromNonDealer: ceil100(base * 2),
        tsumoFromDealer: 0
      };
    }
    return {
      label: `子家・${tier}`,
      ron: ceil100(base * 4),
      tsumoDealerEach: 0,
      tsumoFromNonDealer: ceil100(base),
      tsumoFromDealer: ceil100(base * 2)
    };
  };

  // ==================== 9 FANTASY PROTAGONISTS (PASSIVE & ACTIVE SKILLS) ====================
  HKMJ.CHARACTERS = [
    {
      id: 'jade',
      name: '林清妍',
      title: '翡翠龍姬',
      avatar: 'assets/char_jade.svg',
      accent: '#10b981',
      accentSoft: 'rgba(16, 185, 129, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・起手技',
      skillId: 'six_same_suit',
      skillName: '一色天成',
      skillTag: '起手六同花',
      skillDesc: '【被動】起手手牌必定擁有最少 6 隻同花色牌（萬／筒／索），港式或日式均能極速砌出混一色／清一色！',
      quote: '「翠龍護體，一色天成，這局牌運已歸我所有。」'
    },
    {
      id: 'pairs',
      name: '陳對王',
      title: '赤焰雙龍',
      avatar: 'assets/char_pairs.svg',
      accent: '#ef4444',
      accentSoft: 'rgba(239, 68, 68, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・起手技',
      skillId: 'three_pairs',
      skillName: '成雙成對',
      skillTag: '起手三對子',
      skillDesc: '【被動】起手手牌必定擁有最少 3 組對子，輕鬆直衝對對糊、七對子或四暗刻高番牌型！',
      quote: '「赤焰雙龍齊飛，起手三對，今舖贏定！」'
    },
    {
      id: 'honor',
      name: '周字豪',
      title: '玄天星君',
      avatar: 'assets/char_honor.svg',
      accent: '#8b5cf6',
      accentSoft: 'rgba(139, 92, 246, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・起手技',
      skillId: 'honor_triplet',
      skillName: '番子降臨',
      skillTag: '字牌刻子',
      skillDesc: '【被動】起手手牌必定擁有最少 1 組字牌刻子（三元牌或風牌三張相同），開局即握役牌高番底氣！',
      quote: '「星象已定，字牌刻子在握，誰能與我爭鋒？」'
    },
    {
      id: 'sense',
      name: '蘇靈兒',
      title: '蒼瞳預言家',
      avatar: 'assets/char_sense.svg',
      accent: '#06b6d4',
      accentSoft: 'rgba(6, 182, 212, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・透視技',
      skillId: 'riichi_sense',
      skillName: '第六感・聽牌透視',
      skillTag: '立直預警',
      skillDesc: '【被動】對手宣告「立直」後的一圈內，若你手牌持有對方的食糊牌（銃牌），會即時亮起紅光並發出預警！',
      quote: '「你一立直，蒼瞳便能看穿你命定的那張糊牌。」'
    },
    {
      id: 'aura_plus1',
      name: '星璃',
      title: '蒼穹祝禱者',
      avatar: 'assets/char_aura.svg',
      accent: '#facc15',
      accentSoft: 'rgba(250, 204, 21, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・全場光環',
      skillId: 'global_win_plus1',
      skillName: '聖詠加冕',
      skillTag: '全場食糊+1翻',
      skillDesc: '【被動光環】只要星璃在場，全場所有人（包括自己與對手）食糊時額外＋1 翻／飜！港式可助 2 翻直達 3 翻起糊，日式讓滿貫輕鬆躍升跳滿！',
      quote: '「願星辰祝禱降臨牌桌，讓每一次和牌都綻放奇蹟！」'
    },
    {
      id: 'seer',
      name: '月詠玲',
      title: '星界占卜師',
      avatar: 'assets/char_seer.svg',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.22)',
      skillType: 'active',
      skillTypeLabel: '主動・每局限5次',
      maxCharges: 5,
      skillId: 'draw_pick_two',
      skillName: '雙星預視',
      skillTag: '摸牌二選一×5',
      skillDesc: '【主動・每局限 5 次】輪到自己摸牌時，可發動預視檢視牌池中的 2 張牌並任選 1 張入手（另一張歸還牌山），大幅加速聽牌與自摸！',
      quote: '「命運分岔之時，雙星會為我揭示最完美的牌路。」'
    },
    {
      id: 'alchemist',
      name: '艾莉絲',
      title: '幻鏡鍊金師',
      avatar: 'assets/char_alchemist.svg',
      accent: '#e879f9',
      accentSoft: 'rgba(232, 121, 249, 0.22)',
      skillType: 'active',
      skillTypeLabel: '主動・每局限3次',
      maxCharges: 3,
      skillId: 'swap_random_wall',
      skillName: '虛空置換',
      skillTag: '牌池隨機換牌×3',
      skillDesc: '【主動・每局限 3 次】在自己出牌回合時，可將手牌中任意 1 張牌投入虛空，與牌池中隨機 1 張牌交換（不結束回合），換完更可直接自摸或立直！',
      quote: '「不合心意的牌？放進幻鏡裡重新鍊成一張就好啦！」'
    },
    {
      id: 'flower',
      name: '何彩鳳',
      title: '緋櫻花靈',
      avatar: 'assets/char_flower.svg',
      accent: '#ec4899',
      accentSoft: 'rgba(236, 72, 153, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・幸運技',
      skillId: 'seat_flower',
      skillName: '花開富貴',
      skillTag: '正花／赤寶牌',
      skillDesc: '【被動】香港麻雀起手必得最少 1 張門風正花（+1翻）；日本麻雀起手必含最少 1 張赤寶牌（赤五萬／筒／索，+1飜）！',
      quote: '「緋櫻隨風舞，無論花牌定赤寶都與我最有緣！」'
    },
    {
      id: 'speed',
      name: '雷阿星',
      title: '疾風雷影',
      avatar: 'assets/char_speed.svg',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.22)',
      skillType: 'passive',
      skillTypeLabel: '被動・起手技',
      skillId: 'two_sequences',
      skillName: '快刀順手',
      skillTag: '起手兩順子',
      skillDesc: '【被動】起手手牌必定擁有最少 2 組完整順子，極速成形平和／平糊＋立直搶先和牌！',
      quote: '「疾風如電，快人兩步聽牌立直！」'
    }
  ];

  HKMJ.getCharacter = function (id) {
    return HKMJ.CHARACTERS.find((c) => c.id === id) || HKMJ.CHARACTERS[0];
  };

  HKMJ.DEFAULT_SETTINGS = {
    ruleset: 'hk',      // 'hk' (香港麻雀) | 'jp' (日本麻雀)
    mode: 'skill',      // 'skill' | 'classic'
    minFan: 3,          // HK: 3翻起糊 default; JP: always 1-yaku minimum
    maxFan: 10,         // HK: 8 / 10 / 13
    flowers: true,      // HK: 144 tiles with flowers; JP: always false (136 tiles)
    redFives: true,     // JP: 3 Red Fives (赤寶牌 5m/5p/5s)
    startingScore: 1000 // HK: 1000; JP: auto 25000
  };

  // ==================== FAN & YAKU GUIDE DATA ====================
  HKMJ.FAN_GUIDE = [
    { name: '天糊 / 地糊', fan: '13翻 (例牌)', desc: '莊家起手即糊，或閒家於第一巡無吃碰槓即糊。' },
    { name: '十三么', fan: '13翻 (例牌)', desc: '一萬、九萬、一筒、九筒、一索、九索及七種字牌各一張，加其中任意一張成對。' },
    { name: '大四喜 / 十八羅漢', fan: '13翻 (例牌)', desc: '東南西北四組刻子／槓子，或集齊四組槓子加將眼。' },
    { name: '字一色 / 清么九 / 九蓮寶燈', fan: '10翻 (滿糊)', desc: '全字牌、全一九老頭牌，或門前清同花色 1112345678999 加任一張。' },
    { name: '大三元 / 坎坎糊 / 八仙過海', fan: '8翻', desc: '中發白三刻、門清四暗刻自摸，或摸齊全部八張花牌即時食糊。' },
    { name: '清一色', fan: '7翻', desc: '整副牌全屬單一花色（全萬、全筒或全索），不含字牌。' },
    { name: '小四喜 / 小三元', fan: '6翻 / 5翻', desc: '三風刻＋風將眼（6翻）；兩三元刻＋三元將眼（5翻）。' },
    { name: '混么九 / 七對子', fan: '4翻', desc: '全為一、九及字牌（4翻）；門前清七組對子（4翻）。' },
    { name: '混一色 / 對對糊', fan: '3翻', desc: '單一花色配搭字牌（3翻）；四組刻子／槓子加將眼（3翻）。' },
    { name: '一台花 / 全求人', fan: '2翻', desc: '摸齊四季或四君子（2翻）；四副全落地單吊出銃（2翻）。' },
    { name: '平糊 / 門前清 / 自摸', fan: '各 1翻', desc: '四組順子（1翻）、無副露（1翻）、自己摸牌食糊（1翻）。' },
    { name: '立直 / 一發', fan: '各 1翻', desc: '門前清聽牌宣告立直（+1翻），一圈內無人吃碰槓食糊（+1翻）。' },
    { name: '三元牌 / 圈風 / 門風', fan: '各 1翻', desc: '中發白、圈風或自己門風的刻子／槓子。' },
    { name: '正花 / 無花 / 特殊食糊', fan: '各 1翻', desc: '門風正花、零花牌、槓上開花／花上食糊、搶槓、海底撈月。' }
  ];

  HKMJ.JP_YAKU_GUIDE = [
    { name: '國士無雙 / 四暗刻 / 大三元 / 大四喜', fan: '役滿 (32000/48000)', desc: '頂級役滿牌型，另含小四喜、字一色、清老頭、九蓮寶燈、四槓子、天和、地和。' },
    { name: '清一色', fan: '6飜 (副露5飜)', desc: '整副手牌全屬單一數牌花色，不含字牌。' },
    { name: '二盃口', fan: '3飜 (門清)', desc: '門前清包含兩組相同的順子對（例如 223344萬 + 556677索）。' },
    { name: '混一色 / 純全帶么九', fan: '3飜 (副露2飜)', desc: '單一花色＋字牌；或所有面子與雀頭皆含 1 或 9 數牌。' },
    { name: '對對和 / 七對子 / 三暗刻', fan: '2飜', desc: '四組刻子、門清七對子、或三組暗刻（含暗槓）。' },
    { name: '一氣通貫 / 三色同順', fan: '2飜 (副露1飜)', desc: '同花色 123+456+789；或萬筒索三花色相同數字順子。' },
    { name: '混全帶么九 / 混老頭 / 小三元', fan: '2飜 (混全副露1)', desc: '全組含么九字牌；全由么九字牌構成；兩三元刻＋三元雀頭（再加兩役牌共4飜）。' },
    { name: '雙立直 (Double Riichi)', fan: '2飜 (門清)', desc: '第一巡無人吃碰槓時直接宣告立直。' },
    { name: '立直 / 一發 / 門前清自摸和', fan: '各 1飜 (門清)', desc: '立直需支付 1000 點供託棒，和牌者可收走桌上全部供託棒並翻開裡寶牌！' },
    { name: '斷么九 (Tanyao)', fan: '1飜', desc: '整副手牌全由 2～8 數牌組成，不含 1、9 及任何字牌（支援食斷）。' },
    { name: '平和 (Pinfu)', fan: '1飜 (門清)', desc: '門清四順子＋非役牌雀頭＋兩面聽牌。' },
    { name: '一盃口 (Iipeikou)', fan: '1飜 (門清)', desc: '門前清擁有兩組完全相同的順子。' },
    { name: '役牌（白／發／中／場風／自風）', fan: '各 1飜', desc: '擁有中、發、白、場風或自風的刻子／槓子（連風牌計 2 飜）。' },
    { name: '寶牌 / 赤寶牌 / 裡寶牌', fan: '每張 +1飜', desc: '需先滿足至少 1 飜正式役種方可計入！赤五萬／赤五筒／赤五索各 +1 飜。' }
  ];

  HKMJ.AI_NAMES = ['肥佬強', '珍姐', '阿明', '十三姨', '陳生', '阿英', '發哥', '雀后玲'];
})(typeof window !== 'undefined' ? window : globalThis);
