import { PALETTE as P } from '../art/palette';

/**
 * Gemeinsames Aussehen aller HTML-Oberflächen: Schriften und Knöpfe. Keine Schriftdateien:
 * Die Schriften sind auf den Rechnern schon vorhanden, mit passenden Ersatzschriften.
 */

/** Beschriftung: technische Normschrift (DIN 1451), wie auf Maschinen und Zeichnungen */
export const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Segoe UI', 'Arial Narrow', sans-serif";
/** Zahlenkolonnen und Positionsanzeige */
export const MONO = "'Cascadia Mono', Consolas, 'SF Mono', Menlo, monospace";
/** Überschriften in der Werkstatt */
export const DISPLAY = "Bahnschrift, 'DIN Condensed', 'Roboto Condensed', 'Segoe UI Semibold', sans-serif";

/** Tastenkappe: leicht gewölbt, mit dunkler Fassung und Druckpunkt */
export const keycap = (top: string, bottom: string, text: string) => `
  color:${text}; background:linear-gradient(180deg, ${top} 0%, ${bottom} 100%);
  border:1px solid ${P.night}; border-radius:3px;
  box-shadow:inset 0 1px 0 #ffffff66, inset 0 -2px 0 #00000026, 0 1px 0 ${P.night}, 0 2px 2px #00000059;`;

export const keycapPressed = `transform:translateY(1px); box-shadow:inset 0 2px 3px #00000059, 0 0 0 ${P.night};`;

const led = (color: string) => `linear-gradient(180deg, #ffffffcc, ${color})`;

/** Wird hinter den einzelnen Stilen eingefügt und vereinheitlicht Schrift, Tasten und Fenster. */
export const THEME_CSS = `
.dt-root, .ws-root { font-family:${FONT}; font-size:8.5px; font-variant-numeric:tabular-nums; -webkit-font-smoothing:antialiased; }
.dt-root button, .dt-root input, .dt-root select, .ws-root button, .ws-root input, .ws-root select { font-family:inherit; }
.mc-pos .mc-big, .mc-length, .ws-clock, .ws-money, .pc-sum, .pc-address span { font-family:${MONO}; letter-spacing:-0.3px; }
.dt-title, .mc-title, .dt-window-title, .ws-window-title, .pc-head b { font-family:${DISPLAY}; letter-spacing:0.3px; }
.dt-status { font-size:8.5px; background:linear-gradient(180deg, #3f6153, ${P.screenLine}); }

/* Softkeys: helle Kappen mit Meldeleuchte */
.dt-root .dt-softkey { ${keycap('#f6f1e6', '#c9c2b4', P.night)} font-size:8.5px; line-height:9px; font-weight:600; }
.dt-root .dt-softkey:hover:not(:disabled) { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.dt-root .dt-softkey:active:not(:disabled) { ${keycapPressed} }
.dt-root .dt-softkey .dt-key { color:#8a6a44; font-size:8px; line-height:8px; font-weight:400; left:3px; }
.dt-root .dt-softkey.dt-active { background:linear-gradient(180deg, #c9f3ec, ${P.coolant}); }
.dt-root .dt-softkey.dt-active::after { content:''; position:absolute; right:3px; top:3px; width:4px; height:4px; border-radius:50%;
  background:${led(P.ok)}; box-shadow:0 0 3px ${P.ok}; }
.dt-root .dt-softkey:disabled { color:#8f9aa3; background:linear-gradient(180deg, #4f5963, #434c55); box-shadow:inset 0 1px 0 #ffffff1a; }
.dt-root .dt-softkey:disabled .dt-key { color:#6f7a83; }

/* Bedientasten unten rechts */
.dt-root .dt-mode-key { background:linear-gradient(180deg, #fbf8f0 0%, #dcd6c8 48%, #c3bcad 52%, #aaa392 100%); border-color:${P.night};
  box-shadow:inset 0 1px 0 #ffffffcc, inset 1px 0 0 #ffffff55, inset 0 -2px 0 #00000030, 0 2px 0 #14181c, 0 3px 3px #00000080; }
.dt-root .dt-mode-key:hover:not(:disabled) { background:linear-gradient(180deg, #fffdf2, #f7e7a8 60%, #e0c869); }
.dt-root .dt-mode-key:active:not(:disabled) { transform:translateY(2px); box-shadow:inset 0 2px 3px #00000066; }
.dt-root .dt-mode-key.dt-active { transform:translateY(1px); background:linear-gradient(180deg, #e9f7df, #bfe0b1 55%, #93bf86); box-shadow:inset 0 1px 2px #00000055, 0 1px 0 #14181c; }
.dt-root .dt-mode-key:disabled { color:#7c858d; background:linear-gradient(180deg, #5c656d, #474f56); box-shadow:inset 0 1px 0 #ffffff1f, 0 2px 0 #14181c; }
.dt-root .dt-leave { ${keycap('#ffe28a', P.warnYellow, P.night)} height:11px; line-height:8px; border-radius:2px; margin-right:2px; font-size:8.5px; }

/* Maschinensteuertafel */
.mc-panel { background:linear-gradient(180deg, #6b7680, #4d565f); border-radius:4px; box-shadow:inset 0 1px 0 #ffffff40, inset 0 -3px 6px #00000040; }
.mc-panel button { ${keycap('#e9e4d8', '#b0a99c', P.night)} font-size:8.5px; line-height:8px; font-weight:600; }
.mc-panel button:hover:not(:disabled) { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.mc-panel button:active:not(:disabled), .mc-panel button.held { ${keycapPressed} }
.mc-panel button.on { background:linear-gradient(180deg, #c9f3ec, ${P.coolant}); }
.mc-panel .mc-start { background:linear-gradient(180deg, #b7f0a6, #4f9f43); box-shadow:inset 0 1px 0 #ffffff80, inset 0 -3px 0 #00000033, 0 0 0 2px #2c3238, 0 0 6px #7ccf6a80; font-size:9.5px; line-height:10px; }
.mc-panel .mc-stop { background:linear-gradient(180deg, #f59a8b, #b8321f); color:${P.white}; box-shadow:inset 0 1px 0 #ffffff66, inset 0 -3px 0 #00000033, 0 0 0 2px #2c3238; font-size:9.5px; line-height:10px; }
.mc-panel .mc-estop { border-radius:50%; border:5px solid ${P.warnYellow}; background:radial-gradient(circle at 38% 32%, #ff9d8c, #d63a26 45%, #8e1f12);
  box-shadow:inset 0 -2px 4px #00000066, 0 0 0 1px ${P.night}, 0 2px 3px #00000080; color:${P.white}; }
.mc-panel .mc-estop.on { background:radial-gradient(circle at 50% 50%, #7a1d12, #4d100a); }
.mc-cap { font-size:8px; letter-spacing:0.2px; opacity:0.9; }
.mc-display { border-radius:4px; box-shadow:0 0 0 1px ${P.machineGrey}, inset 0 0 14px #00000080; }
.mc-bubble, .ws-toast, .ws-hint { border-radius:5px; }
.mc-bubble { box-shadow:0 2px 4px #00000080; }
.mc-dialog, .dt-window, .dt-program-manager, .dt-tool-window, .dt-clipboard-window { border-radius:4px; overflow-x:hidden; box-shadow:0 0 0 2px ${P.screenBg}, 0 6px 16px #000000a6; }
.mc-root, .mc-button { ${keycap('#f6f1e6', '#c9c2b4', P.night)} font-size:8.5px; font-weight:600; }
.mc-button:hover:not(:disabled) { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.mc-button:disabled { color:#8f9aa3; background:#4f5963; }
.dt-clipboard-control, .dt-mini-control, .dt-edge-toggle { ${keycap('#f6f1e6', '#cfc8ba', P.night)} font-size:8.5px; }
.dt-clipboard-control:hover, .dt-mini-control:hover, .dt-edge-toggle:hover { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.dt-input, .dt-form .dt-input { border-radius:2px; font-size:8.5px; }
.dt-window-title, .mc-dialog .mc-dialog-title, .dt-window .dt-window-title { background:linear-gradient(180deg, #ffdf7a, ${P.warnYellow}); font-size:9px; }
.mc-dialog .mc-dialog-title { background:linear-gradient(180deg, #f27a66, ${P.alarm}); }
.mc-dialog.mc-clamp .mc-dialog-title, .mc-ledger .mc-dialog-title { background:linear-gradient(180deg, #ffdf7a, ${P.warnYellow}); }
.dt-row, .dt-tool-row, .dt-manager-file, .dt-manager-folder { border-radius:2px; }

/* Werkstatt: Holz und Messing */
.ws-bar { background:linear-gradient(180deg, #6a4429, #4a2f1d 55%, #3a2416); border-bottom:2px solid #8a5a34; box-shadow:0 2px 5px #00000080; }
.ws-day { color:#e0b98a; }
.ws-btn { ${keycap('#f3e3bd', '#c79a56', '#2b1a0e')} font-size:8.5px; line-height:10px; font-weight:600; padding:1px 6px; }
.ws-btn:hover:not(:disabled) { background:linear-gradient(180deg, #fff3cf, #efc25a); }
.ws-btn:active:not(:disabled) { ${keycapPressed} }
.ws-btn.on { background:linear-gradient(180deg, #c9f3ec, ${P.coolant}); }
.ws-btn.go { background:linear-gradient(180deg, #c6f0b5, #69b45a); }
.ws-btn.stop { background:linear-gradient(180deg, #f5b3a7, #d0503c); color:${P.white}; }
.ws-btn:disabled { color:#8b8376; background:#d6cfc2; box-shadow:none; }
.ws-window { border-radius:5px; overflow:hidden; border:2px solid #4a2f1d; box-shadow:0 0 0 2px #8a5a34, 0 8px 20px #000000b3; background:#fbf6ea; }
.ws-window-title { background:linear-gradient(180deg, #6a4429, #4a2f1d); font-size:10px; line-height:12px; }
.ws-label { border-radius:3px; box-shadow:0 1px 3px #00000080; }
.ws-progress { border-radius:2px; overflow:hidden; }
.ws-hint { border-radius:5px 5px 0 0; padding:2px 10px; font-size:9px; }
.ws-hint b { padding:0 4px; margin-right:2px; color:${P.night}; background:${P.warnYellow}; border-radius:2px; }
.pc-browser { border-radius:6px; overflow:hidden; box-shadow:0 0 0 2px ${P.night}, 0 8px 24px #000000cc; }
.pc-tabs { background:linear-gradient(180deg, #56606a, #434c55); }
.pc-tab { border-radius:4px 4px 0 0; font-size:8.5px; background:#333b42; }
.pc-tab.on { background:${P.white}; }
.pc-close { border-radius:3px; background:linear-gradient(180deg, #f08a78, #b8321f); }
.pc-address span { border-radius:6px; font-size:8px; }
.pc-page .ws-btn { ${keycap('#ffffff', '#d9dde1', P.night)} border-color:#8a949d; box-shadow:inset 0 1px 0 #fff, 0 1px 2px #00000040; }
.pc-page .ws-btn.go { background:linear-gradient(180deg, #c6f0b5, #69b45a); }
.pc-page .ws-btn.stop { background:linear-gradient(180deg, #f5b3a7, #d0503c); color:${P.white}; }
.pc-page .ws-btn.on { background:linear-gradient(180deg, #c9f3ec, ${P.coolant}); }
.pc-page .ws-btn:hover:not(:disabled) { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.pc-page .ws-btn:disabled { color:#9aa0a6; background:#eceae4; box-shadow:none; }
.pc-card { border-radius:4px; }
.pc-input { border-radius:3px; font-size:8.5px; }
`;
