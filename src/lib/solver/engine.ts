import { create, all, type MathNode } from "mathjs";
import {
  addPoly,
  addQ,
  contentLatex,
  degree,
  divQ,
  evalPolyNum,
  factorRationalPoly,
  isZeroPoly,
  isZeroQ,
  mulPoly,
  mulQ,
  negQ,
  polyLatex,
  polyMath,
  polyText,
  prettyNumeric,
  q,
  qLatex,
  qText,
  quadraticExact,
  renderLinearFactor,
  scalePoly,
  subPoly,
  subQ,
  texVar,
  toExactQ,
  trim,
  type Q,
} from "./rational.ts";
import { solveSpoken } from "./prose.ts";
import { factorExpression } from "./factorize.ts";

const math = create(all);

export type SolverMode =
  | "calculate"
  | "simplify"
  | "expand"
  | "solve"
  | "derivative"
  | "integral"
  | "factor"
  | "matrix"
  | "word";

export type MatrixOp = "det" | "inv" | "transpose" | "trace" | "multiply" | "add";

export type Step = { title: string; detail: string; latex?: string };

export type SolverSuccess = {
  ok: true;
  mode: SolverMode;
  inputLatex: string;
  resultLatex: string;
  resultText: string;
  steps: Step[];
};

export type SolverResult = SolverSuccess | { ok: false; error: string; parsed?: boolean };

export type SolverRequest = {
  mode: SolverMode;
  input: string;
  variable?: string;
  angle?: "rad" | "deg";
  lower?: string;
  upper?: string;
  matrixOp?: MatrixOp;
  input2?: string;
};

type MN = MathNode & {
  op?: string;
  fn?: { name?: string } | string;
  args?: MN[];
  name?: string;
  value?: unknown;
  content?: MN;
};

type Rat = { num: Q[]; den: Q[] };

const RESERVED = new Set(["pi", "e", "i", "deg", "true", "false"]);

const PEOPLE_NOUN =
  "men|man|people|persons|person|workers|worker|women|woman|boys|boy|girls|girl|labourers|laborers|labourer|laborer|employees|employee";
const TIME_NOUN = "weeks|week|days|day|hours|hour|hrs|hr|minutes|minute|mins|min|seconds|second|secs|sec";
const WORK_WORD = /\b(works?|jobs?|tasks?|finish(?:es|ed)?|complet(?:e|es|ed)|paint(?:s|ed|ing)?|dig(?:s|ging)?|build(?:s|ing)?|harvest(?:s|ing)?)\b/i;

export function looksLikeProse(raw: string): boolean {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length < 5) return false;
  return words.filter((word) => /[A-Za-z]{3,}/.test(word)).length >= 4;
}

export function solveProblem(req: SolverRequest): SolverResult {
  try {
    const asked = factorPhrase(req.input ?? "");
    const mode = asked ? "factor" : req.mode;
    const rawInput = asked ?? req.input ?? "";
    const spoken = solveSpoken(rawInput, mode) ?? solveWorkProblem(rawInput, mode);
    if (spoken) return spoken;
    const input = normalizeMath(rawInput);
    if (!input) return { ok: false, error: "Enter a maths expression to begin." };
    const variable = (req.variable || "x").trim() || "x";
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(variable) || RESERVED.has(variable)) {
      return { ok: false, error: "Use a letter such as x, y, or t for the variable." };
    }
    if (/^sum\(/.test(input)) {
      const summed = tryFiniteSum(input);
      if (summed) return summed;
    }
    const compare = splitCompare(input);
    if (compare && (req.mode === "solve" || req.mode === "word" || req.mode === "calculate")) return solveInequality(compare, variable);
    if ((mode === "solve" || mode === "word") && !/[<>=]/.test(input)) {
      try {
        if (freeVars(parse(input)).length === 0) return runCalculate(input, req.angle ?? "rad");
      } catch {
        /* keep going and report a parse error below */
      }
    }
    const advanced = tryAdvanced(input, variable);
    if (advanced) return advanced;
    switch (mode) {
      case "calculate":
        return runCalculate(input, req.angle ?? "rad");
      case "simplify":
        return runSimplify(input, variable);
      case "expand":
        return runExpand(input);
      case "solve":
        return runSolve(input, variable);
      case "derivative":
        return runDerivative(input, variable);
      case "integral":
        return runIntegral(input, variable, req.lower?.trim() ?? "", req.upper?.trim() ?? "");
      case "factor":
        return runFactor(input, variable);
      case "matrix":
        return runMatrix(input, req.input2 ?? "", req.matrixOp ?? "det");
      default:
        return { ok: false, error: "Unknown operation." };
    }
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
}

export function normalizeMath(raw: string): string {
  return raw
    .trim()
    .replace(/π/g, "pi")
    .replace(/\bln\s*\(/g, "log(")
    .replace(/\|([^|]+)\|/g, "abs($1)")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*(\d+(?:\.\d+)?)/g, "sqrt($1)")
    .replace(/√\s*([A-Za-z][A-Za-z0-9]*)/g, "sqrt($1)")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\s+/g, "");
}

function factorPhrase(raw: string): string | null {
  const match = raw.trim().match(/^(?:please\s+)?(?:factorise|factorize|factor)(?:\s+(?:the|this))?(?:\s+(?:expression|polynomial|number|sum))?[:\s]+(.+)$/i);
  if (!match) return null;
  const body = match[1].trim().replace(/[.?]+$/, "");
  if (!body || !/\d|[A-Za-z]/.test(body)) return null;
  return body;
}

function friendly(error: unknown): string {
  const msg = error instanceof Error ? error.message : "Could not work that out.";
  if (/undefined symbol/i.test(msg)) return "That expression uses a symbol this step cannot evaluate.";
  if (/unexpected|value expected|parenthesis|parse/i.test(msg)) {
    return "Check the expression. Parentheses, operators, and function names need to be complete.";
  }
  return msg.length > 180 ? "Could not work that out. Try a simpler expression." : msg;
}

function ok(mode: SolverMode, inputLatex: string, resultLatex: string, resultText: string, steps: Step[]): SolverSuccess {
  return { ok: true, mode, inputLatex, resultLatex, resultText, steps };
}

function tryAdvanced(input: string, variable: string): SolverResult | null {
  const limit = input.match(/^lim(?:it)?\((.*),([A-Za-z][A-Za-z0-9]*),([^,]+)\)$/);
  if (limit) return solveLimit(limit[1], limit[2], limit[3]);
  const taylor = input.match(/^taylor\((.*),([A-Za-z][A-Za-z0-9]*),([^,]+),(\d+)\)$/);
  if (taylor) return solveTaylor(taylor[1], taylor[2], taylor[3], Number(taylor[4]));
  const grad = input.match(/^grad\((.*)\)$/);
  if (grad) return solveGradient(grad[1]);
  if (/^dy\/dx=|^y'=|^y''/.test(input)) return solveDifferential(input, variable);
  if (input.startsWith("prove")) return solveProof(input);
  const series = input.match(/^(arith|geom)\(([^,]+),([^,]+),([^,]+)\)$/);
  if (series) return solveSeries(series[1], series[2], series[3], series[4]);
  return null;
}

function solveLimit(expr: string, v: string, point: string): SolverResult {
  const inputLatex = `\\lim_{${texVar(v)} \\to ${texOf(point)}} ${texOf(expr)}`;
  if (/^(?:oo|inf|infty|infinity)$/i.test(point)) {
    const rat = safeRat(parse(expr), v);
    if (rat) {
      const numDeg = degree(rat.num);
      const denDeg = degree(rat.den);
      if (numDeg < denDeg) {
        return ok("calculate", inputLatex, "0", "0", [{ title: "Limit at infinity", detail: "The denominator has higher degree, so the fraction tends to 0.", latex: "0" }]);
      }
      if (numDeg === denDeg) {
        const value = divQ(rat.num[numDeg], rat.den[denDeg]);
        return ok("calculate", inputLatex, qLatex(value), qText(value), [{ title: "Limit at infinity", detail: "Divide the leading terms.", latex: qLatex(value) }]);
      }
      const leadingRatio = divQ(rat.num[numDeg], rat.den[denDeg]);
      const sign = leadingRatio.n < 0n ? "-" : "";
      return ok("calculate", inputLatex, `${sign}\\infty`, `${sign}infinity`, [{ title: "Limit at infinity", detail: "Compare the signs of the leading terms; the numerator degree is higher, so the magnitude grows without bound." }]);
    }
  }
  const at = numberFrom(math.evaluate(point));
  if (at === null) return { ok: false, error: "The limit point needs to be a number or infinity." };
  const direct = numberFrom(safeEval(expr, v, at));
  if (direct !== null) {
    const pretty = prettyNumeric(direct);
    return ok("calculate", inputLatex, pretty.latex, pretty.text, [{ title: "Direct substitution", detail: `The expression is defined at ${v} = ${point}.`, latex: pretty.latex }]);
  }
  const standard = standardLimit(expr, v, at);
  if (standard) return ok("calculate", inputLatex, standard.latex, standard.text, [{ title: "Standard limit", detail: standard.detail, latex: standard.latex }]);
  try {
    const simplified = math.simplify(expr).toString();
    const again = numberFrom(safeEval(simplified, v, at));
    if (again !== null) {
      const pretty = prettyNumeric(again);
      return ok("calculate", inputLatex, pretty.latex, pretty.text, [{ title: "Cancel and substitute", detail: "Simplify the 0/0 form, then substitute the point.", latex: pretty.latex }]);
    }
  } catch {
    /* try a two-sided numerical check below */
  }
  const left = numberFrom(safeEval(expr, v, at - 1e-6));
  const right = numberFrom(safeEval(expr, v, at + 1e-6));
  if (left !== null && right !== null && Math.abs(left - right) < 1e-4) {
    const pretty = prettyNumeric((left + right) / 2);
    return ok("calculate", inputLatex, pretty.latex, pretty.text, [{ title: "Two-sided limit", detail: "The values from the left and the right agree.", latex: pretty.latex }]);
  }
  return { ok: false, error: "That limit is not one of the offline forms. Try a rational function, sin(x)/x, or a direct substitution." };
}

function standardLimit(expr: string, v: string, at: number): { latex: string; text: string; detail: string } | null {
  const compact = expr.replace(/\s+/g, "");
  if (Math.abs(at) > 1e-9) return null;
  if (compact === `sin(${v})/${v}` || compact === `sin(${v})/(${v})`) return { latex: "1", text: "1", detail: "sin(x)/x tends to 1 as x tends to 0." };
  if (compact === `tan(${v})/${v}`) return { latex: "1", text: "1", detail: "tan(x)/x tends to 1 as x tends to 0." };
  if (compact === `(1-cos(${v}))/${v}^2` || compact === `(1-cos(${v}))/(${v}^2)`) return { latex: "\\frac{1}{2}", text: "1/2", detail: "(1 − cos x)/x² tends to 1/2 as x tends to 0." };
  return null;
}

function solveTaylor(expr: string, v: string, point: string, order: number): SolverResult {
  if (!Number.isInteger(order) || order < 0 || order > 8) return { ok: false, error: "Taylor order needs to be a whole number from 0 to 8." };
  const at = numberFrom(math.evaluate(point));
  if (at === null) return { ok: false, error: "The expansion point needs to be a number." };
  let current = expr;
  const terms: string[] = [];
  const latexTerms: string[] = [];
  let factorial = 1;
  for (let n = 0; n <= order; n++) {
    if (n > 0) factorial *= n;
    const value = numberFrom(safeEval(current, v, at));
    if (value === null) return { ok: false, error: "A derivative in that Taylor series could not be evaluated." };
    const coef = value / factorial;
    if (Math.abs(coef) > 1e-10) {
      const pretty = prettyNumeric(coef);
      const power = n === 0 ? "" : n === 1 ? `(${v}-(${point}))` : `(${v}-(${point}))^${n}`;
      terms.push(n === 0 ? pretty.text : `(${pretty.text})*${power}`);
      const powerLatex = n === 0 ? "" : n === 1 ? `\\left(${texVar(v)}-${texOf(point)}\\right)` : `\\left(${texVar(v)}-${texOf(point)}\\right)^{${n}}`;
      latexTerms.push(n === 0 ? pretty.latex : `${pretty.latex}${powerLatex}`);
    }
    if (n < order) current = math.derivative(current, v).toString();
  }
  return ok("calculate", "\\text{Taylor}", latexTerms.join("+") || "0", terms.join("+") || "0", [
    { title: "Taylor polynomial", detail: `Use derivatives up to order ${order} at ${v} = ${point}, divided by n!.`, latex: latexTerms.join("+") || "0" },
  ]);
}

function solveGradient(expr: string): SolverResult {
  let node: MN;
  try {
    node = parse(expr);
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  const vars = freeVars(node).filter((name) => !RESERVED.has(name));
  const use = vars.length ? vars : ["x", "y"];
  const parts = use.map((name) => {
    const derived = math.derivative(expr, name);
    return { text: derived.toString(), latex: tidyTex(derived.toTex({ parenthesis: "auto" })) };
  });
  return ok("derivative", `\\nabla ${texOf(expr)}`, `\\left(${parts.map((part) => part.latex).join(", ")}\\right)`, parts.map((part) => part.text).join(", "), [
    { title: "Gradient", detail: `Take the partial derivative with respect to each of ${use.join(", ")}.`, latex: `\\left(${parts.map((part) => part.latex).join(", ")}\\right)` },
  ]);
}

function solveDifferential(input: string, variable: string): SolverResult {
  const use = variable || "x";
  if (/^y''\+y=0$/.test(input)) {
    return ok("solve", "y''+y=0", "y = C_1\\cos x + C_2\\sin x", "y = C1 cos(x) + C2 sin(x)", [
      { title: "Simple harmonic equation", detail: "The characteristic equation r² + 1 = 0 has roots ±i, so the solution is a cosine plus a sine.", latex: "y = C_1\\cos x + C_2\\sin x" },
    ]);
  }
  const prime = input.match(/^y'=(.+)$/) ?? input.match(/^dy\/dx=(.+)$/);
  if (!prime) return { ok: false, error: "Offline differential equations cover y' = f(x), y' = k*y, and y'' + y = 0." };
  const rhs = prime[1];
  if (!/\by\b/.test(rhs)) {
    const integrated = integrateNode(parse(rhs), use);
    if (!integrated) return { ok: false, error: "The right-hand side is outside the offline integral rules." };
    return ok("solve", `\\frac{dy}{d${texVar(use)}} = ${texOf(rhs)}`, `${integrated.latex}+C`, `${integrated.text}+C`, [
      { title: "Separate and integrate", detail: "dy/dx = f(x) means y is an antiderivative of f, plus a constant.", latex: `y = ${integrated.latex}+C` },
      ...integrated.steps,
    ]);
  }
  const growth = rhs.replace(/\*y\b/g, "").replace(/\by\b/g, "") || "1";
  if (growth.includes("y")) return { ok: false, error: "That differential equation is more complicated than a separable y' = f(x)*y." };
  const k = constRational(parse(growth));
  if (k) {
    return ok("solve", "y'=ky", `y = C e^{${qLatex(k)}${texVar(use)}}`, `y = C e^(${qText(k)}${use})`, [
      { title: "Exponential growth", detail: "Separate variables: dy/y = k dx. Integrating both sides gives a logarithm, then an exponential.", latex: `y = C e^{${qLatex(k)}${texVar(use)}}` },
    ]);
  }
  const integrated = integrateNode(parse(growth), use);
  if (!integrated) return { ok: false, error: "Could not integrate the coefficient of y." };
  return ok("solve", "y'=f(x)y", `y = C e^{${integrated.latex}}`, `y = C e^(${integrated.text})`, [
    { title: "Separable equation", detail: "Divide by y and integrate both sides.", latex: `y = C e^{${integrated.latex}}` },
  ]);
}

function solveProof(input: string): SolverResult {
  const claim = input.replace(/^prove/, "");
  const split = splitEquation(claim);
  if (!split || "error" in split) return { ok: false, error: "Write a proof as prove(left=right)." };
  let left: string;
  let right: string;
  try {
    left = math.simplify(split.left).toString();
    right = math.simplify(split.right).toString();
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  if (left.replace(/\s/g, "") !== right.replace(/\s/g, "")) {
    return ok("simplify", `${texOf(split.left)}=${texOf(split.right)}`, "\\text{not proved}", "not proved", [
      { title: "Expand both sides", detail: "After simplification the two sides are not the same, so this is not an identity." },
    ]);
  }
  return ok("simplify", `${texOf(split.left)}=${texOf(split.right)}`, "\\text{proved}", "proved", [
    { title: "Given", detail: "Start from the claimed identity.", latex: `${texOf(split.left)} = ${texOf(split.right)}` },
    { title: "Simplify both sides", detail: "Expand and collect like terms. Both sides become the same expression.", latex: texOf(left) },
    { title: "Conclusion", detail: "Since both sides simplify to the same expression, the identity is proved.", latex: `${texOf(left)} = ${texOf(right)}` },
  ]);
}

function solveSeries(kind: string, aRaw: string, bRaw: string, nRaw: string): SolverResult {
  const a = constRational(parse(aRaw));
  const b = constRational(parse(bRaw));
  const n = constRational(parse(nRaw));
  if (!a || !b || !n) return { ok: false, error: "Series formulas need rational a, d or r, and n." };
  if (kind === "arith") {
    const sum = divQ(mulQ(n, addQ(mulQ(q(2), a), mulQ(subQ(n, q(1)), b))), q(2));
    return ok("calculate", "S_n=\\frac{n}{2}(2a+(n-1)d)", qLatex(sum), qText(sum), [
      { title: "Arithmetic series", detail: "Add the first term and the last term, then multiply by the number of terms and divide by 2.", latex: qLatex(sum) },
    ]);
  }
  if (isZeroQ(subQ(b, q(1)))) return { ok: false, error: "A geometric series with ratio 1 is just n times the first term." };
  const sum = divQ(mulQ(a, subQ(q(1), expQ(b, n))), subQ(q(1), b));
  return ok("calculate", "S_n=a\\frac{1-r^n}{1-r}", qLatex(sum), qText(sum), [
    { title: "Geometric series", detail: "Multiply the first term by (1 − r^n) and divide by (1 − r).", latex: qLatex(sum) },
  ]);
}

function expQ(base: Q, power: Q): Q {
  if (power.d !== 1n || power.n < 0n || power.n > 12n) throw new Error("Geometric powers here are limited to whole exponents from 0 to 12.");
  let acc = q(1);
  for (let i = 0n; i < power.n; i++) acc = mulQ(acc, base);
  return acc;
}

type WorkHit = { raw: string; noun: string; index: number };
type TimeUnit = "second" | "minute" | "hour" | "day" | "week";

function solveWorkProblem(raw: string, mode: SolverMode): SolverResult | null {
  const text = raw.trim();
  if (!/[A-Za-z]/.test(text) || !WORK_WORD.test(text)) return null;
  if (/\b(lunch|dinner|breakfast|meal)\b/i.test(text)) return null;
  if (/\b(together|both)\b/i.test(text)) return null;
  const people = workHits(text, PEOPLE_NOUN);
  const times = workHits(text, TIME_NOUN);
  const paired = pairWorkClauses(text, people, times);
  const findPeople = paired ? paired.findPeople : people.length === 1 && times.length === 2;
  const findTime = paired ? !paired.findPeople : people.length === 2 && times.length === 1;
  if (!findPeople && !findTime) return null;

  const givenTime = paired?.d1 ?? (findTime ? times[0] : nearest(times, people[0].index));
  const otherTime = paired ? (paired.findPeople ? paired.knownTime : null) : findTime ? null : times.find((hit) => hit !== givenTime) ?? null;
  const givenPeople = paired?.m1 ?? (findPeople ? people[0] : nearest(people, givenTime.index));
  const otherPeople = paired ? (paired.findPeople ? null : paired.knownPeople) : findPeople ? null : people.find((hit) => hit !== givenPeople) ?? null;
  const m1 = decimalToQ(givenPeople.raw);
  const d1 = decimalToQ(givenTime.raw);
  const known = decimalToQ(findPeople ? (otherTime?.raw ?? "") : (otherPeople?.raw ?? ""));
  if (!m1 || !d1 || !known) return null;
  if (isZeroQ(m1) || isZeroQ(d1) || isZeroQ(known)) {
    return { ok: false, error: "People and time in a work problem have to be greater than zero.", parsed: true };
  }

  const firstUnit = timeUnit(givenTime.noun);
  const secondUnit = otherTime ? timeUnit(otherTime.noun) : firstUnit;
  const askedMatch = text.match(new RegExp(`\\bhow many\\s+(${TIME_NOUN})\\b`, "i"));
  const askedUnit = askedMatch ? timeUnit(askedMatch[1]) : findTime ? firstUnit : null;
  const answerUnit = askedUnit ?? firstUnit;
  const d1Hours = toHours(d1, firstUnit);
  const knownHours = findPeople && otherTime ? toHours(known, secondUnit) : known;
  const mixed = findTime ? firstUnit !== answerUnit : firstUnit !== secondUnit;
  const workD1 = mixed ? d1Hours : d1;
  const workKnown = mixed && findPeople ? knownHours : known;

  let answerHours: Q;
  try {
    answerHours = divQ(mulQ(m1, mixed ? d1Hours : d1), findPeople ? (mixed ? knownHours : known) : known);
  } catch {
    return { ok: false, error: "Could not divide by that amount.", parsed: true };
  }
  const answer = findTime && mixed ? fromHours(answerHours, answerUnit) : answerHours;
  const peopleNoun = (findPeople ? givenPeople : otherPeople ?? givenPeople).noun;
  const answerText = findPeople ? peopleLabel(peopleNoun, answer) : timeLabel(answerUnit, answer);
  const answerWord = answerText.slice(answerText.indexOf(" ") + 1);
  const answerLatex = `${qLatex(answer)}\\text{ ${answerWord}}`;
  const givenLatex = findPeople
    ? `M_1 = ${qLatex(m1)},\\ D_1 = ${qLatex(workD1)},\\ D_2 = ${qLatex(workKnown)}`
    : `M_1 = ${qLatex(m1)},\\ D_1 = ${qLatex(workD1)},\\ M_2 = ${qLatex(known)}`;
  const solveLatex = findPeople
    ? `M_2 = \\frac{M_1 \\times D_1}{D_2} = \\frac{${qLatex(m1)} \\times ${qLatex(workD1)}}{${qLatex(workKnown)}} = ${qLatex(answer)}`
    : `D_2 = \\frac{M_1 \\times D_1}{M_2} = \\frac{${qLatex(m1)} \\times ${qLatex(workD1)}}{${qLatex(known)}} = ${qLatex(answer)}`;
  const conversion: Step | null = mixed
    ? {
        title: "Use the same time unit",
        detail: `Change ${timeLabel(firstUnit, d1)} into ${timeLabel("hour", d1Hours)} so both times use hours. 1 day = 24 hours, 1 week = 168 hours, and 1 hour = 60 minutes.`,
        latex: `${qLatex(d1)}\\text{ ${timeLabel(firstUnit, q(1)).split(" ")[1]}} = ${qLatex(d1Hours)}\\text{ hours}`,
      }
    : null;
  const check = mulQ(m1, mixed ? d1Hours : d1);
  return ok(mode, "M_1 \\times D_1 = M_2 \\times D_2", answerLatex, answerText, [
    {
      title: "Time and work",
      detail: "For the same job, more people take less time. The people in one clause stay paired with the time in that clause.",
      latex: "M_1 \\times D_1 = M_2 \\times D_2",
    },
    {
      title: "Read the numbers",
      detail: `${peopleLabel(givenPeople.noun, m1)} take ${timeLabel(firstUnit, d1)}. ${
        findPeople
          ? `The new time is ${timeLabel(secondUnit, known)}.`
          : `The new group has ${peopleLabel(otherPeople?.noun ?? givenPeople.noun, known)}.`
      }`,
      latex: givenLatex,
    },
    ...(conversion ? [conversion] : []),
    {
      title: "Solve for the missing value",
      detail: findPeople ? "The products stay equal, so the missing number of people is M₁ × D₁ ÷ D₂." : "The products stay equal, so the missing time is M₁ × D₁ ÷ M₂.",
      latex: solveLatex,
    },
    { title: "Check", detail: `Both sides equal ${qText(check)}, so the products match.`, latex: `${qLatex(check)} = ${qLatex(check)}` },
  ]);
}

function pairWorkClauses(
  text: string,
  people: WorkHit[],
  times: WorkHit[],
): { m1: WorkHit; d1: WorkHit; knownPeople: WorkHit | null; knownTime: WorkHit | null; findPeople: boolean } | null {
  const clauses = splitClauses(text);
  const buckets = clauses.map((clause) => ({
    text: clause.text,
    people: people.filter((hit) => hit.index >= clause.start && hit.index < clause.end),
    times: times.filter((hit) => hit.index >= clause.start && hit.index < clause.end),
  }));
  const known = buckets.find((bucket) => bucket.people.length === 1 && bucket.times.length === 1 && !/\bhow many\b/i.test(bucket.text));
  const askTime = buckets.find((bucket) => /\bhow many\b/i.test(bucket.text) && bucket.people.length === 1 && bucket.times.length === 0);
  const askPeople = buckets.find((bucket) => /\bhow many\b/i.test(bucket.text) && bucket.times.length === 1 && bucket.people.length === 0);
  if (known && askTime) {
    return { m1: known.people[0], d1: known.times[0], knownPeople: askTime.people[0], knownTime: null, findPeople: false };
  }
  if (known && askPeople) {
    return { m1: known.people[0], d1: known.times[0], knownPeople: null, knownTime: askPeople.times[0], findPeople: true };
  }
  return null;
}

function splitClauses(text: string): { start: number; end: number; text: string }[] {
  const re = /,|;|\?|\bif\b|\bwhen\b|(?<!\d)\.(?!\d)/gi;
  const parts: { start: number; end: number; text: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(re)) {
    const at = match.index ?? 0;
    const chunk = text.slice(start, at);
    if (chunk.trim()) parts.push({ start, end: at, text: chunk });
    start = at + match[0].length;
  }
  if (text.slice(start).trim()) parts.push({ start, end: text.length, text: text.slice(start) });
  return parts.length ? parts : [{ start: 0, end: text.length, text }];
}

function nearest<T extends { index: number }>(items: T[], index: number): T {
  return items.reduce((best, item) => (Math.abs(item.index - index) < Math.abs(best.index - index) ? item : best));
}

function workHits(text: string, nouns: string): WorkHit[] {
  const re = new RegExp(`\\b(\\d+(?:\\.\\d+)?|a|an|one)\\s+(${nouns})\\b`, "gi");
  const hits: WorkHit[] = [];
  for (const match of text.matchAll(re)) {
    const token = match[1].toLowerCase();
    const raw = token === "a" || token === "an" || token === "one" ? "1" : token;
    if ((raw.split(".")[0] ?? "").length > 8) continue;
    hits.push({ raw, noun: match[2].toLowerCase(), index: match.index ?? 0 });
  }
  return hits;
}

function decimalToQ(raw: string): Q | null {
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  if (!raw.includes(".")) return q(BigInt(raw));
  const [whole, frac] = raw.split(".");
  if (!frac) return null;
  const den = 10n ** BigInt(frac.length);
  return q(BigInt(whole || "0") * den + BigInt(frac), den);
}

function timeUnit(noun: string): TimeUnit {
  const name = noun.toLowerCase();
  if (/^sec/.test(name)) return "second";
  if (/^min/.test(name)) return "minute";
  if (/^(hour|hr)/.test(name)) return "hour";
  if (/^week/.test(name)) return "week";
  return "day";
}

function toHours(amount: Q, unit: TimeUnit): Q {
  if (unit === "second") return divQ(amount, q(3600));
  if (unit === "minute") return divQ(amount, q(60));
  if (unit === "hour") return amount;
  if (unit === "week") return mulQ(amount, q(168));
  return mulQ(amount, q(24));
}

function fromHours(amount: Q, unit: TimeUnit): Q {
  if (unit === "second") return mulQ(amount, q(3600));
  if (unit === "minute") return mulQ(amount, q(60));
  if (unit === "hour") return amount;
  if (unit === "week") return divQ(amount, q(168));
  return divQ(amount, q(24));
}

function peopleLabel(noun: string, amount: Q): string {
  const one = amount.n === 1n && amount.d === 1n;
  const pairs: Record<string, [string, string]> = {
    man: ["man", "men"],
    men: ["man", "men"],
    person: ["person", "people"],
    persons: ["person", "people"],
    people: ["person", "people"],
    worker: ["worker", "workers"],
    workers: ["worker", "workers"],
    woman: ["woman", "women"],
    women: ["woman", "women"],
    boy: ["boy", "boys"],
    boys: ["boy", "boys"],
    girl: ["girl", "girls"],
    girls: ["girl", "girls"],
    labourer: ["labourer", "labourers"],
    labourers: ["labourer", "labourers"],
    laborer: ["laborer", "laborers"],
    laborers: ["laborer", "laborers"],
    employee: ["employee", "employees"],
    employees: ["employee", "employees"],
  };
  const pair = pairs[noun] ?? ["person", "people"];
  return `${qText(amount)} ${one ? pair[0] : pair[1]}`;
}

function timeLabel(unit: TimeUnit, amount: Q): string {
  const one = amount.n === 1n && amount.d === 1n;
  const word =
    unit === "second" ? (one ? "second" : "seconds")
    : unit === "minute" ? (one ? "minute" : "minutes")
    : unit === "hour" ? (one ? "hour" : "hours")
    : unit === "week" ? (one ? "week" : "weeks")
    : one ? "day" : "days";
  return `${qText(amount)} ${word}`;
}

function parse(input: string): MN {
  return math.parse(input) as MN;
}

function fnName(node: MN): string | null {
  if (node.type !== "FunctionNode") return null;
  if (typeof node.fn === "string") return node.fn;
  return node.fn?.name ?? node.name ?? null;
}

function depends(node: MN, v: string): boolean {
  let hit = false;
  node.traverse((n) => {
    if ((n as MN).type === "SymbolNode" && (n as MN).name === v) hit = true;
  });
  return hit;
}

function freeVars(node: MN): string[] {
  const found = new Set<string>();
  node.traverse((n, path) => {
    const nodeN = n as MN;
    if (path === "fn") return;
    if (nodeN.type === "SymbolNode" && nodeN.name && !RESERVED.has(nodeN.name)) found.add(nodeN.name);
  });
  return [...found];
}

function tidyTex(tex: string): string {
  return tex.replace(/\{\s*([A-Za-z])\s*\}/g, "$1");
}

function texOf(expr: string): string {
  try {
    return tidyTex(parse(expr).toTex({ parenthesis: "auto" }));
  } catch {
    return expr;
  }
}

function constToQ(val: unknown): Q | null {
  if (typeof val === "number") return toExactQ(val);
  if (typeof val === "bigint") return q(val);
  if (typeof val === "string" && /^-?\d+$/.test(val)) return q(BigInt(val));
  return null;
}

function ratOne(): Rat {
  return { num: [q(1)], den: [q(1)] };
}

function ratConst(value: Q): Rat {
  return { num: [value], den: [q(1)] };
}

function mulRat(a: Rat, b: Rat): Rat {
  return { num: trim(mulPoly(a.num, b.num)), den: trim(mulPoly(a.den, b.den)) };
}

function addRat(a: Rat, b: Rat): Rat {
  const num = addPoly(mulPoly(a.num, b.den), mulPoly(b.num, a.den));
  const den = mulPoly(a.den, b.den);
  return { num: trim(num), den: trim(den) };
}

function subRat(a: Rat, b: Rat): Rat {
  return addRat(a, { num: b.num.map(negQ), den: b.den });
}

function divRat(a: Rat, b: Rat): Rat {
  if (isZeroPoly(b.num)) throw new Error("Division by zero");
  return { num: trim(mulPoly(a.num, b.den)), den: trim(mulPoly(a.den, b.num)) };
}

function powRat(base: Rat, exp: number): Rat {
  let acc = ratOne();
  for (let i = 0; i < exp; i++) acc = mulRat(acc, base);
  return acc;
}

function parsePolyExpr(node: MN, v: string): Rat | null {
  if (node.type === "ParenthesisNode" && node.content) return parsePolyExpr(node.content, v);
  if (node.type === "ConstantNode") {
    const value = constToQ(node.value);
    return value ? ratConst(value) : null;
  }
  if (node.type === "SymbolNode") {
    if (node.name === v) return { num: [q(0), q(1)], den: [q(1)] };
    return null;
  }
  if (node.type === "OperatorNode") {
    const args = node.args ?? [];
    if (node.op === "-" && args.length === 1) {
      const inner = parsePolyExpr(args[0], v);
      return inner ? { num: inner.num.map(negQ), den: inner.den } : null;
    }
    if (node.op === "+") {
      let acc: Rat | null = null;
      for (const arg of args) {
        const part = parsePolyExpr(arg, v);
        if (!part) return null;
        acc = acc ? addRat(acc, part) : part;
      }
      return acc;
    }
    if (node.op === "-" && args.length === 2) {
      const left = parsePolyExpr(args[0], v);
      const right = parsePolyExpr(args[1], v);
      return left && right ? subRat(left, right) : null;
    }
    if (node.op === "*") {
      let acc = ratOne();
      for (const arg of args) {
        const part = parsePolyExpr(arg, v);
        if (!part) return null;
        acc = mulRat(acc, part);
      }
      return acc;
    }
    if (node.op === "/" && args.length === 2) {
      const left = parsePolyExpr(args[0], v);
      const right = parsePolyExpr(args[1], v);
      return left && right ? divRat(left, right) : null;
    }
    if (node.op === "^" && args.length === 2) {
      const base = parsePolyExpr(args[0], v);
      const exp = integerConstant(args[1]);
      if (!base || exp === null || exp > 12 || exp < -8) return null;
      if (exp < 0) {
        const powered = powRat(base, -exp);
        if (isZeroPoly(powered.num)) return null;
        return { num: powered.den, den: powered.num };
      }
      return powRat(base, exp);
    }
  }
  return null;
}

function integerConstant(node: MN): number | null {
  if (node.type === "ParenthesisNode" && node.content) return integerConstant(node.content);
  if (node.type === "ConstantNode") {
    const value = constToQ(node.value);
    if (!value || value.d !== 1n || value.n > 40n || value.n < -8n) return null;
    return Number(value.n);
  }
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = integerConstant(node.args[0]);
    return inner === null ? null : -inner;
  }
  return null;
}

function normalizedRational(rat: Rat): Rat {
  if (isZeroPoly(rat.den)) throw new Error("Division by zero");
  const lead = rat.den[degree(rat.den)];
  if (!lead || lead.n === 0n) throw new Error("Division by zero");
  return {
    num: trim(scalePoly(rat.num, divQ(q(1), lead))),
    den: trim(scalePoly(rat.den, divQ(q(1), lead))),
  };
}

function splitEquation(input: string): { left: string; right: string } | { error: string } | null {
  if (/<=|>=|==|!=/.test(input)) return { error: "Use a single = sign." };
  const index = input.indexOf("=");
  if (index < 0) return null;
  const left = input.slice(0, index).trim();
  const right = input.slice(index + 1).trim();
  if (!left || !right || right.includes("=")) return { error: "Enter both sides of the equation." };
  return { left, right };
}

function runCalculate(input: string, angle: "rad" | "deg"): SolverResult {
  const node = parse(input);
  const inputLatex = tidyTex(node.toTex({ parenthesis: "auto" }));
  const vars = freeVars(node);
  if (vars.length === 0) {
    const worked = evalNumeric(node, angle, true);
    if (!worked) return { ok: false, error: "Could not evaluate that expression." };
    const pretty = prettyNumeric(worked.value);
    const steps = worked.steps.length
      ? worked.steps
      : [{ title: "Value", detail: "The expression is already a number.", latex: pretty.latex }];
    if (angle === "deg" && usesTrig(node)) {
      steps.unshift({
        title: "Degree mode",
        detail: "Sine, cosine, and tangent interpret plain numbers as degrees.",
      });
    }
    return ok("calculate", inputLatex, pretty.latex, pretty.text, steps);
  }
  const simplified = runSimplify(input, vars[0] ?? "x");
  if (!simplified.ok) return simplified;
  return ok(
    "calculate",
    inputLatex,
    simplified.resultLatex,
    simplified.resultText,
    [
      {
        title: "Variables left",
        detail: `This still depends on ${vars.join(", ")}. The simplified form is shown. Use Solve if you meant an equation.`,
      },
      ...simplified.steps,
    ],
  );
}

function usesTrig(node: MN): boolean {
  let hit = false;
  node.traverse((n) => {
    const name = fnName(n as MN);
    if (name && ["sin", "cos", "tan", "asin", "acos", "atan"].includes(name)) hit = true;
  });
  return hit;
}

function evalNumeric(node: MN, angle: "rad" | "deg", record: boolean): { value: number; steps: Step[] } | null {
  if (node.type === "ParenthesisNode" && node.content) return evalNumeric(node.content, angle, record);
  if (node.type === "ConstantNode") {
    const n = typeof node.value === "number" ? node.value : Number(node.value);
    if (!Number.isFinite(n)) return null;
    return { value: n, steps: [] };
  }
  if (node.type === "SymbolNode") {
    if (node.name === "pi") return { value: Math.PI, steps: [] };
    if (node.name === "e") return { value: Math.E, steps: [] };
    return null;
  }
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = evalNumeric(node.args[0], angle, record);
    if (!inner) return null;
    const value = -inner.value;
    const pretty = prettyNumeric(value);
    const src = prettyNumeric(inner.value);
    return {
      value,
      steps: record ? [...inner.steps, { title: "Negate", detail: `Take the opposite of ${src.text}.`, latex: `-${src.latex} = ${pretty.latex}` }] : [],
    };
  }
  if (node.type === "OperatorNode" && node.op === "!" && node.args?.length === 1) {
    const inner = evalNumeric(node.args[0], angle, record);
    if (!inner) return null;
    const rounded = Math.round(inner.value);
    if (Math.abs(inner.value - rounded) > 1e-9 || rounded < 0 || rounded > 170) return null;
    const value = factorial(rounded);
    return {
      value,
      steps: record
        ? [...inner.steps, { title: "Factorial", detail: `${rounded}! multiplies every whole number from 1 to ${rounded}.`, latex: `${rounded}! = ${prettyNumeric(value).latex}` }]
        : [],
    };
  }
  if (node.type === "OperatorNode" && node.args && ["+", "-", "*", "/", "^"].includes(node.op ?? "")) {
    const parts = [];
    for (const arg of node.args) {
      const got = evalNumeric(arg, angle, record);
      if (!got) return null;
      parts.push(got);
    }
    let value = parts[0]?.value ?? 0;
    const steps = parts.flatMap((part) => part.steps);
    const symbol = { "+": "+", "-": "-", "*": "\\times", "/": "\\div", "^": "^" }[node.op ?? "+"] ?? "+";
    if (node.op === "^" && parts.length === 2) {
      value = parts[0].value ** parts[1].value;
    } else if (node.op === "-" && parts.length === 2) {
      value = parts[0].value - parts[1].value;
    } else {
      for (let i = 1; i < parts.length; i++) {
        const rhs = parts[i].value;
        if (node.op === "+") value += rhs;
        else if (node.op === "-") value -= rhs;
        else if (node.op === "*") value *= rhs;
        else if (node.op === "/") {
          if (rhs === 0) throw new Error("Division by zero");
          value /= rhs;
        }
      }
    }
    if (record && parts.length >= 2) {
      const shown = parts.map((part) => prettyNumeric(part.value));
      let latex = shown[0].latex;
      if (node.op === "^") latex = `{${shown[0].latex}}^{${shown[1].latex}}`;
      else {
        const joiner = node.op === "*" ? " \\times " : node.op === "/" ? " \\div " : node.op === "+" ? " + " : " - ";
        latex = shown.map((part) => part.latex).join(joiner);
      }
      const names: Record<string, string> = { "+": "Add", "-": "Subtract", "*": "Multiply", "/": "Divide", "^": "Power" };
      steps.push({
        title: names[node.op ?? "+"] ?? "Calculate",
        detail: `Work out this ${symbol.includes("times") ? "product" : "operation"} from the inside.`,
        latex: `${latex} = ${prettyNumeric(value).latex}`,
      });
    }
    return { value, steps };
  }
  if (node.type === "FunctionNode" && node.args) {
    const name = fnName(node);
    if (!name) return null;
    const args = [];
    for (const arg of node.args) {
      const got = evalNumeric(arg, angle, record);
      if (!got) return null;
      args.push(got);
    }
    let value: number | null = null;
    const a0 = args[0]?.value;
    if (name === "sqrt" && a0 !== undefined) value = Math.sqrt(a0);
    else if (name === "abs" && a0 !== undefined) value = Math.abs(a0);
    else if (name === "sin" && a0 !== undefined) value = Math.sin(toRad(a0, angle));
    else if (name === "cos" && a0 !== undefined) value = Math.cos(toRad(a0, angle));
    else if (name === "tan" && a0 !== undefined) {
      const rad = toRad(a0, angle);
      if (Math.abs(Math.cos(rad)) < 1e-10) throw new Error("Tangent is undefined at that angle.");
      value = Math.sin(rad) / Math.cos(rad);
    }
    else if (name === "asin" && a0 !== undefined) value = fromRad(Math.asin(a0), angle);
    else if (name === "acos" && a0 !== undefined) value = fromRad(Math.acos(a0), angle);
    else if (name === "atan" && a0 !== undefined) value = fromRad(Math.atan(a0), angle);
    else if (name === "log" && a0 !== undefined) {
      value = args.length === 2 ? Math.log(a0) / Math.log(args[1].value) : Math.log(a0);
    } else if (name === "log10" && a0 !== undefined) value = Math.log10(a0);
    else if ((name === "exp" || name === "factorial") && a0 !== undefined) {
      value = name === "exp" ? Math.exp(a0) : factorial(a0);
    } else if (name === "cbrt" && a0 !== undefined) value = Math.cbrt(a0);
    if (value === null || !Number.isFinite(value)) return null;
    const argLatex = args.map((arg) => prettyNumeric(arg.value).latex).join(", ");
    const call =
      name === "sqrt"
        ? `\\sqrt{${argLatex}}`
        : `${name === "log10" ? "\\log_{10}" : name === "log" ? "\\ln" : "\\" + name}\\left(${argLatex}\\right)`;
    const steps = args.flatMap((arg) => arg.steps);
    if (record) {
      steps.push({
        title: "Function",
        detail:
          angle === "deg" && ["sin", "cos", "tan"].includes(name)
            ? "Interpreted in degrees."
            : "Evaluate the function.",
        latex: `${call} = ${prettyNumeric(value).latex}`,
      });
    }
    return { value, steps };
  }
  return null;
}

function toRad(n: number, angle: "rad" | "deg"): number {
  return angle === "deg" ? (n * Math.PI) / 180 : n;
}
function fromRad(n: number, angle: "rad" | "deg"): number {
  return angle === "deg" ? (n * 180) / Math.PI : n;
}
function factorial(n: number): number {
  if (Math.abs(n - Math.round(n)) > 1e-9 || n < 0 || n > 170) throw new Error("Factorial needs a whole number from 0 to 170.");
  let y = 1;
  for (let i = 2; i <= Math.round(n); i++) y *= i;
  return y;
}

function runSimplify(input: string, variable: string): SolverResult {
  const node = parse(input);
  const inputLatex = tidyTex(node.toTex({ parenthesis: "auto" }));
  const steps: Step[] = [];
  let bestText = node.toString();
  let bestLatex = inputLatex;
  const rat = safeRat(node, variable);
  if (rat && degree(rat.den) <= 0) {
    const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
    const text = polyText(poly, variable);
    const combined = polyLatex(poly, variable);
    if (tidyTex(node.toTex()) !== combined) {
      steps.push({
        title: "Expand and combine",
        detail: "Multiply out powers and products, then add like terms.",
        latex: combined,
      });
      bestLatex = combined;
      bestText = text;
    }
  }
  try {
    const rules = [
      { l: "sin(n)^2 + cos(n)^2", r: "1" },
      { l: "cos(n)^2 + sin(n)^2", r: "1" },
      ...((math.simplify as unknown as { rules: object[] }).rules ?? []),
    ];
    const simplified = math.simplify(input, rules as never);
    const latex = tidyTex(simplified.toTex({ parenthesis: "auto" }));
    if (latex !== bestLatex && latex !== inputLatex) {
      steps.push({
        title: "Apply identities",
        detail: "Use algebraic and trigonometric identities, including sin²θ + cos²θ = 1 when it fits.",
        latex,
      });
      bestLatex = latex;
      bestText = simplified.toString();
    }
  } catch {
    /* keep the polynomial form */
  }
  if (!steps.length) {
    steps.push({ title: "Already simple", detail: "No shorter exact form was found.", latex: inputLatex });
  }
  return ok("simplify", inputLatex, bestLatex, bestText.replace(/\s+\*\s+/g, "").replace(/\s+/g, " ").trim(), steps);
}

// Multivariable polynomial expansion used by the dedicated Expand operation.
type MultiPoly = Map<string, { powers: Map<string, number>; coefficient: number }>;
function runExpand(input: string): SolverResult {
  const node = parse(input);
  const inputLatex = tidyTex(node.toTex({ parenthesis: "auto" }));
  const expanded = expandNode(node as MN);
  if (!expanded || expanded.size === 0) {
    return { ok: false, error: "Enter a polynomial expression using +, −, ×, and non-negative whole-number powers." };
  }
  const terms = [...expanded.values()].filter((term) => Math.abs(term.coefficient) > 1e-10);
  const variableNames: string[] = [];
  node.traverse((part) => {
    const symbol = part as MN;
    if (symbol.type === "SymbolNode" && symbol.name && !variableNames.includes(symbol.name)) variableNames.push(symbol.name);
  });
  terms.sort((a, b) => {
    const da = [...a.powers.values()].reduce((sum, n) => sum + n, 0);
    const db = [...b.powers.values()].reduce((sum, n) => sum + n, 0);
    if (da !== db) return db - da;
    for (const name of variableNames) {
      const difference = (b.powers.get(name) ?? 0) - (a.powers.get(name) ?? 0);
      if (difference) return difference;
    }
    return 0;
  });
  const expression = terms.map((term, index) => {
    const names = [...term.powers.keys()].sort();
    const magnitude = Math.abs(term.coefficient);
    const variablePart = names.map((name) => term.powers.get(name)! === 1 ? name : `${name}^${term.powers.get(name)}`).join("*");
    const coefficient = variablePart && magnitude === 1 ? "" : String(Number(magnitude.toFixed(10)));
    const body = `${coefficient}${variablePart ? (coefficient ? "*" : "") + variablePart : ""}` || "0";
    return `${index === 0 ? (term.coefficient < 0 ? "-" : "") : term.coefficient < 0 ? " - " : " + "}${body}`;
  }).join("") || "0";
  const resultNode = parse(expression);
  const resultLatex = tidyTex(resultNode.toTex({ parenthesis: "auto" }));
  return ok("expand", inputLatex, resultLatex, expression.replace(/\*/g, ""), [
    { title: "Apply the distributive law", detail: "Multiply each term in one bracket by every term in the other bracket. For powers, multiply the factors repeatedly." },
    { title: "Collect like terms", detail: "Combine terms that contain exactly the same variables raised to the same powers.", latex: resultLatex },
  ]);
}

function expandNode(node: MN): MultiPoly | null {
  const constant = (value: number): MultiPoly => new Map([["", { powers: new Map(), coefficient: value }]]);
  const combine = (left: MultiPoly, right: MultiPoly, sign = 1): MultiPoly => {
    const out = new Map(left);
    for (const [key, term] of right) {
      const previous = out.get(key);
      out.set(key, { powers: term.powers, coefficient: (previous?.coefficient ?? 0) + sign * term.coefficient });
    }
    return out;
  };
  const multiply = (left: MultiPoly, right: MultiPoly): MultiPoly => {
    const out: MultiPoly = new Map();
    for (const a of left.values()) for (const b of right.values()) {
      const powers = new Map(a.powers);
      for (const [name, power] of b.powers) powers.set(name, (powers.get(name) ?? 0) + power);
      const key = [...powers].sort(([x], [y]) => x.localeCompare(y)).map(([name, power]) => `${name}^${power}`).join("|");
      const old = out.get(key);
      out.set(key, { powers, coefficient: (old?.coefficient ?? 0) + a.coefficient * b.coefficient });
    }
    return out;
  };
  if (node.type === "ParenthesisNode" && node.content) return expandNode(node.content);
  if (node.type === "ConstantNode" && typeof node.value === "number") return constant(node.value);
  if (node.type === "SymbolNode" && node.name) return new Map([[`${node.name}^1`, { powers: new Map([[node.name, 1]]), coefficient: 1 }]]);
  if (node.type !== "OperatorNode") return null;
  const args = node.args ?? [];
  if (node.op === "-" && args.length === 1) { const value = expandNode(args[0]); return value ? new Map([...value].map(([key, term]) => [key, { ...term, coefficient: -term.coefficient }])) : null; }
  if (node.op === "+" || (node.op === "-" && args.length === 2)) {
    let out = expandNode(args[0]); if (!out) return null;
    for (let i = 1; i < args.length; i++) { const next = expandNode(args[i]); if (!next) return null; out = combine(out, next, node.op === "-" && i === 1 ? -1 : 1); }
    return out;
  }
  if (node.op === "*") {
    let out = constant(1); for (const arg of args) { const next = expandNode(arg); if (!next) return null; out = multiply(out, next); } return out;
  }
  if (node.op === "^" && args.length === 2) {
    const exponent = integerConstant(args[1]); const base = expandNode(args[0]);
    if (!base || exponent === null || exponent < 0 || exponent > 8) return null;
    let out = constant(1); for (let i = 0; i < exponent; i++) out = multiply(out, base); return out;
  }
  return null;
}

function safeRat(node: MN, v: string): Rat | null {
  try {
    const rat = parsePolyExpr(node, v);
    return rat ? normalizedRational(rat) : null;
  } catch {
    return null;
  }
}

type Surd = { n: Q; s: Q; k: bigint };
type Rad = { coef: Q; k: bigint };

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function splitSquare(n: bigint): { out: bigint; inside: bigint } {
  let inside = n < 0n ? -n : n;
  let out = 1n;
  let p = 2n;
  while (p * p <= inside && p <= 100000n) {
    const pp = p * p;
    if (inside % pp === 0n) {
      inside /= pp;
      out *= p;
    } else {
      p = p === 2n ? 3n : p + 2n;
    }
  }
  return { out, inside };
}

function intSqrtBig(n: bigint): bigint | null {
  if (n < 0n) return null;
  let lo = 0n;
  let hi = n;
  while (lo <= hi) {
    const mid = (lo + hi) / 2n;
    const sq = mid * mid;
    if (sq === n) return mid;
    if (sq < n) lo = mid + 1n;
    else hi = mid - 1n;
  }
  return null;
}

function perfectSqrtQ(value: Q): Q | null {
  if (value.n < 0n) return null;
  const sn = intSqrtBig(value.n);
  const sd = intSqrtBig(value.d);
  if (sn === null || sd === null) return null;
  return q(sn, sd);
}

function surdRat(n: Q): Surd {
  return { n, s: q(0), k: 0n };
}

function isZeroSurd(s: Surd): boolean {
  return isZeroQ(s.n) && isZeroQ(s.s);
}

function fieldK(s: Surd): bigint {
  return isZeroQ(s.s) ? 0n : s.k;
}

function unifyK(a: bigint, b: bigint): bigint | null {
  if (a === b) return a;
  if (a === 0n) return b;
  if (b === 0n) return a;
  return null;
}

function surdAdd(a: Surd, b: Surd): Surd | null {
  const k = unifyK(fieldK(a), fieldK(b));
  if (k === null) return null;
  return { n: addQ(a.n, b.n), s: addQ(a.s, b.s), k };
}

function surdSub(a: Surd, b: Surd): Surd | null {
  return surdAdd(a, { n: negQ(b.n), s: negQ(b.s), k: b.k });
}

function surdMul(a: Surd, b: Surd): Surd | null {
  const k = unifyK(fieldK(a), fieldK(b));
  if (k === null) return null;
  const kk = k === 0n ? q(0) : q(k);
  return {
    n: addQ(mulQ(a.n, b.n), mulQ(kk, mulQ(a.s, b.s))),
    s: addQ(mulQ(a.n, b.s), mulQ(a.s, b.n)),
    k,
  };
}

function sqrtRationalSurd(value: Q): Surd | null {
  if (value.n < 0n) return null;
  if (value.n === 0n) return surdRat(q(0));
  const core = splitSquare(value.n * value.d);
  if (core.inside === 1n) return surdRat(q(core.out, value.d));
  return { n: q(0), s: q(core.out, value.d), k: core.inside };
}

function denestSqrtSurd(s: Surd): Surd | null {
  if (isZeroQ(s.s)) return sqrtRationalSurd(s.n);
  const disc = subQ(mulQ(s.n, s.n), mulQ(q(s.k), mulQ(s.s, s.s)));
  const rootDisc = perfectSqrtQ(disc);
  if (!rootDisc) return null;
  for (const sign of [1, -1] as const) {
    const u = divQ(addQ(s.n, sign === 1 ? rootDisc : negQ(rootDisc)), q(2));
    if (u.n < 0n) continue;
    const alpha = perfectSqrtQ(u);
    if (!alpha || isZeroQ(alpha)) continue;
    for (const signed of [alpha, negQ(alpha)]) {
      const beta = divQ(s.s, mulQ(q(2), signed));
      const back = surdMul({ n: signed, s: beta, k: s.k }, { n: signed, s: beta, k: s.k });
      if (back && back.n.n === s.n.n && back.n.d === s.n.d && back.s.n === s.s.n && back.s.d === s.s.d) {
        return { n: signed, s: beta, k: s.k };
      }
    }
  }
  return null;
}

function combineRad(terms: Rad[]): Rad[] {
  const map = new Map<string, Q>();
  for (const term of terms) {
    if (isZeroQ(term.coef)) continue;
    const key = term.k.toString();
    map.set(key, addQ(map.get(key) ?? q(0), term.coef));
  }
  return [...map.entries()]
    .map(([k, coef]) => ({ k: BigInt(k), coef }))
    .filter((term) => !isZeroQ(term.coef));
}

function surdToRad(s: Surd): Rad[] {
  const terms: Rad[] = [];
  if (!isZeroQ(s.n)) terms.push({ coef: s.n, k: 1n });
  if (!isZeroQ(s.s)) terms.push({ coef: s.s, k: s.k === 0n ? 1n : s.k });
  return combineRad(terms);
}

function mulRadBySurd(terms: Rad[], factor: Surd): Rad[] | null {
  const fk = fieldK(factor);
  const out: Rad[] = [];
  for (const term of terms) {
    if (fk === 0n) {
      out.push({ coef: mulQ(term.coef, factor.n), k: term.k });
      continue;
    }
    if (!isZeroQ(factor.n)) out.push({ coef: mulQ(term.coef, factor.n), k: term.k });
    if (!isZeroQ(factor.s)) {
      if (term.k === 1n) out.push({ coef: mulQ(term.coef, factor.s), k: fk });
      else {
        const split = splitSquare(term.k * fk);
        out.push({
          coef: mulQ(term.coef, mulQ(factor.s, q(split.out))),
          k: split.inside === 1n ? 1n : split.inside,
        });
      }
    }
  }
  return combineRad(out);
}

function divRadBySurd(terms: Rad[], den: Surd): Rad[] | null {
  if (isZeroSurd(den)) return null;
  if (fieldK(den) === 0n) {
    if (isZeroQ(den.n)) return null;
    return combineRad(terms.map((term) => ({ k: term.k, coef: divQ(term.coef, den.n) })));
  }
  const norm = subQ(mulQ(den.n, den.n), mulQ(q(den.k), mulQ(den.s, den.s)));
  if (isZeroQ(norm)) return null;
  const scaled = mulRadBySurd(terms, { n: den.n, s: negQ(den.s), k: den.k });
  if (!scaled) return null;
  return combineRad(scaled.map((term) => ({ k: term.k, coef: divQ(term.coef, norm) })));
}

function formatRadSum(terms: Rad[]): { latex: string; text: string } {
  const cleaned = combineRad(terms);
  if (!cleaned.length) return { latex: "0", text: "0" };
  let den = 1n;
  for (const term of cleaned) den = (den / gcdBig(den, term.coef.d)) * term.coef.d;
  const parts = cleaned
    .map((term) => ({ k: term.k, num: term.coef.n * (den / term.coef.d) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  const allNeg = parts.every((part) => part.num < 0n);
  const piece = (num: bigint, k: bigint, first: boolean, tex: boolean) => {
    const neg = num < 0n;
    const mag = neg ? -num : num;
    const core = k === 1n ? `${mag}` : mag === 1n ? (tex ? `\\sqrt{${k}}` : `sqrt(${k})`) : tex ? `${mag}\\sqrt{${k}}` : `${mag}sqrt(${k})`;
    if (first) return neg ? `-${core}` : core;
    return neg ? ` - ${core}` : ` + ${core}`;
  };
  const signedLatex = parts.map((part, i) => piece(part.num, part.k, i === 0, true)).join("");
  const signedText = parts.map((part, i) => piece(part.num, part.k, i === 0, false)).join("");
  if (den === 1n) return { latex: signedLatex, text: signedText };
  if (allNeg) {
    const bodyLatex = parts.map((part, i) => piece(-part.num, part.k, i === 0, true)).join("");
    const bodyText = parts.map((part, i) => piece(-part.num, part.k, i === 0, false)).join("");
    const wrapped = parts.length > 1 ? `(${bodyText})` : bodyText;
    return { latex: `-\\frac{${bodyLatex}}{${den}}`, text: `-${wrapped}/${den}` };
  }
  const wrapped = parts.length > 1 ? `(${signedText})` : signedText;
  return { latex: `\\frac{${signedLatex}}{${den}}`, text: `${wrapped}/${den}` };
}

function formatComplex(real: Rad[], imag: Rad[]): { latex: string; text: string } {
  const im = formatRadSum(imag);
  if (!combineRad(real).length) return { latex: `${im.latex}\\, i`, text: `${im.text} i` };
  const re = formatRadSum(real);
  return { latex: `${re.latex} + \\left(${im.latex}\\right)\\, i`, text: `${re.text} + (${im.text}) i` };
}

function spTrim(poly: Surd[]): Surd[] {
  const out = poly.slice();
  while (out.length > 1 && isZeroSurd(out[out.length - 1])) out.pop();
  return out.length ? out : [surdRat(q(0))];
}

function spDeg(poly: Surd[]): number {
  const trimmed = spTrim(poly);
  if (trimmed.length === 1 && isZeroSurd(trimmed[0])) return -1;
  return trimmed.length - 1;
}

function spAdd(a: Surd[], b: Surd[]): Surd[] | null {
  const out: Surd[] = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const sum = surdAdd(a[i] ?? surdRat(q(0)), b[i] ?? surdRat(q(0)));
    if (!sum) return null;
    out.push(sum);
  }
  return spTrim(out);
}

function spMul(a: Surd[], b: Surd[]): Surd[] | null {
  const out: Surd[] = [];
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      const prod = surdMul(a[i], b[j]);
      if (!prod) return null;
      while (out.length <= i + j) out.push(surdRat(q(0)));
      const sum = surdAdd(out[i + j], prod);
      if (!sum) return null;
      out[i + j] = sum;
    }
  }
  return spTrim(out);
}

function spPow(base: Surd[], exp: number): Surd[] | null {
  let acc: Surd[] = [surdRat(q(1))];
  for (let i = 0; i < exp; i++) {
    const next = spMul(acc, base);
    if (!next) return null;
    acc = next;
  }
  return acc;
}

function parseSurdPoly(node: MN, v: string): Surd[] | null {
  if (node.type === "ParenthesisNode" && node.content) return parseSurdPoly(node.content, v);
  if (node.type === "ConstantNode") {
    const value = constToQ(node.value);
    return value ? [surdRat(value)] : null;
  }
  if (node.type === "SymbolNode") {
    if (node.name === v) return [surdRat(q(0)), surdRat(q(1))];
    return null;
  }
  if (node.type === "FunctionNode" && fnName(node) === "sqrt" && node.args?.length === 1) {
    const arg = parseSurdPoly(node.args[0], v);
    if (!arg || spDeg(arg) > 0) return null;
    const value = arg[0] ?? surdRat(q(0));
    const root = isZeroQ(value.s) ? sqrtRationalSurd(value.n) : denestSqrtSurd(value);
    return root ? [root] : null;
  }
  if (node.type !== "OperatorNode" || !node.args) return null;
  const args = node.args;
  if (node.op === "-" && args.length === 1) {
    const inner = parseSurdPoly(args[0], v);
    if (!inner) return null;
    return inner.map((coef) => ({ n: negQ(coef.n), s: negQ(coef.s), k: coef.k }));
  }
  if (node.op === "+" || (node.op === "-" && args.length === 2) || node.op === "*") {
    let acc: Surd[] | null = node.op === "*" ? [surdRat(q(1))] : null;
    for (let i = 0; i < args.length; i++) {
      const part = parseSurdPoly(args[i], v);
      if (!part) return null;
      const next = i > 0 && node.op === "-" ? part.map((coef) => ({ n: negQ(coef.n), s: negQ(coef.s), k: coef.k })) : part;
      if (!acc) acc = next;
      else acc = node.op === "*" ? spMul(acc, next) : spAdd(acc, next);
      if (!acc) return null;
    }
    return acc;
  }
  if (node.op === "/" && args.length === 2) {
    const left = parseSurdPoly(args[0], v);
    const right = parseSurdPoly(args[1], v);
    if (!left || !right || spDeg(right) > 0) return null;
    const den = right[0] ?? surdRat(q(0));
    const out: Surd[] = [];
    for (const coef of left) {
      const scaled = divRadBySurd(surdToRad(coef), den);
      if (!scaled) return null;
      const back = radToSurd(scaled);
      if (!back) return null;
      out.push(back);
    }
    return spTrim(out);
  }
  if (node.op === "^" && args.length === 2) {
    const base = parseSurdPoly(args[0], v);
    const exp = integerConstant(args[1]);
    if (!base || exp === null || exp < 0 || exp > 8) return null;
    return spPow(base, exp);
  }
  return null;
}

function radToSurd(terms: Rad[]): Surd | null {
  const cleaned = combineRad(terms);
  let n = q(0);
  let s = q(0);
  let k = 0n;
  for (const term of cleaned) {
    if (term.k === 1n) n = addQ(n, term.coef);
    else if (k === 0n || k === term.k) {
      k = term.k;
      s = addQ(s, term.coef);
    } else return null;
  }
  return { n, s, k };
}

function surdLatex(s: Surd): string {
  return formatRadSum(surdToRad(s)).latex;
}

function surdText(s: Surd): string {
  return formatRadSum(surdToRad(s)).text;
}

function sqrtSurdToRad(s: Surd): { terms: Rad[]; complex: boolean } | null {
  if (isZeroSurd(s)) return { terms: [], complex: false };
  if (isZeroQ(s.s)) {
    if (s.n.n < 0n) {
      const mag = sqrtRationalSurd({ n: -s.n.n, d: s.n.d });
      return mag ? { terms: surdToRad(mag), complex: true } : null;
    }
    const mag = sqrtRationalSurd(s.n);
    return mag ? { terms: surdToRad(mag), complex: false } : null;
  }
  const denested = denestSqrtSurd(s);
  return denested ? { terms: surdToRad(denested), complex: false } : null;
}

function surdPolyLatex(poly: Surd[], variable: string): string {
  const v = texVar(variable);
  let out = "";
  let started = false;
  for (let power = poly.length - 1; power >= 0; power--) {
    const coef = poly[power];
    if (!coef || isZeroSurd(coef)) continue;
    const formatted = formatRadSum(surdToRad(coef));
    const neg = formatted.latex.startsWith("-");
    const body = neg ? formatted.latex.slice(1) : formatted.latex;
    const pow = power === 0 ? "" : power === 1 ? v : `${v}^{${power}}`;
    const grouped = pow && (body.includes("+") || body.includes("-")) ? `\\left(${body}\\right)` : body;
    const chunk = grouped === "1" && pow ? pow : `${grouped}${pow}`;
    if (!started) out = neg ? `-${chunk}` : chunk;
    else out += neg ? ` - ${chunk}` : ` + ${chunk}`;
    started = true;
  }
  return out || "0";
}

function solveSurdEquation(node: MN, variable: string, inputLatex: string): SolverResult | null {
  let poly: Surd[] | null;
  try {
    poly = parseSurdPoly(node, variable);
  } catch {
    return null;
  }
  if (!poly) return null;
  poly = spTrim(poly);
  if (!poly.some((coef) => fieldK(coef) !== 0n)) return null;
  const deg = spDeg(poly);
  const v = texVar(variable);
  if (deg < 0) {
    return ok("solve", inputLatex, "\\text{infinitely many solutions}", "infinitely many solutions", [
      { title: "Identity", detail: "Both sides match wherever the expression is defined." },
    ]);
  }
  if (deg === 0) {
    return ok("solve", inputLatex, "\\text{no solution}", "no solution", [
      { title: "Contradiction", detail: "A non-zero number cannot equal zero, so there is no solution." },
    ]);
  }
  if (deg > 2) return null;
  const c = poly[0] ?? surdRat(q(0));
  const b = poly[1] ?? surdRat(q(0));
  const a = poly[2] ?? surdRat(q(0));
  if (deg === 1) {
    const root = divRadBySurd(surdToRad({ n: negQ(c.n), s: negQ(c.s), k: c.k }), b);
    if (!root) return null;
    const shown = formatRadSum(root);
    return ok("solve", inputLatex, `${v} = ${shown.latex}`, `${variable} = ${shown.text}`, [
      {
        title: "Linear equation",
        detail: "One side has a square-root coefficient. Move the constant, then divide.",
        latex: `${surdPolyLatex([c, b], variable)} = 0`,
      },
      {
        title: "Divide",
        detail: "Divide by the coefficient of the variable and simplify the square root.",
        latex: `${v} = ${shown.latex}`,
      },
    ]);
  }
  const bb = surdMul(b, b);
  const four = surdRat(q(4));
  const foura = bb && surdMul(four, a);
  const fourac = foura && surdMul(foura, c);
  const disc = bb && fourac ? surdSub(bb, fourac) : null;
  if (!disc) return null;
  const steps: Step[] = [
    {
      title: "Quadratic form",
      detail: `Identify a = ${surdText(a)}, b = ${surdText(b)}, and c = ${surdText(c)}.`,
      latex: `${surdPolyLatex([c, b, a], variable)} = 0`,
    },
    {
      title: "Discriminant",
      detail: "Compute D = b² − 4ac. Square roots in the coefficients stay exact.",
      latex: `D = (${surdLatex(b)})^{2} - 4\\cdot(${surdLatex(a)})\\cdot(${surdLatex(c)}) = ${surdLatex(disc)}`,
    },
  ];
  const twoA = surdMul(surdRat(q(2)), a);
  const sqrtD = sqrtSurdToRad(disc);
  if (!twoA || !sqrtD) {
    const latex = `\\frac{-(${surdLatex(b)}) \\pm \\sqrt{${surdLatex(disc)}}}{2\\cdot(${surdLatex(a)})}`;
    steps.push({
      title: "Quadratic formula",
      detail: "The discriminant does not simplify further, so the formula is the exact answer.",
      latex: `${v} = ${latex}`,
    });
    return ok("solve", inputLatex, `${v} = ${latex}`, `${variable} = (-(${surdText(b)}) ± sqrt(${surdText(disc)})) / (2*(${surdText(a)}))`, steps);
  }
  const minusB = surdToRad({ n: negQ(b.n), s: negQ(b.s), k: b.k });
  const imagPlus = sqrtD.complex ? sqrtD.terms : [];
  const realPlus = sqrtD.complex ? minusB : combineRad([...minusB, ...sqrtD.terms]);
  const realMinus = sqrtD.complex ? minusB : combineRad([...minusB, ...sqrtD.terms.map((term) => ({ ...term, coef: negQ(term.coef) }))]);
  const imagMinus = imagPlus.map((term) => ({ ...term, coef: negQ(term.coef) }));
  const firstReal = divRadBySurd(realPlus, twoA);
  const secondReal = divRadBySurd(realMinus, twoA);
  const firstImag = divRadBySurd(imagPlus, twoA);
  const secondImag = divRadBySurd(imagMinus, twoA);
  if (!firstReal || !secondReal || !firstImag || !secondImag) return null;
  const repeated = sameRad(firstReal, secondReal) && sameRad(firstImag, secondImag);
  const roots = repeated
    ? [{ real: firstReal, imag: firstImag }]
    : [
        { real: firstReal, imag: firstImag },
        { real: secondReal, imag: secondImag },
      ];
  steps.push({
    title: "Quadratic formula",
    detail: isZeroSurd(disc)
      ? "D is zero, so there is one repeated real root, x = −b / (2a)."
      : sqrtD.complex
        ? "D is negative, so the roots are complex conjugates."
        : "Substitute a, b, and the square root of D, then simplify.",
    latex: isZeroSurd(disc)
      ? `${v} = \\frac{-(${surdLatex(b)})}{2\\cdot(${surdLatex(a)})}`
      : `${v} = \\frac{-(${surdLatex(b)}) \\pm ${sqrtD.complex ? `\\sqrt{${surdLatex({ n: negQ(disc.n), s: negQ(disc.s), k: disc.k })}}\\, i` : `\\sqrt{${surdLatex(disc)}}`}}{2\\cdot(${surdLatex(a)})}`,
  });
  const shown = roots.map((root) => {
    const formatted = root.imag.length ? formatComplex(root.real, root.imag) : formatRadSum(root.real);
    return { ...formatted, value: root.imag.length ? null : radNumber(root.real) };
  });
  steps.push({
    title: "Simplify",
    detail: "Reduce the fraction and the square root.",
    latex: shown.map((root) => `${v} = ${root.latex}`).join("\\quad , \\quad "),
  });
  for (const root of shown) {
    if (root.value === null) continue;
    try {
      const left = numberFrom(node.compile().evaluate({ [variable]: root.value }));
      if (left !== null && Math.abs(left) < 1e-8) {
        steps.push({
          title: "Check",
          detail: `Substitute ${variable} = ${root.text}. Both sides agree.`,
          latex: "0 = 0",
        });
      }
    } catch {
      /* leave the exact root */
    }
  }
  return ok(
    "solve",
    inputLatex,
    shown.map((root) => `${v} = ${root.latex}`).join("\\quad , \\quad "),
    shown.map((root) => `${variable} = ${root.text}`).join(" or "),
    steps,
  );
}

function sameRad(a: Rad[], b: Rad[]): boolean {
  const left = combineRad(a).sort((x, y) => (x.k < y.k ? -1 : 1));
  const right = combineRad(b).sort((x, y) => (x.k < y.k ? -1 : 1));
  return left.length === right.length && left.every((term, i) => term.k === right[i].k && term.coef.n === right[i].coef.n && term.coef.d === right[i].coef.d);
}

function radNumber(terms: Rad[]): number {
  return terms.reduce((sum, term) => sum + (Number(term.coef.n) / Number(term.coef.d)) * Math.sqrt(Number(term.k)), 0);
}

function runSolve(input: string, variable: string): SolverResult {
  const split = splitEquation(input);
  if (split && "error" in split) return { ok: false, error: split.error };
  const left = split ? split.left : input;
  const right = split ? split.right : "0";
  let diffNode: MN;
  try {
    diffNode = parse(`(${left})-(${right})`);
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  const vars = freeVars(diffNode);
  if (vars.length === 1 && vars[0] !== variable) return runSolve(input, vars[0]);
  const trig = tryTrigSolve(left, right, variable);
  if (trig) return trig;
  const radical = trySqrtSolve(left, right, variable);
  if (radical) return radical;
  const exponential = tryExpSolve(left, right, variable);
  if (exponential) return exponential;
  const logarithmic = tryLogSolve(left, right, variable);
  if (logarithmic) return logarithmic;
  const absolute = tryAbsSolve(left, right, variable);
  if (absolute) return absolute;
  const rat = safeRat(diffNode, variable);
  if (!rat) {
    const inputLatex = split ? `${texOf(left)} = ${texOf(right)}` : `${texOf(left)} = 0`;
    const linear = tryLinearFormula(diffNode, variable);
    if (linear) return linear;
    const surd = solveSurdEquation(diffNode, variable, inputLatex);
    if (surd) return surd;
    return {
      ok: false,
      error: "Offline solving covers polynomial equations and basic sin, cos, and tan equations in one variable.",
    };
  }
  const inputLatex = split ? `${texOf(left)} = ${texOf(right)}` : `${texOf(left)} = 0`;
  const steps: Step[] = [
    {
      title: split ? "Both sides" : "Assume zero",
      detail: split
        ? "Move every term to the left side so the equation says expression = 0."
        : "No equals sign was entered, so this was solved as expression = 0.",
      latex: `${polyOver(rat, variable)} = 0`,
    },
  ];
  if (isZeroPoly(rat.num)) {
    const holes = denominatorHoles(rat.den);
    const noVariable = freeVars(diffNode).length === 0;
    if (!holes.length) {
      return ok(
        "solve",
        inputLatex,
        noVariable ? "\\text{true}" : "\\text{infinitely many solutions}",
        noVariable ? "true" : "infinitely many solutions",
        [
          ...steps,
          {
            title: noVariable ? "True statement" : "Identity",
            detail: noVariable
              ? "Both sides are the same number, so the equation is true. It is not an unknown to solve."
              : "The two sides are equal for every value where the expression is defined.",
          },
        ],
      );
    }
    const except = holes.map((hole) => `${variable} \\neq ${qLatex(hole)}`).join(",\\ ");
    const exceptText = holes.map((hole) => `${variable} ≠ ${qText(hole)}`).join(", ");
    return ok("solve", inputLatex, `\\text{true for every } ${texVar(variable)} \\text{ except } ${except}`, `true for every ${variable} except ${exceptText}`, [
      ...steps,
      {
        title: "Defined where the denominator is not zero",
        detail: "The two sides match after simplifying, but a denominator still cannot be zero.",
        latex: except,
      },
    ]);
  }
  if (degree(rat.num) < 0 || (degree(rat.num) === 0 && !isZeroQ(rat.num[0]))) {
    const noVariable = freeVars(diffNode).length === 0;
    return ok("solve", inputLatex, noVariable ? "\\text{false}" : "\\text{no solution}", noVariable ? "false" : "no solution", [
      ...steps,
      {
        title: noVariable ? "False statement" : "Contradiction",
        detail: noVariable ? "The two sides are different numbers, so the equation is false." : "A non-zero number cannot equal zero, so there is no solution.",
      },
    ]);
  }
  const num = rat.num;
  const deg = degree(num);
  let solutions: { latex: string; text: string; re: number; im: number }[] = [];
  if (deg === 1) {
    const a = num[1];
    const b = num[0];
    const root = divQ(negQ(b), a);
    const rootLatex = qLatex(root);
    steps.push({
      title: "Linear equation",
      detail: `Standard form is ${qText(a)}${variable} + (${qText(b)}) = 0. Isolate ${variable}.`,
      latex: `${polyLatex(num, variable)} = 0`,
    });
    steps.push({
      title: b.n >= 0n ? "Subtract the constant" : "Add the constant",
      detail: b.n >= 0n ? `Subtract ${qText(b)} from both sides.` : `Add ${qText(negQ(b))} to both sides.`,
      latex: `${qLatex(a)}${texVar(variable)} = ${qLatex(negQ(b))}`,
    });
    steps.push({
      title: "Divide",
      detail: `Divide both sides by ${qText(a)}.`,
      latex: `${texVar(variable)} = ${rootLatex}`,
    });
    solutions = [{ latex: rootLatex, text: qText(root), re: Number(root.n) / Number(root.d), im: 0 }];
  } else if (deg === 2) {
    const quad = quadraticExact(num[2], num[1], num[0]);
    steps.push(...quadraticSteps(num, variable, quad));
    solutions = quad.roots;
  } else {
    const factored = factorRationalPoly(num);
    steps.push({
      title: "Factor",
      detail: "Search for rational roots and divide them out.",
      latex: factorizationLatex(factored, variable),
    });
    for (const factor of factored.factors) {
      const root = q(factor.p, factor.q);
      solutions.push({ latex: qLatex(root), text: qText(root), re: Number(root.n) / Number(root.d), im: 0 });
    }
    for (const quad of factored.quadratics) {
      const coeffs = quad.coeffs.map((c) => q(c));
      const solved = quadraticExact(coeffs[2] ?? q(0), coeffs[1] ?? q(0), coeffs[0] ?? q(0));
      steps.push(...quadraticSteps(coeffs, variable, solved));
      solutions.push(...solved.roots);
    }
    if (factored.rest.length === 3) {
      const quad = quadraticExact(q(factored.rest[2]), q(factored.rest[1]), q(factored.rest[0]));
      steps.push(...quadraticSteps([q(factored.rest[0]), q(factored.rest[1]), q(factored.rest[2])], variable, quad));
      solutions.push(...quad.roots);
    } else if (factored.rest.length > 3) {
      steps.push({
        title: "Remaining factor",
        detail: "The leftover factor has no rational roots. Approximate real roots are listed when they can be found.",
        latex: polyLatex(factored.rest.map((c) => q(c)), variable),
      });
    }
  }
  const excluded = solutions.filter((solution) => Math.abs(evalPolyNum(rat.den, solution.re)) < 1e-8 && solution.im === 0);
  const kept = solutions.filter((solution) => !excluded.includes(solution));
  if (!kept.length) {
    return ok("solve", inputLatex, "\\text{no solution}", "no solution", [
      ...steps,
      { title: "Domain", detail: "Every candidate made a denominator zero, so none are allowed." },
    ]);
  }
  if (excluded.length) {
    steps.push({
      title: "Reject invalid roots",
      detail: "Roots that make a denominator zero are not solutions.",
    });
  }
  for (const solution of kept) {
    if (solution.im !== 0 || !split) continue;
    try {
      const L = numberFrom(math.evaluate(left, { [variable]: solution.re }));
      const R = numberFrom(math.evaluate(right, { [variable]: solution.re }));
      if (L !== null && R !== null) {
        steps.push({
          title: "Check",
          detail: `Substitute ${variable} = ${solution.text}.`,
          latex: `${prettyNumeric(L).latex} = ${prettyNumeric(R).latex}`,
        });
      }
    } catch {
      /* complex or symbolic side */
    }
  }
  const resultLatex = kept.map((solution) => `${texVar(variable)} = ${solution.latex}`).join("\\quad , \\quad ");
  const resultText = kept.map((solution) => `${variable} = ${solution.text}`).join(" or ");
  return ok("solve", inputLatex, resultLatex, resultText, steps);
}

function quadraticSteps(
  num: Q[],
  variable: string,
  quad: ReturnType<typeof quadraticExact>,
): Step[] {
  const a = num[2] ?? q(0);
  const b = num[1] ?? q(0);
  const c = num[0] ?? q(0);
  const v = texVar(variable);
  return [
    {
      title: "Quadratic form",
      detail: `Identify a = ${qText(a)}, b = ${qText(b)}, and c = ${qText(c)} in a${variable}² + b${variable} + c = 0.`,
      latex: `${polyLatex([c, b, a], variable)} = 0`,
    },
    {
      title: "Discriminant",
      detail: "Compute D = b² − 4ac. The sign of D tells how many real roots there are.",
      latex: `D = ${qLatex(quad.discriminant)}`,
    },
    {
      title: "Quadratic formula",
      detail:
        quad.kind === "complex"
          ? "D is negative, so the roots are complex conjugates."
          : quad.kind === "double"
            ? "D is zero, so there is one repeated real root."
            : "D is positive, so there are two real roots.",
      latex: `${v} = \\frac{-(${qLatex(b)}) \\pm \\sqrt{${qLatex(quad.discriminant)}}}{2\\cdot(${qLatex(a)})}`,
    },
    {
      title: "Simplify",
      detail: "Reduce the fraction and the square root.",
      latex: `${v} = ${quad.combinedLatex}`,
    },
  ];
}

function polyOver(rat: Rat, v: string): string {
  if (degree(rat.den) <= 0 && isZeroQ(subQ(rat.den[0] ?? q(1), q(1)))) return polyLatex(rat.num, v);
  return `\\frac{${polyLatex(rat.num, v)}}{${polyLatex(rat.den, v)}}`;
}

function factorizationLatex(
  factored: ReturnType<typeof factorRationalPoly>,
  v: string,
): string {
  const parts: string[] = [];
  const content = contentLatex(factored.content);
  if (content) parts.push(content);
  const bodies: string[] = [];
  for (const factor of factored.factors) bodies.push(renderLinearFactor(factor, v).latex);
  for (const quad of factored.quadratics) bodies.push(`\\left(${polyLatex(quad.coeffs.map((c) => q(c)), v)}\\right)`);
  for (const piece of factored.higher) bodies.push(`\\left(${polyLatex(piece.coeffs.map((c) => q(c)), v)}\\right)`);
  if (factored.rest.length > 2) bodies.push(`\\left(${polyLatex(factored.rest.map((c) => q(c)), v)}\\right)`);
  parts.push(...withPowers(bodies));
  return parts.join("") || "1";
}

function withPowers(items: string[]): string[] {
  const grouped: { item: string; count: number }[] = [];
  for (const item of items) {
    const last = grouped[grouped.length - 1];
    if (last && last.item === item) last.count++;
    else grouped.push({ item, count: 1 });
  }
  return grouped.map(({ item, count }) => (count === 1 ? item : `${item}^{${count}}`));
}

function tryTrigSolve(left: string, right: string, variable: string): SolverResult | null {
  let leftNode: MN;
  let rightNode: MN;
  try {
    leftNode = parse(left);
    rightNode = parse(right);
  } catch {
    return null;
  }
  const patterns = [
    { fn: leftNode, valueNode: rightNode },
    { fn: rightNode, valueNode: leftNode },
  ];
  for (const pattern of patterns) {
    const piece = trigPiece(pattern.fn);
    if (!piece || freeVars(pattern.valueNode).length) continue;
    const numeric = constRational(pattern.valueNode);
    if (!numeric) continue;
    const argRat = safeRat(piece.arg, variable);
    if (!argRat || degree(argRat.den) > 0 || degree(argRat.num) > 1) continue;
    const slope = argRat.num[1] ?? q(0);
    const intercept = argRat.num[0] ?? q(0);
    if (isZeroQ(slope) || isZeroQ(piece.coef)) continue;
    const ratio = divQ(numeric, piece.coef);
    if (piece.power === 2) {
      if (ratio.n < 0n) {
        return ok("solve", `${texOf(left)} = ${texOf(right)}`, "\\text{no solution}", "no solution", [
          { title: "Range", detail: "A square is never negative, so this equation has no solution." },
        ]);
      }
      const roots = ratio.n === 0n ? [q(0)] : [sqrtAsQ(ratio), negQ(sqrtAsQ(ratio) ?? q(0))].filter((item): item is Q => item !== null);
      if (!roots.length) continue;
      const answers = roots.map((root) => trigGeneral(piece.name, Number(root.n) / Number(root.d), variable, slope, intercept, root));
      return ok(
        "solve",
        `${texOf(left)} = ${texOf(right)}`,
        answers.map((answer) => answer.latex).join("\\quad \\text{or}\\quad "),
        answers.map((answer) => answer.text).join(" or "),
        [
          { title: "Square root", detail: "A squared trig value gives two opposite values, both of which are solved.", latex: `${piece.name} = \\pm ${qLatex(roots[0])}` },
          ...answers.flatMap((answer) => answer.steps),
        ],
      );
    }
    const k = Number(ratio.n) / Number(ratio.d);
    if (piece.name !== "tan" && Math.abs(k) > 1) {
      return ok("solve", `${texOf(left)} = ${texOf(right)}`, "\\text{no solution}", "no solution", [
        { title: "Range", detail: `${piece.name} only outputs values from -1 to 1, so this equation has no solution.` },
      ]);
    }
    const general = trigGeneral(piece.name, k, variable, slope, intercept, ratio);
    return ok("solve", `${texOf(left)} = ${texOf(right)}`, general.latex, general.text, [
      {
        title: "Isolate the trig function",
        detail: isZeroQ(subQ(piece.coef, q(1))) ? `The equation is ${piece.name} of a linear expression.` : "Divide by the coefficient so the trig function stands alone.",
        latex: `\\${piece.name}\\left(${polyLatex([intercept, slope], variable)}\\right) = ${qLatex(ratio)}`,
      },
      ...general.steps.slice(1),
    ]);
  }
  return null;
}

function trigPiece(node: MN): { name: "sin" | "cos" | "tan"; arg: MN; coef: Q; power: number } | null {
  if (node.type === "ParenthesisNode" && node.content) return trigPiece(node.content);
  if (node.type === "FunctionNode") {
    const name = fnName(node);
    if ((name === "sin" || name === "cos" || name === "tan") && node.args?.[0]) return { name, arg: node.args[0], coef: q(1), power: 1 };
  }
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = trigPiece(node.args[0]);
    return inner ? { ...inner, coef: negQ(inner.coef) } : null;
  }
  if (node.type === "OperatorNode" && node.op === "^" && node.args?.length === 2) {
    const base = trigPiece(node.args[0]);
    if (!base || base.power !== 1 || integerConstant(node.args[1]) !== 2) return null;
    return { ...base, power: 2 };
  }
  if (node.type === "OperatorNode" && node.op === "*" && node.args) {
    let coef = q(1);
    let core: { name: "sin" | "cos" | "tan"; arg: MN; coef: Q; power: number } | null = null;
    for (const arg of node.args) {
      const piece = trigPiece(arg);
      if (piece) {
        if (core) return null;
        core = piece;
      } else {
        const value = constRational(arg);
        if (!value) return null;
        coef = mulQ(coef, value);
      }
    }
    return core ? { ...core, coef: mulQ(coef, core.coef) } : null;
  }
  return null;
}

function constRational(node: MN): Q | null {
  const rat = safeRat(node, "x");
  if (!rat || degree(rat.den) > 0 || degree(rat.num) > 0) return null;
  return divQ(rat.num[0] ?? q(0), rat.den[0] ?? q(1));
}

function sqrtAsQ(value: Q): Q | null {
  if (value.n < 0n) return null;
  const scale = value.n * value.d;
  let inside = scale;
  let out = 1n;
  let p = 2n;
  while (p * p <= inside && p < 10000n) {
    const pp = p * p;
    if (inside % pp === 0n) {
      inside /= pp;
      out *= p;
    } else p = p === 2n ? 3n : p + 2n;
  }
  if (inside !== 1n) return null;
  return q(out, value.d);
}

function trigGeneral(
  name: string,
  k: number,
  v: string,
  slope: Q,
  intercept: Q,
  exact: Q,
): { latex: string; text: string; steps: Step[] } {
  const vtex = texVar(v);
  const argLatex = polyLatex([intercept, slope], v);
  const steps: Step[] = [
    {
      title: "Isolate the trig function",
      detail: `The equation is ${name} of a linear expression equal to ${qText(exact)}.`,
      latex: `\\${name}\\left(${argLatex}\\right) = ${qLatex(exact)}`,
    },
  ];
  const angle = specialAngle(name, k);
  let coreLatex = "";
  let coreText = "";
  if (angle) {
    coreLatex = angle.latex;
    coreText = angle.text;
    steps.push({ title: "Special angle", detail: angle.detail, latex: coreLatex });
  } else {
    const fn = name === "sin" ? "\\arcsin" : name === "cos" ? "\\arccos" : "\\arctan";
    coreLatex = `${fn}\\left(${qLatex(exact)}\\right)`;
    coreText = `${name === "sin" ? "asin" : name === "cos" ? "acos" : "atan"}(${qText(exact)})`;
    steps.push({ title: "Inverse function", detail: "Take the inverse. The general solution also includes the matching co-terminal angles.", latex: coreLatex });
  }
  const solved = solveLinearAngle(coreLatex, coreText, slope, intercept, v);
  steps.push({
    title: "Solve for the variable",
    detail: `Let the inside equal that angle family, then solve the linear equation for ${v}.`,
    latex: solved.latex,
  });
  steps.push({
    title: "General solution",
    detail:
      name === "sin"
        ? "Sine repeats every half turn with a sign that alternates, written as multiplication by (−1)^n."
        : name === "cos"
          ? "Cosine uses the angle on both sides of zero and repeats every full turn."
          : "Tangent has period π, so add nπ for any integer n.",
  });
  return { latex: `${vtex} = ${solved.latex}`, text: `${v} = ${solved.text}`, steps };
}

function piFrac(num: number, den: number): { latex: string; text: string } {
  const g = Number(gcdBigLocal(BigInt(num), BigInt(den)));
  const n = num / g;
  const d = den / g;
  if (n === 0) return { latex: "0", text: "0" };
  if (d === 1) return { latex: n === 1 ? "\\pi" : `${n}\\pi`, text: n === 1 ? "pi" : `${n}pi` };
  if (n === 1) return { latex: `\\frac{\\pi}{${d}}`, text: `pi/${d}` };
  return { latex: `\\frac{${n}\\pi}{${d}}`, text: `${n}pi/${d}` };
}

function gcdBigLocal(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1n;
}

function specialAngle(name: string, k: number): { latex: string; text: string; detail: string } | null {
  const rows: { k: number; sin: [number, number] | null; cos: [number, number] | null; tan: [number, number] | null }[] = [
    { k: 0, sin: [0, 1], cos: [1, 2], tan: [0, 1] },
    { k: 0.5, sin: [1, 6], cos: [1, 3], tan: null },
    { k: Math.SQRT2 / 2, sin: [1, 4], cos: [1, 4], tan: null },
    { k: Math.sqrt(3) / 2, sin: [1, 3], cos: [1, 6], tan: null },
    { k: 1, sin: [1, 2], cos: [0, 1], tan: [1, 4] },
    { k: Math.sqrt(3), sin: null, cos: null, tan: [1, 3] },
  ];
  const sign = k < 0 ? -1 : 1;
  const absK = Math.abs(k);
  for (const row of rows) {
    if (Math.abs(absK - row.k) > 1e-8) continue;
    let frac = name === "sin" ? row.sin : name === "cos" ? row.cos : row.tan;
    if (!frac) continue;
    if (name === "cos" && sign < 0) frac = [frac[1] - frac[0], frac[1]];
    const shown = piFrac(frac[0], frac[1]);
    const negative = sign < 0 && name !== "cos";
    const wrapped = negative ? `\\left(-${shown.latex}\\right)` : shown.latex;
    const wrappedText = negative ? `(-${shown.text})` : shown.text;
    const latex =
      name === "sin"
        ? `(-1)^{n}${wrapped} + n\\pi`
        : name === "cos"
          ? `\\pm ${shown.latex} + 2n\\pi`
          : `${wrapped} + n\\pi`;
    const text =
      name === "sin"
        ? `(-1)^n * ${wrappedText} + n pi`
        : name === "cos"
          ? `± ${shown.text} + 2n pi`
          : `${wrappedText} + n pi`;
    return { latex, text, detail: `Recognise ${prettyNumeric(k).text} as a standard angle. n is any integer.` };
  }
  return null;
}

function trySqrtSolve(left: string, right: string, variable: string): SolverResult | null {
  let leftNode: MN;
  let rightNode: MN;
  try {
    leftNode = parse(left);
    rightNode = parse(right);
  } catch {
    return null;
  }
  const sides = [
    { radical: leftNode, other: rightNode },
    { radical: rightNode, other: leftNode },
  ];
  for (const side of sides) {
    const peeled = sqrtPiece(side.radical);
    if (!peeled || freeVars(side.other).length) continue;
    const target = constRational(side.other);
    if (!target) continue;
    if (target.n < 0n) {
      return ok("solve", `${texOf(left)} = ${texOf(right)}`, "\\text{no solution}", "no solution", [
        { title: "Range", detail: "A square root is never negative, so this equation has no solution." },
      ]);
    }
    const ratio = isZeroQ(peeled.coef) ? null : divQ(target, peeled.coef);
    if (!ratio || ratio.n < 0n) return null;
    const squared = mulQ(ratio, ratio);
    const inner = runSolve(`(${peeled.arg.toString()})-(${qText(squared)})=0`, variable);
    if (!inner.ok) return inner;
    return ok("solve", `${texOf(left)} = ${texOf(right)}`, inner.resultLatex, inner.resultText, [
      { title: "Square both sides", detail: "A square root equal to a non-negative number becomes an ordinary equation after squaring.", latex: `${peeled.arg.toTex()} = ${qLatex(squared)}` },
      ...inner.steps,
    ]);
  }
  return null;
}

function sqrtPiece(node: MN): { arg: MN; coef: Q } | null {
  if (node.type === "ParenthesisNode" && node.content) return sqrtPiece(node.content);
  if (node.type === "FunctionNode" && fnName(node) === "sqrt" && node.args?.[0]) return { arg: node.args[0], coef: q(1) };
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = sqrtPiece(node.args[0]);
    return inner ? { ...inner, coef: negQ(inner.coef) } : null;
  }
  if (node.type === "OperatorNode" && node.op === "*" && node.args) {
    let coef = q(1);
    let core: { arg: MN; coef: Q } | null = null;
    for (const arg of node.args) {
      const piece = sqrtPiece(arg);
      if (piece) {
        if (core) return null;
        core = piece;
      } else {
        const value = constRational(arg);
        if (!value) return null;
        coef = mulQ(coef, value);
      }
    }
    return core ? { arg: core.arg, coef: mulQ(coef, core.coef) } : null;
  }
  return null;
}

function tryExpSolve(left: string, right: string, variable: string): SolverResult | null {
  let leftNode: MN;
  let rightNode: MN;
  try {
    leftNode = parse(left);
    rightNode = parse(right);
  } catch {
    return null;
  }
  const sides = [
    { power: leftNode, other: rightNode },
    { power: rightNode, other: leftNode },
  ];
  for (const side of sides) {
    if (side.power.type !== "OperatorNode" || side.power.op !== "^" || side.power.args?.length !== 2) continue;
    const [baseNode, expNode] = side.power.args;
    if (freeVars(baseNode).length || freeVars(side.other).length) continue;
    const base = constRational(baseNode);
    const target = constRational(side.other);
    if (!base || !target || base.n <= 0n || target.n <= 0n) continue;
    const exponent = matchExponent(base, target);
    if (!exponent) continue;
    const linear = linearCoeffs(expNode, variable);
    if (!linear || isZeroQ(linear.a)) continue;
    const root = divQ(subQ(exponent, linear.b), linear.a);
    return ok("solve", `${texOf(left)} = ${texOf(right)}`, `${texVar(variable)} = ${qLatex(root)}`, `${variable} = ${qText(root)}`, [
      { title: "Same base", detail: "Write both sides as powers of the same primes, then match the exponents.", latex: `${qLatex(base)}^{${polyLatex([linear.b, linear.a], variable)}} = ${qLatex(target)}` },
      { title: "Solve the exponent", detail: "The exponents are equal, so solve that linear equation.", latex: `${texVar(variable)} = ${qLatex(root)}` },
    ]);
  }
  return null;
}

function matchExponent(base: Q, target: Q): Q | null {
  const left = signedFactors(base);
  const right = signedFactors(target);
  const primes = new Set([...left.keys(), ...right.keys()]);
  if (!primes.size) return base.n === target.n && base.d === target.d ? q(1) : null;
  let found: Q | null = null;
  for (const prime of primes) {
    const be = left.get(prime) ?? 0;
    const te = right.get(prime) ?? 0;
    if (be === 0) return null;
    const next = q(te, be);
    if (found && (found.n !== next.n || found.d !== next.d)) return null;
    found = next;
  }
  return found;
}

function signedFactors(value: Q): Map<bigint, number> {
  const map = factorMap(value.n);
  for (const [prime, exp] of factorMap(value.d)) map.set(prime, (map.get(prime) ?? 0) - exp);
  return map;
}

function factorMap(n: bigint): Map<bigint, number> {
  const map = new Map<bigint, number>();
  let x = n < 0n ? -n : n;
  let p = 2n;
  while (p * p <= x && p < 100000n) {
    if (x % p === 0n) {
      map.set(p, (map.get(p) ?? 0) + 1);
      x /= p;
    } else p = p === 2n ? 3n : p + 2n;
  }
  if (x > 1n) map.set(x, (map.get(x) ?? 0) + 1);
  return map;
}

function tryLogSolve(left: string, right: string, variable: string): SolverResult | null {
  let leftNode: MN;
  let rightNode: MN;
  try {
    leftNode = parse(left);
    rightNode = parse(right);
  } catch {
    return null;
  }
  const sides = [
    { fn: leftNode, other: rightNode },
    { fn: rightNode, other: leftNode },
  ];
  for (const side of sides) {
    const name = fnName(side.fn);
    if (!name || !side.fn.args?.[0] || freeVars(side.other).length) continue;
    const arg = side.fn.args[0];
    const linear = linearCoeffs(arg, variable);
    const k = constRational(side.other);
    if (!linear || !k || isZeroQ(linear.a)) continue;
    let targetLatex = "";
    let targetText = "";
    let root: Q | null = null;
    if ((name === "log10" || (name === "log" && side.fn.args.length === 2 && constRational(side.fn.args[1])?.n === 10n)) && k.d === 1n && k.n >= 0n && k.n <= 12n) {
      root = q(10n ** k.n);
      targetLatex = root.n.toString();
      targetText = root.n.toString();
    } else if (name === "log" && side.fn.args.length === 1) {
      if (k.n === 0n) {
        root = q(1);
        targetLatex = "1";
        targetText = "1";
      } else {
        targetLatex = k.n === 1n && k.d === 1n ? "e" : `e^{${qLatex(k)}}`;
        targetText = k.n === 1n && k.d === 1n ? "e" : `e^(${qText(k)})`;
      }
    } else continue;
    if (root) {
      const solved = divQ(subQ(root, linear.b), linear.a);
      if (solved.n < 0n && name !== "log") {
        /* domain checked below for the argument value */
      }
      const value = addQ(mulQ(linear.a, solved), linear.b);
      if (value.n <= 0n) {
        return ok("solve", `${texOf(left)} = ${texOf(right)}`, "\\text{no solution}", "no solution", [
          { title: "Domain", detail: "A logarithm needs a positive input, and this candidate is not positive." },
        ]);
      }
      return ok("solve", `${texOf(left)} = ${texOf(right)}`, `${texVar(variable)} = ${qLatex(solved)}`, `${variable} = ${qText(solved)}`, [
        { title: "Rewrite the logarithm", detail: "If log(argument) equals a number, the argument is the matching power.", latex: `${polyLatex([linear.b, linear.a], variable)} = ${targetLatex}` },
        { title: "Solve", detail: "Solve the linear equation and keep only a positive argument.", latex: `${texVar(variable)} = ${qLatex(solved)}` },
      ]);
    }
    const shift = isZeroQ(linear.b) ? targetLatex : `\\frac{${targetLatex} - ${qLatex(linear.b)}}{${qLatex(linear.a)}}`;
    const shiftText = isZeroQ(linear.b) ? targetText : `(${targetText} - ${qText(linear.b)}) / (${qText(linear.a)})`;
    return ok("solve", `${texOf(left)} = ${texOf(right)}`, `${texVar(variable)} = ${shift}`, `${variable} = ${shiftText}`, [
      { title: "Rewrite the logarithm", detail: "Natural log is the inverse of e^x. The argument must stay positive.", latex: `${polyLatex([linear.b, linear.a], variable)} = ${targetLatex}` },
      { title: "Solve", detail: "Isolate the variable. e stays in the exact answer.", latex: `${texVar(variable)} = ${shift}` },
    ]);
  }
  return null;
}

function tryAbsSolve(left: string, right: string, variable: string): SolverResult | null {
  let leftNode: MN;
  let rightNode: MN;
  try {
    leftNode = parse(left);
    rightNode = parse(right);
  } catch {
    return null;
  }
  const sides = [
    { abs: leftNode, other: rightNode },
    { abs: rightNode, other: leftNode },
  ];
  for (const side of sides) {
    const inner = absPiece(side.abs);
    if (!inner || freeVars(side.other).length) continue;
    const target = constRational(side.other);
    if (!target) continue;
    if (target.n < 0n) {
      return ok("solve", `${texOf(left)} = ${texOf(right)}`, "\\text{no solution}", "no solution", [
        { title: "Range", detail: "An absolute value is never negative, so this equation has no solution." },
      ]);
    }
    const linear = linearCoeffs(inner, variable);
    if (!linear || isZeroQ(linear.a)) continue;
    const roots = [target, negQ(target)].map((value) => divQ(subQ(value, linear.b), linear.a));
    const unique = roots.filter((root, index) => roots.findIndex((item) => item.n === root.n && item.d === root.d) === index);
    return ok(
      "solve",
      `${texOf(left)} = ${texOf(right)}`,
      unique.map((root) => `${texVar(variable)} = ${qLatex(root)}`).join("\\quad , \\quad "),
      unique.map((root) => `${variable} = ${qText(root)}`).join(" or "),
      [
        { title: "Absolute value", detail: "The inside can equal the number or its opposite.", latex: `${polyLatex([linear.b, linear.a], variable)} = \\pm ${qLatex(target)}` },
        { title: "Both cases", detail: "Solve each linear equation.", latex: unique.map((root) => `${texVar(variable)} = ${qLatex(root)}`).join(",\\ ") },
      ],
    );
  }
  return null;
}

function absPiece(node: MN): MN | null {
  if (node.type === "ParenthesisNode" && node.content) return absPiece(node.content);
  if (node.type === "FunctionNode" && fnName(node) === "abs" && node.args?.[0]) return node.args[0];
  return null;
}

function tryLinearFormula(node: MN, variable: string): SolverResult | null {
  const names = freeVars(node);
  if (names.length !== 2 || !names.includes(variable)) return null;
  const other = names.find((name) => name !== variable);
  if (!other) return null;
  const expr = node.toString();
  let at0: MN;
  let at1: MN;
  try {
    at0 = parse(expr.replace(new RegExp(`\\b${other}\\b`, "g"), "(0)"));
    at1 = parse(expr.replace(new RegExp(`\\b${other}\\b`, "g"), "(1)"));
  } catch {
    return null;
  }
  const r0 = safeRat(at0, variable);
  const r1 = safeRat(at1, variable);
  if (!r0 || !r1 || degree(r0.den) > 0 || degree(r1.den) > 0 || degree(r0.num) > 1 || degree(r1.num) > 1) return null;
  const a = r0.num[1] ?? q(0);
  const c = r0.num[0] ?? q(0);
  const b = subQ(r1.num[0] ?? q(0), c);
  if (isZeroQ(a)) return { ok: false, error: `${variable} does not appear as a linear term to solve for.` };
  const nb = negQ(b);
  const nc = negQ(c);
  const num = linearLatex(nb, nc, other);
  const latex = a.n === 1n && a.d === 1n ? num : `\\frac{${num}}{${qLatex(a)}}`;
  const text = a.n === 1n && a.d === 1n ? linearText(nb, nc, other) : `(${linearText(nb, nc, other)}) / (${qText(a)})`;
  return ok("solve", `${texVar(variable)} = ${latex}`, `${texVar(variable)} = ${latex}`, `${variable} = ${text}`, [
    {
      title: "Two variables",
      detail: `This is linear in ${variable} and ${other}. Solve for ${variable} and leave ${other} in the answer.`,
      latex: `${qLatex(a)}${texVar(variable)} + ${linearLatex(b, c, other)} = 0`,
    },
    { title: "Rearrange", detail: `Divide by the coefficient of ${variable}.`, latex: `${texVar(variable)} = ${latex}` },
  ]);
}

function linearLatex(slope: Q, intercept: Q, name: string): string {
  const v = texVar(name);
  if (isZeroQ(slope)) return qLatex(intercept);
  const mag = slope.n < 0n ? negQ(slope) : slope;
  const body = mag.n === 1n && mag.d === 1n ? v : `${qLatex(mag)}${v}`;
  const signed = slope.n < 0n ? `-${body}` : body;
  if (isZeroQ(intercept)) return signed;
  return intercept.n < 0n ? `${signed} - ${qLatex(negQ(intercept))}` : `${signed} + ${qLatex(intercept)}`;
}

function linearText(slope: Q, intercept: Q, name: string): string {
  if (isZeroQ(slope)) return qText(intercept);
  const mag = slope.n < 0n ? qText(negQ(slope)) : qText(slope);
  const body = mag === "1" ? name : `${mag}${name}`;
  const signed = slope.n < 0n ? `-${body}` : body;
  if (isZeroQ(intercept)) return signed;
  return intercept.n < 0n ? `${signed} - ${qText(negQ(intercept))}` : `${signed} + ${qText(intercept)}`;
}

function splitCompare(input: string): { left: string; right: string; op: "<" | ">" | "<=" | ">=" } | null {
  const match = input.match(/^(.*?)(<=|>=|<|>)(.*)$/);
  if (!match?.[1] || !match[3] || /[<>]/.test(match[3])) return null;
  const op = match[2];
  if (op !== "<" && op !== ">" && op !== "<=" && op !== ">=") return null;
  return { left: match[1], right: match[3], op };
}

function solveInequality(compare: { left: string; right: string; op: "<" | ">" | "<=" | ">=" }, variable: string): SolverResult {
  let diff: MN;
  try {
    diff = parse(`(${compare.left})-(${compare.right})`);
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  const names = freeVars(diff);
  if (names.length > 1) return { ok: false, error: "Offline inequalities cover one variable at a time." };
  const use = names[0] ?? variable;
  const rat = safeRat(diff, use);
  if (!rat || degree(rat.den) > 0 || degree(rat.num) > 1) {
    return { ok: false, error: "Offline inequalities cover linear comparisons such as 2x+3>11." };
  }
  const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
  const a = poly[1] ?? q(0);
  const b = poly[0] ?? q(0);
  if (isZeroQ(a)) {
    const holds = compareHolds(b, q(0), compare.op);
    return ok("solve", `${texOf(compare.left)} ${compare.op} ${texOf(compare.right)}`, holds ? "\\text{true}" : "\\text{false}", holds ? "true" : "false", [
      { title: holds ? "True statement" : "False statement", detail: "There is no variable, so compare the two numbers directly." },
    ]);
  }
  const boundary = divQ(negQ(b), a);
  const op = a.n < 0n ? flipCompare(compare.op) : compare.op;
  return ok("solve", `${texOf(compare.left)} ${compare.op} ${texOf(compare.right)}`, `${texVar(use)} ${op} ${qLatex(boundary)}`, `${use} ${op} ${qText(boundary)}`, [
    { title: "Linear inequality", detail: "Move the constant terms, then divide by the coefficient of the variable.", latex: `${qLatex(a)}${texVar(use)} ${compare.op} ${qLatex(negQ(b))}` },
    {
      title: a.n < 0n ? "Reverse the sign" : "Keep the sign",
      detail: a.n < 0n ? "Dividing by a negative number reverses the inequality." : "The coefficient is positive, so the inequality sign stays the same.",
      latex: `${texVar(use)} ${op} ${qLatex(boundary)}`,
    },
  ]);
}

function flipCompare(op: "<" | ">" | "<=" | ">="): "<" | ">" | "<=" | ">=" {
  if (op === "<") return ">";
  if (op === ">") return "<";
  if (op === "<=") return ">=";
  return "<=";
}

function compareHolds(left: Q, right: Q, op: "<" | ">" | "<=" | ">="): boolean {
  const d = left.n * right.d - right.n * left.d;
  if (op === "<") return d < 0n;
  if (op === ">") return d > 0n;
  if (op === "<=") return d <= 0n;
  return d >= 0n;
}

function tryFiniteSum(input: string): SolverResult | null {
  const match = input.match(/^sum\((.*),([A-Za-z][A-Za-z0-9]*),([^,]+),([^,]+)\)$/);
  if (!match) return null;
  const [, expr, variable, lower, upper] = match;
  if (!/^-?\d+$/.test(lower) || !/^-?\d+$/.test(upper)) {
    return { ok: false, error: "A sigma sum needs whole-number limits, like sum(k,1,10)." };
  }
  const start = Number(lower);
  const end = Number(upper);
  if (end < start || end - start > 2000) return { ok: false, error: "Sigma limits need the upper end at or after the lower end, with at most 2000 terms." };
  let node: MN;
  try {
    node = parse(expr);
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  const rat = safeRat(node, variable);
  if (rat && degree(rat.den) <= 0 && degree(rat.num) <= 6) {
    const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
    let total = q(0);
    for (let k = start; k <= end; k++) total = addQ(total, evalPolyAt(poly, q(k)));
    return ok("calculate", `\\sum_{${variable}=${start}}^{${end}} ${texOf(expr)}`, qLatex(total), qText(total), [
      { title: "Sigma", detail: `Add the value of the expression at every whole number from ${start} to ${end}.`, latex: `\\sum_{${variable}=${start}}^{${end}} ${texOf(expr)} = ${qLatex(total)}` },
    ]);
  }
  let total = 0;
  for (let k = start; k <= end; k++) {
    const value = numberFrom(safeEval(expr, variable, k));
    if (value === null) return { ok: false, error: "That sum has a term the offline engine could not evaluate." };
    total += value;
  }
  const pretty = prettyNumeric(total);
  return ok("calculate", `\\sum_{${variable}=${start}}^{${end}}`, pretty.latex, pretty.text, [
    { title: "Sigma", detail: `Add each term from ${variable} = ${start} to ${variable} = ${end}.`, latex: pretty.latex },
  ]);
}

function evalPolyAt(coeffs: Q[], x: Q): Q {
  let y = q(0);
  for (let i = coeffs.length - 1; i >= 0; i--) y = addQ(mulQ(y, x), coeffs[i] ?? q(0));
  return y;
}

function denominatorHoles(den: Q[]): Q[] {
  const d = degree(den);
  if (d <= 0) return [];
  if (d === 1) {
    const a = den[1];
    const b = den[0] ?? q(0);
    return isZeroQ(a) ? [] : [divQ(negQ(b), a)];
  }
  const factored = factorRationalPoly(den);
  return factored.factors.map((factor) => q(factor.p, factor.q));
}

function tryTrigSolveOldRemoved() { return null; }

function solveLinearAngle(angleLatex: string, angleText: string, slope: Q, intercept: Q, v: string): { latex: string; text: string } {
  if (isZeroQ(intercept) && slope.n === 1n && slope.d === 1n) {
    return { latex: angleLatex, text: angleText };
  }
  const latex = `\\frac{${angleLatex} - ${qLatex(intercept)}}{${qLatex(slope)}}`;
  return { latex, text: `(${angleText} - ${qText(intercept)}) / (${qText(slope)})` };
}

function runDerivative(input: string, variable: string): SolverResult {
  const node = parse(input);
  const inputLatex = tidyTex(node.toTex({ parenthesis: "auto" }));
  const diffed = differentiate(node, variable, 0);
  let expr = diffed.expr;
  let latex = texOf(expr);
  try {
    const official = math.derivative(input, variable);
    if (!expressionsClose(expr, official.toString(), variable)) {
      expr = official.toString();
      latex = tidyTex(official.toTex({ parenthesis: "auto" }));
      diffed.steps.push({
        title: "Combine",
        detail: "The derivative rules were combined into a single expression.",
        latex,
      });
    } else {
      const simplified = math.simplify(expr);
      const simpleTex = tidyTex(simplified.toTex({ parenthesis: "auto" }));
      if (simpleTex !== latex) {
        latex = simpleTex;
        expr = simplified.toString();
        diffed.steps.push({ title: "Simplify", detail: "Clean up the derivative.", latex });
      }
    }
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
  if (!diffed.steps.length) {
    diffed.steps.push({ title: "Derivative", detail: `Differentiate with respect to ${variable}.`, latex });
  }
  const others = freeVars(node).filter((name) => name !== variable);
  if (others.length) {
    diffed.steps.unshift({
      title: "Partial derivative",
      detail: `Hold ${others.join(", ")} constant and differentiate with respect to ${variable}.`,
      latex,
    });
  }
  const derivLatex = others.length
    ? `\\frac{\\partial}{\\partial ${texVar(variable)}}\\left[${inputLatex}\\right]`
    : `\\frac{d}{d${texVar(variable)}}\\left[${inputLatex}\\right]`;
  return ok("derivative", derivLatex, latex, expr.replace(/\s+/g, ""), diffed.steps);
}

function differentiate(node: MN, v: string, depth: number): { expr: string; steps: Step[] } {
  const keep = depth <= 2;
  if (node.type === "ParenthesisNode" && node.content) return differentiate(node.content, v, depth);
  if (node.type === "ConstantNode" || (node.type === "SymbolNode" && node.name !== v)) {
    return {
      expr: "0",
      steps: keep
        ? [{ title: "Constant rule", detail: "Quantities that do not depend on the variable have derivative 0.", latex: "0" }]
        : [],
    };
  }
  if (node.type === "SymbolNode" && node.name === v) {
    return {
      expr: "1",
      steps: keep
        ? [{ title: "Variable rule", detail: `The derivative of ${v} with respect to itself is 1.`, latex: "1" }]
        : [],
    };
  }
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = differentiate(node.args[0], v, depth + 1);
    return { expr: `-(${inner.expr})`, steps: inner.steps };
  }
  if (node.type === "OperatorNode" && (node.op === "+" || node.op === "-") && node.args) {
    const parts = node.args.map((arg) => differentiate(arg, v, depth + 1));
    const joiner = node.op === "+" ? " + " : " - ";
    return {
      expr: parts.map((part) => `(${part.expr})`).join(joiner),
      steps: keep
        ? [{ title: node.op === "+" ? "Sum rule" : "Difference rule", detail: "Differentiate term by term.", latex: node.op === "+" ? "u' + v'" : "u' - v'" }, ...parts.flatMap((part) => part.steps)]
        : parts.flatMap((part) => part.steps),
    };
  }
  if (node.type === "OperatorNode" && node.op === "*" && node.args) {
    const constants = node.args.filter((arg) => !depends(arg, v));
    const varying = node.args.filter((arg) => depends(arg, v));
    if (constants.length && varying.length === 1) {
      const inner = differentiate(varying[0], v, depth + 1);
      const c = constants.map((arg) => `(${arg.toString()})`).join(" * ");
      return {
        expr: `${c} * (${inner.expr})`,
        steps: keep
          ? [{ title: "Constant multiple", detail: "A constant factor stays in front of the derivative.", latex: "\\frac{d}{dx}[cu] = c u'" }, ...inner.steps]
          : inner.steps,
      };
    }
    if (varying.length >= 2) {
      const left = varying[0];
      const rightExpr = varying.slice(1).map((arg) => `(${arg.toString()})`).join(" * ");
      const rightNode = parse(rightExpr);
      const dLeft = differentiate(left, v, depth + 1);
      const dRight = differentiate(rightNode, v, depth + 1);
      const c = constants.map((arg) => `(${arg.toString()})`).join(" * ");
      const prod = `(${dLeft.expr}) * (${rightExpr}) + (${left.toString()}) * (${dRight.expr})`;
      return {
        expr: c ? `${c} * (${prod})` : prod,
        steps: keep
          ? [{ title: "Product rule", detail: "For a product, (uv)' = u'v + uv'.", latex: "u'v + uv'" }, ...dLeft.steps, ...dRight.steps]
          : [...dLeft.steps, ...dRight.steps],
      };
    }
  }
  if (node.type === "OperatorNode" && node.op === "/" && node.args?.length === 2) {
    const [u, vv] = node.args;
    if (!depends(vv, v)) {
      const inner = differentiate(u, v, depth + 1);
      return { expr: `(${inner.expr}) / (${vv.toString()})`, steps: inner.steps };
    }
    const du = differentiate(u, v, depth + 1);
    const dv = differentiate(vv, v, depth + 1);
    return {
      expr: `((${du.expr}) * (${vv.toString()}) - (${u.toString()}) * (${dv.expr})) / ((${vv.toString()}) ^ 2)`,
      steps: keep
        ? [{ title: "Quotient rule", detail: "(u/v)' = (u'v − uv') / v².", latex: "\\frac{u'v - uv'}{v^2}" }, ...du.steps, ...dv.steps]
        : [...du.steps, ...dv.steps],
    };
  }
  if (node.type === "OperatorNode" && node.op === "^" && node.args?.length === 2) {
    const [base, exp] = node.args;
    if (!depends(exp, v)) {
      const dBase = differentiate(base, v, depth + 1);
      const expText = exp.toString();
      return {
        expr: `(${expText}) * (${base.toString()}) ^ ((${expText}) - 1) * (${dBase.expr})`,
        steps: keep
          ? [{ title: "Power rule", detail: "Bring down the exponent, reduce the power by 1, then multiply by the inside derivative.", latex: "\\frac{d}{dx}[u^n] = n u^{n-1} u'" }, ...dBase.steps]
          : dBase.steps,
      };
    }
  }
  if (node.type === "FunctionNode") {
    const name = fnName(node);
    const arg = node.args?.[0];
    if (name && arg) {
      const dArg = differentiate(arg, v, depth + 1);
      const u = arg.toString();
      const table: Record<string, { expr: string; title: string; detail: string; latex: string }> = {
        sin: { expr: `cos(${u}) * (${dArg.expr})`, title: "Sine", detail: "The derivative of sin(u) is cos(u) times u'.", latex: "\\cos(u)\\,u'" },
        cos: { expr: `-sin(${u}) * (${dArg.expr})`, title: "Cosine", detail: "The derivative of cos(u) is −sin(u) times u'.", latex: "-\\sin(u)\\,u'" },
        tan: { expr: `sec(${u}) ^ 2 * (${dArg.expr})`, title: "Tangent", detail: "The derivative of tan(u) is sec²(u) times u'.", latex: "\\sec^2(u)\\,u'" },
        exp: { expr: `exp(${u}) * (${dArg.expr})`, title: "Exponential", detail: "The derivative of e^u is e^u times u'.", latex: "e^{u} u'" },
        log: { expr: `(${dArg.expr}) / (${u})`, title: "Logarithm", detail: "Here log is the natural logarithm. Its derivative is u' / u.", latex: "\\frac{u'}{u}" },
        ln: { expr: `(${dArg.expr}) / (${u})`, title: "Natural logarithm", detail: "ln is the natural logarithm. Its derivative is u' / u.", latex: "\\frac{u'}{u}" },
        sqrt: { expr: `(${dArg.expr}) / (2 * sqrt(${u}))`, title: "Square root", detail: "Rewrite √u as u^(1/2) and use the power rule.", latex: "\\frac{u'}{2\\sqrt{u}}" },
        abs: { expr: `(${dArg.expr}) * abs(${u}) / (${u})`, title: "Absolute value", detail: "Away from zero, the derivative of |u| is u'/|u| · |u|/u, written abs(u)/u · u'.", latex: "\\frac{|u|}{u} u'" },
        asin: { expr: `(${dArg.expr}) / sqrt(1 - (${u}) ^ 2)`, title: "Arcsine", detail: "The derivative of arcsin(u) is u' / √(1 − u²).", latex: "\\frac{u'}{\\sqrt{1-u^2}}" },
        acos: { expr: `-(${dArg.expr}) / sqrt(1 - (${u}) ^ 2)`, title: "Arccosine", detail: "The derivative of arccos(u) is −u' / √(1 − u²).", latex: "-\\frac{u'}{\\sqrt{1-u^2}}" },
        atan: { expr: `(${dArg.expr}) / (1 + (${u}) ^ 2)`, title: "Arctangent", detail: "The derivative of arctan(u) is u' / (1 + u²).", latex: "\\frac{u'}{1+u^2}" },
      };
      const rule = table[name];
      if (rule && (node.args?.length ?? 0) === 1) {
        return { expr: rule.expr, steps: keep ? [{ title: rule.title, detail: rule.detail, latex: rule.latex }, ...dArg.steps] : dArg.steps };
      }
    }
  }
  try {
    const fallback = math.derivative(node.toString(), v);
    return {
      expr: fallback.toString(),
      steps: keep
        ? [{ title: "Differentiate", detail: "Apply the matching calculus rule to this piece.", latex: tidyTex(fallback.toTex()) }]
        : [],
    };
  } catch {
    throw new Error("This derivative is outside the offline rule set.");
  }
}

function expressionsClose(a: string, b: string, v: string): boolean {
  const samples = [-2.3, -1.1, -0.4, 0.3, 0.8, 1.7, 2.6];
  let hits = 0;
  for (const x of samples) {
    const left = numberFrom(safeEval(a, v, x));
    const right = numberFrom(safeEval(b, v, x));
    if (left === null || right === null) continue;
    if (Math.abs(left - right) > 1e-5 * Math.max(1, Math.abs(left), Math.abs(right))) return false;
    hits++;
  }
  return hits >= 2;
}

function safeEval(expr: string, v: string, x: number): unknown {
  try {
    return math.evaluate(expr, { [v]: x });
  } catch {
    return null;
  }
}

function numberFrom(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "im" in value && "re" in value) {
    const complex = value as { re: number; im: number };
    if (Math.abs(complex.im) < 1e-9 && Number.isFinite(complex.re)) return complex.re;
  }
  return null;
}

function runIntegral(input: string, variable: string, lower: string, upper: string): SolverResult {
  const node = parse(input);
  const inputLatex = tidyTex(node.toTex({ parenthesis: "auto" }));
  const integrated = integrateNode(node, variable);
  if (!integrated) {
    return {
      ok: false,
      error: "Offline integrals cover polynomials, trig, exponentials, logs, integration by parts, partial fractions, and basic trig substitution.",
    };
  }
  if (!integralMatches(integrated.expr, input, variable)) {
    return { ok: false, error: "Could not verify that antiderivative, so it was not shown." };
  }
  const steps = integrated.steps;
  let resultLatex = `${integrated.latex} + C`;
  let resultText = `${integrated.text} + C`;
  if (lower && upper) {
    const a = numberFrom(math.evaluate(lower));
    const b = numberFrom(math.evaluate(upper));
    if (a === null || b === null) return { ok: false, error: "Bounds need to be numbers, like 0 and 2." };
    const fa = numberFrom(safeEval(integrated.expr, variable, a));
    const fb = numberFrom(safeEval(integrated.expr, variable, b));
    if (fa === null || fb === null) return { ok: false, error: "The antiderivative could not be evaluated at those bounds." };
    const value = fb - fa;
    const pretty = prettyNumeric(value);
    steps.push({
      title: "Fundamental theorem",
      detail: `Evaluate the antiderivative at the top bound and subtract the value at the bottom bound.`,
      latex: `\\left[${integrated.latex}\\right]_{${texOf(lower)}}^{${texOf(upper)}} = ${prettyNumeric(fb).latex} - ${prettyNumeric(fa).latex} = ${pretty.latex}`,
    });
    resultLatex = pretty.latex;
    resultText = pretty.text;
  }
  return ok(
    "integral",
    `\\int ${inputLatex}\\, d${texVar(variable)}`,
    resultLatex,
    resultText,
    steps,
  );
}

function integralMatches(F: string, f: string, v: string): boolean {
  const h = 1e-4;
  const samples = [0.35, 0.8, 1.4, 2.3, -0.55, -1.6];
  let hits = 0;
  for (const x of samples) {
    const target = numberFrom(safeEval(f, v, x));
    const up = numberFrom(safeEval(F, v, x + h));
    const down = numberFrom(safeEval(F, v, x - h));
    if (target === null || up === null || down === null) continue;
    const slope = (up - down) / (2 * h);
    if (Math.abs(slope - target) > 2e-3 * Math.max(1, Math.abs(target))) return false;
    hits++;
  }
  return hits >= 2;
}

function integrateNode(node: MN, v: string): { expr: string; latex: string; text: string; steps: Step[] } | null {
  if (node.type === "ParenthesisNode" && node.content) return integrateNode(node.content, v);
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = integrateNode(node.args[0], v);
    if (!inner) return null;
    return {
      expr: `-(${inner.expr})`,
      latex: `-${inner.latex}`,
      text: `-(${inner.text})`,
      steps: inner.steps,
    };
  }
  if (node.type === "OperatorNode" && node.op === "+" && node.args) {
    const parts = [];
    for (const arg of node.args) {
      const part = integrateNode(arg, v);
      if (!part) return null;
      parts.push(part);
    }
    return {
      expr: parts.map((part) => `(${part.expr})`).join(" + "),
      latex: joinPretty(parts.map((part) => part.latex)),
      text: joinPretty(parts.map((part) => part.text)),
      steps: [{ title: "Sum rule", detail: "Integrate each term, then add the antiderivatives." }, ...parts.flatMap((part) => part.steps)],
    };
  }
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 2) {
    const left = integrateNode(node.args[0], v);
    const right = integrateNode(node.args[1], v);
    if (!left || !right) return null;
    return {
      expr: `(${left.expr}) - (${right.expr})`,
      latex: `${left.latex} - ${right.latex}`,
      text: `(${left.text}) - (${right.text})`,
      steps: [{ title: "Difference rule", detail: "Integrate each term." }, ...left.steps, ...right.steps],
    };
  }
  if (node.type === "OperatorNode" && node.op === "*" && node.args) {
    const constants = node.args.filter((arg) => !depends(arg, v));
    const varying = node.args.filter((arg) => depends(arg, v));
    if (constants.length && varying.length === 1) {
      const inner = integrateNode(varying[0], v);
      if (!inner) return null;
      const cNode = parse(constants.map((arg) => `(${arg.toString()})`).join("*"));
      const cRat = safeRat(cNode, v);
      const innerRat = safeRat(parse(inner.expr), v);
      if (cRat && degree(cRat.den) <= 0 && degree(cRat.num) <= 0 && innerRat && degree(innerRat.den) <= 0) {
        const k = divQ(cRat.num[0] ?? q(0), cRat.den[0] ?? q(1));
        const poly = scalePoly(innerRat.num, mulQ(k, divQ(q(1), innerRat.den[0] ?? q(1))));
        return {
          expr: polyMath(poly, v),
          latex: polyLatex(poly, v),
          text: polyText(poly, v),
          steps: [{ title: "Constant multiple", detail: "Constants factor out of an integral." }, ...inner.steps],
        };
      }
      const cLatex = cRat && degree(cRat.num) === 0 ? qLatex(cRat.num[0]) : texOf(cNode.toString());
      return {
        expr: `(${cNode.toString()}) * (${inner.expr})`,
        latex: `${cLatex}\\left(${inner.latex}\\right)`,
        text: `${cRat && degree(cRat.num) === 0 ? qText(cRat.num[0]) : cNode.toString()}(${inner.text})`,
        steps: [{ title: "Constant multiple", detail: "Constants factor out of an integral." }, ...inner.steps],
      };
    }
  }
  const rat = safeRat(node, v);
  if (rat && degree(rat.den) <= 0) {
    const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
    return integratePolynomial(poly, v);
  }
  if (rat && degree(rat.den) === 1 && degree(rat.num) === 0) {
    const a = rat.den[1];
    const b = rat.den[0] ?? q(0);
    const c = rat.num[0] ?? q(0);
    if (!isZeroQ(a)) {
      const coef = divQ(c, a);
      const inside = polyMath([b, a], v);
      return {
        expr: `(${qText(coef)}) * log(abs(${inside}))`,
        latex: `${qLatex(coef)}\\ln\\left|${polyLatex([b, a], v)}\\right|`,
        text: `${qText(coef)} ln|${inside}|`,
        steps: [
          {
            title: "Logarithm rule",
            detail: "∫ 1/u du = ln|u| + C. Scale by the constant from the chain rule.",
            latex: `\\int \\frac{1}{${polyLatex([b, a], v)}}\\, d${texVar(v)} = ${qLatex(coef)}\\ln\\left|${polyLatex([b, a], v)}\\right| + C`,
          },
        ],
      };
    }
  }
  if (node.type === "FunctionNode" && node.args?.length === 1) {
    const name = fnName(node);
    const linear = linearCoeffs(node.args[0], v);
    if (name && linear && !isZeroQ(linear.a)) {
      const built = integralLinear(name, linear.a, linear.b, v);
      if (built) return built;
    }
  }
  if (node.type === "OperatorNode" && node.op === "^" && node.args?.length === 2) {
    const [base, exp] = node.args;
    if (base.type === "SymbolNode" && (base.name === "e" || base.name === "E") ) {
      const linear = linearCoeffs(exp, v);
      if (linear && !isZeroQ(linear.a)) {
        const coef = divQ(q(1), linear.a);
        const inside = polyMath([linear.b, linear.a], v);
        return {
          expr: `(${qText(coef)}) * exp(${inside})`,
          latex: `${qLatex(coef)} e^{${polyLatex([linear.b, linear.a], v)}}`,
          text: `${qText(coef)} e^(${inside})`,
          steps: [{ title: "Exponential", detail: "∫ e^(ax+b) dx = e^(ax+b) / a + C.", latex: `${qLatex(coef)} e^{${polyLatex([linear.b, linear.a], v)}} + C` }],
        };
      }
    }
  }
  const extra = integrateExtra(node, v);
  if (extra) return extra;
  return null;
}

function integratePolynomial(coeffs: Q[], v: string): { expr: string; latex: string; text: string; steps: Step[] } {
  const out: Q[] = [q(0)];
  const steps: Step[] = [];
  for (let k = 0; k < coeffs.length; k++) {
    if (isZeroQ(coeffs[k])) continue;
    const next = divQ(coeffs[k], q(k + 1));
    while (out.length <= k + 1) out.push(q(0));
    out[k + 1] = addQ(out[k + 1], next);
    steps.push({
      title: k === 0 ? "Constant" : "Power rule",
      detail:
        k === 0
          ? `The integral of a constant is that constant times ${v}.`
          : `Raise the power by 1 and divide by the new power.`,
      latex: `\\int ${termLatex(coeffs[k], k, v)}\\, d${texVar(v)} = ${termLatex(next, k + 1, v)}`,
    });
  }
  const trimmed = trim(out);
  return {
    expr: polyMath(trimmed, v),
    latex: polyLatex(trimmed, v),
    text: polyText(trimmed, v),
    steps,
  };
}

function joinPretty(parts: string[]): string {
  let out = "";
  parts.forEach((part, index) => {
    const trimmedPart = part.trim();
    if (index === 0) {
      out = trimmedPart;
      return;
    }
    if (trimmedPart.startsWith("-")) out += ` - ${trimmedPart.slice(1).trim()}`;
    else out += ` + ${trimmedPart}`;
  });
  return out;
}

type Integral = { expr: string; latex: string; text: string; steps: Step[] };

function integrateExtra(node: MN, v: string): Integral | null {
  return integrateByParts(node, v) ?? integrateLog(node, v) ?? integrateRadical(node, v) ?? integrateRationalNode(node, v);
}

function integrateRationalNode(node: MN, v: string): Integral | null {
  const rat = safeRat(node, v);
  if (!rat || degree(rat.den) < 2) return null;
  return integrateRational(rat.num, rat.den, v);
}

function integrateRational(num: Q[], den: Q[], v: string): Integral | null {
  const divided = polyDivQ(num, den);
  const parts: Integral[] = [];
  if (degree(divided.quot) >= 0 && !isZeroPoly(divided.quot)) {
    const polyPart = integratePolynomial(divided.quot, v);
    polyPart.steps.unshift({
      title: "Polynomial division",
      detail: "Divide first so the fraction left behind is proper.",
      latex: `${polyLatex(num, v)} = \\left(${polyLatex(divided.quot, v)}\\right)\\left(${polyLatex(den, v)}\\right) + ${polyLatex(divided.rem, v)}`,
    });
    parts.push(polyPart);
  }
  if (!isZeroPoly(divided.rem)) {
    const proper = integrateProper(divided.rem, den, v);
    if (!proper) return null;
    parts.push(proper);
  }
  return parts.length ? joinIntegrals(parts) : null;
}

function integrateProper(num: Q[], den: Q[], v: string): Integral | null {
  const factored = factorRationalPoly(den);
  if (factored.rest.length > 1) return null;
  const seen = new Set<string>();
  let hasRepeatedLinear = false;
  for (const factor of factored.factors) {
    const key = `${factor.q}/${factor.p}`;
    if (seen.has(key)) hasRepeatedLinear = true;
    seen.add(key);
  }
  if (hasRepeatedLinear && factored.quadratics.length === 0) {
    return integrateRepeatedLinear(num, den, factored.factors, v);
  }
  if (!factored.factors.length && factored.quadratics.length === 1 && isZeroQ(subQ(factored.content, q(1)))) {
    return integrateOverQuadratic(num, factored.quadratics[0].coeffs.map((c) => q(c)), v);
  }
  if (!factored.factors.length && factored.quadratics.length === 1) {
    const scaled = scalePoly(factored.quadratics[0].coeffs.map((c) => q(c)), factored.content);
    return integrateOverQuadratic(num, scaled, v);
  }
  if (factored.quadratics.length > 1) return null;
  const linears = factored.factors.map((factor) => [q(-factor.p), q(factor.q)] as Q[]);
  const quad = factored.quadratics[0] ? scalePoly(factored.quadratics[0].coeffs.map((c) => q(c)), q(1)) : null;
  const unknowns = linears.length + (quad ? 2 : 0);
  if (unknowns === 0 || unknowns !== degree(den)) return null;
  const columns: Q[][] = [];
  for (const linear of linears) {
    const quot = exactQuotient(den, linear);
    if (!quot) return null;
    columns.push(pad(quot, unknowns));
  }
  if (quad) {
    const quot = exactQuotient(den, quad);
    if (!quot) return null;
    const xPart = mulPoly(quot, [q(0), q(1)]);
    columns.push(pad(xPart, unknowns), pad(quot, unknowns));
  }
  const target = pad(num, unknowns);
  const rows = Array.from({ length: unknowns }, (_, power) => columns.map((column) => column[power] ?? q(0)).concat([target[power] ?? q(0)]));
  const solved = solveSystem(rows);
  if (!solved) return null;
  const pieces: Integral[] = [];
  linears.forEach((linear, index) => {
    const coef = solved[index];
    if (isZeroQ(coef)) return;
    const inside = polyMath(linear, v);
    pieces.push({
      expr: `(${qText(coef)}) * log(abs(${inside}))`,
      latex: `${qLatex(coef)}\\ln\\left|${polyLatex(linear, v)}\\right|`,
      text: `${qText(coef)} ln|${polyText(linear, v)}|`,
      steps: [],
    });
  });
  if (quad) {
    const slope = solved[linears.length];
    const intercept = solved[linears.length + 1];
    const quadPart = integrateOverQuadratic([intercept, slope], quad, v);
    if (!quadPart) return null;
    pieces.push(quadPart);
  }
  const joined = joinIntegrals(pieces);
  joined.steps.unshift({
    title: "Partial fractions",
    detail: "Split the proper fraction into pieces whose denominators are the linear and quadratic factors.",
    latex: joined.latex,
  });
  return joined;
}

function integrateRepeatedLinear(num: Q[], den: Q[], factors: { q: bigint; p: bigint }[], v: string): Integral | null {
  const groups = new Map<string, { linear: Q[]; count: number }>();
  for (const factor of factors) {
    const key = `${factor.q}/${factor.p}`;
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { linear: [q(-factor.p), q(factor.q)], count: 1 });
  }

  // For each distinct linear factor, include A1/L + A2/L^2 + ... .
  // Clearing denominators turns the decomposition into an exact linear system.
  const columns: Q[][] = [];
  const terms: { linear: Q[]; power: number }[] = [];
  for (const group of groups.values()) {
    let divisor: Q[] = [q(1)];
    for (let power = 1; power <= group.count; power++) {
      divisor = mulPoly(divisor, group.linear);
      const quotient = exactQuotient(den, divisor);
      if (!quotient) return null;
      columns.push(pad(quotient, degree(den)));
      terms.push({ linear: group.linear, power });
    }
  }

  const unknowns = degree(den);
  if (!unknowns || columns.length !== unknowns) return null;
  const target = pad(num, unknowns);
  const rows = Array.from({ length: unknowns }, (_, power) =>
    columns.map((column) => column[power] ?? q(0)).concat([target[power] ?? q(0)]),
  );
  const solved = solveSystem(rows);
  if (!solved) return null;

  const pieces: Integral[] = [];
  terms.forEach(({ linear, power }, index) => {
    const numerator = solved[index];
    if (isZeroQ(numerator)) return;
    const slope = linear[1] ?? q(0);
    if (isZeroQ(slope)) return;
    const inside = polyMath(linear, v);
    const insideLatex = polyLatex(linear, v);
    if (power === 1) {
      const coefficient = divQ(numerator, slope);
      pieces.push({
        expr: `(${qText(coefficient)}) * log(abs(${inside}))`,
        latex: `${qLatex(coefficient)}\\\\ln\\\\left|${insideLatex}\\\\right|`,
        text: `${qText(coefficient)} ln|${polyText(linear, v)}|`,
        steps: [],
      });
    } else {
      const exponent = 1 - power;
      const coefficient = divQ(numerator, mulQ(slope, q(exponent)));
      pieces.push({
        expr: `(${qText(coefficient)}) * (${inside}) ^ ${exponent}`,
        latex: `${qLatex(coefficient)}\\\\left(${insideLatex}\\\\right)^{${exponent}}`,
        text: `${qText(coefficient)} (${polyText(linear, v)})^${exponent}`,
        steps: [],
      });
    }
  });

  if (!pieces.length) return null;
  const joined = joinIntegrals(pieces);
  joined.steps.unshift({
    title: "Partial fractions with repeated factors",
    detail: "Resolve each repeated linear factor into separate reciprocal powers, solve for the exact coefficients, then integrate each term.",
    latex: joined.latex,
  });
  return joined;
}

function integrateOverQuadratic(num: Q[], coeffs: Q[], v: string): Integral | null {
  const a = coeffs[2] ?? q(0);
  const b = coeffs[1] ?? q(0);
  const c = coeffs[0] ?? q(0);
  if (isZeroQ(a) || degree(num) > 1) return null;
  const slope = num[1] ?? q(0);
  const intercept = num[0] ?? q(0);
  const lambda = divQ(slope, mulQ(q(2), a));
  const rest = subQ(intercept, mulQ(lambda, b));
  const quad = polyMath([c, b, a], v);
  const quadLatex = polyLatex([c, b, a], v);
  const pieces: Integral[] = [];
  if (!isZeroQ(lambda)) {
    pieces.push({
      expr: `(${qText(lambda)}) * log(abs(${quad}))`,
      latex: `${qLatex(lambda)}\\ln\\left|${quadLatex}\\right|`,
      text: `${qText(lambda)} ln|${polyText([c, b, a], v)}|`,
      steps: [{ title: "Log piece", detail: "The part that matches the derivative of the denominator becomes a logarithm.", latex: `${qLatex(lambda)}\\ln\\left|${quadLatex}\\right|` }],
    });
  }
  if (!isZeroQ(rest)) {
    const disc = subQ(mulQ(b, b), mulQ(q(4), mulQ(a, c)));
    const twice = polyMath([b, mulQ(q(2), a)], v);
    if (disc.n < 0n) {
      const rad = sqrtSymbol(negQ(disc));
      const coef = divQ(mulQ(rest, q(2)), rad.q);
      pieces.push({
        expr: `(${qText(coef)}) * atan((${twice}) / (${rad.text}))`,
        latex: `${qLatex(coef)}\\arctan\\left(\\frac{${polyLatex([b, mulQ(q(2), a)], v)}}{${rad.latex}}\\right)`,
        text: `${qText(coef)} atan((${polyText([b, mulQ(q(2), a)], v)}) / (${rad.text}))`,
        steps: [{ title: "Arctangent", detail: "Complete the square. A negative discriminant gives an arctangent.", latex: `${qLatex(coef)}\\arctan\\left(\\frac{${polyLatex([b, mulQ(q(2), a)], v)}}{${rad.latex}}\\right)` }],
      });
    } else {
      const rad = sqrtSymbol(disc);
      const coef = divQ(rest, rad.q);
      const left = `(${twice}) - (${rad.text})`;
      const right = `(${twice}) + (${rad.text})`;
      pieces.push({
        expr: `(${qText(coef)}) * log(abs((${left}) / (${right})))`,
        latex: `${qLatex(coef)}\\ln\\left|\\frac{${polyLatex([b, mulQ(q(2), a)], v)} - ${rad.latex}}{${polyLatex([b, mulQ(q(2), a)], v)} + ${rad.latex}}\\right|`,
        text: `${qText(coef)} ln|((${polyText([b, mulQ(q(2), a)], v)} - ${rad.text}) / (${polyText([b, mulQ(q(2), a)], v)} + ${rad.text}))|`,
        steps: [{ title: "Difference of logs", detail: "A positive discriminant splits into a logarithm of a quotient.", latex: `${qLatex(coef)}\\ln\\left|\\frac{${polyLatex([subQ(b, rad.q), mulQ(q(2), a)], v)}}{${polyLatex([addQ(b, rad.q), mulQ(q(2), a)], v)}}\\right|` }],
      });
    }
  }
  if (!pieces.length) return { expr: "0", latex: "0", text: "0", steps: [{ title: "Zero", detail: "The numerator is zero." }] };
  const joined = joinIntegrals(pieces);
  if (pieces.length > 1) joined.steps.unshift({ title: "Split the numerator", detail: "Separate the part proportional to the derivative from the constant that is left." });
  return joined;
}

function sqrtSymbol(value: Q): { q: Q; text: string; latex: string } {
  const whole = sqrtRational(value);
  if (whole) return { q: whole, text: qText(whole), latex: qLatex(whole) };
  return { q: value, text: `sqrt(${qText(value)})`, latex: `\\sqrt{${qLatex(value)}}` };
}

function sqrtRational(value: Q): Q | null {
  if (value.n < 0n || value.d < 0n) return null;
  const sn = integerSqrt(value.n);
  const sd = integerSqrt(value.d);
  if (sn === null || sd === null) return null;
  return q(sn, sd);
}

function integerSqrt(n: bigint): bigint | null {
  if (n < 0n) return null;
  if (n < 2n) return n;
  let lo = 0n;
  let hi = n;
  while (lo <= hi) {
    const mid = (lo + hi) / 2n;
    const square = mid * mid;
    if (square === n) return mid;
    if (square < n) lo = mid + 1n;
    else hi = mid - 1n;
  }
  return null;
}

function integrateByParts(node: MN, v: string): Integral | null {
  if (node.type !== "OperatorNode" || node.op !== "*" || !node.args) return null;
  const args = node.args.flatMap((arg) => (arg.type === "OperatorNode" && arg.op === "*" && arg.args ? arg.args : [arg]));
  let poly: MN | null = null;
  let fn: MN | null = null;
  for (const arg of args) {
    if (depends(arg, v) && safeRat(arg, v) && degree(safeRat(arg, v)?.den ?? []) <= 0) {
      if (poly) return null;
      poly = arg;
    } else if (depends(arg, v)) {
      if (fn) return null;
      fn = arg;
    } else return null;
  }
  if (!poly || !fn) return null;
  const rat = safeRat(poly, v);
  if (!rat || degree(rat.den) > 0) return null;
  const coeffs = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
  const power = degree(coeffs);
  if (power < 1 || power > 2) return null;
  const name = fnName(fn);
  const arg = fn?.type === "FunctionNode" ? fn.args?.[0] : null;
  if (!name || !arg) return null;
  const linear = linearCoeffs(arg, v);
  if (!linear || isZeroQ(linear.a)) return null;
  if (name === "sin" || name === "cos" || name === "exp") return partsTrigExp(name, power, coeffs, linear.a, linear.b, v);
  return null;
}

function partsTrigExp(name: "sin" | "cos" | "exp", power: number, coeffs: Q[], a: Q, b: Q, v: string): Integral | null {
  if (power === 1 && !(coeffs[1].n === 1n && coeffs[1].d === 1n) || (power === 2 && (degree(coeffs) !== 2 || !(coeffs[2].n === 1n && coeffs[2].d === 1n)))) {
    const leading = coeffs[power];
    const unit = partsTrigExp(name, power, Array.from({ length: power + 1 }, (_, i) => (i === power ? q(1) : q(0))), a, b, v);
    if (!unit || degree(coeffs) !== power) return null;
    const lower = coeffs.slice(0, power);
    const rest = isZeroPoly(lower) ? null : integrateNode(parse(polyMath(lower, v) + "*" + (name === "exp" ? `exp(${polyMath([b, a], v)})` : `${name}(${polyMath([b, a], v)})`)), v);
    const expr = rest ? `(${qText(leading)}) * (${unit.expr}) + (${rest.expr})` : `(${qText(leading)}) * (${unit.expr})`;
    return {
      expr,
      latex: rest ? `${qLatex(leading)}\\left(${unit.latex}\\right) + ${rest.latex}` : `${qLatex(leading)}\\left(${unit.latex}\\right)`,
      text: expr,
      steps: [{ title: "Integration by parts", detail: "Differentiate the polynomial and integrate the trig or exponential factor, then repeat until the polynomial is gone." }, ...unit.steps, ...(rest?.steps ?? [])],
    };
  }
  const inside = polyMath([b, a], v);
  const insideLatex = polyLatex([b, a], v);
  if (name === "exp" && power === 1) {
    const coef = divQ(q(1), a);
    const expr = `(${qText(coef)}) * exp(${inside}) * (${v} - (${qText(coef)}))`;
    return {
      expr,
      latex: `${qLatex(coef)} e^{${insideLatex}}\\left(${texVar(v)} - ${qLatex(coef)}\\right)`,
      text: expr,
      steps: [{ title: "Integration by parts", detail: "Let u = x and dv = e^(ax+b) dx. Then du = dx and v = e^(ax+b)/a.", latex: `${qLatex(coef)} e^{${insideLatex}}\\left(${texVar(v)} - ${qLatex(coef)}\\right)` }],
    };
  }
  if (name === "exp" && power === 2) {
    const a1 = divQ(q(1), a);
    const a2 = divQ(q(1), mulQ(a, a));
    const a3 = divQ(q(2), mulQ(a, mulQ(a, a)));
    const expr = `exp(${inside}) * ((${qText(a1)}) * ${v} ^ 2 - (${qText(a2)}) * ${v} + (${qText(a3)}))`;
    return {
      expr,
      latex: `e^{${insideLatex}}\\left(${qLatex(a1)}${texVar(v)}^{2} - ${qLatex(a2)}${texVar(v)} + ${qLatex(a3)}\\right)`,
      text: expr,
      steps: [{ title: "Integration by parts twice", detail: "Differentiate x² twice and integrate the exponential each time.", latex: `e^{${insideLatex}}\\left(${qLatex(a1)}${texVar(v)}^{2} - ${qLatex(a2)}${texVar(v)} + ${qLatex(a3)}\\right)` }],
    };
  }
  if (power !== 1) return null;
  if (name === "sin") {
    const expr = `-(${v}) * cos(${inside}) / (${qText(a)}) + sin(${inside}) / (${qText(mulQ(a, a))})`;
    return {
      expr,
      latex: `-\\frac{${texVar(v)}\\cos\\left(${insideLatex}\\right)}{${qLatex(a)}} + \\frac{\\sin\\left(${insideLatex}\\right)}{${qLatex(mulQ(a, a))}}`,
      text: expr,
      steps: [{ title: "Integration by parts", detail: "Let u = x and dv = sin(ax+b) dx. The boundary term is −x cos(ax+b)/a, and the new integral is a cosine.", latex: `-\\frac{${texVar(v)}\\cos\\left(${insideLatex}\\right)}{${qLatex(a)}} + \\frac{\\sin\\left(${insideLatex}\\right)}{${qLatex(mulQ(a, a))}}` }],
    };
  }
  const expr = `(${v}) * sin(${inside}) / (${qText(a)}) + cos(${inside}) / (${qText(mulQ(a, a))})`;
  return {
    expr,
    latex: `\\frac{${texVar(v)}\\sin\\left(${insideLatex}\\right)}{${qLatex(a)}} + \\frac{\\cos\\left(${insideLatex}\\right)}{${qLatex(mulQ(a, a))}}`,
    text: expr,
    steps: [{ title: "Integration by parts", detail: "Let u = x and dv = cos(ax+b) dx.", latex: `\\frac{${texVar(v)}\\sin\\left(${insideLatex}\\right)}{${qLatex(a)}} + \\frac{\\cos\\left(${insideLatex}\\right)}{${qLatex(mulQ(a, a))}}` }],
  };
}

function integrateLog(node: MN, v: string): Integral | null {
  const lone = logLinear(node, v);
  if (lone) {
    const { a, b } = lone;
    const inside = polyMath([b, a], v);
    const expr = `((${polyMath([b, a], v)}) / (${qText(a)})) * log(${inside}) - ${v}`;
    return {
      expr,
      latex: `\\frac{${polyLatex([b, a], v)}}{${qLatex(a)}}\\ln\\left(${polyLatex([b, a], v)}\\right) - ${texVar(v)}`,
      text: expr,
      steps: [{ title: "Integration by parts", detail: "Let u = ln(ax+b) and dv = dx. Then du = a/(ax+b) dx and v = x.", latex: `\\frac{${polyLatex([b, a], v)}}{${qLatex(a)}}\\ln\\left(${polyLatex([b, a], v)}\\right) - ${texVar(v)}` }],
    };
  }
  if (node.type === "OperatorNode" && node.op === "*" && node.args?.length === 2) {
    const [left, right] = node.args;
    const log = logLinear(right, v) ?? logLinear(left, v);
    const polyNode = log && logLinear(right, v) ? left : right;
    if (!log) return null;
    const rat = safeRat(polyNode, v);
    if (!rat || degree(rat.den) > 0 || degree(rat.num) !== 1) return null;
    const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
    if (!(poly[1].n === 1n && poly[1].d === 1n) || !isZeroQ(poly[0] ?? q(0))) return null;
    if (!(log.a.n === 1n && log.a.d === 1n) || !isZeroQ(log.b)) return null;
    const expr = `(${v} ^ 2 / 2) * log(${v}) - ${v} ^ 2 / 4`;
    return {
      expr,
      latex: `\\frac{${texVar(v)}^{2}}{2}\\ln ${texVar(v)} - \\frac{${texVar(v)}^{2}}{4}`,
      text: expr,
      steps: [{ title: "Integration by parts", detail: "Let u = ln x and dv = x dx. Then ∫ x ln x dx = (x²/2) ln x − x²/4.", latex: `\\frac{${texVar(v)}^{2}}{2}\\ln ${texVar(v)} - \\frac{${texVar(v)}^{2}}{4}` }],
    };
  }
  return null;
}

function logLinear(node: MN, v: string): { a: Q; b: Q } | null {
  if (node.type !== "FunctionNode" || !node.args?.[0]) return null;
  const name = fnName(node);
  if (name !== "log" && name !== "ln") return null;
  return linearCoeffs(node.args[0], v);
}

function integrateRadical(node: MN, v: string): Integral | null {
  const form = radicalForm(node, v);
  if (!form) return null;
  const { kind, a, b, c } = form;
  const shift = divQ(b, mulQ(q(2), a));
  const constant = subQ(c, divQ(mulQ(b, b), mulQ(q(4), a)));
  const u = `(${v} + (${qText(shift)}))`;
  const uLatex = `${texVar(v)} + ${qLatex(shift)}`;
  if (kind === "inv" && a.n < 0n && constant.n > 0n) {
    const alpha2 = divQ(constant, negQ(a));
    const alpha = sqrtSymbol(alpha2);
    const scale = sqrtSymbol(negQ(a));
    const coef = divQ(q(1), scale.q);
    return {
      expr: `(${qText(coef)}) * asin(${u} / (${alpha.text}))`,
      latex: `${qLatex(coef)}\\arcsin\\left(\\frac{${uLatex}}{${alpha.latex}}\\right)`,
      text: `${qText(coef)} asin((${u}) / (${alpha.text}))`,
      steps: [{ title: "Trigonometric substitution", detail: "Complete the square, then use x = α sin θ so the square root becomes a cosine.", latex: `${qLatex(coef)}\\arcsin\\left(\\frac{${uLatex}}{${alpha.latex}}\\right)` }],
    };
  }
  if (kind === "inv" && a.n > 0n) {
    const scale = sqrtSymbol(a);
    const coef = divQ(q(1), scale.q);
    const under = divQ(constant, a);
    return {
      expr: `(${qText(coef)}) * log(abs(${u} + sqrt(${u} ^ 2 + (${qText(under)}))))`,
      latex: `${qLatex(coef)}\\ln\\left|${uLatex} + \\sqrt{${uLatex}^{2} + ${qLatex(under)}}\\right|`,
      text: `${qText(coef)} ln|${u} + sqrt(${u}^2 + (${qText(under)}))|`,
      steps: [{ title: "Hyperbolic substitution", detail: "Complete the square. The form 1/√(u²+α²) integrates to a logarithm.", latex: `${qLatex(coef)}\\ln\\left|${uLatex} + \\sqrt{${uLatex}^{2} + ${qLatex(under)}}\\right|` }],
    };
  }
  if (kind === "plain" && a.n < 0n && constant.n > 0n) {
    const alpha2 = divQ(constant, negQ(a));
    const alpha = sqrtSymbol(alpha2);
    const lead = sqrtSymbol(negQ(a));
    const half = divQ(lead.q, q(2));
    const expr = `(${qText(half)}) * (${u} * sqrt((${qText(alpha2)}) - ${u} ^ 2) + (${qText(alpha2)}) * asin(${u} / (${alpha.text})))`;
    return {
      expr,
      latex: `${qLatex(half)}\\left(${uLatex}\\sqrt{${alpha.latex}^{2} - ${uLatex}^{2}} + ${alpha.latex}^{2}\\arcsin\\frac{${uLatex}}{${alpha.latex}}\\right)`,
      text: expr,
      steps: [{ title: "Trigonometric substitution", detail: "Use x = α sin θ. The integral of √(α²−u²) is half of u times the root plus α² arcsin(u/α).", latex: `${qLatex(half)}\\left(${uLatex}\\sqrt{${qLatex(alpha2)} - ${uLatex}^{2}} + ${qLatex(alpha2)}\\arcsin\\frac{${uLatex}}{${alpha.latex}}\\right)` }],
    };
  }
  return null;
}

function radicalForm(node: MN, v: string): { kind: "inv" | "plain"; a: Q; b: Q; c: Q } | null {
  let kind: "inv" | "plain" = "plain";
  let body = node;
  if (node.type === "OperatorNode" && node.op === "/" && node.args?.length === 2) {
    const top = constRational(node.args[0]);
    if (!top || !(top.n === 1n && top.d === 1n)) return null;
    kind = "inv";
    body = node.args[1];
  }
  if (body.type !== "FunctionNode" || fnName(body) !== "sqrt" || !body.args?.[0]) return null;
  const rat = safeRat(body.args[0], v);
  if (!rat || degree(rat.den) > 0 || degree(rat.num) !== 2) return null;
  const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
  return { kind, a: poly[2], b: poly[1] ?? q(0), c: poly[0] ?? q(0) };
}

function polyDivQ(num: Q[], den: Q[]): { quot: Q[]; rem: Q[] } {
  let rem = trim(num.slice());
  const divisor = trim(den);
  const degD = degree(divisor);
  const quot: Q[] = [];
  let guard = 0;
  while (degD >= 0 && degree(rem) >= degD && guard++ < 24) {
    const k = degree(rem) - degD;
    const lead = divQ(rem[degree(rem)], divisor[degD]);
    while (quot.length <= k) quot.push(q(0));
    quot[k] = addQ(quot[k] ?? q(0), lead);
    for (let i = 0; i <= degD; i++) {
      const idx = i + k;
      while (rem.length <= idx) rem.push(q(0));
      rem[idx] = subQ(rem[idx] ?? q(0), mulQ(lead, divisor[i] ?? q(0)));
    }
    rem = trim(rem);
  }
  return { quot: trim(quot.length ? quot : [q(0)]), rem: degree(rem) < 0 ? [q(0)] : rem };
}

function exactQuotient(num: Q[], den: Q[]): Q[] | null {
  const divided = polyDivQ(num, den);
  return isZeroPoly(divided.rem) ? divided.quot : null;
}

function pad(poly: Q[], length: number): Q[] {
  const out = poly.slice(0, length);
  while (out.length < length) out.push(q(0));
  return out;
}

function solveSystem(rows: Q[][]): Q[] | null {
  const n = rows.length;
  const m = rows.map((row) => row.slice());
  for (let col = 0; col < n; col++) {
    let pivot = -1;
    for (let r = col; r < n; r++) {
      if (!isZeroQ(m[r][col] ?? q(0))) {
        pivot = r;
        break;
      }
    }
    if (pivot < 0) return null;
    const swap = m[col];
    m[col] = m[pivot];
    m[pivot] = swap;
    const piv = m[col][col];
    m[col] = m[col].map((value) => divQ(value, piv));
    for (let r = 0; r < n; r++) {
      if (r === col || isZeroQ(m[r][col] ?? q(0))) continue;
      const factor = m[r][col];
      m[r] = m[r].map((value, j) => subQ(value, mulQ(factor, m[col][j])));
    }
  }
  return m.map((row) => row[n] ?? q(0));
}

function joinIntegrals(parts: Integral[]): Integral {
  const live = parts.filter((part) => part.expr !== "0");
  if (!live.length) return { expr: "0", latex: "0", text: "0", steps: [] };
  return {
    expr: live.map((part) => `(${part.expr})`).join(" + "),
    latex: joinPretty(live.map((part) => part.latex)),
    text: joinPretty(live.map((part) => part.text)),
    steps: live.flatMap((part) => part.steps),
  };
}

function termLatex(coef: Q, power: number, v: string): string {
  return polyLatex(Array.from({ length: power + 1 }, (_, i) => (i === power ? coef : q(0))), v);
}

function linearCoeffs(node: MN, v: string): { a: Q; b: Q } | null {
  const rat = safeRat(node, v);
  if (!rat || degree(rat.den) > 0 || degree(rat.num) > 1) return null;
  const poly = scalePoly(rat.num, divQ(q(1), rat.den[0] ?? q(1)));
  return { a: poly[1] ?? q(0), b: poly[0] ?? q(0) };
}

function integralLinear(name: string, a: Q, b: Q, v: string): { expr: string; latex: string; text: string; steps: Step[] } | null {
  if (name !== "sin" && name !== "cos" && name !== "exp") return null;
  const inside = polyMath([b, a], v);
  const insideLatex = polyLatex([b, a], v);
  const coef = divQ(q(1), a);
  const signed = name === "sin" ? negQ(coef) : coef;
  const fn = name === "sin" ? "cos" : name === "cos" ? "sin" : "exp";
  const fnLatex = name === "sin" ? "\\cos" : name === "cos" ? "\\sin" : "e";
  const mag = signed.n < 0n ? negQ(signed) : signed;
  const sign = signed.n < 0n ? "-" : "";
  const showCoef = !(mag.n === 1n && mag.d === 1n);
  const latexCore =
    fn === "exp"
      ? `${sign}${showCoef ? qLatex(mag) : ""}e^{${insideLatex}}`
      : `${sign}${showCoef ? qLatex(mag) : ""}${fnLatex}\\left(${insideLatex}\\right)`;
  const textCore = `${sign}${showCoef ? `${qText(mag)} ` : ""}${fn}(${inside})`;
  const exprCore =
    sign === "-" && !showCoef
      ? `-${fn}(${inside})`
      : `(${qText(signed)}) * ${fn}(${inside})`;
  const title = name === "sin" ? "Sine" : name === "cos" ? "Cosine" : "Exponential";
  const detail =
    name === "sin"
      ? "∫ sin(ax+b) dx = −cos(ax+b)/a + C."
      : name === "cos"
        ? "∫ cos(ax+b) dx = sin(ax+b)/a + C."
        : "∫ e^(ax+b) dx = e^(ax+b)/a + C.";
  return {
    expr: exprCore,
    latex: latexCore,
    text: textCore,
    steps: [{ title, detail, latex: `${latexCore} + C` }],
  };
}

function runFactor(input: string, _variable: string): SolverResult {
  const result = factorExpression(input);
  if (!result.ok) return { ok: false, error: result.error };
  return ok("factor", result.inputLatex, result.latex, result.text, result.steps);
}

function runMatrix(input: string, input2: string, op: MatrixOp): SolverResult {
  const A = readMatrixQ(input);
  if (!A) return { ok: false, error: "Enter a matrix of exact numbers or fractions, like [[1, 1/2], [3, 4]]." };
  const latexA = matrixLatexQ(A);
  if (op === "add" || op === "multiply") {
    const B = readMatrixQ(input2);
    if (!B) return { ok: false, error: "Enter the second matrix as well, using exact fractions." };
    if (op === "add") {
      if (A.length !== B.length || A[0].length !== B[0].length) return { ok: false, error: "Matrices must be the same size to add." };
      const sum = A.map((row, i) => row.map((value, j) => addQ(value, B[i][j])));
      return ok("matrix", latexA, matrixLatexQ(sum), matrixTextQ(sum), [
        { title: "Add matching entries", detail: "Each entry of the sum is the exact sum of the entries in that position.", latex: `${latexA} + ${matrixLatexQ(B)}` },
        { title: "Result", detail: "Addition is complete.", latex: matrixLatexQ(sum) },
      ]);
    }
    if (A[0].length !== B.length) return { ok: false, error: "To multiply, the columns of the first matrix must match the rows of the second." };
    const product = multiplyMatricesQ(A, B);
    const steps: Step[] = [{ title: "Row by column", detail: "Each entry is the exact dot product of a row from the first matrix and a column from the second." }];
    for (let i = 0; i < A.length; i++) {
      for (let j = 0; j < B[0].length; j++) {
        const terms = A[i].map((value, k) => `${qText(value)}·${qText(B[k][j])}`);
        steps.push({ title: `Entry ${i + 1}, ${j + 1}`, detail: terms.join(" + "), latex: `${terms.join(" + ")} = ${qLatex(product[i][j])}` });
      }
    }
    return ok("matrix", `${latexA}${matrixLatexQ(B)}`, matrixLatexQ(product), matrixTextQ(product), steps);
  }
  if (op === "transpose") {
    const t = A[0].map((_, col) => A.map((row) => row[col]));
    return ok("matrix", latexA, matrixLatexQ(t), matrixTextQ(t), [{ title: "Transpose", detail: "Rows become columns.", latex: matrixLatexQ(t) }]);
  }
  if (op === "trace") {
    if (A.length !== A[0].length) return { ok: false, error: "Trace is defined for square matrices." };
    const tr = A.reduce((sum, row, i) => addQ(sum, row[i]), q(0));
    return ok("matrix", latexA, qLatex(tr), qText(tr), [
      { title: "Main diagonal", detail: "Add the entries from the top-left to the bottom-right.", latex: A.map((row, i) => qLatex(row[i])).join(" + ") },
    ]);
  }
  if (A.length !== A[0].length) return { ok: false, error: "Determinant and inverse need a square matrix." };
  if (op === "det") {
    const steps: Step[] = [];
    const det = determinantQ(A, steps);
    return ok("matrix", latexA, qLatex(det), qText(det), steps);
  }
  const steps: Step[] = [];
  const det = determinantQ(A, steps);
  if (isZeroQ(det)) {
    return ok("matrix", latexA, "\\text{no inverse}", "no inverse", [...steps, { title: "Singular", detail: "A matrix with determinant 0 does not have an inverse." }]);
  }
  const inv = invertQ(A);
  if (!inv) {
    return ok("matrix", latexA, "\\text{no inverse}", "no inverse", [...steps, { title: "Singular", detail: "A matrix with determinant 0 does not have an inverse." }]);
  }
  steps.push({ title: "Exact inverse", detail: "Gauss-Jordan elimination with fractions keeps every entry exact.", latex: matrixLatexQ(inv) });
  return ok("matrix", latexA, matrixLatexQ(inv), matrixTextQ(inv), steps);
}

function determinantQ(A: Q[][], steps: Step[]): Q {
  if (A.length === 1) return A[0][0];
  if (A.length === 2) {
    const value = subQ(mulQ(A[0][0], A[1][1]), mulQ(A[0][1], A[1][0]));
    steps.push({
      title: "2×2 determinant",
      detail: "Multiply the main diagonal, multiply the other diagonal, then subtract.",
      latex: `${qLatex(A[0][0])}\\cdot${qLatex(A[1][1])} - ${qLatex(A[0][1])}\\cdot${qLatex(A[1][0])} = ${qLatex(value)}`,
    });
    return value;
  }
  let total = q(0);
  const bits: string[] = [];
  for (let col = 0; col < A.length; col++) {
    const minor = A.slice(1).map((row) => row.filter((_, j) => j !== col));
    const sign = col % 2 === 0 ? q(1) : q(-1);
    const cofactor = mulQ(sign, mulQ(A[0][col], determinantQ(minor, [])));
    total = addQ(total, cofactor);
    bits.push(`${col % 2 === 0 ? "+" : "-"}${qText(A[0][col])}·det`);
  }
  steps.push({ title: "Cofactor expansion", detail: `Expand along the first row: ${bits.join(" ")}.`, latex: qLatex(total) });
  return total;
}

function invertQ(A: Q[][]): Q[][] | null {
  const n = A.length;
  const m = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? q(1) : q(0)))]);
  for (let col = 0; col < n; col++) {
    let pivot = -1;
    for (let r = col; r < n; r++) {
      if (!isZeroQ(m[r][col])) {
        pivot = r;
        break;
      }
    }
    if (pivot < 0) return null;
    const swap = m[col];
    m[col] = m[pivot];
    m[pivot] = swap;
    const piv = m[col][col];
    m[col] = m[col].map((value) => divQ(value, piv));
    for (let r = 0; r < n; r++) {
      if (r === col || isZeroQ(m[r][col])) continue;
      const factor = m[r][col];
      m[r] = m[r].map((value, j) => subQ(value, mulQ(factor, m[col][j])));
    }
  }
  return m.map((row) => row.slice(n));
}

function multiplyMatricesQ(A: Q[][], B: Q[][]): Q[][] {
  return A.map((row) => B[0].map((_, col) => row.reduce((sum, value, k) => addQ(sum, mulQ(value, B[k][col])), q(0))));
}

function readMatrixQ(input: string): Q[][] | null {
  if (!input.trim()) return null;
  try {
    const node = parse(normalizeMath(input));
    const rows = arrayItems(node);
    if (!rows?.length) return null;
    const parsed = rows.map((row) => {
      const items = arrayItems(row) ?? [row];
      return items.map((item) => constRational(item));
    });
    if (parsed.some((row) => row.some((value) => !value))) return null;
    const matrix = parsed as Q[][];
    const width = matrix[0].length;
    if (!width || matrix.some((row) => row.length !== width)) return null;
    return matrix;
  } catch {
    return null;
  }
}

function arrayItems(node: MN): MN[] | null {
  if (node.type !== "ArrayNode") return null;
  const items = (node as MN & { items?: MN[] }).items;
  return items ?? null;
}

function matrixLatexQ(A: Q[][]): string {
  const body = A.map((row) => row.map((value) => qLatex(value)).join(" & ")).join(" \\\\ ");
  return `\\begin{bmatrix}${body}\\end{bmatrix}`;
}

function matrixTextQ(A: Q[][]): string {
  return `[${A.map((row) => row.map((value) => qText(value)).join(", ")).join("; ")}]`;
}
