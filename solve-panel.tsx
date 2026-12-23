import { useRef, useState } from "react";
import { ListOrdered, WifiOff } from "lucide-react";
import type { MatrixOp, SolverMode } from "@/lib/solver/engine";
import { useSolver } from "./state";
import { Tex } from "./tex";

const MODES: { id: SolverMode; label: string; hint: string }[] = [
  { id: "calculate", label: "Calculate", hint: "Numbers, fractions, powers, and trig." },
  { id: "simplify", label: "Simplify", hint: "Tidy an expression." },
  { id: "expand", label: "Expand", hint: "Expand algebraic identities and brackets, then collect like terms." },
  { id: "solve", label: "Solve", hint: "An equation in one variable." },
  { id: "factor", label: "Factor", hint: "Factor a polynomial." },
  { id: "derivative", label: "Derivative", hint: "Differentiate with respect to the variable." },
  { id: "integral", label: "Integral", hint: "Leave bounds empty for + C." },
  { id: "matrix", label: "Matrix", hint: "Use rows like [[1, 2], [3, 4]]." },
  { id: "word", label: "Word Problem", hint: "Describe a maths problem in plain English." },
];

const MATRIX_OPS: { id: MatrixOp; label: string }[] = [
  { id: "det", label: "Det" },
  { id: "inv", label: "Inverse" },
  { id: "transpose", label: "Transpose" },
  { id: "trace", label: "Trace" },
  { id: "add", label: "Add" },
  { id: "multiply", label: "Multiply" },
];

const EXAMPLES: { label: string; input: string; mode: SolverMode; angle?: "rad" | "deg" }[] = [
  { label: "(2+3)×4", input: "(2+3)*4", mode: "calculate" },
  { label: "1/2 + 1/3", input: "1/2+1/3", mode: "calculate" },
  { label: "sin(30°)", input: "sin(30)", mode: "calculate", angle: "deg" },
  { label: "2x+3=11", input: "2x+3=11", mode: "solve" },
  { label: "x²−5x+6=0", input: "x^2-5x+6=0", mode: "solve" },
  { label: "2x²−2√6x+3=0", input: "2x^2-2*sqrt(6)*x+3=0", mode: "solve" },
  { label: "factor", input: "x^2-5x+6", mode: "factor" },
  { label: "(a+b)²", input: "(a+b)^2", mode: "expand" },
  { label: "d/dx", input: "x^3+2x", mode: "derivative" },
  { label: "∫ x²", input: "x^2", mode: "integral" },
  { label: "sin²+cos²", input: "sin(x)^2+cos(x)^2", mode: "simplify" },
  {
    label: "Time & work",
    input: "If 6 men can complete a work in 10 days, how many days will 15 men take?",
    mode: "word",
  },
];

type Key =
  | { label: string; aria: string; insert: string; cursor?: number }
  | { label: string; aria: string; kind: "del" | "var" | "integral" | "sum" };

const KEYS: Key[] = [
  { label: "7", aria: "7", insert: "7" },
  { label: "8", aria: "8", insert: "8" },
  { label: "9", aria: "9", insert: "9" },
  { label: "÷", aria: "divide", insert: "/" },
  { label: "4", aria: "4", insert: "4" },
  { label: "5", aria: "5", insert: "5" },
  { label: "6", aria: "6", insert: "6" },
  { label: "×", aria: "multiply", insert: "*" },
  { label: "1", aria: "1", insert: "1" },
  { label: "2", aria: "2", insert: "2" },
  { label: "3", aria: "3", insert: "3" },
  { label: "−", aria: "minus", insert: "-" },
  { label: "0", aria: "0", insert: "0" },
  { label: ".", aria: "decimal", insert: "." },
  { label: "^", aria: "power", insert: "^" },
  { label: "+", aria: "plus", insert: "+" },
  { label: "(", aria: "open parenthesis", insert: "(" },
  { label: ")", aria: "close parenthesis", insert: ")" },
  { label: "√", aria: "square root", insert: "sqrt()", cursor: 5 },
  { label: "π", aria: "pi", insert: "pi" },
  { label: "sin", aria: "sine", insert: "sin(" },
  { label: "cos", aria: "cosine", insert: "cos(" },
  { label: "tan", aria: "tangent", insert: "tan(" },
  { label: "ln", aria: "natural log", insert: "log(" },
  { label: "log", aria: "log base 10", insert: "log10(" },
  { label: "x²", aria: "squared", insert: "^2" },
  { label: "xⁿ", aria: "to the power", insert: "^" },
  { label: "a/b", aria: "fraction", insert: "()/()", cursor: 1 },
  { label: "|x|", aria: "absolute value", insert: "abs()", cursor: 4 },
  { label: "x", aria: "variable", kind: "var" },
  { label: "=", aria: "equals", insert: "=" },
  { label: "!", aria: "factorial", insert: "!" },
  { label: "∫", aria: "integral mode", kind: "integral" },
  { label: "∑", aria: "sum hint", kind: "sum" },
  { label: "e", aria: "euler number", insert: "e" },
  { label: "⌫", aria: "backspace", kind: "del" },
];

export function SolvePanel() {
  const { draft, patchDraft, result, error, solve, explanation, explainError, explaining, explain, online } =
    useSolver();
  const field = useRef<HTMLTextAreaElement>(null);
  const [keypad, setKeypad] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const mode = MODES.find((item) => item.id === draft.mode) ?? MODES[0];
  const showEquationHint = draft.mode === "calculate" && draft.input.includes("=");

  function insert(snippet: string, cursor?: number) {
    const el = field.current;
    const start = el?.selectionStart ?? draft.input.length;
    const end = el?.selectionEnd ?? draft.input.length;
    const next = draft.input.slice(0, start) + snippet + draft.input.slice(end);
    patchDraft({ input: next });
    const caret = start + (cursor ?? snippet.length);
    requestAnimationFrame(() => {
      const node = field.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(caret, caret);
    });
  }

  function backspace() {
    const el = field.current;
    const start = el?.selectionStart ?? draft.input.length;
    const end = el?.selectionEnd ?? draft.input.length;
    if (start !== end) {
      const next = draft.input.slice(0, start) + draft.input.slice(end);
      patchDraft({ input: next });
      requestAnimationFrame(() => field.current?.setSelectionRange(start, start));
      return;
    }
    if (start === 0) return;
    const next = draft.input.slice(0, start - 1) + draft.input.slice(end);
    patchDraft({ input: next });
    requestAnimationFrame(() => field.current?.setSelectionRange(start - 1, start - 1));
  }

  function onKey(key: Key) {
    setHint(null);
    if ("kind" in key) {
      if (key.kind === "del") backspace();
      if (key.kind === "var") insert(draft.variable || "x");
      if (key.kind === "integral") patchDraft({ mode: "integral" });
      if (key.kind === "sum") {
        setHint("Write a sum as ordinary addition. A symbolic sigma sign is not in the offline engine.");
      }
      return;
    }
    insert(key.insert, key.cursor);
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
      <section className="rise glass p-3">
        <div className="scroll-x px-1 pb-1" role="tablist" aria-label="Operation">
          {MODES.map((item) => {
            const on = item.id === draft.mode;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={`press min-h-11 shrink-0 rounded-full px-4 text-sm font-medium ${on ? "bg-fg text-bg" : "text-fg"}`}
                onClick={() => patchDraft({ mode: item.id })}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <p className="px-2 pt-2 text-sm text-muted">{mode.hint}</p>
      </section>

      <section className="rise d1 glass grid gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {draft.mode !== "matrix" && draft.mode !== "calculate" ? (
            <label className="grid gap-1 text-sm text-muted">
              Variable
              <input
                className="field compact"
                value={draft.variable}
                maxLength={8}
                onChange={(event) => patchDraft({ variable: event.target.value })}
                aria-label="Variable"
              />
            </label>
          ) : null}
          {draft.mode === "calculate" ? (
            <div className="flex rounded-full border border-line p-1" role="group" aria-label="Angle unit">
              {(["rad", "deg"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  className={`press min-h-11 rounded-full px-4 text-sm font-medium ${draft.angle === unit ? "bg-fg text-bg" : ""}`}
                  onClick={() => patchDraft({ angle: unit })}
                >
                  {unit === "rad" ? "Radians" : "Degrees"}
                </button>
              ))}
            </div>
          ) : null}
          {draft.mode === "integral" ? (
            <div className="flex flex-1 gap-2">
              <label className="grid flex-1 gap-1 text-sm text-muted">
                Lower
                <input
                  className="field"
                  value={draft.lower}
                  placeholder="0"
                  onChange={(event) => patchDraft({ lower: event.target.value })}
                />
              </label>
              <label className="grid flex-1 gap-1 text-sm text-muted">
                Upper
                <input
                  className="field"
                  value={draft.upper}
                  placeholder="2"
                  onChange={(event) => patchDraft({ upper: event.target.value })}
                />
              </label>
            </div>
          ) : null}
        </div>

        {draft.mode === "matrix" ? (
          <div className="scroll-x" role="group" aria-label="Matrix operation">
            {MATRIX_OPS.map((op) => (
              <button
                key={op.id}
                type="button"
                className={`press shrink-0 rounded-full px-3 py-2 text-sm ${draft.matrixOp === op.id ? "bg-fg text-bg" : "border border-line"}`}
                onClick={() => patchDraft({ matrixOp: op.id })}
              >
                {op.label}
              </button>
            ))}
          </div>
        ) : null}

        <label className="grid gap-2 text-sm font-medium">
          {draft.mode === "matrix" ? "Matrix" : draft.mode === "word" ? "Describe the word problem" : "Problem"}
          <textarea
            ref={field}
            className="field tall resize-none font-medium"
            value={draft.input}
            placeholder={draft.mode === "matrix" ? "[[1, 2], [3, 4]]" : draft.mode === "word" ? "e.g. 10 persons can finish a job in 10 days. How long will 5 persons take?" : "Try 2x+3=11"}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(event) => patchDraft({ input: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                solve();
              }
            }}
          />
        </label>

        {draft.mode === "expand" ? (
          <div className="grid gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Try an identity</p>
            <div className="flex flex-wrap gap-2">
              {["(a+b)^2", "(a-b)^2", "(a+b)*(a-b)", "(x+a)*(x+b)", "(a+b+c)^2", "(a+b)^3", "(a-b)^3"].map((example) => (
                <button key={example} type="button" className="press rounded-full border border-line px-3 py-2 text-xs" onClick={() => patchDraft({ input: example })}>{example}</button>
              ))}
            </div>
          </div>
        ) : null}

        {draft.mode === "matrix" && (draft.matrixOp === "add" || draft.matrixOp === "multiply") ? (
          <label className="grid gap-2 text-sm font-medium">
            Second matrix
            <textarea
              className="field tall resize-none"
              value={draft.input2}
              placeholder="[[5, 6], [7, 8]]"
              rows={2}
              spellCheck={false}
              onChange={(event) => patchDraft({ input2: event.target.value })}
            />
          </label>
        ) : null}

        {showEquationHint ? (
          <p className="text-sm text-muted">
            This looks like an equation.{" "}
            <button type="button" className="font-semibold text-accent" onClick={() => patchDraft({ mode: "solve" })}>
              Switch to Solve
            </button>
          </p>
        ) : null}

        <div className="scroll-x">
          {EXAMPLES.map((example) => (
            <button
              key={example.label + example.input}
              type="button"
              className="press min-h-11 shrink-0 rounded-full border border-line px-3 text-sm"
              onClick={() =>
                patchDraft({
                  mode: example.mode,
                  input: example.input,
                  angle: example.angle ?? draft.angle,
                })
              }
            >
              {example.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            className="press min-h-12 flex-1 rounded-full bg-fg px-4 text-base font-semibold text-bg"
            onClick={() => void solve()}
            disabled={explaining}
          >
            {draft.mode === "word" && explaining ? "Translating…" : "Solve"}
          </button>
          <button
            type="button"
            className="press min-h-12 rounded-full border border-line px-4 text-sm font-medium"
            aria-expanded={keypad}
            onClick={() => setKeypad((open) => !open)}
          >
            {keypad ? "Hide keys" : "Keypad"}
          </button>
        </div>

        {keypad ? (
          <div className="grid grid-cols-4 gap-2">
            {KEYS.map((key) => (
              <button
                key={key.aria}
                type="button"
                aria-label={key.aria}
                className="press glass grid min-h-11 place-items-center rounded-2xl text-base font-medium"
                onClick={() => onKey(key)}
              >
                {key.label}
              </button>
            ))}
          </div>
        ) : null}
        {draft.mode === "word" ? (
          <p className="text-xs text-muted">
            Time-and-work questions are solved on this phone. Other word problems are translated online, then solved with the same steps.
          </p>
        ) : null}
        {hint ? <p className="text-sm text-muted">{hint}</p> : null}
      </section>
      </div>

      <div className="grid gap-4">
      {error ? (
        <section className="glass p-4" role="alert">
          <h2 className="font-display text-xl font-semibold">Could not solve that</h2>
          <p className="mt-1 text-sm text-muted">{error}</p>
        </section>
      ) : null}

      {result ? (
        <section className="rise d2 glass grid gap-4 p-4">
          <div>
            <p className="text-sm font-medium text-muted">Problem</p>
            {result.inputLatex ? <Tex tex={result.inputLatex} display /> : <p className="text-sm">{draft.input}</p>}
          </div>
          <div>
            <p className="text-sm font-medium text-accent">Answer</p>
            <div className="font-display text-2xl">
              {result.resultLatex ? <Tex tex={result.resultLatex} display /> : <p>{result.resultText}</p>}
            </div>
            {result.resultLatex ? <p className="text-sm text-muted">{result.resultText}</p> : null}
          </div>

          <div className="grid gap-3 border-t border-line pt-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Step-by-step explanation</h2>
                <p className="text-sm text-muted">
                  {result.steps.length === 0
                    ? "Prepared online, because this wording could not be read on this device."
                    : "Written only while you are online. The answer above stays on this device."}
                </p>
              </div>
              {online === false ? <WifiOff className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" /> : null}
            </div>

            {explanation ? <ExplanationView /> : null}

            {online === true ? (
              <button
                type="button"
                className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line px-4 text-sm font-semibold"
                onClick={() => void explain()}
                disabled={explaining}
              >
                <ListOrdered className="size-4" aria-hidden="true" />
                {explaining ? "Writing the explanation…" : explanation ? "Refresh explanation" : "Explain these steps"}
              </button>
            ) : (
              <p className="rounded-2xl bg-fg/5 px-3 py-3 text-sm text-muted">
                {online === false
                  ? "You're offline. Solving, formulas, and history still work. A written explanation waits until you're back online."
                  : "Checking your connection…"}
              </p>
            )}
            {explainError ? (
              <p className="text-sm text-muted" role="alert">
                {explainError}
              </p>
            ) : null}
          </div>

          {result.steps.length > 0 ? (
            <details className="border-t border-line pt-3" open={result.steps.some((step) => step.title === "Time and work")}>
              <summary className="cursor-pointer text-sm font-semibold">On-device derivation</summary>
              <ol className="mt-3 grid gap-3">
                {result.steps.map((step, index) => (
                  <li key={`${step.title}-${index}`} className="grid gap-1">
                    <p className="text-sm font-semibold">
                      {index + 1}. {step.title}
                    </p>
                    <p className="text-sm text-muted">{step.detail}</p>
                    {step.latex ? <Tex tex={step.latex} display /> : null}
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </section>
      ) : explaining ? (
        <section className="rise d2 glass p-4" aria-live="polite">
          <h2 className="font-display text-2xl italic">Writing the solution</h2>
          <p className="mt-1 text-sm text-muted">
            This wording isn't a number sentence the phone can solve, so a step-by-step explanation is being prepared online.
          </p>
        </section>
      ) : (
        <section className="rise d2 glass p-4">
          <h2 className="font-display text-2xl italic">Ready when you are</h2>
          <p className="mt-1 text-sm text-muted">
            Tap an example or type a problem. Arithmetic, equations, expansion, factoring, derivatives, integrals, and small matrices
            all run on this phone.
          </p>
        </section>
      )}
      </div>
    </div>
  );
}

function ExplanationView() {
  const { explanation } = useSolver();
  if (!explanation) return null;
  return (
    <div className="grid gap-4">
      <section>
        <h3 className="text-sm font-semibold text-accent">Given & Goal</h3>
        <p className="mt-1 text-sm">
          <span className="font-semibold">Given. </span>
          {explanation.given}
        </p>
        <p className="mt-1 text-sm">
          <span className="font-semibold">Goal. </span>
          {explanation.goal}
        </p>
      </section>
      {explanation.rules.length > 0 ? (
        <section>
          <h3 className="text-sm font-semibold text-accent">Formula / Rule Used</h3>
          <ul className="mt-2 grid gap-2">
            {explanation.rules.map((rule) => (
              <li key={rule.name}>
                <p className="text-sm font-semibold">{rule.name}</p>
                <p className="text-sm text-muted">{rule.statement}</p>
                {rule.latex ? <Tex tex={rule.latex} display /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {explanation.steps.length > 0 ? (
        <section>
          <h3 className="text-sm font-semibold text-accent">Step-by-Step Solution</h3>
          <ol className="mt-2 grid gap-3">
            {explanation.steps.map((step, index) => (
              <li key={`${step.why}-${index}`}>
                <p className="text-sm font-semibold">
                  {index + 1}. {step.why}
                </p>
                <p className="text-sm text-muted">{step.work}</p>
                {step.latex ? <Tex tex={step.latex} display /> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <section>
        <h3 className="text-sm font-semibold text-accent">Final Answer</h3>
        {explanation.answerLatex ? <Tex tex={explanation.answerLatex} display /> : null}
        <p className="text-sm">{explanation.answer}</p>
        <p className="mt-1 text-sm text-muted">Check: {explanation.check}</p>
      </section>
    </div>
  );
}
