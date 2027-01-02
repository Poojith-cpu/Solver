import { BookOpen, CircleHelp, History, Moon, Sigma, Sun, Languages } from "lucide-react";
import { saveTheme } from "@/lib/solver/storage";
import { FormulaPanel } from "./formula-panel";
import { HelpPanel } from "./help-panel";
import { HistoryPanel } from "./history-panel";
import { SolvePanel } from "./solve-panel";
import { SolverProvider, useSolver, type TabId } from "./state";

const TABS: { id: TabId; label: string; icon: typeof Sigma }[] = [
  { id: "solve", label: "solve", icon: Sigma },
  { id: "formulas", label: "formulas", icon: BookOpen },
  { id: "history", label: "history", icon: History },
  { id: "help", label: "helpTab", icon: CircleHelp },
];

export function SolverApp() {
  return (
    <SolverProvider>
      <Shell />
    </SolverProvider>
  );
}

function Shell() {
  const { tab, setTab, online, language, setLanguage, t } = useSolver();

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    saveTheme(next);
  }

  return (
    <div className="relative z-10 mx-auto min-h-dvh w-full max-w-5xl px-4 pt-4">
      <header className="sticky top-3 z-20">
        <div className="glass flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="font-display text-3xl leading-none font-semibold italic">Solver</h1>
            <p className="mt-1 text-sm text-muted">{t("tagline")}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs font-semibold tracking-wide text-muted uppercase sm:inline">
              {online === false ? t("offline") : online === true ? t("online") : ""}
            </span>
            <button
              type="button"
              className={`help-launch press ${tab === "help" ? "is-on" : ""}`}
              onClick={() => setTab("help")}
              aria-pressed={tab === "help"}
              aria-label="Open help and see what each tab solves"
            >
              <span className="help-mark" aria-hidden="true">
                ?
              </span>
              {t("help")}
            </button>
            <label className="flex items-center gap-1 rounded-full border border-line px-2 text-xs" aria-label={t("language")}>
              <Languages className="size-4" aria-hidden="true" />
              <select className="bg-transparent py-2 outline-none" value={language} onChange={(event) => setLanguage(event.target.value as "en" | "ta" | "hi")} aria-label={t("chooseLanguage")}>
                <option value="en">English</option>
                <option value="ta">தமிழ்</option>
                <option value="hi">हिन्दी</option>
              </select>
            </label>
            <button
              type="button"
              className="press glass grid size-11 place-items-center rounded-full"
              onClick={toggleTheme}
              aria-label="Switch light or dark glass theme"
            >
              <Sun className="icon-sun size-5" aria-hidden="true" />
              <Moon className="icon-moon size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="page-pad pt-4">
        {tab === "solve" ? <SolvePanel /> : null}
        {tab === "formulas" ? <FormulaPanel /> : null}
        {tab === "history" ? <HistoryPanel /> : null}
        {tab === "help" ? <HelpPanel /> : null}
      </main>

      <nav className="nav-dock glass" aria-label="Primary">
        {TABS.map((item) => {
          const Icon = item.icon;
          const on = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`press flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[0.7rem] leading-none font-semibold sm:text-xs ${on ? "bg-fg text-bg" : "text-fg"}`}
              aria-current={on ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <Icon className="size-4" aria-hidden="true" />
              {t(item.label)}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
