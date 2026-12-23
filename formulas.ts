import { solveProblem } from "./engine";

export const CATEGORIES = [
  "Algebra",
  "Geometry",
  "Trigonometry",
  "Calculus",
  "Probability & Statistics",
] as const;

export type FormulaCategory = (typeof CATEGORIES)[number];

export type FormulaVar = {
  key: string;
  label: string;
  placeholder?: string;
  wide?: boolean;
};

export type FormulaResult = { text: string; latex: string };

export type Formula = {
  id: string;
  category: FormulaCategory;
  name: string;
  latex: string;
  description: string;
  variables: FormulaVar[];
  compute: (raw: Record<string, string>) => FormulaResult;
};

function num(raw: Record<string, string>, key: string, label: string): string {
  const value = (raw[key] ?? "").trim().replace(/π/g, "pi").replace(/−/g, "-").replace(/\s/g, "");
  if (!value) throw new Error(`Enter ${label}.`);
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(value)) {
    throw new Error(`${label} needs to be a plain number.`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} is not a usable number.`);
  return value;
}

function calc(input: string, angle: "rad" | "deg" = "rad"): FormulaResult {
  const result = solveProblem({ mode: "calculate", input, angle });
  if (!result.ok) throw new Error(result.error);
  return { text: result.resultText, latex: result.resultLatex };
}

function ints(raw: Record<string, string>, key: string, label: string, min: number, max: number): number {
  const value = num(raw, key, label);
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw new Error(`${label} needs to be a whole number.`);
  if (parsed < min || parsed > max) throw new Error(`${label} must be from ${min} to ${max}.`);
  return parsed;
}

function factorial(n: number): bigint {
  let acc = 1n;
  for (let i = 2; i <= n; i++) acc *= BigInt(i);
  return acc;
}

function list(raw: string): number[] {
  const parts = raw
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("Enter at least one number, separated by commas.");
  return parts.map((part, index) => {
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(part)) {
      throw new Error(`Value ${index + 1} is not a plain number.`);
    }
    return Number(part);
  });
}

function show(n: number): string {
  if (!Number.isFinite(n)) throw new Error("That did not produce a real number.");
  const rounded = Math.round(n * 1e8) / 1e8;
  return String(rounded);
}

export const FORMULAS: Formula[] = [
  {
    id: "alg_1",
    category: "Algebra",
    name: "Quadratic Formula",
    latex: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
    description: "Finds the roots of ax² + bx + c = 0.",
    variables: [
      { key: "a", label: "a", placeholder: "1" },
      { key: "b", label: "b", placeholder: "-5" },
      { key: "c", label: "c", placeholder: "6" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const b = num(raw, "b", "b");
      const c = num(raw, "c", "c");
      if (Number(a) === 0) throw new Error("a cannot be 0. That would not be a quadratic.");
      const solved = solveProblem({ mode: "solve", input: `(${a})*x^2+(${b})*x+(${c})=0` });
      if (!solved.ok) throw new Error(solved.error);
      return { text: solved.resultText, latex: solved.resultLatex };
    },
  },
  {
    id: "alg_2",
    category: "Algebra",
    name: "Difference of Squares",
    latex: "a^2 - b^2 = (a - b)(a + b)",
    description: "Factors the difference between two squared terms.",
    variables: [
      { key: "a", label: "a", placeholder: "7" },
      { key: "b", label: "b", placeholder: "3" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const b = num(raw, "b", "b");
      const value = calc(`(${a})^2-(${b})^2`);
      return {
        text: `${value.text} = (${a} - ${b})(${a} + ${b})`,
        latex: `${a}^{2} - ${b}^{2} = (${a} - ${b})(${a} + ${b}) = ${value.latex}`,
      };
    },
  },
  {
    id: "alg_3",
    category: "Algebra",
    name: "Binomial Square (Sum)",
    latex: "(a + b)^2 = a^2 + 2ab + b^2",
    description: "Expands the square of a sum of two terms.",
    variables: [
      { key: "a", label: "a", placeholder: "4" },
      { key: "b", label: "b", placeholder: "1" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const b = num(raw, "b", "b");
      const value = calc(`(${a}+${b})^2`);
      return {
        text: value.text,
        latex: `(${a} + ${b})^{2} = ${value.latex}`,
      };
    },
  },
  {
    id: "alg_4",
    category: "Algebra",
    name: "Logarithm Product Rule",
    latex: "\\log_b(xy) = \\log_b(x) + \\log_b(y)",
    description: "The logarithm of a product is the sum of the logarithms.",
    variables: [
      { key: "b", label: "base b", placeholder: "10" },
      { key: "x", label: "x", placeholder: "2" },
      { key: "y", label: "y", placeholder: "5" },
    ],
    compute: (raw) => {
      const b = num(raw, "b", "base b");
      const x = num(raw, "x", "x");
      const y = num(raw, "y", "y");
      const base = Number(b);
      if (!(base > 0) || base === 1) throw new Error("The base must be positive and not 1.");
      if (!(Number(x) > 0) || !(Number(y) > 0)) throw new Error("x and y must be positive.");
      const left = calc(`log(${x}*${y}, ${b})`);
      const right = calc(`log(${x}, ${b})+log(${y}, ${b})`);
      return { text: `${left.text} = ${right.text}`, latex: `${left.latex} = ${right.latex}` };
    },
  },
  {
    id: "alg_5",
    category: "Algebra",
    name: "Arithmetic Sequence (nth Term)",
    latex: "a_n = a_1 + (n - 1)d",
    description: "Finds the nth term when the common difference is d.",
    variables: [
      { key: "a1", label: "a₁", placeholder: "3" },
      { key: "n", label: "n", placeholder: "10" },
      { key: "d", label: "d", placeholder: "2" },
    ],
    compute: (raw) => {
      const a1 = num(raw, "a1", "a₁");
      const n = num(raw, "n", "n");
      const d = num(raw, "d", "d");
      const value = calc(`(${a1})+(${n}-1)*(${d})`);
      return { text: value.text, latex: `a_{${n}} = ${value.latex}` };
    },
  },
  {
    id: "alg_6",
    category: "Algebra",
    name: "Slope of a Line",
    latex: "m = \\frac{y_2 - y_1}{x_2 - x_1}",
    description: "Rise over run between two points.",
    variables: [
      { key: "x1", label: "x₁", placeholder: "1" },
      { key: "y1", label: "y₁", placeholder: "2" },
      { key: "x2", label: "x₂", placeholder: "4" },
      { key: "y2", label: "y₂", placeholder: "8" },
    ],
    compute: (raw) => {
      const x1 = num(raw, "x1", "x₁");
      const y1 = num(raw, "y1", "y₁");
      const x2 = num(raw, "x2", "x₂");
      const y2 = num(raw, "y2", "y₂");
      if (Number(x2) === Number(x1)) throw new Error("The line is vertical, so the slope is undefined.");
      const value = calc(`(${y2}-${y1})/(${x2}-${x1})`);
      return { text: value.text, latex: `m = ${value.latex}` };
    },
  },
  {
    id: "alg_7",
    category: "Algebra",
    name: "Midpoint",
    latex: "M = \\left(\\frac{x_1 + x_2}{2}, \\frac{y_1 + y_2}{2}\\right)",
    description: "The point halfway between two points.",
    variables: [
      { key: "x1", label: "x₁", placeholder: "0" },
      { key: "y1", label: "y₁", placeholder: "2" },
      { key: "x2", label: "x₂", placeholder: "6" },
      { key: "y2", label: "y₂", placeholder: "8" },
    ],
    compute: (raw) => {
      const x1 = num(raw, "x1", "x₁");
      const y1 = num(raw, "y1", "y₁");
      const x2 = num(raw, "x2", "x₂");
      const y2 = num(raw, "y2", "y₂");
      const x = calc(`(${x1}+${x2})/2`);
      const y = calc(`(${y1}+${y2})/2`);
      return {
        text: `(${x.text}, ${y.text})`,
        latex: `\\left(${x.latex}, ${y.latex}\\right)`,
      };
    },
  },
  {
    id: "alg_8",
    category: "Algebra",
    name: "Time and Work",
    latex: "M_1 \\times D_1 = M_2 \\times D_2",
    description: "Same job: more people, less time. Enter any three of M₁, D₁, M₂, and D₂, and leave the unknown blank.",
    variables: [
      { key: "m1", label: "M₁ people", placeholder: "6" },
      { key: "d1", label: "D₁ time", placeholder: "10" },
      { key: "m2", label: "M₂ people", placeholder: "15" },
      { key: "d2", label: "D₂ time", placeholder: "leave empty" },
    ],
    compute: (raw) => {
      const keys = ["m1", "d1", "m2", "d2"] as const;
      const labels = { m1: "M₁", d1: "D₁", m2: "M₂", d2: "D₂" };
      const filled = keys.filter((key) => (raw[key] ?? "").trim() !== "");
      if (filled.length === 4) {
        const m1 = num(raw, "m1", "M₁");
        const d1 = num(raw, "d1", "D₁");
        const m2 = num(raw, "m2", "M₂");
        const d2 = num(raw, "d2", "D₂");
        for (const value of [m1, d1, m2, d2]) {
          if (!(Number(value) > 0)) throw new Error("People and time must be greater than zero.");
        }
        const left = calc(`(${m1})*(${d1})`);
        const right = calc(`(${m2})*(${d2})`);
        return { text: `${left.text} compared with ${right.text}`, latex: `${left.latex} \\text{ and } ${right.latex}` };
      }
      if (filled.length !== 3) throw new Error("Enter three values and leave the unknown one blank.");
      const missing = keys.find((key) => !filled.includes(key));
      if (!missing) throw new Error("Enter three values and leave the unknown one blank.");
      const values = Object.fromEntries(filled.map((key) => [key, num(raw, key, labels[key])])) as Record<
        (typeof keys)[number],
        string
      >;
      for (const value of Object.values(values)) {
        if (!(Number(value) > 0)) throw new Error("People and time must be greater than zero.");
      }
      const expr =
        missing === "d2"
          ? `(${values.m1})*(${values.d1})/(${values.m2})`
          : missing === "m2"
            ? `(${values.m1})*(${values.d1})/(${values.d2})`
            : missing === "d1"
              ? `(${values.m2})*(${values.d2})/(${values.m1})`
              : `(${values.m2})*(${values.d2})/(${values.d1})`;
      const symbol = missing === "m1" ? "M_1" : missing === "d1" ? "D_1" : missing === "m2" ? "M_2" : "D_2";
      const value = calc(expr);
      return { text: value.text, latex: `${symbol} = ${value.latex}` };
    },
  },
  {
    id: "geo_1",
    category: "Geometry",
    name: "Pythagorean Theorem",
    latex: "a^2 + b^2 = c^2",
    description: "Enter the two legs to find the hypotenuse.",
    variables: [
      { key: "a", label: "a", placeholder: "3" },
      { key: "b", label: "b", placeholder: "4" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const b = num(raw, "b", "b");
      if (Number(a) < 0 || Number(b) < 0) throw new Error("Lengths cannot be negative.");
      const value = calc(`sqrt((${a})^2+(${b})^2)`);
      return { text: value.text, latex: `c = ${value.latex}` };
    },
  },
  {
    id: "geo_2",
    category: "Geometry",
    name: "Area of a Circle",
    latex: "A = \\pi r^2",
    description: "Area enclosed by a circle of radius r.",
    variables: [{ key: "r", label: "r", placeholder: "5" }],
    compute: (raw) => {
      const r = num(raw, "r", "r");
      if (Number(r) < 0) throw new Error("Radius cannot be negative.");
      const value = calc(`pi*(${r})^2`);
      return { text: value.text, latex: `A = ${value.latex}` };
    },
  },
  {
    id: "geo_3",
    category: "Geometry",
    name: "Volume of a Sphere",
    latex: "V = \\frac{4}{3}\\pi r^3",
    description: "Volume of a sphere with radius r.",
    variables: [{ key: "r", label: "r", placeholder: "3" }],
    compute: (raw) => {
      const r = num(raw, "r", "r");
      if (Number(r) < 0) throw new Error("Radius cannot be negative.");
      const value = calc(`(4/3)*pi*(${r})^3`);
      return { text: value.text, latex: `V = ${value.latex}` };
    },
  },
  {
    id: "geo_4",
    category: "Geometry",
    name: "Volume of a Cylinder",
    latex: "V = \\pi r^2 h",
    description: "Volume of a cylinder with radius r and height h.",
    variables: [
      { key: "r", label: "r", placeholder: "2" },
      { key: "h", label: "h", placeholder: "5" },
    ],
    compute: (raw) => {
      const r = num(raw, "r", "r");
      const h = num(raw, "h", "h");
      if (Number(r) < 0 || Number(h) < 0) throw new Error("Radius and height cannot be negative.");
      const value = calc(`pi*(${r})^2*(${h})`);
      return { text: value.text, latex: `V = ${value.latex}` };
    },
  },
  {
    id: "geo_5",
    category: "Geometry",
    name: "Distance Between Two Points",
    latex: "d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}",
    description: "Straight-line distance between (x₁, y₁) and (x₂, y₂).",
    variables: [
      { key: "x1", label: "x₁", placeholder: "0" },
      { key: "y1", label: "y₁", placeholder: "0" },
      { key: "x2", label: "x₂", placeholder: "3" },
      { key: "y2", label: "y₂", placeholder: "4" },
    ],
    compute: (raw) => {
      const x1 = num(raw, "x1", "x₁");
      const y1 = num(raw, "y1", "y₁");
      const x2 = num(raw, "x2", "x₂");
      const y2 = num(raw, "y2", "y₂");
      const value = calc(`sqrt((${x2}-${x1})^2+(${y2}-${y1})^2)`);
      return { text: value.text, latex: `d = ${value.latex}` };
    },
  },
  {
    id: "geo_6",
    category: "Geometry",
    name: "Circumference of a Circle",
    latex: "C = 2\\pi r",
    description: "Distance around a circle of radius r.",
    variables: [{ key: "r", label: "r", placeholder: "4" }],
    compute: (raw) => {
      const r = num(raw, "r", "r");
      if (Number(r) < 0) throw new Error("Radius cannot be negative.");
      const value = calc(`2*pi*(${r})`);
      return { text: value.text, latex: `C = ${value.latex}` };
    },
  },
  {
    id: "geo_7",
    category: "Geometry",
    name: "Area of a Triangle",
    latex: "A = \\frac{1}{2}bh",
    description: "Area from base b and height h.",
    variables: [
      { key: "b", label: "b", placeholder: "8" },
      { key: "h", label: "h", placeholder: "5" },
    ],
    compute: (raw) => {
      const b = num(raw, "b", "base");
      const h = num(raw, "h", "height");
      if (Number(b) < 0 || Number(h) < 0) throw new Error("Base and height cannot be negative.");
      const value = calc(`(${b})*(${h})/2`);
      return { text: value.text, latex: `A = ${value.latex}` };
    },
  },
  {
    id: "geo_8",
    category: "Geometry",
    name: "Area of a Rectangle",
    latex: "A = lw",
    description: "Area from length and width.",
    variables: [
      { key: "l", label: "length", placeholder: "6" },
      { key: "w", label: "width", placeholder: "4" },
    ],
    compute: (raw) => {
      const l = num(raw, "l", "length");
      const w = num(raw, "w", "width");
      if (Number(l) < 0 || Number(w) < 0) throw new Error("Length and width cannot be negative.");
      const value = calc(`(${l})*(${w})`);
      return { text: value.text, latex: `A = ${value.latex}` };
    },
  },
  {
    id: "trig_1",
    category: "Trigonometry",
    name: "Pythagorean Identity",
    latex: "\\sin^2(\\theta) + \\cos^2(\\theta) = 1",
    description: "Check the identity at an angle in degrees.",
    variables: [{ key: "theta", label: "θ (°)", placeholder: "30" }],
    compute: (raw) => {
      const theta = num(raw, "theta", "θ");
      const value = calc(`sin(${theta})^2+cos(${theta})^2`, "deg");
      return { text: value.text, latex: `\\sin^{2}(${theta}^{\\circ}) + \\cos^{2}(${theta}^{\\circ}) = ${value.latex}` };
    },
  },
  {
    id: "trig_2",
    category: "Trigonometry",
    name: "Law of Cosines",
    latex: "c^2 = a^2 + b^2 - 2ab\\cos(C)",
    description: "Find side c from sides a and b and the included angle C, in degrees.",
    variables: [
      { key: "a", label: "a", placeholder: "5" },
      { key: "b", label: "b", placeholder: "7" },
      { key: "C", label: "C (°)", placeholder: "60" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const b = num(raw, "b", "b");
      const angle = num(raw, "C", "C");
      if (Number(a) <= 0 || Number(b) <= 0) throw new Error("Sides must be positive.");
      const value = calc(`sqrt((${a})^2+(${b})^2-2*(${a})*(${b})*cos(${angle}))`, "deg");
      return { text: value.text, latex: `c = ${value.latex}` };
    },
  },
  {
    id: "trig_3",
    category: "Trigonometry",
    name: "Law of Sines",
    latex: "\\frac{a}{\\sin(A)} = \\frac{b}{\\sin(B)}",
    description: "From side a, opposite angle A in degrees, and side b, find angle B.",
    variables: [
      { key: "a", label: "a", placeholder: "8" },
      { key: "A", label: "A (°)", placeholder: "40" },
      { key: "b", label: "b", placeholder: "6" },
    ],
    compute: (raw) => {
      const a = num(raw, "a", "a");
      const angle = num(raw, "A", "A");
      const b = num(raw, "b", "b");
      if (Number(a) <= 0 || Number(b) <= 0) throw new Error("Sides must be positive.");
      const value = calc(`asin((${b})*sin(${angle})/(${a}))`, "deg");
      return { text: `${value.text}°`, latex: `B = ${value.latex}^{\\circ}` };
    },
  },
  {
    id: "trig_4",
    category: "Trigonometry",
    name: "Double Angle (Sine)",
    latex: "\\sin(2\\theta) = 2\\sin(\\theta)\\cos(\\theta)",
    description: "Sine of a double angle, with θ in degrees.",
    variables: [{ key: "theta", label: "θ (°)", placeholder: "15" }],
    compute: (raw) => {
      const theta = num(raw, "theta", "θ");
      const value = calc(`sin(2*${theta})`, "deg");
      return { text: value.text, latex: `\\sin(2 \\cdot ${theta}^{\\circ}) = ${value.latex}` };
    },
  },
  {
    id: "trig_5",
    category: "Trigonometry",
    name: "Sine Ratio",
    latex: "\\sin(\\theta) = \\frac{\\text{opposite}}{\\text{hypotenuse}}",
    description: "Opposite over hypotenuse in a right triangle.",
    variables: [
      { key: "opp", label: "opposite", placeholder: "3" },
      { key: "hyp", label: "hypotenuse", placeholder: "5" },
    ],
    compute: (raw) => {
      const opp = num(raw, "opp", "opposite");
      const hyp = num(raw, "hyp", "hypotenuse");
      if (Number(hyp) <= 0) throw new Error("The hypotenuse must be positive.");
      if (Math.abs(Number(opp)) > Number(hyp)) throw new Error("The opposite side cannot be longer than the hypotenuse.");
      const value = calc(`(${opp})/(${hyp})`);
      return { text: value.text, latex: `\\sin(\\theta) = ${value.latex}` };
    },
  },
  {
    id: "calc_1",
    category: "Calculus",
    name: "Power Rule (Derivative)",
    latex: "\\frac{d}{dx}[x^n] = nx^{n-1}",
    description: "Evaluates the derivative of xⁿ at a chosen x.",
    variables: [
      { key: "n", label: "n", placeholder: "3" },
      { key: "x", label: "x", placeholder: "2" },
    ],
    compute: (raw) => {
      const n = num(raw, "n", "n");
      const x = num(raw, "x", "x");
      const value = calc(`(${n})*(${x})^((${n})-1)`);
      return { text: value.text, latex: `\\left.${n}x^{${n}-1}\\right|_{x=${x}} = ${value.latex}` };
    },
  },
  {
    id: "calc_2",
    category: "Calculus",
    name: "Product Rule",
    latex: "\\frac{d}{dx}[u \\cdot v] = u'v + uv'",
    description: "Enter the values of u, u′, v, and v′ at one point.",
    variables: [
      { key: "u", label: "u", placeholder: "2" },
      { key: "up", label: "u′", placeholder: "3" },
      { key: "v", label: "v", placeholder: "4" },
      { key: "vp", label: "v′", placeholder: "5" },
    ],
    compute: (raw) => {
      const u = num(raw, "u", "u");
      const up = num(raw, "up", "u′");
      const v = num(raw, "v", "v");
      const vp = num(raw, "vp", "v′");
      const value = calc(`(${up})*(${v})+(${u})*(${vp})`);
      return { text: value.text, latex: `u'v + uv' = ${value.latex}` };
    },
  },
  {
    id: "calc_3",
    category: "Calculus",
    name: "Chain Rule",
    latex: "\\frac{d}{dx}[f(g(x))] = f'(g(x)) \\cdot g'(x)",
    description: "Multiply the outer derivative by the inner derivative at one point.",
    variables: [
      { key: "fp", label: "f′(g(x))", placeholder: "6" },
      { key: "gp", label: "g′(x)", placeholder: "0.5" },
    ],
    compute: (raw) => {
      const fp = num(raw, "fp", "f′(g(x))");
      const gp = num(raw, "gp", "g′(x)");
      const value = calc(`(${fp})*(${gp})`);
      return { text: value.text, latex: `f'(g(x))\\cdot g'(x) = ${value.latex}` };
    },
  },
  {
    id: "calc_4",
    category: "Calculus",
    name: "Power Rule (Integration)",
    latex: "\\int x^n \\, dx = \\frac{x^{n+1}}{n+1} + C \\quad (n \\neq -1)",
    description: "Evaluates the antiderivative term of xⁿ at a chosen x. Add C for an indefinite integral.",
    variables: [
      { key: "n", label: "n", placeholder: "2" },
      { key: "x", label: "x", placeholder: "2" },
    ],
    compute: (raw) => {
      const n = num(raw, "n", "n");
      const x = num(raw, "x", "x");
      if (Number(n) === -1) {
        if (Number(x) === 0) throw new Error("ln|x| is not defined at 0.");
        const value = calc(`log(abs(${x}))`);
        return { text: `${value.text} + C`, latex: `\\ln|${x}| + C = ${value.latex} + C` };
      }
      const value = calc(`(${x})^((${n})+1)/((${n})+1)`);
      return { text: `${value.text} + C`, latex: `\\frac{x^{${n}+1}}{${n}+1} + C = ${value.latex} + C` };
    },
  },
  {
    id: "calc_5",
    category: "Calculus",
    name: "Integration by Parts",
    latex: "\\int u \\, dv = uv - \\int v \\, du",
    description: "Multiplies the current values of u and v. The remaining integral still depends on the functions.",
    variables: [
      { key: "u", label: "u", placeholder: "3" },
      { key: "v", label: "v", placeholder: "4" },
    ],
    compute: (raw) => {
      const u = num(raw, "u", "u");
      const v = num(raw, "v", "v");
      const value = calc(`(${u})*(${v})`);
      return { text: `${value.text} − ∫ v du`, latex: `${value.latex} - \\int v \\, du` };
    },
  },
  {
    id: "stat_1",
    category: "Probability & Statistics",
    name: "Standard Deviation (Population)",
    latex: "\\sigma = \\sqrt{\\frac{\\sum (x_i - \\mu)^2}{N}}",
    description: "Spread of a list of numbers around their mean.",
    variables: [{ key: "data", label: "values", placeholder: "2, 4, 4, 4, 5, 5, 7, 9", wide: true }],
    compute: (raw) => {
      const values = list(raw.data ?? "");
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
      const sigma = Math.sqrt(variance);
      return {
        text: show(sigma),
        latex: `\\sigma = ${show(sigma)},\\ \\mu = ${show(mean)},\\ N = ${values.length}`,
      };
    },
  },
  {
    id: "stat_2",
    category: "Probability & Statistics",
    name: "Combinations (nCr)",
    latex: "C(n, r) = \\frac{n!}{r!(n - r)!}",
    description: "Ways to choose r items from n when order does not matter.",
    variables: [
      { key: "n", label: "n", placeholder: "10" },
      { key: "r", label: "r", placeholder: "3" },
    ],
    compute: (raw) => {
      const n = ints(raw, "n", "n", 0, 500);
      const r = ints(raw, "r", "r", 0, 500);
      if (r > n) throw new Error("r cannot be larger than n.");
      const value = factorial(n) / (factorial(r) * factorial(n - r));
      return { text: value.toString(), latex: `C(${n}, ${r}) = ${value.toString()}` };
    },
  },
  {
    id: "stat_3",
    category: "Probability & Statistics",
    name: "Permutations (nPr)",
    latex: "P(n, r) = \\frac{n!}{(n - r)!}",
    description: "Ways to arrange r items from n when order matters.",
    variables: [
      { key: "n", label: "n", placeholder: "8" },
      { key: "r", label: "r", placeholder: "3" },
    ],
    compute: (raw) => {
      const n = ints(raw, "n", "n", 0, 500);
      const r = ints(raw, "r", "r", 0, 500);
      if (r > n) throw new Error("r cannot be larger than n.");
      const value = factorial(n) / factorial(n - r);
      return { text: value.toString(), latex: `P(${n}, ${r}) = ${value.toString()}` };
    },
  },
  {
    id: "stat_4",
    category: "Probability & Statistics",
    name: "Bayes' Theorem",
    latex: "P(A|B) = \\frac{P(B|A) \\cdot P(A)}{P(B)}",
    description: "Updates a probability using what you already know. Use values from 0 to 1.",
    variables: [
      { key: "pba", label: "P(B|A)", placeholder: "0.8" },
      { key: "pa", label: "P(A)", placeholder: "0.3" },
      { key: "pb", label: "P(B)", placeholder: "0.5" },
    ],
    compute: (raw) => {
      const pba = num(raw, "pba", "P(B|A)");
      const pa = num(raw, "pa", "P(A)");
      const pb = num(raw, "pb", "P(B)");
      for (const [label, value] of [
        ["P(B|A)", Number(pba)],
        ["P(A)", Number(pa)],
        ["P(B)", Number(pb)],
      ] as const) {
        if (value < 0 || value > 1) throw new Error(`${label} must be between 0 and 1.`);
      }
      if (Number(pb) === 0) throw new Error("P(B) cannot be 0.");
      const value = calc(`(${pba})*(${pa})/(${pb})`);
      return { text: value.text, latex: `P(A|B) = ${value.latex}` };
    },
  },
  {
    id: "stat_5",
    category: "Probability & Statistics",
    name: "Mean",
    latex: "\\bar{x} = \\frac{\\sum x_i}{n}",
    description: "The average of a list of numbers.",
    variables: [{ key: "data", label: "values", placeholder: "4, 8, 6, 5, 7", wide: true }],
    compute: (raw) => {
      const values = list(raw.data ?? "");
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      return { text: show(mean), latex: `\\bar{x} = ${show(mean)}` };
    },
  },
  {
    id: "stat_6",
    category: "Probability & Statistics",
    name: "Simple Probability",
    latex: "P = \\frac{\\text{favorable}}{\\text{total}}",
    description: "Favorable outcomes divided by all equally likely outcomes.",
    variables: [
      { key: "fav", label: "favorable", placeholder: "1" },
      { key: "total", label: "total", placeholder: "6" },
    ],
    compute: (raw) => {
      const fav = ints(raw, "fav", "favorable", 0, 100000);
      const total = ints(raw, "total", "total", 1, 100000);
      if (fav > total) throw new Error("Favorable outcomes cannot exceed the total.");
      const value = calc(`${fav}/${total}`);
      return { text: value.text, latex: `P = ${value.latex}` };
    },
  },
];

export function formulaById(id: string): Formula | undefined {
  return FORMULAS.find((formula) => formula.id === id);
}
