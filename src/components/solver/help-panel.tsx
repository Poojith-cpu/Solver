import { BookOpen, History, Sigma, type LucideIcon } from "lucide-react";
import type { SolverMode } from "@/lib/solver/engine";
import { useSolver, type TabId } from "./state";

type Sample = { label: string; input: string; mode: SolverMode; angle?: "rad" | "deg" };

type Guide = {
  id: Exclude<TabId, "help">;
  title: string;
  icon: LucideIcon;
  blurb: string;
  sums: { name: string; detail: string }[];
  samples?: Sample[];
};

const GUIDES: Guide[] = [
  {
    id: "solve",
    title: "Solve",
    icon: Sigma,
    blurb: "Type a sum, pick the kind of work, and tap Solve. The answer and the steps stay on this phone.",
    sums: [
      { name: "Calculate", detail: "Whole numbers, fractions, powers, roots, and sine, cosine, or tangent. Example: 1/2 + 1/3 or sin(30°)." },
      { name: "Simplify", detail: "Tidies an expression. Example: sin²x + cos²x becomes 1, and 2x + 3x becomes 4x." },
      { name: "Expand", detail: "Opens brackets. Example: (a + b)² and (a − b)³." },
      { name: "Solve", detail: "Equations and inequalities in one letter. Example: 2x + 3 = 11, x² − 5x + 6 = 0, √x = 4, 2ˣ = 8, or |x| = 2." },
      { name: "Factor", detail: "Breaks a polynomial or a whole number into factors. Example: x² − 5x + 6 or 4x² − 9." },
      { name: "Derivative", detail: "Differentiates. Example: x³ + 2x, or sin(x²)." },
      { name: "Integral", detail: "Integrates. Leave the bounds empty for + C, or set them for a definite integral such as ∫ x² from 0 to 2." },
      { name: "Matrix", detail: "Determinant, inverse, transpose, trace, add, and multiply for small matrices such as [[1, 2], [3, 4]]." },
      { name: "Word Problem", detail: "Plain-English sums the phone knows: time and work, speed, profit and loss, percent, ratio, ages, and pipes. Other sentences can be explained online." },
    ],
    samples: [
      { label: "1/2 + 1/3", input: "1/2+1/3", mode: "calculate" },
      { label: "2x + 3 = 11", input: "2x+3=11", mode: "solve" },
      { label: "x² − 5x + 6", input: "x^2-5x+6", mode: "factor" },
    ],
  },
  {
    id: "formulas",
    title: "Formulas",
    icon: BookOpen,
    blurb: "A shelf of formulas. Search, open one, type the numbers, and it calculates offline. Star a card to keep it.",
    sums: [
      { name: "Algebra", detail: "Quadratic formula, difference of squares, binomial squares, slope, midpoint, sequences, and time and work." },
      { name: "Geometry", detail: "Pythagoras, circle area and circumference, triangle and rectangle area, distance, and volumes of a sphere or cylinder." },
      { name: "Trigonometry", detail: "Sine ratio, Pythagorean identity, double angle, law of sines, and law of cosines." },
      { name: "Calculus", detail: "Power rule for derivatives and integrals, product rule, chain rule, and integration by parts." },
      { name: "Probability & Statistics", detail: "Mean, simple probability, combinations, permutations, population standard deviation, and Bayes." },
    ],
  },
  {
    id: "history",
    title: "History",
    icon: History,
    blurb: "Everything you already solved, plus formulas you starred. It is stored on this device, so it works with no internet.",
    sums: [
      { name: "Saved solutions", detail: "Each solved sum is kept with its answer. Tap one to put it back in Solve." },
      { name: "Starred formulas", detail: "Formulas you star in Formulas appear here so you can open them again." },
      { name: "Remove or clear", detail: "You can delete one solution or clear the list. Starred formulas stay until you unstar them." },
    ],
  },
];

export function HelpPanel() {
  const { setTab, patchDraft } = useSolver();

  function trySample(sample: Sample) {
    patchDraft({ mode: sample.mode, input: sample.input, angle: sample.angle ?? "rad" });
    setTab("solve");
  }

  return (
    <div className="grid gap-4">
      <section className="rise glass p-4">
        <p className="text-xs font-semibold tracking-wide text-accent uppercase">Help</p>
        <h2 className="font-display text-3xl italic">What each tab solves</h2>
        <p className="mt-2 text-sm text-muted">
          The bar at the bottom has four tabs. Solve works out the sum. Formulas plugs numbers into a known rule. History keeps both. Help, this page, tells you which is which.
        </p>
      </section>

      {GUIDES.map((guide, index) => {
        const Icon = guide.icon;
        return (
          <section key={guide.id} className={`rise glass p-4 ${index === 0 ? "d1" : index === 1 ? "d2" : "d3"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="help-mark" aria-hidden="true">
                  <Icon className="size-4" />
                </span>
                <h3 className="font-display text-2xl italic">{guide.title}</h3>
              </div>
              <button
                type="button"
                className="press min-h-11 shrink-0 rounded-full bg-fg px-3 text-sm font-semibold text-bg"
                onClick={() => setTab(guide.id)}
              >
                Open
              </button>
            </div>
            <p className="mt-3 text-sm text-muted">{guide.blurb}</p>
            <ul className="mt-3 grid gap-2">
              {guide.sums.map((sum) => (
                <li key={sum.name} className="rounded-2xl border border-line px-3 py-2">
                  <p className="text-sm font-semibold">{sum.name}</p>
                  <p className="text-sm text-muted">{sum.detail}</p>
                </li>
              ))}
            </ul>
            {guide.samples ? (
              <div className="scroll-x mt-3" aria-label={`Try a ${guide.title} sum`}>
                {guide.samples.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    className="press min-h-11 shrink-0 rounded-full border border-line px-3 text-sm"
                    onClick={() => trySample(sample)}
                  >
                    Try {sample.label}
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}

      <section className="rise glass p-4">
        <h3 className="font-display text-2xl italic">Online and offline</h3>
        <p className="mt-2 text-sm text-muted">
          Solving, formulas, and history work with no connection. A written explanation of a sum that the phone does not already know needs the internet.
        </p>
      </section>
    </div>
  );
}
