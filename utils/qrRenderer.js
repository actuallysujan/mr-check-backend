const QRCode = require("qrcode");
const { PNG } = require("pngjs");

const EVENT_BRAND_NAME = "WYSHNAVI EVENTS";

// Crisp 5x7 uppercase bitmap glyphs for zero-dependency cross-platform rendering
const GLYPHS_5X7 = {
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
    H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    5: ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
    6: ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
    7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"]
};

// 6 Distinct Color Themes for Silver (Stag, Couple, N Entries) & VIP (Stag, Couple, N Entries)
const VARIANT_THEMES = {
    "Silver Stag": {
        badgeBg: [71, 85, 105],       // Metallic Cool Silver-Slate
        badgeBorder: [30, 41, 59],
        badgeText: [255, 255, 255],
        headerBg: [30, 41, 59],
        accentLine: [148, 163, 184],  // Bright Silver Accent
        footerBg: [71, 85, 105],
        qrColor: [15, 23, 42]
    },
    "Silver Couple": {
        badgeBg: [13, 148, 136],      // Rich Teal / Aqua-Silver
        badgeBorder: [17, 94, 89],
        badgeText: [255, 255, 255],
        headerBg: [19, 46, 53],
        accentLine: [45, 212, 191],
        footerBg: [13, 148, 136],
        qrColor: [15, 23, 42]
    },
    "Silver Bulk": {
        badgeBg: [109, 40, 217],      // Royal Violet-Silver
        badgeBorder: [76, 29, 149],
        badgeText: [255, 255, 255],
        headerBg: [36, 20, 68],
        accentLine: [167, 139, 250],
        footerBg: [109, 40, 217],
        qrColor: [24, 16, 48]
    },
    "VIP Stag": {
        badgeBg: [180, 120, 12],      // Luxury Royal Gold
        badgeBorder: [20, 20, 24],
        badgeText: [255, 255, 255],
        headerBg: [18, 18, 22],
        accentLine: [245, 158, 11],   // Bright Gold Accent
        footerBg: [180, 120, 12],
        qrColor: [18, 18, 22]
    },
    "VIP Couple": {
        badgeBg: [190, 18, 60],       // Luxe Ruby Crimson & Gold
        badgeBorder: [136, 19, 55],
        badgeText: [255, 255, 255],
        headerBg: [28, 16, 24],
        accentLine: [251, 191, 36],   // Gold Accent Trim
        footerBg: [190, 18, 60],
        qrColor: [28, 16, 24]
    },
    "VIP Bulk": {
        badgeBg: [21, 128, 61],       // Prestige Emerald & Gold
        badgeBorder: [20, 83, 45],
        badgeText: [255, 255, 255],
        headerBg: [16, 32, 24],
        accentLine: [250, 204, 21],   // Bright Gold Accent Trim
        footerBg: [21, 128, 61],
        qrColor: [16, 32, 24]
    }
};

/**
 * Resolves theme, 2-line QR center badge text, and bottom banner text.
 * Never writes "BULK" — instead shows "SILVER - 3 ENTRIES", "VIP - 5 ENTRIES", etc.
 */
const resolveQrVisualSpec = (category = "Silver Stag", totalEntries = 1) => {
    const entriesNum = Math.max(1, Number(totalEntries) || 1);
    const entryWord = entriesNum === 1 ? "1 ENTRY" : `${entriesNum} ENTRIES`;

    let canonical = category;
    // Backwards-compatible mapping for any legacy 3-category records
    if (category === "VIP") canonical = entriesNum > 1 ? "VIP Bulk" : "VIP Stag";
    if (category === "Couple") canonical = "Silver Couple";
    if (category === "Stag") canonical = entriesNum > 1 ? "Silver Bulk" : "Silver Stag";

    const theme = VARIANT_THEMES[canonical] || VARIANT_THEMES["Silver Stag"];

    switch (canonical) {
        case "Silver Stag":
            return {
                theme,
                line1: "SILVER",
                line2: "STAG",
                footerText: "SILVER STAG"
            };
        case "Silver Couple":
            return {
                theme,
                line1: "SILVER",
                line2: "COUPLE",
                footerText: "SILVER COUPLE"
            };
        case "Silver Bulk":
            return {
                theme,
                line1: "SILVER",
                line2: entryWord,
                footerText: `SILVER - ${entryWord}`
            };
        case "VIP Stag":
            return {
                theme,
                line1: "VIP",
                line2: "STAG",
                footerText: "VIP STAG"
            };
        case "VIP Couple":
            return {
                theme,
                line1: "VIP",
                line2: "COUPLE",
                footerText: "VIP COUPLE"
            };
        case "VIP Bulk":
            return {
                theme,
                line1: "VIP",
                line2: entryWord,
                footerText: `VIP - ${entryWord}`
            };
        default:
            return {
                theme,
                line1: "SILVER",
                line2: "STAG",
                footerText: "SILVER STAG"
            };
    }
};

const setPixel = (png, x, y, rgb) => {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
    const idx = (png.width * y + x) << 2;
    png.data[idx] = rgb[0];
    png.data[idx + 1] = rgb[1];
    png.data[idx + 2] = rgb[2];
    png.data[idx + 3] = 255;
};

const fillRect = (png, x0, y0, w, h, rgb) => {
    const xEnd = Math.min(png.width, Math.round(x0 + w));
    const yEnd = Math.min(png.height, Math.round(y0 + h));
    for (let y = Math.max(0, Math.round(y0)); y < yEnd; y++) {
        for (let x = Math.max(0, Math.round(x0)); x < xEnd; x++) {
            setPixel(png, x, y, rgb);
        }
    }
};

const fillRoundedRect = (png, x0, y0, w, h, radius, rgb) => {
    const r = Math.max(0, Math.min(radius, Math.floor(Math.min(w, h) / 2)));
    for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
            let inside = true;
            if (dx < r && dy < r) {
                inside = (dx - r) ** 2 + (dy - r) ** 2 <= r * r;
            } else if (dx >= w - r && dy < r) {
                inside = (dx - (w - 1 - r)) ** 2 + (dy - r) ** 2 <= r * r;
            } else if (dx < r && dy >= h - r) {
                inside = (dx - r) ** 2 + (dy - (h - 1 - r)) ** 2 <= r * r;
            } else if (dx >= w - r && dy >= h - r) {
                inside = (dx - (w - 1 - r)) ** 2 + (dy - (h - 1 - r)) ** 2 <= r * r;
            }
            if (inside) {
                setPixel(png, Math.round(x0 + dx), Math.round(y0 + dy), rgb);
            }
        }
    }
};

const measureTextWidth = (text, scale, letterSpacing = scale) => {
    const upper = String(text).toUpperCase();
    if (!upper.length) return 0;
    return upper.length * 5 * scale + (upper.length - 1) * letterSpacing;
};

const drawCenteredText = (png, text, centerX, topY, scale, rgb, letterSpacing = scale) => {
    const upper = String(text).toUpperCase();
    const totalW = measureTextWidth(upper, scale, letterSpacing);
    let cursorX = Math.round(centerX - totalW / 2);

    for (let i = 0; i < upper.length; i++) {
        const ch = upper[i];
        const glyph = GLYPHS_5X7[ch] || GLYPHS_5X7[" "];
        for (let row = 0; row < 7; row++) {
            for (let col = 0; col < 5; col++) {
                if (glyph[row][col] === "1") {
                    fillRect(
                        png,
                        cursorX + col * scale,
                        topY + row * scale,
                        scale,
                        scale,
                        rgb
                    );
                }
            }
        }
        cursorX += 5 * scale + letterSpacing;
    }
};

/**
 * Generates a branded PNG buffer with:
 * - Top header: WYSHNAVI EVENTS
 * - High-EC (Level H = 30% recovery) Version-6 QR code (41x41 modules) for generous center badge headroom
 * - Compact 2-line center badge (e.g. SILVER / STAG, VIP / COUPLE, SILVER / 5 ENTRIES, VIP / 3 ENTRIES)
 * - Bottom footer banner with matching distinct color
 */
const renderBrandedQrPngBuffer = (
    qrToken,
    category = "Silver Stag",
    totalEntries = 1
) => {
    const { theme, line1, line2, footerText } = resolveQrVisualSpec(
        category,
        totalEntries
    );

    // Version 6 (41x41 = 1,681 modules) + Level H (30% error recovery) gives huge safety margin
    const qr = QRCode.create(qrToken, {
        errorCorrectionLevel: "H",
        version: 6
    });

    const moduleCount = qr.modules.size; // 41
    const moduleScale = 9;               // 41 * 9 = 369px
    const quietModules = 4;              // 36px quiet zone on every side
    const qrAreaWidth = (moduleCount + quietModules * 2) * moduleScale; // 441px

    const headerHeight = 54;
    const accentHeight = 4;
    const footerHeight = 44;
    const totalWidth = qrAreaWidth;
    const totalHeight = headerHeight + accentHeight + qrAreaWidth + footerHeight;

    const png = new PNG({ width: totalWidth, height: totalHeight });

    // 1. Pure white background + quiet zone
    fillRect(png, 0, 0, totalWidth, totalHeight, [255, 255, 255]);

    // 2. Top Header: WYSHNAVI EVENTS
    fillRect(png, 0, 0, totalWidth, headerHeight, theme.headerBg);
    fillRect(png, 0, headerHeight, totalWidth, accentHeight, theme.accentLine);
    drawCenteredText(
        png,
        EVENT_BRAND_NAME,
        totalWidth / 2,
        Math.round((headerHeight - 7 * 3) / 2),
        3,
        [255, 255, 255],
        4
    );

    // 3. Draw QR Modules
    const qrOriginX = quietModules * moduleScale;
    const qrOriginY = headerHeight + accentHeight + quietModules * moduleScale;

    for (let r = 0; r < moduleCount; r++) {
        for (let c = 0; c < moduleCount; c++) {
            if (qr.modules.get(r, c)) {
                fillRect(
                    png,
                    qrOriginX + c * moduleScale,
                    qrOriginY + r * moduleScale,
                    moduleScale,
                    moduleScale,
                    theme.qrColor
                );
            }
        }
    }

    // 4. Compact 2-Line Center Badge on QR (covers <6% of QR modules vs 30% Level-H capacity)
    const textScale = 2;
    const letterSpacing = 2;
    const lineH = 7 * textScale; // 14px
    const lineGap = 5;
    const w1 = measureTextWidth(line1, textScale, letterSpacing);
    const w2 = measureTextWidth(line2, textScale, letterSpacing);
    const maxTextW = Math.max(w1, w2);

    const innerPadX = 11;
    const innerPadY = 7;
    const badgeW = maxTextW + innerPadX * 2;
    const badgeH = lineH * 2 + lineGap + innerPadY * 2; // 47px
    const whiteHalo = 4;
    const borderThickness = 2;

    const qrCenterX = qrOriginX + (moduleCount * moduleScale) / 2;
    const qrCenterY = qrOriginY + (moduleCount * moduleScale) / 2;

    // White halo ring around badge
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2 - borderThickness - whiteHalo,
        qrCenterY - badgeH / 2 - borderThickness - whiteHalo,
        badgeW + (borderThickness + whiteHalo) * 2,
        badgeH + (borderThickness + whiteHalo) * 2,
        10,
        [255, 255, 255]
    );

    // Badge border
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2 - borderThickness,
        qrCenterY - badgeH / 2 - borderThickness,
        badgeW + borderThickness * 2,
        badgeH + borderThickness * 2,
        8,
        theme.badgeBorder
    );

    // Badge colored background
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2,
        qrCenterY - badgeH / 2,
        badgeW,
        badgeH,
        6,
        theme.badgeBg
    );

    // Line 1 (SILVER / VIP) & Line 2 (STAG / COUPLE / 5 ENTRIES)
    const blockTopY = Math.round(qrCenterY - (lineH * 2 + lineGap) / 2);
    drawCenteredText(
        png,
        line1,
        qrCenterX,
        blockTopY,
        textScale,
        theme.badgeText,
        letterSpacing
    );
    drawCenteredText(
        png,
        line2,
        qrCenterX,
        blockTopY + lineH + lineGap,
        textScale,
        theme.badgeText,
        letterSpacing
    );

    // 5. Bottom Footer Banner (e.g. SILVER STAG / VIP COUPLE / SILVER - 5 ENTRIES / VIP - 3 ENTRIES)
    const footerTopY = headerHeight + accentHeight + qrAreaWidth;
    fillRect(png, 0, footerTopY, totalWidth, footerHeight, theme.footerBg);
    drawCenteredText(
        png,
        footerText,
        totalWidth / 2,
        footerTopY + Math.round((footerHeight - 7 * 2) / 2),
        2,
        [255, 255, 255],
        3
    );

    return PNG.sync.write(png);
};

const renderBrandedQrDataUrl = (
    qrToken,
    category = "Silver Stag",
    totalEntries = 1
) => {
    const buffer = renderBrandedQrPngBuffer(qrToken, category, totalEntries);
    return `data:image/png;base64,${buffer.toString("base64")}`;
};

module.exports = {
    EVENT_BRAND_NAME,
    resolveQrVisualSpec,
    renderBrandedQrPngBuffer,
    renderBrandedQrDataUrl
};
