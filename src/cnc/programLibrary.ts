import { createDefaultHeader, type Program } from './program';

/**
 * Ordner der Programmbibliothek (Programm-Manager). Ein Ordner ist sein Pfad, etwa
 * „Kunden/Hof Brinkmann“. Reine Funktionen; die Oberfläche hält die Listen.
 */
export const TUTORIAL_FOLDER = 'Tutorials';
export const DEFAULT_FOLDERS: readonly string[] = [TUTORIAL_FOLDER, 'Kunden', 'Freie Programme'];
/** So tief darf man Ordner ineinander legen */
export const MAX_DEPTH = 4;
const MAX_NAME = 24;

export type FolderResult = { ok: true; folders: string[]; path: string } | { ok: false; message: string };

export function folderName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function parentFolder(path: string): string {
  const cut = path.lastIndexOf('/');
  return cut < 0 ? '' : path.slice(0, cut);
}

export function folderDepth(path: string): number {
  return path === '' ? 0 : path.split('/').length;
}

/** Liegt `path` in `folder` (oder ist es selbst)? */
export function isInside(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/** Ordner als Baum sortiert: Unterordner direkt unter ihrem Ordner. */
export function sortFolders(folders: readonly string[]): string[] {
  const rank = (top: string) => {
    const i = DEFAULT_FOLDERS.indexOf(top);
    return i < 0 ? DEFAULT_FOLDERS.length : i;
  };
  return [...folders].sort((a, b) => {
    const pa = a.split('/');
    const pb = b.split('/');
    const top = rank(pa[0]!) - rank(pb[0]!);
    if (top !== 0) return top;
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
      const c = pa[i]!.localeCompare(pb[i]!, 'de');
      if (c !== 0) return c;
    }
    return pa.length - pb.length;
  });
}

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function checkName(name: string, siblings: readonly string[]): string | null {
  if (name === '') return 'Gib dem Ordner einen Namen.';
  if (name.length > MAX_NAME) return `Der Name darf höchstens ${MAX_NAME} Zeichen haben.`;
  if (/[/\\]/.test(name)) return 'Schrägstriche sind im Namen nicht erlaubt.';
  if (siblings.some((s) => folderName(s).toLowerCase() === name.toLowerCase())) return `Einen Ordner „${name}“ gibt es hier schon.`;
  return null;
}

const childrenOf = (folders: readonly string[], parent: string) => folders.filter((f) => parentFolder(f) === parent);

/** Neuer Ordner in `parent` ('' = oberste Ebene) */
export function createFolder(folders: readonly string[], parent: string, rawName: string): FolderResult {
  const name = cleanName(rawName);
  const problem = checkName(name, childrenOf(folders, parent));
  if (problem) return { ok: false, message: problem };
  if (folderDepth(parent) >= MAX_DEPTH) return { ok: false, message: `Tiefer als ${MAX_DEPTH} Ebenen geht es nicht.` };
  const path = parent === '' ? name : `${parent}/${name}`;
  return { ok: true, folders: sortFolders([...folders, path]), path };
}

/** Ordner umbenennen; Unterordner und Programme wandern mit (siehe movedPath). */
export function renameFolder(folders: readonly string[], path: string, rawName: string): FolderResult {
  if (path === TUTORIAL_FOLDER) return { ok: false, message: 'Der Ordner Tutorials behält seinen Namen.' };
  const name = cleanName(rawName);
  const parent = parentFolder(path);
  const problem = checkName(name, childrenOf(folders, parent).filter((f) => f !== path));
  if (problem) return { ok: false, message: problem };
  const next = parent === '' ? name : `${parent}/${name}`;
  return { ok: true, folders: sortFolders(folders.map((f) => movedPath(f, path, next))), path: next };
}

/** Neuer Pfad, nachdem der Ordner `from` zu `to` wurde */
export function movedPath(path: string, from: string, to: string): string {
  return isInside(path, from) ? to + path.slice(from.length) : path;
}

/** Nur leere Ordner lassen sich löschen. */
export function deleteFolder(folders: readonly string[], path: string, usedFolders: readonly string[]): FolderResult {
  if (path === TUTORIAL_FOLDER) return { ok: false, message: 'Der Ordner Tutorials bleibt.' };
  if (folders.some((f) => f !== path && isInside(f, path))) return { ok: false, message: 'Der Ordner enthält noch Unterordner.' };
  if (usedFolders.includes(path)) return { ok: false, message: 'Der Ordner enthält noch Programme.' };
  return { ok: true, folders: folders.filter((f) => f !== path), path: parentFolder(path) };
}

/** Gespeicherte Ordnerliste lesen; Ordner mit Programmen und ihre Elternordner kommen dazu. */
export function normalizeFolders(value: unknown, usedFolders: readonly string[]): string[] {
  const saved = Array.isArray(value) ? value.filter((f): f is string => typeof f === 'string' && f !== '') : DEFAULT_FOLDERS;
  const all = new Set<string>([TUTORIAL_FOLDER]);
  for (const path of [...saved, ...usedFolders]) {
    for (let p = path; p !== ''; p = parentFolder(p)) all.add(p);
  }
  return sortFolders([...all]);
}

/** Programmname wie an der Steuerung: Großbuchstaben, Ziffern, Unterstrich, Klammern für „(1)“ */
export function cleanProgramName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/ß/g, 'SS')
    .replace(/[^A-Z0-9_()]/g, '_')
    .slice(0, 24);
}

/** Freier Name für eine Kopie wie im Explorer: NAME(1), NAME(2) … (ein altes „(n)“ wird ersetzt) */
export function freeCopyName(name: string, taken: (candidate: string) => boolean): string {
  const base = name.replace(/\(\d+\)$/, '');
  for (let n = 1; ; n++) {
    const suffix = `(${n})`;
    const candidate = `${base.slice(0, 24 - suffix.length)}${suffix}`;
    if (!taken(candidate)) return candidate;
  }
}

/** Leeres Programm: nur der Programmkopf mit Startwerten */
export function emptyProgram(name: string): Program {
  return { name: cleanProgramName(name) || 'NEU', header: createDefaultHeader(), steps: [] };
}
