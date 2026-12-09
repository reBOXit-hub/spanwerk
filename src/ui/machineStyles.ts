import { PALETTE as P } from '../art/palette';

/** Layout der Maschinenansicht in internen Pixeln (640 × 360). */
export const MACHINE_LAYOUT = {
  /** Sichtfenster mit Türrahmen (wird auf den Canvas gezeichnet) */
  window: { x: 4, y: 15, width: 394, height: 210 },
  /** Bildschirm der Steuerung */
  display: { x: 402, y: 15, width: 184, height: 210 },
  /** Maschinensteuertafel */
  panel: { x: 4, y: 228, width: 582, height: 94 },
} as const;

const px = (n: number) => `${n}px`;
const box = (r: { x: number; y: number; width: number; height: number }) =>
  `left:${px(r.x)};top:${px(r.y)};width:${px(r.width)};height:${px(r.height)};`;
const L = MACHINE_LAYOUT;

export const MACHINE_CSS = `
.dt-machine-mode .dt-left, .dt-machine-mode .dt-view-frame, .dt-machine-mode .dt-hint,
.dt-machine-mode .dt-clipboard-mini { display:none; }
.mc-display { position:absolute; ${box(L.display)} padding:3px 4px; overflow:hidden; pointer-events:auto;
  background:${P.screenBg}; border:2px solid ${P.night}; box-shadow:0 0 0 1px ${P.machineGrey}; }
.mc-head { display:flex; justify-content:space-between; color:${P.warnYellow}; font-weight:bold; border-bottom:1px solid ${P.screenLine}; margin-bottom:2px; }
.mc-pos { display:grid; grid-template-columns:14px 1fr 62px; align-items:baseline; color:${P.white}; }
.mc-pos .mc-big { font-size:16px; line-height:17px; font-weight:bold; text-align:right; padding-right:6px; }
.mc-pos .mc-rest { text-align:right; color:${P.screenDim}; }
.mc-pos .mc-rest.on { color:${P.warnYellow}; font-weight:bold; }
.mc-tech { display:grid; grid-template-columns:1fr 1fr; gap:3px; margin:2px 0 1px; }
.mc-tile { padding:0 4px 1px; background:${P.screenPanel}; border:1px solid ${P.screenLine}; border-left:3px solid ${P.screenLine}; overflow:hidden; }
.mc-tile.on { border-left-color:${P.ok}; }
.mc-tile.warn { border-left-color:${P.alarm}; }
.mc-tile-big { display:flex; justify-content:space-between; align-items:baseline; }
.mc-tile-big i { font-style:normal; font-size:11px; line-height:16px; color:${P.screenDim}; }
.mc-tile-big b { font-size:15px; line-height:17px; color:${P.white}; white-space:nowrap; }
.mc-tile.on b { color:${P.warnYellow}; }
.mc-tile.warn b { color:${P.alarm}; }
.mc-tile-sub { font-size:8px; line-height:9px; text-align:right; color:${P.screenText}; white-space:nowrap; }
.mc-line { display:flex; justify-content:space-between; white-space:nowrap; color:${P.screenDim}; }
.mc-line b { color:${P.screenText}; font-weight:normal; }
.mc-line .hot { color:${P.alarm}; font-weight:bold; }
.mc-display.bench { overflow-y:auto; scrollbar-width:thin; }
.mc-display.bench .mc-pos, .mc-display.bench .mc-tech, .mc-display.bench .mc-line { display:none; }
.mc-sub { margin-top:3px; padding-top:2px; border-top:1px solid ${P.screenLine}; }
.mc-title { color:${P.warnYellow}; font-weight:bold; }
.mc-ok { color:${P.ok}; }
.mc-bad { color:${P.alarm}; }
.mc-hint { color:${P.warnYellow}; }
.mc-dim { color:${P.screenDim}; }
.mc-form { display:grid; grid-template-columns:64px 1fr; gap:2px 4px; align-items:center; margin:2px 0; }
.mc-split { display:flex; justify-content:space-between; gap:4px; white-space:nowrap; }
.mc-display.form .mc-lines, .mc-display.form .mc-order, .mc-display.form .mc-tile-sub { display:none; }
.mc-display.form .mc-tech { margin:1px 0 0; }
.mc-form .dt-tool-button { height:14px; }
.mc-steps { border:1px solid ${P.screenLine}; margin-top:2px; }
.mc-step { padding:0 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mc-step.on { background:${P.coolant}; color:${P.night}; }
.mc-step.done { color:${P.screenDim}; }
.mc-gap { display:grid; grid-template-columns:1fr 44px 44px; margin-top:3px; padding:1px 3px; border:1px solid ${P.warnYellow}; }
.mc-gap span { text-align:right; }
.mc-gap span:nth-child(3n+1) { text-align:left; color:${P.screenDim}; }
.mc-gap .mc-off { color:${P.alarm}; font-weight:bold; }
.mc-panel { position:absolute; ${box(L.panel)} pointer-events:auto; background:${P.machineGrey};
  border:1px solid ${P.concrete}; border-bottom-color:${P.night}; border-right-color:${P.night}; }
.mc-panel button { position:absolute; font:inherit; font-size:8px; line-height:8px; padding:0; text-align:center; white-space:pre-line;
  color:${P.night}; background:${P.concreteLight}; border:1px solid ${P.white}; border-bottom-color:${P.woodDark}; border-right-color:${P.woodDark};
  cursor:pointer; touch-action:none; }
.mc-panel button:hover:not(:disabled) { background:${P.warnYellow}; }
.mc-panel button:active:not(:disabled), .mc-panel button.held { border-color:${P.woodDark}; border-bottom-color:${P.white}; border-right-color:${P.white}; }
.mc-panel button.on { background:${P.coolant}; }
.mc-panel button:disabled { color:${P.concrete}; background:${P.screenPanel}; border-color:${P.concrete}; cursor:default; }
.mc-panel .mc-start { background:${P.ok}; font-weight:bold; }
.mc-panel .mc-stop { background:${P.alarm}; color:${P.white}; font-weight:bold; }
.mc-panel .mc-estop { border-radius:50%; background:${P.alarm}; color:${P.white}; font-weight:bold; border:5px solid ${P.warnYellow}; }
.mc-panel .mc-estop.on { background:#7a1d12; }
.mc-cap { position:absolute; color:${P.white}; text-align:center; white-space:nowrap; line-height:8px; }
.mc-wheel, .mc-knob { position:absolute; cursor:grab; touch-action:none; overflow:visible; }
.mc-wheel:active, .mc-knob:active { cursor:grabbing; }
.mc-wheel.off { opacity:0.45; cursor:default; }
.mc-bubble { position:absolute; left:14px; top:184px; width:372px; min-height:24px; max-height:34px; padding:2px 5px; display:flex; gap:5px;
  align-items:center; overflow:hidden; pointer-events:none; color:${P.night}; background:${P.white}; border:1px solid ${P.woodDark}; }
.mc-bubble b { color:${P.woodDark}; }
.mc-bubble.gut { background:#d9f0cf; }
.mc-bubble.warnung { background:#ffe3a6; }
.mc-bubble.top { top:24px; }
/* neben dem Auftragsschild (links oben, bis x 186): schmaler, darf dafür zwei, drei Zeilen hoch sein */
.mc-bubble.top.beside { left:194px; width:192px; max-height:58px; }
.mc-bubble[hidden] { display:none; }
.mc-step.over { color:${P.alarm}; }
.mc-note { margin-top:2px; padding:1px 3px; color:${P.night}; background:${P.white}; }
.mc-protocol tr.mc-gauge td { text-align:left; white-space:normal; }
.mc-protocol tr.mc-allowance td { color:${P.warnYellow}; border-bottom:1px solid ${P.screenLine}; }
.mc-dialog.mc-clamp { border-color:${P.warnYellow}; left:152px; top:20px; width:240px; }
.mc-clamp-row { display:grid; grid-template-columns:1fr 70px; gap:6px; align-items:center; }
.mc-length { font-size:16px; line-height:17px; font-weight:bold; text-align:right; color:${P.warnYellow}; white-space:nowrap; }
.mc-slider { width:100%; height:14px; margin:3px 0; accent-color:${P.warnYellow}; cursor:ew-resize; }
.mc-dialog.mc-clamp .mc-dialog-title { background:${P.warnYellow}; color:${P.night}; }
.mc-dialog.mc-done { left:130px; top:70px; width:300px; z-index:20; }
.mc-help { margin:3px 0; padding:2px 4px; background:${P.screenBg}; border:1px solid ${P.screenLine}; white-space:pre; }
.mc-dialog { position:absolute; z-index:12; left:44px; top:44px; width:314px; padding:0 6px 6px; pointer-events:auto;
  color:${P.screenText}; background:${P.screenPanel}; border:2px solid ${P.alarm}; }
.mc-dialog .mc-dialog-title { margin:0 -6px 4px; padding:2px 6px; background:${P.alarm}; color:${P.white}; font-weight:bold; }
.mc-dialog .mc-cost { margin:4px 0; padding:2px 4px; color:${P.white}; background:#4a1d17; }
.mc-dialog .mc-buttons { display:flex; gap:6px; margin-top:5px; }
.mc-button { flex:1; font:inherit; font-size:8px; line-height:9px; padding:3px 4px; color:${P.night}; background:${P.concreteLight};
  border:1px solid ${P.white}; cursor:pointer; white-space:pre-line; }
.mc-button:hover:not(:disabled) { background:${P.warnYellow}; }
.mc-button:disabled { color:${P.concrete}; background:${P.machineGrey}; cursor:default; }
.mc-ledger { border-color:${P.warnYellow}; max-height:176px; overflow-y:auto; top:20px; }
.mc-ledger .mc-dialog-title { background:${P.warnYellow}; color:${P.night}; }
.mc-ledger table { width:100%; border-collapse:collapse; }
.mc-ledger td { padding:0 2px; text-align:right; border-bottom:1px solid ${P.screenLine}; }
.mc-ledger td:first-child { text-align:left; }
.mc-ledger tr:last-child td { color:${P.warnYellow}; border-bottom:0; }
.mc-bench { position:absolute; z-index:6; ${box(L.window)} pointer-events:auto; overflow:hidden; background:${P.wood};
  border:2px solid ${P.woodDark}; }
.mc-bench svg { position:absolute; left:0; top:0; width:100%; height:100%; display:block; }
.mc-bench .mc-part { cursor:crosshair; }
.mc-bench-title { position:absolute; z-index:1; left:6px; top:4px; padding:1px 4px; color:${P.night}; background:${P.white}; }
.mc-protocol { width:100%; border-collapse:collapse; margin:2px 0; }
.mc-protocol th { color:${P.screenDim}; font-weight:normal; text-align:right; border-bottom:1px solid ${P.screenLine}; padding:0 1px; }
.mc-protocol td { text-align:right; padding:1px; border-bottom:1px solid ${P.screenLine}; white-space:nowrap; }
.mc-protocol td:nth-child(2), .mc-protocol th:nth-child(2) { text-align:left; }
.mc-protocol .mc-nr { color:${P.warnYellow}; text-align:center; font-weight:bold; }
.mc-protocol tr.mc-pick { cursor:pointer; }
.mc-protocol tr.mc-pick:hover td { background:${P.screenPanel}; }
.mc-protocol tr.on td { background:${P.screenLine}; }
`;
