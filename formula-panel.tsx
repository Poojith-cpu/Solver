import { useEffect, useMemo, useState } from "react";
import { Search, Star, X } from "lucide-react";
import { CATEGORIES, FORMULAS, type Formula, type FormulaResult } from "@/lib/solver/formulas";
import { useSolver } from "./state";
import { Tex } from "./tex";

export function FormulaPanel() {
  const { bookmarks, toggleBookmark } = useSolver();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number] | "All">("All");
  const [active, setActive] = useState<Formula | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return FORMULAS.filter((formula) => {
      if (category !== "All" && formula.category !== category) return false;
      if (!needle) return true;
      return `${formula.name} ${formula.description} ${formula.category}`.toLowerCase().includes(needle);
    });
  }, [category, query]);

  return (
    <div className="grid gap-4">
      <section className="rise glass grid gap-3 p-4">
        <label className="relative block">
          <span className="sr-only">Search formulas</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            className="field search"
            value={query}
            placeholder="Search area, sine, combinations…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="scroll-x" role="tablist" aria-label="Formula categories">
          {(["All", ...CATEGORIES] as const).map((item) => {
            const on = item === category;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={on}
                className={`press min-h-11 shrink-0 rounded-full px-4 text-sm font-medium ${on ? "bg-fg text-bg" : ""}`}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            );
          })}
        </div>
      </section>

      {visible.length === 0 ? (
        <section className="glass p-4">
          <h2 className="font-display text-2xl italic">No formula matches</h2>
          <p className="mt-1 text-sm text-muted">Try a shorter word, or switch the category back to All.</p>
        </section>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {visible.map((formula, index) => {
            const saved = bookmarks.includes(formula.id);
            return (
              <li key={formula.id} className={index < 4 ? `rise d${Math.min(index + 1, 3)}` : undefined}>
                <article className="glass p-4">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" className="grid min-w-0 flex-1 gap-2 text-left" onClick={() => setActive(formula)}>
                      <p className="text-xs font-semibold tracking-wide text-accent uppercase">{formula.category}</p>
                      <h2 className="text-lg font-semibold">{formula.name}</h2>
                      <Tex tex={formula.latex} display />
                      <p className="text-sm text-muted">{formula.description}</p>
                      <span className="text-sm font-semibold">Plug & calculate</span>
                    </button>
                    <button
                      type="button"
                      className="press grid size-11 shrink-0 place-items-center rounded-full border border-line"
                      aria-pressed={saved}
                      aria-label={saved ? `Remove ${formula.name} bookmark` : `Bookmark ${formula.name}`}
                      onClick={() => toggleBookmark(formula.id)}
                    >
                      <Star className={`size-5 ${saved ? "fill-accent text-accent" : ""}`} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {active ? <PlugSheet formula={active} saved={bookmarks.includes(active.id)} onClose={() => setActive(null)} /> : null}
    </div>
  );
}

function PlugSheet({ formula, saved, onClose }: { formula: Formula; saved: boolean; onClose: () => void }) {
  const { toggleBookmark } = useSolver();
  const [values, setValues] = useState<Record<string, string>>({});
  const [output, setOutput] = useState<FormulaResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function calculate() {
    try {
      setOutput(formula.compute(values));
      setError(null);
    } catch (caught) {
      setOutput(null);
      setError(caught instanceof Error ? caught.message : "Could not compute that.");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" className="sheet-scrim absolute inset-0" aria-label="Close calculator" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plug-title"
        className="glass relative z-10 max-h-[86dvh] w-full max-w-xl overflow-y-auto rounded-b-none p-5 sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide text-accent uppercase">{formula.category}</p>
            <h2 id="plug-title" className="font-display text-2xl italic">
              {formula.name}
            </h2>
          </div>
          <button type="button" className="press grid size-11 place-items-center rounded-full border border-line" onClick={onClose} aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3">
          <Tex tex={formula.latex} display />
        </div>
        <p className="mt-2 text-sm text-muted">{formula.description}</p>
        <div className={`mt-4 grid gap-3 ${formula.variables.length > 2 ? "sm:grid-cols-2" : ""}`}>
          {formula.variables.map((variable) => (
            <label key={variable.key} className={`grid gap-1 text-sm font-medium ${variable.wide ? "sm:col-span-2" : ""}`}>
              {variable.label}
              <input
                className="field"
                inputMode={variable.wide ? "text" : "decimal"}
                placeholder={variable.placeholder}
                value={values[variable.key] ?? ""}
                onChange={(event) => setValues((current) => ({ ...current, [variable.key]: event.target.value }))}
              />
            </label>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button type="button" className="press min-h-12 flex-1 rounded-full bg-fg text-base font-semibold text-bg" onClick={calculate}>
            Calculate
          </button>
          <button
            type="button"
            className="press grid size-12 place-items-center rounded-full border border-line"
            aria-pressed={saved}
            aria-label={saved ? "Remove bookmark" : "Bookmark formula"}
            onClick={() => toggleBookmark(formula.id)}
          >
            <Star className={`size-5 ${saved ? "fill-accent text-accent" : ""}`} aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <p className="mt-3 text-sm text-muted" role="alert">
            {error}
          </p>
        ) : null}
        {output ? (
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-sm font-semibold text-accent">Result, worked on this device</p>
            <Tex tex={output.latex} display />
            <p className="text-sm text-muted">{output.text}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
