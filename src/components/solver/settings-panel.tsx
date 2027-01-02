import { Monitor, Smartphone } from "lucide-react";
import { useSolver } from "./state";

export function SettingsPanel() {
  const { language, setLanguage, viewPreference, setViewPreference, t } = useSolver();

  return (
    <div className="grid gap-4">
      <section className="rise glass grid gap-3 p-4 sm:p-5">
        <div>
          <p className="text-xs font-semibold tracking-wide text-accent uppercase">{t("settings")}</p>
          <h2 className="mt-1 font-display text-3xl italic">{t("viewPreference")}</h2>
          <p className="mt-2 text-sm text-muted">{t("currentView")}: {viewPreference === "desktop" ? t("desktopView") : t("phoneView")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" aria-pressed={viewPreference === "phone"} className={"press glass grid min-h-32 content-center justify-items-center gap-2 p-4 text-center " + (viewPreference === "phone" ? "border-2 border-accent" : "")} onClick={() => setViewPreference("phone")}>
            <Smartphone className="size-7 text-accent" aria-hidden="true" />
            <span className="font-semibold">{t("phoneView")}</span>
            <span className="text-sm text-muted">{t("phoneViewDescription")}</span>
          </button>
          <button type="button" aria-pressed={viewPreference === "desktop"} className={"press glass grid min-h-32 content-center justify-items-center gap-2 p-4 text-center " + (viewPreference === "desktop" ? "border-2 border-accent" : "")} onClick={() => setViewPreference("desktop")}>
            <Monitor className="size-7 text-accent" aria-hidden="true" />
            <span className="font-semibold">{t("desktopView")}</span>
            <span className="text-sm text-muted">{t("desktopViewDescription")}</span>
          </button>
        </div>
      </section>

      <section className="rise glass grid gap-3 p-4 sm:p-5">
        <h3 className="font-display text-2xl italic">{t("language")}</h3>
        <label className="grid gap-2 text-sm font-medium">
          {t("chooseLanguage")}
          <select className="field" value={language} onChange={(event) => setLanguage(event.target.value as "en" | "ta" | "hi")}>
            <option value="en">English</option>
            <option value="ta">தமிழ்</option>
            <option value="hi">हिन्दी</option>
          </select>
        </label>
      </section>
    </div>
  );
}