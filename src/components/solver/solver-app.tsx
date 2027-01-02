import { useState } from "react";
import { BookOpen, CircleHelp, History, Moon, Sigma, Sun, Languages, Settings as SettingsIcon, Smartphone, Monitor } from "lucide-react";
import { saveTheme } from "@/lib/solver/storage";
import { FormulaPanel } from "./formula-panel";
import { HelpPanel } from "./help-panel";
import { HistoryPanel } from "./history-panel";
import { SolvePanel } from "./solve-panel";
import { SettingsPanel } from "./settings-panel";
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
  const { tab, setTab, online, language, setLanguage, viewPreference, setViewPreference, ready, t } = useSolver();
  const [settingsSpinning, setSettingsSpinning] = useState(false);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    saveTheme(next);
  }

  return (
    <div className={`solver-shell relative z-10 mx-auto min-h-dvh w-full px-3 pt-3 sm:px-5 sm:pt-5 lg:px-8 ${viewPreference === "desktop" ? "solver-view-desktop max-w-7xl" : "solver-view-phone max-w-xl"}`}>
      <header className="sticky top-2 z-20">
        <div className="glass grid gap-3 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-5 sm:py-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl leading-none font-semibold italic sm:text-3xl">Solver</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm text-muted">{t("tagline")}</p>
              <span className="text-[0.68rem] font-semibold tracking-wide text-muted uppercase sm:hidden">
                {online === false ? t("offline") : online === true ? t("online") : ""}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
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
              className="settings-launch press glass grid size-11 place-items-center rounded-full"
              aria-label={t("settings")}
              title={t("settings")}
              disabled={settingsSpinning}
              onClick={() => setSettingsSpinning(true)}
            >
              <SettingsIcon className={`settings-mark size-5 ${settingsSpinning ? "is-spinning" : ""}`} aria-hidden="true" onAnimationEnd={() => { setSettingsSpinning(false); setTab("settings"); }} />
            </button>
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

      <section className="glass mt-3 grid gap-1 px-4 py-3 sm:mt-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-6 sm:py-4" aria-label="Solver introduction">
        <p className="font-display text-xl font-semibold italic leading-tight sm:text-2xl">Not a simple calculator.</p>
        <p className="text-sm text-muted sm:max-w-xs sm:text-right sm:text-base">Solve problems. Understand every step. Learn with confidence.</p>
      </section>

      <main className="page-pad pt-3 sm:pt-5">
        {tab === "solve" ? <SolvePanel /> : null}
        {tab === "formulas" ? <FormulaPanel /> : null}
        {tab === "history" ? <HistoryPanel /> : null}
        {tab === "help" ? <HelpPanel /> : null}
        {tab === "settings" ? <SettingsPanel /> : null}
      </main>

      <nav className="nav-dock glass" aria-label="Primary">
        {TABS.map((item) => {
          const Icon = item.icon;
          const on = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`press flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.68rem] leading-none font-semibold sm:min-h-14 sm:rounded-2xl sm:text-xs ${on ? "bg-fg text-bg" : "text-fg"}`}
              aria-current={on ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <Icon className="size-[1.1rem] sm:size-4" aria-hidden="true" />
              {t(item.label)}
            </button>
          );
        })}
      </nav>

      {ready && !viewPreference ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="view-choice-title">
          <section className="glass w-full max-w-lg p-5 sm:p-7">
            <p className="text-xs font-semibold tracking-wide text-accent uppercase">{t("settings")}</p>
            <h2 id="view-choice-title" className="mt-2 font-display text-3xl italic">{t("chooseView")}</h2>
            <p className="mt-2 text-sm text-muted">{t("chooseOnceDescription")}</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button type="button" className="press glass grid min-h-36 content-center justify-items-center gap-2 p-4 text-center" onClick={() => setViewPreference("phone")}>
                <Smartphone className="size-8 text-accent" aria-hidden="true" />
                <span className="text-lg font-semibold">{t("phoneView")}</span>
                <span className="text-sm text-muted">{t("phoneViewDescription")}</span>
              </button>
              <button type="button" className="press glass grid min-h-36 content-center justify-items-center gap-2 p-4 text-center" onClick={() => setViewPreference("desktop")}>
                <Monitor className="size-8 text-accent" aria-hidden="true" />
                <span className="text-lg font-semibold">{t("desktopView")}</span>
                <span className="text-sm text-muted">{t("desktopViewDescription")}</span>
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
