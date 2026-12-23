import { useState } from "react";
import { Star, Trash2 } from "lucide-react";
import { formulaById } from "@/lib/solver/formulas";
import { useSolver } from "./state";
import { Tex } from "./tex";

export function HistoryPanel() {
  const { history, bookmarks, removeHistory, clearHistory, openHistory, toggleBookmark, ready } = useSolver();
  const [confirm, setConfirm] = useState(false);
  const saved = bookmarks.map((id) => formulaById(id)).filter((formula) => formula !== undefined);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className="rise glass p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl italic">Saved solutions</h2>
          {history.length > 0 ? (
            <button
              type="button"
              className="press min-h-11 rounded-full border border-line px-3 text-sm font-medium"
              onClick={() => {
                if (!confirm) {
                  setConfirm(true);
                  return;
                }
                clearHistory();
                setConfirm(false);
              }}
            >
              {confirm ? "Confirm clear" : "Clear"}
            </button>
          ) : null}
        </div>
        {!ready ? <p className="mt-2 text-sm text-muted">Opening saved work…</p> : null}
        {ready && history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Problems you solve are kept on this device, even offline.</p>
        ) : null}
        <ul className="mt-3 grid gap-3">
          {history.map((entry) => (
            <li key={entry.id} className="rounded-2xl border border-line p-3">
              <button type="button" className="grid w-full gap-1 text-left" onClick={() => openHistory(entry)}>
                <span className="text-xs font-semibold tracking-wide text-accent uppercase">
                  {entry.draft.mode} · {formatWhen(entry.at)}
                </span>
                <Tex tex={entry.inputLatex || entry.draft.input} />
                <span className="text-sm font-medium">{entry.resultText}</span>
              </button>
              <button
                type="button"
                className="press mt-2 inline-flex min-h-11 items-center gap-2 text-sm text-muted"
                onClick={() => removeHistory(entry.id)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rise d1 glass p-4">
        <h2 className="font-display text-2xl italic">Bookmarks</h2>
        {saved.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Star a formula and it stays in this list.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {saved.map((formula) => (
              <li key={formula.id} className="flex items-start justify-between gap-3 rounded-2xl border border-line p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wide text-accent uppercase">{formula.category}</p>
                  <p className="font-semibold">{formula.name}</p>
                  <Tex tex={formula.latex} display />
                </div>
                <button
                  type="button"
                  className="press grid size-11 shrink-0 place-items-center rounded-full border border-line"
                  aria-label={`Remove ${formula.name} bookmark`}
                  onClick={() => toggleBookmark(formula.id)}
                >
                  <Star className="size-5 fill-accent text-accent" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatWhen(at: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}
