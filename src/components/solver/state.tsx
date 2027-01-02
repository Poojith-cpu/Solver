import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { solveProblem, looksLikeProse, type SolverSuccess } from "@/lib/solver/engine";
import { translate } from "@/lib/solver/i18n";
import { explainSolution, type Explanation } from "@/lib/solver/explain";
import { translateWordProblem } from "@/lib/solver/translate";
import {
  emptyDraft,
  loadLanguage,
  saveLanguage,
  loadViewPreference,
  saveViewPreference,
  type ViewPreference,
  type AppLanguage,
  loadBookmarks,
  loadHistory,
  saveBookmarks,
  saveHistory,
  signature,
  type Draft,
  type HistoryEntry,
} from "@/lib/solver/storage";

export type TabId = "solve" | "formulas" | "history" | "help" | "settings";

type SolverContextValue = {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  viewPreference: ViewPreference | null;
  setViewPreference: (preference: ViewPreference) => void;
  t: (key: string) => string;
  tab: TabId;
  setTab: (tab: TabId) => void;
  draft: Draft;
  patchDraft: (patch: Partial<Draft>) => void;
  result: SolverSuccess | null;
  error: string | null;
  history: HistoryEntry[];
  bookmarks: string[];
  explanation: Explanation | null;
  explainError: string | null;
  explaining: boolean;
  online: boolean | null;
  ready: boolean;
  solve: () => Promise<void>;
  explain: () => Promise<void>;
  toggleBookmark: (id: string) => void;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
  openHistory: (entry: HistoryEntry) => void;
};

const SolverContext = createContext<SolverContextValue | null>(null);

export function SolverProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<TabId>("solve");
  const [language, setLanguageState] = useState<AppLanguage>("en");
  const [viewPreference, setViewPreferenceState] = useState<ViewPreference | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [result, setResult] = useState<SolverSuccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLanguageState(loadLanguage());
    setViewPreferenceState(loadViewPreference());
    setHistory(loadHistory());
    setBookmarks(loadBookmarks());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveLanguage(language);
  }, [language, ready]);

  useEffect(() => {
    if (!ready || !viewPreference) return;
    saveViewPreference(viewPreference);
  }, [viewPreference, ready]);

  useEffect(() => {
    if (!ready) return;
    saveHistory(history);
  }, [history, ready]);

  useEffect(() => {
    if (!ready) return;
    saveBookmarks(bookmarks);
  }, [bookmarks, ready]);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const setLanguage = useCallback((next: AppLanguage) => setLanguageState(next), []);
  const setViewPreference = useCallback((next: ViewPreference) => setViewPreferenceState(next), []);
  const t = useCallback((key: string) => translate(language, key), [language]);

  const patchDraft = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setResult(null);
    setError(null);
    setExplanation(null);
    setExplainError(null);
  }, []);

  const explainProse = useCallback(async (current: Draft) => {
    setExplaining(true);
    setError(null);
    setExplainError(null);
    try {
      const response = await explainSolution({
        data: {
          mode: current.mode,
          input: current.input,
          unsolved: true,
          input2: current.input2,
          variable: current.variable,
          angle: current.angle,
          lower: current.lower,
          upper: current.upper,
          matrixOp: current.matrixOp,
        },
      });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      const written = response.explanation;
      setResult({
        ok: true,
        mode: current.mode,
        inputLatex: "",
        resultLatex: written.answerLatex ?? "",
        resultText: written.answer,
        steps: [],
      });
      setExplanation(written);
      const sig = signature(current);
      const entry: HistoryEntry = {
        id: `${Date.now()}`,
        at: Date.now(),
        draft: { ...current },
        inputLatex: "",
        resultLatex: written.answerLatex ?? "",
        resultText: written.answer,
        steps: [],
        explanation: written,
      };
      setHistory((items) => [entry, ...items.filter((item) => signature(item.draft) !== sig)].slice(0, 40));
    } catch {
      setError("You're offline or the explanation service could not be reached.");
    } finally {
      setExplaining(false);
    }
  }, []);

  const solve = useCallback(async () => {
    let request = {
      mode: draft.mode,
      input: draft.input,
      input2: draft.input2,
      variable: draft.variable,
      angle: draft.angle,
      lower: draft.lower,
      upper: draft.upper,
      matrixOp: draft.matrixOp,
    } as const;

    if (draft.mode === "word") {
      if (!draft.input.trim()) {
        setError("Describe the maths problem in plain English first.");
        return;
      }
      const local = solveProblem({ ...request, mode: "solve" });
      if (local.ok) {
        request = { ...request, mode: "solve" };
      } else if (local.parsed) {
        setError(local.error);
        return;
      } else if (typeof navigator !== "undefined" && !navigator.onLine) {
        setError("This wording isn't recognised on this device, and Word Problem mode needs an internet connection.");
        return;
      } else {
        setExplaining(true);
        setError(null);
        try {
          const translated = await translateWordProblem({ data: { prompt: draft.input } });
          if (!translated.ok) {
            setError(translated.error);
            return;
          }
          request = {
            ...request,
            mode: translated.translation.mode,
            input: translated.translation.input,
            variable: translated.translation.variable,
          };
        } catch {
          setError("The word-problem service could not be reached. Please try again.");
          return;
        } finally {
          setExplaining(false);
        }
      }
    }

    const next = solveProblem(request);
    if (!next.ok) {
      setResult(null);
      setExplanation(null);
      setExplainError(null);
      if (next.parsed !== true && draft.mode !== "word" && looksLikeProse(draft.input)) {
        const connected = typeof navigator !== "undefined" && navigator.onLine;
        if (!connected) {
          setError("This word problem needs an internet connection. The on-device solver didn't recognise its wording.");
          return;
        }
        void explainProse(draft);
        return;
      }
      setError(next.error);
      return;
    }
    setResult(next);
    setError(null);
    setExplainError(null);
    const sig = signature(draft);
    const previous = history.find((entry) => signature(entry.draft) === sig);
    setExplanation(previous?.explanation ?? null);
    const entry: HistoryEntry = {
      id: previous?.id ?? `${Date.now()}`,
      at: Date.now(),
      draft: { ...draft },
      inputLatex: next.inputLatex,
      resultLatex: next.resultLatex,
      resultText: next.resultText,
      steps: next.steps,
      explanation: previous?.explanation,
    };
    setHistory((current) => [entry, ...current.filter((item) => signature(item.draft) !== sig)].slice(0, 40));
  }, [draft, explainProse, history]);

  const explain = useCallback(async () => {
    if (!result || explaining) return;
    setExplaining(true);
    setExplainError(null);

    const saveExplanation = (written: Explanation) => {
      setExplanation(written);
      const sig = signature(draft);
      setHistory((current) =>
        current.map((entry) =>
          signature(entry.draft) === sig ? { ...entry, explanation: written } : entry,
        ),
      );
    };

    const localExplanation = (): Explanation => ({
      given: draft.input,
      goal: "Understand how the verified answer is obtained.",
      rules: [],
      steps: result.steps.map((step) => ({
        why: step.title,
        work: step.detail,
        ...(step.latex ? { latex: step.latex } : {}),
      })),
      answer: result.resultText,
      answerLatex: result.resultLatex || undefined,
      check: "The answer shown above is the solver's result. Substitute it into the original problem when possible.",
    });

    try {
      if (online === true) {
        const response = await explainSolution({
          data: {
            mode: draft.mode,
            input: draft.input,
            input2: draft.input2,
            variable: draft.variable,
            angle: draft.angle,
            lower: draft.lower,
            upper: draft.upper,
            matrixOp: draft.matrixOp,
            resultText: result.resultText,
            resultLatex: result.resultLatex,
            steps: result.steps.map((step) => ({
              title: step.title,
              detail: step.detail,
              latex: step.latex,
            })),
          },
        });
        if (response.ok) {
          saveExplanation(response.explanation);
          return;
        }
        if (result.steps.length === 0) {
          setExplainError(response.error);
          return;
        }
      }
      if (result.steps.length > 0) {
        saveExplanation(localExplanation());
        setExplainError(online === false ? "Showing the on-device derivation because the written explanation service is offline." : null);
      } else {
        setExplainError("A written explanation needs the online service. Please check the connection and try again.");
      }
    } catch {
      if (result.steps.length > 0) {
        saveExplanation(localExplanation());
        setExplainError("Showing the on-device derivation because the written explanation service could not be reached.");
      } else {
        setExplainError("The explanation service could not be reached. Please try again.");
      }
    } finally {
      setExplaining(false);
    }
  }, [draft, explaining, online, result]);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarks((current) => (current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]));
  }, []);

  const removeHistory = useCallback((id: string) => {
    setHistory((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const openHistory = useCallback((entry: HistoryEntry) => {
    setDraft(entry.draft);
    setResult({
      ok: true,
      mode: entry.draft.mode,
      inputLatex: entry.inputLatex,
      resultLatex: entry.resultLatex,
      resultText: entry.resultText,
      steps: entry.steps,
    });
    setExplanation(entry.explanation ?? null);
    setError(null);
    setExplainError(null);
    setTab("solve");
  }, []);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      viewPreference,
      setViewPreference,
      t,
      tab,
      setTab,
      draft,
      patchDraft,
      result,
      error,
      history,
      bookmarks,
      explanation,
      explainError,
      explaining,
      online,
      ready,
      solve,
      explain,
      toggleBookmark,
      removeHistory,
      clearHistory,
      openHistory,
    }),
    [
      language,
      setLanguage,
      viewPreference,
      setViewPreference,
      t,
      tab,
      draft,
      patchDraft,
      result,
      error,
      history,
      bookmarks,
      explanation,
      explainError,
      explaining,
      online,
      ready,
      solve,
      explain,
      toggleBookmark,
      removeHistory,
      clearHistory,
      openHistory,
    ],
  );

  return <SolverContext.Provider value={value}>{children}</SolverContext.Provider>;
}

export function useSolver() {
  const value = useContext(SolverContext);
  if (!value) throw new Error("Solver UI is outside its provider.");
  return value;
}
