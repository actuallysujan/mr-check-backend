const QRCode = require("qrcode");
const { PNG } = require("pngjs");

const EVENT_BRAND_NAME = "WYSHNAVI EVENTS";

// Crisp 5x7 uppercase bitmap glyphs for zero-dependency cross-platform text rendering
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

const CATEGORY_THEMES = {
    VIP: {
        label: "VIP",
        footerText: "VIP ENTRY PASS",
        badgeBg: [180, 125, 18],      // Rich Gold
        badgeBorder: [24, 24, 27],    // Royal Black border
        badgeText: [255, 255, 255],
        headerBg: [20, 20, 24],
        accentLine: [217, 164, 32],
        footerBg: [180, 125, 18]
    },
    Couple: {
        label: "COUPLE",
        footerText: "COUPLE ENTRY PASS",
        badgeBg: [190, 24, 93],       // Deep Rose / Crimson
        badgeBorder: [131, 24, 67],
        badgeText: [255, 255, 255],
        headerBg: [24, 24, 35],
        accentLine: [225, 29, 116],
        footerBg: [190, 24, 93]
    },
    Stag: {
        label: "STAG",
        footerText: "STAG ENTRY PASS",
        badgeBg: [30, 64, 175],       // Deep Royal Blue / Indigo
        badgeBorder: [23, 37, 84],
        badgeText: [255, 255, 255],
        headerBg: [15, 23, 42],
        accentLine: [59, 130, 246],
        footerBg: [30, 64, 175]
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
 * - High-EC (Level H = 30%) Version-5 QR code with wide quiet zone
 * - Center category badge on the QR (VIP / COUPLE / STAG) sized safely (<8% of modules) so 100% of scanners read it immediately
 * - Bottom category pass banner
 */
const renderBrandedQrPngBuffer = (qrToken, category = "Stag") => {
    const theme = CATEGORY_THEMES[category] || CATEGORY_THEMES.Stag;

    // Version 5 (37x37 modules) + Level H (30% error recovery) guarantees large margin for center badge
    const qr = QRCode.create(qrToken, {
        errorCorrectionLevel: "H",
        version: 5
    });

    const moduleCount = qr.modules.size; // 37
    const moduleScale = 9;               // 37 * 9 = 333px
    const quietModules = 4;              // 36px quiet zone on every side
    const qrAreaWidth = (moduleCount + quietModules * 2) * moduleScale; // 405px

    const headerHeight = 52;
    const accentHeight = 4;
    const footerHeight = 40;
    const totalWidth = qrAreaWidth;
    const totalHeight = headerHeight + accentHeight + qrAreaWidth + footerHeight;

    const png = new PNG({ width: totalWidth, height: totalHeight });

    // 1. White background (including full QR quiet zone)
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
                    [15, 23, 42]
                );
            }
        }
    }

    // 4. Center Category Badge on QR (VIP / COUPLE / STAG)
    // Kept compact (~98px x 36px max on a 333pxx333px Level-H QR = ~3.2% area, well within 30% EC!)
    const badgeTextScale = theme.label.length <= 4 ? 3 : 2;
    const badgeLetterSpacing = theme.label.length <= 4 ? 3 : 2;
    const textW = measureTextWidth(theme.label, badgeTextScale, badgeLetterSpacing);
    const textH = 7 * badgeTextScale;

    const innerPadX = theme.label.length <= 4 ? 14 : 11;
    const innerPadY = theme.label.length <= 4 ? 8 : 8;
    const badgeW = textW + innerPadX * 2;
    const badgeH = textH + innerPadY * 2;
    const whiteHalo = 4;
    const borderThickness = 2;

    const qrCenterX = qrOriginX + (moduleCount * moduleScale) / 2;
    const qrCenterY = qrOriginY + (moduleCount * moduleScale) / 2;

    // White halo ring separating QR modules from badge
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2 - borderThickness - whiteHalo,
        qrCenterY - badgeH / 2 - borderThickness - whiteHalo,
        badgeW + (borderThickness + whiteHalo) * 2,
        badgeH + (borderThickness + whiteHalo) * 2,
        10,
        [255, 255, 255]
    );

    // Outer badge border
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2 - borderThickness,
        qrCenterY - badgeH / 2 - borderThickness,
        badgeW + borderThickness * 2,
        badgeH + borderThickness * 2,
        8,
        theme.badgeBorder
    );

    // Inner colored badge fill
    fillRoundedRect(
        png,
        qrCenterX - badgeW / 2,
        qrCenterY - badgeH / 2,
        badgeW,
        badgeH,
        6,
        theme.badgeBg
    );

    // Crisp category label centered inside badge
    drawCenteredText(
        png,
        theme.label,
        qrCenterX,
        Math.round(qrCenterY - textH / 2),
        badgeTextScale,
        theme.badgeText,
        badgeLetterSpacing
    );

    // 5. Bottom Footer Banner: VIP / COUPLE / STAG ENTRY PASS
    const footerTopY = headerHeight + accentHeight + qrAreaWidth;
    fillRect(png, 0, footerTopY, totalWidth, footerHeight, theme.footerBg);
    drawCenteredText(
        png,
        theme.footerText,
        totalWidth / 2,
        footerTopY + Math.round((footerHeight - 7 * 2) / 2),
        2,
        [255, 255, 255],
        3
    );

    return PNG.sync.write(png);
};

const renderBrandedQrDataUrl = (qrToken, category = "Stag") => {
    const buffer = renderBrandedQrPngBuffer(qrToken, category);
    return `data:image/png;base64,${buffer.toString("base64")}`;
};

module.exports = {
    EVENT_BRAND_NAME,
    renderBrandedQrPngBuffer,
    renderBrandedQrDataUrl
};
