(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  const SVG_CACHE = {};

  const INK = '#162133';
  const RED = '#c81e2c';
  const GREEN = '#0b7a48';
  const BLUE = '#1a4f9c';
  const GOLD = '#c98a1c';

  const CN_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function wrapSvg(inner) {
    return `<svg viewBox="0 0 60 84" class="tile-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
  }

  // ==================== CHARACTERS (萬子 1m-9m) ====================
  function renderWan(num, isRedFive = false) {
    const topColor = isRedFive ? RED : INK;
    const redGem = isRedFive ? `<circle cx="49" cy="14" r="3.8" fill="${GOLD}" stroke="${RED}" stroke-width="1.2"/>` : '';
    return wrapSvg(`
      ${redGem}
      <text x="30" y="34" text-anchor="middle" font-family="'Noto Serif TC','Songti TC','PMingLiU',serif" font-weight="900" font-size="27" fill="${topColor}">${CN_NUM[num]}</text>
      <text x="30" y="69" text-anchor="middle" font-family="'Noto Serif TC','Songti TC','PMingLiU',serif" font-weight="900" font-size="29" fill="${RED}">萬</text>
    `);
  }

  // ==================== DOTS (筒子 1p-9p) ====================
  function dotCircle(cx, cy, r, color) {
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.68).toFixed(2)}" fill="none" stroke="#fffdf7" stroke-width="${(r * 0.17).toFixed(2)}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.32).toFixed(2)}" fill="#fffdf7"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.16).toFixed(2)}" fill="${color}"/>
    `;
  }

  function renderPin(num, isRedFive = false) {
    if (num === 1) {
      // Ornate Hong Kong 1-pin floral rosette!
      let petals = '';
      for (let i = 0; i < 8; i++) {
        const ang = (i * 45 * Math.PI) / 180;
        const px = 30 + Math.cos(ang) * 14.2;
        const py = 42 + Math.sin(ang) * 14.2;
        petals += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="${i % 2 === 0 ? GREEN : BLUE}"/>`;
      }
      return wrapSvg(`
        <circle cx="30" cy="42" r="21" fill="none" stroke="${GREEN}" stroke-width="2.5"/>
        <circle cx="30" cy="42" r="18" fill="#eaf7f0" stroke="${BLUE}" stroke-width="1.2" stroke-dasharray="3 2"/>
        ${petals}
        <circle cx="30" cy="42" r="9.5" fill="${RED}"/>
        <circle cx="30" cy="42" r="6.2" fill="none" stroke="#fffdf7" stroke-width="1.5"/>
        <circle cx="30" cy="42" r="2.6" fill="#fffdf7"/>
      `);
    }

    const layouts = {
      2: [
        [30, 24, GREEN, 10],
        [30, 60, BLUE, 10]
      ],
      3: [
        [18, 19, BLUE, 8.2],
        [30, 42, RED, 8.2],
        [42, 65, GREEN, 8.2]
      ],
      4: [
        [19, 24, BLUE, 9],
        [41, 24, GREEN, 9],
        [19, 60, GREEN, 9],
        [41, 60, BLUE, 9]
      ],
      5: [
        [17, 20, BLUE, 7.8],
        [43, 20, GREEN, 7.8],
        [30, 42, RED, 8.2],
        [17, 64, GREEN, 7.8],
        [43, 64, BLUE, 7.8]
      ],
      6: [
        [19, 17, GREEN, 7.6],
        [41, 17, GREEN, 7.6],
        [19, 46, RED, 7.6],
        [41, 46, RED, 7.6],
        [19, 67, RED, 7.6],
        [41, 67, RED, 7.6]
      ],
      7: [
        [16, 15, GREEN, 6.8],
        [30, 22, GREEN, 6.8],
        [44, 29, GREEN, 6.8],
        [19, 49, RED, 7.3],
        [41, 49, RED, 7.3],
        [19, 68, RED, 7.3],
        [41, 68, RED, 7.3]
      ],
      8: [
        [19, 15, BLUE, 6.8],
        [41, 15, BLUE, 6.8],
        [19, 33, BLUE, 6.8],
        [41, 33, BLUE, 6.8],
        [19, 51, BLUE, 6.8],
        [41, 51, BLUE, 6.8],
        [19, 69, BLUE, 6.8],
        [41, 69, BLUE, 6.8]
      ],
      9: [
        [14, 17, BLUE, 6.6], [30, 17, BLUE, 6.6], [46, 17, BLUE, 6.6],
        [14, 42, RED, 6.6], [30, 42, RED, 6.6], [46, 42, RED, 6.6],
        [14, 67, GREEN, 6.6], [30, 67, GREEN, 6.6], [46, 67, GREEN, 6.6]
      ]
    };

    const items = layouts[num] || [];
    const redGem = isRedFive ? `<circle cx="49" cy="11" r="3.4" fill="${GOLD}" stroke="${RED}" stroke-width="1"/>` : '';
    return wrapSvg(
      redGem + items.map(([x, y, c, r]) => dotCircle(x, y, r, isRedFive ? RED : c)).join('')
    );
  }

  // ==================== BAMBOOS (索子 1s-9s) ====================
  function bambooStick(x, y, w, h, color, rotate = 0) {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const tf = rotate ? ` transform="rotate(${rotate} ${cx} ${cy})"` : '';
    return `
      <g${tf}>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${(w * 0.48).toFixed(1)}" fill="${color}"/>
        <line x1="${x + 1}" y1="${cy}" x2="${x + w - 1}" y2="${cy}" stroke="#fffdf7" stroke-width="1.6"/>
        <line x1="${cx}" y1="${y + 2.5}" x2="${cx}" y2="${cy - 2}" stroke="#fffdf7" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
        <line x1="${cx}" y1="${cy + 2}" x2="${cx}" y2="${y + h - 2.5}" stroke="#fffdf7" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
      </g>
    `;
  }

  function renderSou(num, isRedFive = false) {
    if (num === 1) {
      // Iconic Hong Kong 1-Sou Sparrow/Peacock (一索雀仔)
      return wrapSvg(`
        <g transform="translate(0, 1)">
          <!-- Decorative tail feathers -->
          <path d="M29 52 C17 62 12 72 18 75 C24 72 28 63 30 57 Z" fill="${GREEN}"/>
          <path d="M31 52 C43 62 48 72 42 75 C36 72 32 63 30 57 Z" fill="${GREEN}"/>
          <path d="M30 53 L26 76 L34 76 Z" fill="${RED}"/>
          <!-- Body -->
          <ellipse cx="30" cy="44" rx="11" ry="15" fill="${GREEN}"/>
          <ellipse cx="30" cy="47" rx="6.5" ry="9" fill="#d1fae5"/>
          <!-- Wings -->
          <path d="M19 36 C11 40 11 52 20 53 C21 47 21 41 19 36 Z" fill="${BLUE}"/>
          <path d="M41 36 C49 40 49 52 40 53 C39 47 39 41 41 36 Z" fill="${BLUE}"/>
          <!-- Head & Crest -->
          <circle cx="30" cy="24" r="8.5" fill="${GREEN}"/>
          <path d="M26 16 Q30 8 34 16" fill="${RED}"/>
          <circle cx="30" cy="12" r="2.2" fill="${GOLD}"/>
          <!-- Eye & Beak -->
          <circle cx="27.2" cy="23.2" r="2" fill="#fffdf7"/>
          <circle cx="27.2" cy="23.2" r="1.1" fill="${INK}"/>
          <polygon points="36,22 44,25 36,27.5" fill="${RED}"/>
          <!-- Collar ring -->
          <path d="M23 31 Q30 35 37 31" fill="none" stroke="${RED}" stroke-width="2.4" stroke-linecap="round"/>
        </g>
      `);
    }

    const s = [];
    const add = (x, y, w, h, c, r = 0) => s.push(bambooStick(x, y, w, h, isRedFive ? RED : c, r));
    if (isRedFive) s.push(`<circle cx="49" cy="10" r="3.4" fill="${GOLD}" stroke="${RED}" stroke-width="1"/>`);

    if (num === 2) {
      add(26.5, 13, 7, 25, BLUE);
      add(26.5, 46, 7, 25, GREEN);
    } else if (num === 3) {
      add(26.5, 12, 7, 24, BLUE);
      add(15.5, 45, 7, 25, GREEN);
      add(37.5, 45, 7, 25, GREEN);
    } else if (num === 4) {
      add(16, 13, 7, 25, BLUE);
      add(37, 13, 7, 25, GREEN);
      add(16, 46, 7, 25, GREEN);
      add(37, 46, 7, 25, BLUE);
    } else if (num === 5) {
      add(12, 13, 6.5, 24, GREEN);
      add(41.5, 13, 6.5, 24, BLUE);
      add(26.75, 29.5, 6.5, 25, RED);
      add(12, 47, 6.5, 24, BLUE);
      add(41.5, 47, 6.5, 24, GREEN);
    } else if (num === 6) {
      for (const x of [13, 26.75, 40.5]) add(x, 13, 6.5, 25, GREEN);
      for (const x of [13, 26.75, 40.5]) add(x, 46, 6.5, 25, BLUE);
    } else if (num === 7) {
      add(26.75, 9, 6.5, 20, RED);
      for (const x of [13, 26.75, 40.5]) add(x, 33, 6.5, 19, GREEN);
      for (const x of [13, 26.75, 40.5]) add(x, 56, 6.5, 19, BLUE);
    } else if (num === 8) {
      // Classic symmetric M / W bamboo pattern
      add(11.5, 11, 6, 26, GREEN);
      add(42.5, 11, 6, 26, GREEN);
      add(21, 14, 5.8, 22, GREEN, 28);
      add(33.2, 14, 5.8, 22, GREEN, -28);
      add(11.5, 47, 6, 26, BLUE);
      add(42.5, 47, 6, 26, BLUE);
      add(21, 48, 5.8, 22, BLUE, -28);
      add(33.2, 48, 5.8, 22, BLUE, 28);
    } else if (num === 9) {
      for (const y of [10, 33, 56]) {
        add(12, y, 6.5, 19, GREEN);
        add(26.75, y, 6.5, 19, RED);
        add(41.5, y, 6.5, 19, BLUE);
      }
    }
    return wrapSvg(s.join(''));
  }

  // ==================== HONORS (字牌: 風牌 + 三元牌) ====================
  function renderHonor(code) {
    if (code === 'B') {
      // Iconic HK Mahjong White Dragon Blue Double Frame (白板藍框)
      return wrapSvg(`
        <rect x="9" y="11" width="42" height="62" rx="4" fill="none" stroke="${BLUE}" stroke-width="3"/>
        <rect x="14" y="16" width="32" height="52" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.3" stroke-dasharray="4 2.5"/>
        <path d="M9 21 L19 11 M41 11 L51 21 M9 63 L19 73 M41 73 L51 63" stroke="${BLUE}" stroke-width="1.8"/>
      `);
    }
    const chars = {
      E: ['東', INK],
      S: ['南', INK],
      W: ['西', INK],
      N: ['北', INK],
      C: ['中', RED],
      F: ['發', GREEN]
    };
    const [ch, color] = chars[code] || [code, INK];
    return wrapSvg(`
      <text x="30" y="57" text-anchor="middle" font-family="'Noto Serif TC','Songti TC','Kaiti TC',serif" font-weight="900" font-size="40" fill="${color}">${ch}</text>
    `);
  }

  // ==================== FLOWERS (花牌: 春夏秋冬 / 梅蘭菊竹) ====================
  function renderFlower(code) {
    const map = {
      f1: ['1', '春', RED, '#f43f5e'],
      f2: ['2', '夏', RED, '#f59e0b'],
      f3: ['3', '秋', RED, '#ea580c'],
      f4: ['4', '冬', RED, '#2563eb'],
      f5: ['1', '梅', BLUE, '#db2777'],
      f6: ['2', '蘭', BLUE, '#7c3aed'],
      f7: ['3', '菊', BLUE, '#d97706'],
      f8: ['4', '竹', BLUE, '#059669']
    };
    const [num, ch, mainColor, petalColor] = map[code] || ['1', '花', RED, GOLD];
    return wrapSvg(`
      <rect x="5" y="6" width="50" height="72" rx="5" fill="none" stroke="${mainColor}" stroke-opacity="0.3" stroke-width="1.2"/>
      <text x="13" y="21" text-anchor="middle" font-family="Georgia,serif" font-weight="800" font-size="14" fill="${mainColor}">${num}</text>
      <!-- Decorative blossom emblem -->
      <g transform="translate(30, 58)">
        <circle cx="0" cy="-7" r="4.5" fill="${petalColor}" opacity="0.85"/>
        <circle cx="6.5" cy="-2" r="4.5" fill="${petalColor}" opacity="0.85"/>
        <circle cx="4" cy="5.5" r="4.5" fill="${petalColor}" opacity="0.85"/>
        <circle cx="-4" cy="5.5" r="4.5" fill="${petalColor}" opacity="0.85"/>
        <circle cx="-6.5" cy="-2" r="4.5" fill="${petalColor}" opacity="0.85"/>
        <circle cx="0" cy="0" r="3" fill="${GOLD}"/>
      </g>
      <text x="34" y="42" text-anchor="middle" font-family="'Noto Serif TC','Songti TC',serif" font-weight="900" font-size="24" fill="${mainColor}">${ch}</text>
    `);
  }

  HKMJ.getTileSvg = function (tileOrCode, isRedFive = false) {
    const code = HKMJ.tileCode(tileOrCode);
    const cacheKey = isRedFive ? `${code}_red` : code;
    if (SVG_CACHE[cacheKey]) return SVG_CACHE[cacheKey];

    let svg = '';
    if (code.length === 2 && code[0] === 'f') {
      svg = renderFlower(code);
    } else if (code.length === 2 && code[1] === 'm') {
      svg = renderWan(Number(code[0]), isRedFive);
    } else if (code.length === 2 && code[1] === 'p') {
      svg = renderPin(Number(code[0]), isRedFive);
    } else if (code.length === 2 && code[1] === 's') {
      svg = renderSou(Number(code[0]), isRedFive);
    } else {
      svg = renderHonor(code);
    }
    SVG_CACHE[cacheKey] = svg;
    return svg;
  };

  /**
   * Build HTML string for a 3D Mahjong tile element.
   */
  HKMJ.renderTileHTML = function (tileOrCode, options = {}) {
    const code = HKMJ.tileCode(tileOrCode);
    const isRed = !!options.showRedFive && HKMJ.isRedFive(tileOrCode);
    const sizeClass = options.size ? `tile-${options.size}` : '';
    const redClass = isRed ? 'tile-red-five' : '';
    const extraClass = options.className || '';
    const title = options.title || (isRed ? `赤${HKMJ.TILE_NAME(code)}` : HKMJ.TILE_NAME(code));
    const dataAttrs = options.tileId ? ` data-tile="${options.tileId}"` : '';
    const codeAttr = ` data-code="${code}"`;
    const badgeHtml = options.badge ? `<span class="tile-badge ${options.badgeClass || ''}">${options.badge}</span>` : '';

    if (options.back) {
      return `<div class="mj-tile tile-back ${sizeClass} ${extraClass}" aria-label="牌背"><div class="tile-back-inner"></div></div>`;
    }

    return `<div class="mj-tile ${sizeClass} ${redClass} ${extraClass}"${dataAttrs}${codeAttr} title="${title}">
      <div class="tile-face">${HKMJ.getTileSvg(code, isRed)}</div>
      ${badgeHtml}
    </div>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
