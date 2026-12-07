import { PALETTE as P } from '../art/palette';

/** Layout der Testbank in internen Pixeln (640 × 360). */
export const LAYOUT = {
  status: { x: 0, y: 0, width: 640, height: 12 },
  left: { x: 4, y: 15, width: 292, height: 306 },
  view: { x: 300, y: 15, width: 286, height: 282 },
  preview: { x: 300, y: 15, width: 286, height: 142 },
  clipboard: { x: 300, y: 157, width: 286, height: 140 },
  hint: { x: 300, y: 299, width: 286, height: 22 },
  /** senkrechte Softkeys rechts */
  vkeys: { x: 590, y: 15, width: 48, height: 306 },
  softkeys: { x: 2, y: 325, width: 482, height: 33 },
  /** feste Bedientasten (JOG, 1S, AUTO, PM, PRG, OFS) unten rechts */
  machineKeys: { x: 488, y: 323, width: 150, height: 36 },
} as const;

const px = (n: number) => `${n}px`;
const box = (r: { x: number; y: number; width: number; height: number }) =>
  `left:${px(r.x)};top:${px(r.y)};width:${px(r.width)};height:${px(r.height)};`;

/** CSS der Testbank. Alles aus Code, keine Schriftdateien: Systemschrift monospace. */
export const TESTBENCH_CSS = `
.dt-root { position:absolute; width:640px; height:360px; transform-origin:0 0; pointer-events:none;
  font-family:monospace; font-size:8px; line-height:10px; color:${P.screenText}; user-select:none; }
.dt-root * { box-sizing:border-box; }
.dt-status { position:absolute; ${box(LAYOUT.status)} background:${P.screenLine}; color:${P.white};
  padding:1px 4px; white-space:nowrap; overflow:hidden; pointer-events:auto; }
.dt-status b { color:${P.warnYellow}; font-weight:bold; }
.dt-root[hidden] { display:none; }
.dt-status-info { position:absolute; right:0; top:0; height:12px; display:flex; align-items:center; gap:5px; padding-left:6px;
  background:${P.screenLine}; }
.dt-clock { color:${P.warnYellow}; }
.dt-leave { height:12px; font:inherit; font-weight:bold; line-height:9px; padding:0 5px; border:1px solid ${P.white}; color:${P.night};
  background:${P.warnYellow}; cursor:pointer; }
.dt-leave:hover:not(:disabled) { background:${P.white}; }
.dt-leave:disabled { color:${P.concrete}; background:${P.machineGrey}; border-color:${P.machineGrey}; cursor:default; }
.dt-clipboard-toggle { position:absolute; right:2px; top:0; height:11px; font:inherit; font-size:8px;
  line-height:8px; padding:0 3px; border:1px solid ${P.white}; color:${P.night}; background:${P.warnYellow}; cursor:pointer; }
.dt-left { position:absolute; ${box(LAYOUT.left)} background:${P.screenPanel}; border:1px solid ${P.screenLine};
  padding:3px; overflow-y:auto; overflow-x:hidden; pointer-events:auto; scrollbar-width:thin; }
.dt-view-frame { position:absolute; ${box(LAYOUT.view)} border:1px solid ${P.screenLine}; }
.dt-hint { position:absolute; ${box(LAYOUT.hint)} background:${P.screenPanel}; border:1px solid ${P.screenLine};
  padding:1px 3px; overflow:hidden; pointer-events:auto; }
.dt-hint .dt-measure { color:${P.warnYellow}; }
.dt-softkeys { position:absolute; ${box(LAYOUT.softkeys)} display:grid; grid-template-columns:repeat(8, 1fr);
  gap:4px; pointer-events:auto; }
.dt-softkey { font:inherit; font-size:8px; line-height:9px; color:${P.night}; background:${P.concreteLight};
  border:1px solid ${P.white}; border-bottom-color:${P.concrete}; border-right-color:${P.concrete};
  padding:1px 2px; cursor:pointer; text-align:center; position:relative; white-space:pre-line; }
.dt-vsoftkeys { position:absolute; ${box(LAYOUT.vkeys)} display:grid; grid-template-rows:repeat(8, 1fr);
  gap:3px; pointer-events:auto; }
.dt-vsoftkeys .dt-softkey { padding-top:7px; }
.dt-softkey.dt-active { background:${P.coolant}; border-color:${P.screenLine}; border-bottom-color:${P.white}; border-right-color:${P.white}; }
.dt-softkey:hover:not(:disabled) { background:${P.warnYellow}; }
.dt-softkey:active:not(:disabled) { border-color:${P.concrete}; border-bottom-color:${P.white}; border-right-color:${P.white}; }
.dt-softkey:disabled { color:${P.concrete}; cursor:default; background:${P.machineGrey}; border-color:${P.machineGrey}; }
.dt-softkey .dt-key { position:absolute; left:2px; top:0; font-size:8px; color:${P.woodDark}; }
.dt-softkey:disabled .dt-key { color:${P.concrete}; }
.dt-softkey.dt-empty { opacity:0.45; }
.dt-machine-keys { position:absolute; z-index:10; ${box(LAYOUT.machineKeys)} display:grid;
  grid-template-columns:repeat(6, 1fr); gap:3px; padding:3px 4px; pointer-events:auto;
  background:linear-gradient(180deg, #565f68, #363d44); border-radius:4px; box-shadow:inset 0 1px 0 #ffffff38, inset 0 -2px 3px #00000066, 0 0 0 1px ${P.night}; }
.dt-mode-key { position:relative; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; gap:1px; padding:5px 0 2px; font:inherit; font-size:8px; line-height:8px;
  font-weight:bold; text-align:center; color:${P.night}; cursor:pointer; border:1px solid ${P.night}; border-radius:3px; }
.dt-mode-icon { display:block; width:13px; height:13px; }
/* Meldeleuchte in der Taste */
.dt-mode-key::before { content:''; position:absolute; left:4px; right:4px; top:2px; height:2px; border-radius:1px; background:#6d6a5c; box-shadow:inset 0 0 1px #000; }
.dt-mode-key.dt-active::before { background:${P.ok}; box-shadow:0 0 4px ${P.ok}; }
.dt-mode-key:disabled { color:#7c858d; cursor:default; }
.dt-title { color:${P.warnYellow}; font-weight:bold; margin-bottom:2px; }
.dt-list { border:1px solid ${P.screenLine}; margin-bottom:4px; }
.dt-row { display:grid; grid-template-columns:18px 1fr 10px; padding:0 2px; cursor:pointer; white-space:nowrap; overflow:hidden; }
.dt-row:nth-child(odd) { background:${P.screenBg}; }
.dt-row.dt-marked { background:${P.screenLine}; box-shadow:inset 2px 0 0 ${P.warnYellow}; }
.dt-row.dt-selected { background:${P.coolant}; color:${P.night}; }
.dt-row .dt-sub { grid-column:2 / 4; color:${P.screenDim}; overflow:hidden; text-overflow:ellipsis; }
.dt-row.dt-selected .dt-sub { color:${P.screenBg}; }
.dt-row.dt-link { position:relative; padding-left:7px; }
.dt-row.dt-link::before { content:''; position:absolute; left:2px; top:0; bottom:0; width:3px; border-left:1px solid ${P.coolant}; }
.dt-row.dt-link-first::before { top:4px; border-top:1px solid ${P.coolant}; }
.dt-row.dt-link-last::before { bottom:auto; height:4px; border-bottom:1px solid ${P.coolant}; }
.dt-row.dt-link.dt-selected::before { border-color:${P.night}; }
.dt-mark-fehler { color:${P.alarm}; }
.dt-mark-warnung { color:${P.warnYellow}; }
.dt-row.dt-selected .dt-mark-fehler, .dt-row.dt-selected .dt-mark-warnung { color:${P.night}; }
.dt-form { display:grid; grid-template-columns:88px 92px 1fr; column-gap:4px; row-gap:1px; align-items:center; }
.dt-form label { color:${P.screenDim}; white-space:nowrap; overflow:hidden; }
.dt-form label b { color:${P.screenText}; }
.dt-form .dt-unit { color:${P.screenDim}; }
.dt-input { font:inherit; font-size:8px; height:10px; line-height:8px; padding:0 2px; width:100%;
  color:${P.night}; background:${P.white}; border:1px solid ${P.screenLine}; border-radius:0; outline:none; }
select.dt-input { padding:0; height:11px; }
.dt-input:focus { background:${P.warnYellow}; border-color:${P.warnYellow}; }
.dt-input:disabled { background:${P.machineGrey}; color:${P.concrete}; }
.dt-input.dt-bad { background:${P.alarm}; color:${P.white}; }
.dt-edge-toggle { display:flex; justify-content:space-between; height:11px; padding:0 3px; font:inherit; font-weight:bold;
  line-height:8px; text-align:left; color:${P.night}; background:${P.concreteLight}; border:1px solid ${P.white}; cursor:pointer; }
.dt-edge-toggle:hover { background:${P.warnYellow}; }
.dt-edge-swap { color:${P.woodDark}; }
.dt-contour { grid-column:1 / -1; display:grid; grid-template-columns:16px 62px 1fr 1fr 1fr 52px; column-gap:2px; row-gap:1px; align-items:center; margin-top:2px; }
.dt-contour b { color:${P.screenText}; }
.dt-contour-head { color:${P.screenDim}; white-space:nowrap; }
.dt-contour-transition { display:grid; grid-template-columns:14px 1fr; column-gap:1px; }
.dt-contour .dt-edge-toggle { justify-content:center; padding:0; }
.dt-contour .dt-input::placeholder { color:${P.concrete}; }
.dt-issues { margin-top:4px; }
.dt-issue { padding-left:9px; text-indent:-9px; margin-bottom:1px; }
.dt-issue.fehler { color:${P.alarm}; }
.dt-issue.warnung { color:${P.warnYellow}; }
.dt-issue.hinweis { color:${P.screenDim}; }
.dt-ok { color:${P.ok}; }
.dt-crash { border:1px solid ${P.alarm}; color:${P.white}; background:#4a1d17; padding:2px; margin:3px 0; }
.dt-crash b { color:${P.alarm}; }
.dt-table { width:100%; border-collapse:collapse; margin:3px 0; }
.dt-table th { color:${P.screenDim}; font-weight:normal; text-align:right; padding:0 2px; }
.dt-table td { text-align:right; padding:0 2px; }
.dt-table th:first-child, .dt-table td:first-child { text-align:left; }
.dt-kv { display:grid; grid-template-columns:70px 1fr; }
.dt-kv span:nth-child(odd) { color:${P.screenDim}; }
.dt-sim-row { display:grid; grid-template-columns:42px 1fr; white-space:nowrap; }
.dt-sim-label { color:${P.screenDim}; }
.dt-big { color:${P.warnYellow}; }
.dt-sim-sep { height:1px; background:${P.screenLine}; margin:3px 0; }
.dt-progress { height:5px; margin:2px 0 1px 42px; background:${P.screenBg}; border:1px solid ${P.screenLine}; }
.dt-progress-fill { height:100%; background:${P.coolant}; }
.dt-window { position:absolute; left:56px; top:18px; width:528px; max-height:302px; pointer-events:auto;
  background:${P.screenPanel}; border:1px solid ${P.warnYellow}; box-shadow:0 0 0 2px ${P.screenBg};
  padding:0 6px 6px; overflow-y:auto; scrollbar-width:thin; }
.dt-window-title { margin:0 -6px 4px; padding:1px 6px; background:${P.warnYellow}; color:${P.night}; font-weight:bold; }
.dt-window-sub { color:${P.screenDim}; margin-top:4px; border-bottom:1px solid ${P.screenLine}; }
.dt-verdict { font-weight:bold; padding:2px 4px; margin-bottom:3px; }
.dt-verdict.ok { color:${P.night}; background:${P.ok}; }
.dt-verdict.warn { color:${P.night}; background:${P.warnYellow}; }
.dt-verdict.crash { color:${P.white}; background:${P.alarm}; }
.dt-crash-text { border:1px solid ${P.alarm}; background:#4a1d17; color:${P.white}; padding:2px 4px; margin-bottom:3px; }
.dt-tiles { display:grid; grid-template-columns:repeat(4, 1fr); gap:4px; margin:4px 0; }
.dt-tile { background:${P.screenBg}; border:1px solid ${P.screenLine}; padding:2px 4px; }
.dt-tile-label { color:${P.screenDim}; }
.dt-tile-value { color:${P.white}; font-size:16px; line-height:18px; font-weight:bold; }
.dt-tile-sub { color:${P.screenDim}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dt-tile-bar { height:3px; background:${P.screenLine}; margin:1px 0; }
.dt-tile-fill { height:100%; background:${P.coolant}; }
.dt-tile-fill.alarm { background:${P.alarm}; }
.dt-steps { width:100%; border-collapse:collapse; }
.dt-steps th { color:${P.screenDim}; font-weight:normal; text-align:right; padding:0 3px; border-bottom:1px solid ${P.screenLine}; }
.dt-steps td { text-align:right; padding:0 3px; white-space:nowrap; }
.dt-steps th:first-child, .dt-steps td:first-child { text-align:left; }
.dt-steps tr:nth-child(even) td { background:${P.screenBg}; }
.dt-steps tr.crash td { color:${P.alarm}; }
.dt-bar-cell { width:45%; }
.dt-step-bar { display:flex; height:6px; background:${P.screenBg}; }
.dt-step-cut { background:${P.coolant}; }
.dt-step-idle { background:${P.concrete}; }
.dt-legend { color:${P.screenDim}; margin-top:1px; }
.dt-legend-cut { color:${P.coolant}; }
.dt-legend-idle { color:${P.concrete}; }
.dt-labels { position:absolute; left:0; top:0; width:640px; height:360px; pointer-events:none; overflow:hidden; }
.dt-label { position:absolute; white-space:nowrap; font-size:8px; line-height:8px; padding:0 1px;
  background:${P.screenBg}cc; }
.dt-clipboard-mini { position:absolute; z-index:2; ${box(LAYOUT.clipboard)} display:flex; flex-direction:column;
  gap:2px; padding:3px; overflow:hidden; pointer-events:auto; background:${P.screenPanel};
  border:1px solid ${P.screenLine}; cursor:zoom-in; }
.dt-clipboard-mini[hidden] { display:none; }
.dt-mini-heading { color:${P.warnYellow}; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dt-mini-controls { position:absolute; z-index:1; top:2px; right:2px; display:flex; gap:2px; }
.dt-mini-control { min-width:15px; height:12px; padding:0 2px; font:inherit; line-height:9px; color:${P.night};
  background:${P.concreteLight}; border:1px solid ${P.white}; cursor:pointer; }
.dt-mini-paper { flex:1; min-height:0; overflow:hidden; background:#ffffff; border:1px solid ${P.screenLine}; cursor:zoom-in; }
.dt-mini-drawing { display:block; width:100%; height:100%; transform-origin:center center; }
.dt-clipboard-window { position:absolute; z-index:8; ${box(LAYOUT.left)} width:${px(LAYOUT.view.x + LAYOUT.view.width - LAYOUT.left.x)};
  display:flex; flex-direction:column; padding:4px; pointer-events:auto; color:${P.screenText}; background:${P.screenPanel};
  border:1px solid ${P.warnYellow}; box-shadow:0 0 0 2px ${P.screenBg}; }
.dt-clipboard-heading { flex:none; display:flex; justify-content:space-between; gap:4px; padding:1px 2px 3px;
  border-bottom:1px solid ${P.screenLine}; color:${P.screenDim}; white-space:nowrap; overflow:hidden; }
.dt-clipboard-heading b { color:${P.warnYellow}; }
.dt-clipboard-controls { flex:none; display:flex; gap:3px; justify-content:flex-end; padding:3px 0; }
.dt-clipboard-control { font:inherit; font-size:8px; line-height:9px; color:${P.night}; background:${P.concreteLight};
  border:1px solid ${P.white}; padding:1px 4px; cursor:pointer; }
.dt-program-manager { position:absolute; z-index:9; left:8px; top:18px; width:578px; height:300px;
  display:flex; flex-direction:column; pointer-events:auto; background:${P.screenPanel};
  border:1px solid ${P.warnYellow}; box-shadow:0 0 0 2px ${P.screenBg}; }
.dt-program-manager .dt-window-title { flex:none; margin:0; }
.dt-manager-content { display:grid; grid-template-columns:172px 1fr; gap:5px; flex:1; min-height:0; padding:4px; }
.dt-manager-tree { border-right:1px solid ${P.screenLine}; padding-right:4px; color:${P.screenDim}; }
.dt-manager-machine { color:${P.warnYellow}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dt-manager-tree { overflow:auto; scrollbar-width:thin; }
.dt-manager-folder { display:flex; justify-content:space-between; width:100%; padding:1px 3px; font:inherit; line-height:11px; text-align:left;
  color:${P.screenText}; background:transparent; border:0; cursor:pointer; white-space:pre; overflow:hidden; }
.dt-manager-folder:hover { background:${P.screenLine}; }
.dt-manager-folder.dt-selected { background:${P.coolant}; color:${P.night}; }
.dt-manager-count { opacity:0.7; }
.dt-manager-right { min-width:0; min-height:0; display:flex; flex-direction:column; gap:4px; }
.dt-manager-right .dt-manager-files { flex:1; }
.dt-manager-info { float:right; color:${P.screenDim}; }
.dt-manager-file.dt-selected .dt-manager-info, .dt-manager-file:hover .dt-manager-info { color:${P.night}; }
.dt-manager-file.dt-cut { opacity:0.5; }
.dt-manager-form { flex:none; padding:3px; border:1px solid ${P.warnYellow}; background:${P.screenBg}; }
.dt-manager-form .dt-form { grid-template-columns:70px 170px 1fr; }
.dt-manager-files { min-width:0; overflow:auto; border:1px solid ${P.screenLine}; background:${P.screenBg}; }
.dt-manager-path { padding:2px 4px; color:${P.screenDim}; border-bottom:1px solid ${P.screenLine}; }
.dt-manager-file { display:block; width:100%; padding:2px 4px; font:inherit; line-height:11px; text-align:left;
  color:${P.screenText}; background:transparent; border:0; cursor:pointer; white-space:nowrap;
  overflow:hidden; text-overflow:ellipsis; }
.dt-manager-file:nth-child(odd) { background:${P.screenPanel}; }
.dt-manager-file:hover { background:${P.warnYellow}; color:${P.night}; }
.dt-manager-file.dt-selected { background:${P.coolant}; color:${P.night}; }
.dt-manager-empty { padding:4px; color:${P.screenDim}; }
.dt-drawing-dir { position:absolute; z-index:2; inset:12px 8px 8px 8px; display:flex; flex-direction:column; background:${P.screenPanel};
  border:1px solid ${P.warnYellow}; box-shadow:0 0 0 2px ${P.screenBg}; }
.dt-drawing-dir .dt-manager-content { grid-template-columns:116px 1fr 196px; }
.dt-drawing-current:not(.dt-selected):not(:hover) { color:${P.warnYellow}; }
.dt-drawing-current:not(.dt-selected):not(:hover) .dt-manager-info { color:${P.warnYellow}; }
.dt-manager-file.dt-drawing-current .dt-manager-info { float:none; display:block; }
.dt-manager-folder.dt-drawing-current { margin-bottom:3px; border-bottom:1px solid ${P.screenLine}; }
.dt-drawing-levels { display:flex; align-items:center; gap:4px; padding:3px 4px; border-bottom:1px solid ${P.screenLine}; color:${P.screenDim}; }
.dt-drawing-preview { min-width:0; overflow:hidden; color:${P.screenText}; }
.dt-drawing-preview svg { display:block; width:100%; height:auto; max-height:220px; margin-bottom:3px; background:${P.white}; }
.dt-drawing-preview b { color:${P.warnYellow}; }
.dt-drawing-viewport { flex:1; min-height:120px; overflow:hidden; touch-action:none; cursor:grab;
  display:flex; align-items:center; justify-content:center; background:${P.concrete}; border:1px solid ${P.screenLine}; }
.dt-drawing-viewport:active { cursor:grabbing; }
.dt-drawing-viewport svg { display:block; flex:none; height:100%; width:auto; max-width:none; transform-origin:center center;
  box-shadow:1px 1px 0 ${P.machineGrey}; }
.dt-drawing-measurements { flex:none; max-height:110px; overflow-y:auto; scrollbar-width:thin; padding:2px 1px 0; }
.dt-measurement-row { display:grid; grid-template-columns:70px 1fr 64px; gap:4px; cursor:pointer;
  padding:1px 3px; border-bottom:1px solid ${P.screenLine}; }
.dt-measurement-row.dt-dimension-selected { background:${P.screenLine}; }
.dt-measure-passend { color:${P.ok}; }
.dt-measure-uebermass, .dt-measure-untermaß { color:${P.alarm}; }
.dt-measure-nichtmessbar { color:${P.warnYellow}; }
.dt-tutorial-hint { flex:none; color:${P.warnYellow}; padding:3px 1px 1px; }
.dt-tool-window { position:absolute; z-index:9; ${box(LAYOUT.left)} width:${px(LAYOUT.view.x + LAYOUT.view.width - LAYOUT.left.x)};
  display:flex; flex-direction:column; pointer-events:auto; background:${P.screenPanel};
  border:1px solid ${P.warnYellow}; box-shadow:0 0 0 2px ${P.screenBg}; }
.dt-tool-window .dt-window-title { flex:none; margin:0; }
.dt-tool-window .dt-manager-content { grid-template-columns:96px 1fr; }
.dt-tool-icon { display:block; width:12px; height:12px; flex:none; }
.dt-tool-row { display:grid; grid-template-columns:22px 14px 84px 1fr; align-items:center; width:100%; padding:1px 4px;
  font:inherit; line-height:10px; text-align:left; color:${P.screenText}; background:transparent; border:0; cursor:pointer;
  white-space:nowrap; overflow:hidden; }
.dt-tool-row:nth-child(odd) { background:${P.screenPanel}; }
.dt-tool-row:hover:not(:disabled) { background:${P.screenLine}; }
.dt-tool-row.dt-selected { background:${P.coolant}; color:${P.night}; }
.dt-tool-row.dt-tool-unavailable { color:${P.screenDim}; }
.dt-tool-row.dt-tool-unavailable .dt-tool-icon { opacity:0.45; }
.dt-tool-row.dt-tool-empty { color:${P.screenDim}; cursor:default; }
.dt-tool-head { color:${P.screenDim}; cursor:default; border-bottom:1px solid ${P.screenLine}; }
.dt-tool-section { padding:2px 4px 0; color:${P.warnYellow}; font-weight:bold; }
.dt-tool-button { display:flex; align-items:center; gap:3px; height:12px; text-align:left; cursor:pointer; }
.dt-tool-button span:first-of-type { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dt-tool-button-arrow { color:${P.machineGrey}; }
.dt-tabs { flex:none; display:flex; gap:2px; padding:3px 4px 0; border-bottom:1px solid ${P.screenLine}; }
.dt-tab { font:inherit; padding:1px 6px; color:${P.screenDim}; background:${P.screenBg}; border:1px solid ${P.screenLine};
  border-bottom:0; cursor:pointer; }
.dt-tab.dt-active { color:${P.night}; background:${P.warnYellow}; border-color:${P.warnYellow}; font-weight:bold; }
.dt-offset-body { flex:1; min-height:0; overflow:auto; margin:3px 4px; border:1px solid ${P.screenLine};
  background:${P.screenBg}; scrollbar-width:thin; }
.dt-offset-table { width:100%; }
.dt-offset-table td, .dt-offset-table th { padding:1px 4px; }
.dt-offset-table tr { cursor:pointer; }
.dt-offset-table tr.dt-selected td { background:${P.coolant}; color:${P.night}; }
.dt-offset-table tr.dt-tool-empty td { color:${P.screenDim}; }
.dt-offset-table tr.dt-tool-target td { color:${P.warnYellow}; }
.dt-offset-table tr.dt-tool-target.dt-selected td { color:${P.night}; }
.dt-offset-table td:nth-child(2) { width:16px; }
.dt-tool-list td:nth-child(2), .dt-tool-list th:nth-child(2), .dt-tool-list td:nth-child(3), .dt-tool-list th:nth-child(3),
.dt-wear-list td:nth-child(2), .dt-wear-list th:nth-child(2), .dt-wear-list td:nth-child(3), .dt-wear-list th:nth-child(3) { text-align:left; }
.dt-offset-table td .dt-tool-icon { display:inline-block; vertical-align:middle; }
.dt-offset-list td:nth-child(2), .dt-offset-list th:nth-child(2) { width:auto; }
.dt-tool-section-row td { color:${P.warnYellow}; font-weight:bold; background:${P.screenPanel} !important; text-align:left !important; }
.dt-offset-footer { flex:none; min-height:22px; padding:0 4px 4px; }
.dt-offset-note { color:${P.screenDim}; }
.dt-offset-form .dt-form { grid-template-columns:96px 128px 1fr; }
.dt-wear-cell { display:flex; align-items:center; gap:3px; justify-content:flex-end; }
.dt-wear-bar { width:40px; height:5px; background:${P.screenPanel}; border:1px solid ${P.screenLine}; }
.dt-wear-fill { height:100%; background:${P.ok}; }
.dt-wear-fill.warnung { background:${P.warnYellow}; }
.dt-wear-fill.verbraucht { background:${P.alarm}; }
`;
