import type { MatrixOp, SolverMode, Step } from "./engine";
import type { Explanation } from "./explain";

export type Draft = {
  mode: SolverMode;
  input: string;
  input2: string;
  variable: string;
  angle: "rad" | "deg";
  lower: string;
  upper: string;
  matrixOp: MatrixOp;
};

export type HistoryEntry = {
  id: string;
  at: number;
  draft: Draft;
  inputLatex: string;
  resultLatex: string;
  resultText: string;
  steps: Step[];
  explanation?: Explanation;
};

const HISTORY_KEY = "solver.history.v1";
const BOOKMARK_KEY = "solver.bookmarks.v1";
const THEME_KEY = "solver-theme";
const LANGUAGE_KEY = "solver-language";
const VIEW_PREFERENCE_KEY = "solver-view-preference";

export type ViewPreference = "phone" | "desktop";

export function loadViewPreference(): ViewPreference | null {
  try {
    const value = localStorage.getItem(VIEW_PREFERENCE_KEY);
    return value === "phone" || value === "desktop" ? value : null;
  } catch {
    return null;
  }
}

export function saveViewPreference(preference: ViewPreference) {
  try {
    localStorage.setItem(VIEW_PREFERENCE_KEY, preference);
  } catch {
    /* private mode */
  }
}

export type AppLanguage = "en" | "ta" | "hi";

export function loadLanguage(): AppLanguage {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    return value === "ta" || value === "hi" || value === "en" ? value : "en";
  } catch {
    return "en";
  }
}

export function saveLanguage(language: AppLanguage) {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    /* private mode */
  }
}

export const emptyDraft = (): Draft => ({
  mode: "solve",
  input: "",
  input2: "",
  variable: "x",
  angle: "rad",
  lower: "",
  upper: "",
  matrixOp: "det",
});

export function signature(draft: Draft): string {
  return [
    draft.mode,
    draft.input.trim(),
    draft.input2.trim(),
    draft.variable.trim(),
    draft.angle,
    draft.lower.trim(),
    draft.upper.trim(),
    draft.matrixOp,
  ].join("|");
}

export function loadHistory(): HistoryEntry[] {
  return readJson<HistoryEntry[]>(HISTORY_KEY, []).filter(isEntry).slice(0, 40);
}

export function saveHistory(entries: HistoryEntry[]) {
  writeJson(HISTORY_KEY, entries.slice(0, 40));
}

export function loadBookmarks(): string[] {
  return readJson<string[]>(BOOKMARK_KEY, []).filter((id) => typeof id === "string");
}

export function saveBookmarks(ids: string[]) {
  writeJson(BOOKMARK_KEY, ids);
}

export function loadTheme(): "light" | "dark" | null {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme: "light" | "dark") {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* private mode */
  }
}

function isEntry(value: HistoryEntry): boolean {
  return Boolean(value && typeof value.id === "string" && value.draft && typeof value.resultText === "string");
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode */
  }
}
