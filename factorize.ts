import { create, all } from "mathjs";
import {
  addQ,
  divQ,
  factorRationalPoly,
  gcd,
  isZeroQ,
  mulQ,
  negQ,
  q,
  qLatex,
  qText,
  type Q,
} from "./rational.ts";

const math = create(all);
const KEEP = new Set(["pi", "sin", "cos", "tan", "log", "ln", "exp", "abs", "sqrt", "log10", "e"]);

type Node = {
  type: string;
  op?: string;
  name?: string;
  value?: unknown;
  content?: Node;
  args?: Node[];
  fn?: { name?: string } | string;
};

type Poly = { vars: string[]; terms: Map<string, Q> };
type Piece = { poly: Poly; power: number };
export type FactorStep = { title: string; detail: string; latex?: string };

const STEP_LIMIT = 16;

export function factorExpression(raw: string):
  | { ok: true; inputLatex: string; latex: string; text: string; steps: FactorStep[] }
  | { ok: false; error: string } {
  const prepared = algebraImplicit(normalize(stripEquation(raw)));
  if (!prepared) return { ok: false, error: "Enter a polynomial or a whole number to factor." };
  let node: Node;
  try {
    node = math.parse(prepared) as Node;
  } catch {
    return { ok: false, error: "Check the expression. Factoring needs +, −, ×, and whole-number powers." };
  }
  const inputLatex = tidy(node);
  if (onlyConstant(node)) {
    const value = constantValue(node);
    if (!value) return { ok: false, error: "That number could not be read exactly." };
    return { ok: true, inputLatex, ...primeFactor(value) };
  }
  const vars = collectVars(node);
  const expanded = expandNode(node, vars);
  if (!expanded) {
    return { ok: false, error: "Factoring works on polynomials such as x^2 - y^2, x^3 + 8, ax + ay + bx + by, or a whole number such as 84." };
  }
  const steps: FactorStep[] = [
    { title: "Given", detail: "Write the expression as a polynomial, expanding brackets first.", latex: formatPoly(expanded).latex },
  ];
  const pieces = factorAll(expanded, steps);
  const product = multiplyPieces(pieces, expanded.vars);
  if (!sameP(product, expanded)) {
    return { ok: false, error: "That expression did not factor exactly with the offline rules." };
  }
  const shown = pieces.filter((piece) => !isOne(piece.poly) || piece.power !== 1);
  const use = shown.length ? shown : [{ poly: constP(expanded.vars, q(1)), power: 1 }];
  const formatted = use.map((piece) => formatPiece(piece));
  steps.push({
    title: "Final answer",
    detail: "Multiplying these factors returns the original polynomial.",
    latex: formatted.map((part) => part.latex).join(""),
  });
  return {
    ok: true,
    inputLatex,
    latex: formatted.map((part) => part.latex).join("") || "1",
    text: formatted.map((part) => part.text).join(" "),
    steps,
  };
}

function factorAll(original: Poly, steps: FactorStep[]): Piece[] {
  if (isZero(original)) return [{ poly: constP(original.vars, q(0)), power: 1 }];
  const numeric = pullNumeric(original);
  const monomial = pullMonomial(numeric.poly);
  const pieces: Piece[] = [];
  if (!(numeric.content.n === 1n && numeric.content.d === 1n)) {
    pieces.push({ poly: constP(original.vars, numeric.content), power: 1 });
    steps.push({
      title: "Common number",
      detail: "Factor out the greatest common factor of the coefficients.",
      latex: qLatex(numeric.content),
    });
  }
  if (monomial.mono.some((power) => power > 0)) {
    const common = monoP(original.vars, q(1), monomial.mono);
    pieces.push({ poly: common, power: 1 });
    steps.push({
      title: "Common letters",
      detail: "Factor out the highest power of each letter that divides every term.",
      latex: formatPoly(common).latex,
    });
  }
  if (totalDegree(monomial.poly) <= 0) return mergePieces(pieces);
  pieces.push(...factorPrimitive(monomial.poly, steps, 0));
  return mergePieces(pieces);
}

function factorPrimitive(poly: Poly, steps: FactorStep[], depth: number): Piece[] {
  if (depth > 8 || totalDegree(poly) <= 0) return [{ poly, power: 1 }];
  const active = activeVarIndexes(poly);
  if (active.length <= 1) return factorUnivariate(poly, steps);
  const binomial = tryBinomial(poly);
  if (binomial && productOk(poly, binomial)) {
    steps.push({ title: identityName(poly, binomial), detail: "Use an algebraic identity, then factor each piece again if it still splits.", latex: binomial.map((part) => wrap(part).latex).join("") });
    return binomial.flatMap((part) => factorKeeping(part, steps, depth + 1));
  }
  if (totalDegree(poly) >= 2 && totalDegree(poly) % 2 === 0) {
    const root = polySqrt(poly);
    if (root && totalDegree(root) >= 1 && sameP(mulP(root, root), poly)) {
      const clean = primitivePart(root);
      steps.push({ title: "Perfect square", detail: "The expression is a square, so each factor inside is repeated.", latex: `\\left(${formatPoly(clean).latex}\\right)^{2}` });
      return factorPrimitive(clean, steps, depth + 1).map((piece) => ({ ...piece, power: piece.power * 2 }));
    }
  }
  const grouped = tryGroup(poly);
  if (grouped && productOk(poly, grouped)) {
    steps.push({ title: "Factor by grouping", detail: "Pair terms that share a factor. The matching brackets become one factor.", latex: grouped.map((part) => wrap(part).latex).join("") });
    return grouped.flatMap((part) => factorKeeping(part, steps, depth + 1));
  }
  for (let index = 0; index < poly.vars.length; index++) {
    const split = tryDegreeOne(poly, index);
    if (split && productOk(poly, split)) {
      steps.push({ title: "Common bracket", detail: `Treat the expression as linear in ${poly.vars[index]} and factor the shared bracket.`, latex: split.map((part) => wrap(part).latex).join("") });
      return split.flatMap((part) => factorKeeping(part, steps, depth + 1));
    }
  }
  for (let index = 0; index < poly.vars.length; index++) {
    const split = tryQuadratic(poly, index);
    if (split && productOk(poly, split)) {
      steps.push({ title: "Quadratic in one letter", detail: `The discriminant in ${poly.vars[index]} is a perfect square, so it splits into two factors.`, latex: split.map((part) => wrap(part).latex).join("") });
      return split.flatMap((part) => factorKeeping(part, steps, depth + 1));
    }
  }
  const linear = findLinearDivisor(poly);
  if (linear) {
    const quot = exactQuo(poly, linear);
    if (quot && totalDegree(linear) >= 1 && totalDegree(quot) >= 1 && productOk(poly, [linear, quot])) {
      steps.push({ title: "Linear factor", detail: "A linear bracket divides the polynomial exactly.", latex: [linear, quot].map((part) => wrap(part).latex).join("") });
      return [linear, quot].flatMap((part) => factorKeeping(part, steps, depth + 1));
    }
  }
  steps.push({
    title: "No further rational factors",
    detail: "What is left does not factor into polynomials with rational coefficients.",
    latex: formatPoly(poly).latex,
  });
  return [{ poly, power: 1 }];
}

function factorKeeping(part: Poly, steps: FactorStep[], depth: number): Piece[] {
  const pulled = pullNumeric(part);
  const pieces: Piece[] = [];
  if (!(pulled.content.n === 1n && pulled.content.d === 1n)) pieces.push({ poly: constP(part.vars, pulled.content), power: 1 });
  if (totalDegree(pulled.poly) > 0) pieces.push(...factorPrimitive(pulled.poly, steps, depth + 1));
  return pieces;
}

function factorUnivariate(poly: Poly, steps: FactorStep[]): Piece[] {
  const index = activeVarIndexes(poly)[0];
  const variable = index === undefined ? "x" : poly.vars[index];
  const degree = index === undefined ? 0 : degIn(poly, index);
  const coeffs: Q[] = [];
  for (let power = 0; power <= degree; power++) {
    const exp = zeroExp(poly.vars.length);
    if (index !== undefined) exp[index] = power;
    coeffs.push(poly.terms.get(expKey(exp)) ?? q(0));
  }
  const factored = factorRationalPoly(coeffs);
  const pieces: Piece[] = [];
  if (!(factored.content.n === 1n && factored.content.d === 1n)) {
    pieces.push({ poly: constP(poly.vars, factored.content), power: 1 });
  }
  for (const factor of factored.factors) {
    const exp = zeroExp(poly.vars.length);
    if (index !== undefined) exp[index] = 1;
    const constant = q(-factor.p);
    const linear = polyOf(poly.vars);
    if (index !== undefined && factor.q !== 0n) addTerm(linear, q(factor.q), exp);
    if (!isZeroQ(constant)) addTerm(linear, constant, zeroExp(poly.vars.length));
    pieces.push({ poly: linear, power: 1 });
  }
  for (const quad of factored.quadratics) pieces.push({ poly: fromCoeffList(quad.coeffs, poly.vars, index ?? 0), power: 1 });
  for (const higher of factored.higher) pieces.push({ poly: fromCoeffList(higher.coeffs, poly.vars, index ?? 0), power: 1 });
  if (factored.rest.length > 2) pieces.push({ poly: fromCoeffList(factored.rest, poly.vars, index ?? 0), power: 1 });
  if (pieces.length > 1) {
    steps.push({
      title: "Factor in one letter",
      detail: `Search for rational roots in ${variable}. A quadratic or higher piece stays if it has no rational roots.`,
      latex: pieces.map((piece) => formatPiece(piece).latex).join(""),
    });
  }
  return pieces.length ? pieces : [{ poly, power: 1 }];
}

function fromCoeffList(coeffs: bigint[], vars: string[], index: number): Poly {
  const poly = polyOf(vars);
  coeffs.forEach((coef, power) => {
    if (coef === 0n) return;
    const exp = zeroExp(vars.length);
    exp[index] = power;
    addTerm(poly, q(coef), exp);
  });
  return poly;
}

function tryBinomial(poly: Poly): Poly[] | null {
  if (poly.terms.size !== 2) return null;
  const terms = [...poly.terms].map(([key, coef]) => ({ exp: parseKey(key, poly.vars.length), coef }));
  terms.sort((a, b) => cmpExp(b.exp, a.exp));
  const first = terms[0];
  const second = terms[1];
  const sophie = trySophie(poly.vars, first, second);
  if (sophie) return sophie;
  const positive = [...first.exp, ...second.exp].filter((power) => power > 0);
  if (!positive.length) return null;
  let span = positive[0];
  for (const power of positive) span = Number(gcd(BigInt(span), BigInt(power)));
  if (span < 2) return null;
  const sign = second.coef.n < 0n ? -1 : 1;
  const magnitude = second.coef.n < 0n ? negQ(second.coef) : second.coef;
  for (let k = span; k >= 2; k--) {
    if (span % k !== 0) continue;
    if (first.exp.some((power) => power % k !== 0) || second.exp.some((power) => power % k !== 0)) continue;
    const leftCoef = rootQ(first.coef, k);
    const rightCoef = rootQ(magnitude, k);
    if (!leftCoef || !rightCoef) continue;
    const left = monoP(poly.vars, leftCoef, first.exp.map((power) => power / k));
    const right = monoP(poly.vars, rightCoef, second.exp.map((power) => power / k));
    const parts = splitPower(left, right, k, sign);
    if (parts) return parts;
  }
  return null;
}

function splitPower(left: Poly, right: Poly, k: number, sign: number): Poly[] | null {
  if (sign < 0 && k % 2 === 0) {
    const half = k / 2;
    return [subP(powP(left, half), powP(right, half)), addP(powP(left, half), powP(right, half))];
  }
  if (sign < 0) {
    return [subP(left, right), geometricSum(left, right, k, 1)];
  }
  if (k % 2 === 1) {
    return [addP(left, right), geometricSum(left, right, k, -1)];
  }
  return null;
}

function geometricSum(left: Poly, right: Poly, k: number, alt: 1 | -1): Poly {
  let sum = constP(left.vars, q(0));
  for (let i = 0; i < k; i++) {
    const term = mulP(powP(left, k - 1 - i), powP(right, i));
    const negative = alt === -1 && i % 2 === 1;
    sum = addP(sum, negative ? scaleP(term, q(-1)) : term);
  }
  return sum;
}

function trySophie(
  vars: string[],
  first: { exp: number[]; coef: Q },
  second: { exp: number[]; coef: Q },
): Poly[] | null {
  if (second.coef.n < 0n) return null;
  if (first.exp.some((power) => power % 4 !== 0) || second.exp.some((power) => power % 4 !== 0)) return null;
  const leftCoef = rootQ(first.coef, 4);
  const quarter = divQ(second.coef, q(4));
  const rightCoef = rootQ(quarter, 4);
  if (!leftCoef || !rightCoef) return null;
  const left = monoP(vars, leftCoef, first.exp.map((power) => power / 4));
  const right = monoP(vars, rightCoef, second.exp.map((power) => power / 4));
  const leftSquare = mulP(left, left);
  const rightSquare = mulP(right, right);
  const cross = scaleP(mulP(left, right), q(2));
  return [addP(subP(leftSquare, cross), scaleP(rightSquare, q(2))), addP(addP(leftSquare, cross), scaleP(rightSquare, q(2)))];
}

function tryGroup(poly: Poly): [Poly, Poly] | null {
  if (poly.terms.size !== 4) return null;
  const terms = [...poly.terms].map(([key, coef]) => ({ exp: parseKey(key, poly.vars.length), coef }));
  const splits = [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
  ];
  for (const [i, j, k, l] of splits) {
    const left = monomialDivide(poly.vars, terms[i], terms[j]);
    const right = monomialDivide(poly.vars, terms[k], terms[l]);
    if (!left || !right) continue;
    if (sameP(left.quot, right.quot) && totalDegree(left.quot) >= 1 && totalDegree(addP(left.factor, right.factor)) >= 1) {
      return [left.quot, addP(left.factor, right.factor)];
    }
    if (sameP(left.factor, right.factor) && totalDegree(left.factor) >= 1) {
      return [left.factor, addP(left.quot, right.quot)];
    }
  }
  return null;
}

function monomialDivide(vars: string[], a: { exp: number[]; coef: Q }, b: { exp: number[]; coef: Q }): { factor: Poly; quot: Poly } | null {
  if (a.coef.d !== 1n || b.coef.d !== 1n) return null;
  const exp = a.exp.map((power, index) => Math.min(power, b.exp[index]));
  const g = gcd(a.coef.n, b.coef.n);
  if (g === 0n) return null;
  const sign = a.coef.n < 0n && b.coef.n < 0n ? -1n : 1n;
  const content = g * sign;
  const factor = monoP(vars, q(content), exp);
  const quot = polyOf(vars);
  addTerm(quot, q(a.coef.n / content), a.exp.map((power, index) => power - exp[index]));
  addTerm(quot, q(b.coef.n / content), b.exp.map((power, index) => power - exp[index]));
  return { factor, quot };
}

function tryDegreeOne(poly: Poly, index: number): [Poly, Poly] | null {
  if (degIn(poly, index) !== 1) return null;
  const high = coeffPoly(poly, index, 1);
  const low = coeffPoly(poly, index, 0);
  const common = polyGcd(high, low);
  if (totalDegree(common) < 1) return null;
  const highQuot = exactQuo(high, common);
  const lowQuot = exactQuo(low, common);
  if (!highQuot || !lowQuot) return null;
  const linear = addP(mulP(highQuot, varP(poly.vars, index)), lowQuot);
  if (totalDegree(linear) < 1) return null;
  return [primitivePart(common), primitivePart(linear)];
}

function tryQuadratic(poly: Poly, index: number): [Poly, Poly] | null {
  if (degIn(poly, index) !== 2) return null;
  const a = coeffPoly(poly, index, 2);
  const b = coeffPoly(poly, index, 1);
  const c = coeffPoly(poly, index, 0);
  const disc = subP(mulP(b, b), scaleP(mulP(a, c), q(4)));
  const root = polySqrt(disc);
  if (!root) return null;
  const axis = addP(mulP(scaleP(a, q(2)), varP(poly.vars, index)), b);
  const left = primitivePart(subP(axis, root));
  const quot = exactQuo(poly, left);
  if (!quot || totalDegree(left) < 1 || totalDegree(quot) < 1) return null;
  return [left, quot];
}

function findLinearDivisor(poly: Poly): Poly | null {
  const count = poly.vars.length;
  if (count === 0 || count > 4 || totalDegree(poly) < 2) return null;
  const bound = count >= 4 ? 3 : count === 3 ? 4 : 8;
  const constant = poly.terms.get(expKey(zeroExp(count))) ?? q(0);
  const constChoices = !isZeroQ(constant) && constant.d === 1n ? smallDivisors(constant.n, bound) : range(bound);
  const choices = range(bound);
  const coeffs = Array(count + 1).fill(0);
  let seen = 0;
  const visit = (position: number): Poly | null => {
    if (seen > 20000) return null;
    if (position === count + 1) {
      seen++;
      if (coeffs.slice(1).every((coef) => coef === 0)) return null;
      const content = coeffs.reduce((g: number, coef: number) => Number(gcd(BigInt(g), BigInt(coef))), 0);
      if (Math.abs(content) !== 1) return null;
      const first = coeffs.find((coef) => coef !== 0) ?? 0;
      if (first < 0) return null;
      const candidate = polyOf(poly.vars);
      coeffs.forEach((coef, index) => {
        if (coef === 0) return;
        const exp = zeroExp(count);
        if (index > 0) exp[index - 1] = 1;
        addTerm(candidate, q(coef), exp);
      });
      const quot = exactQuo(poly, candidate);
      if (quot && totalDegree(quot) >= 1 && totalDegree(quot) < totalDegree(poly)) return candidate;
      return null;
    }
    const options = position === 0 ? constChoices : choices;
    for (const option of options) {
      coeffs[position] = option;
      const found = visit(position + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(0);
}

function polyGcd(a: Poly, b: Poly): Poly {
  let left = primitivePart(a);
  let right = primitivePart(b);
  for (let guard = 0; guard < STEP_LIMIT && !isZero(right); guard++) {
    if (tooBig(left) || tooBig(right)) return constP(a.vars, q(1));
    if (exactQuo(left, right)) return primitivePart(right);
    if (exactQuo(right, left)) return primitivePart(left);
    const variable = pickVar(left, right);
    if (variable < 0) break;
    if (degIn(left, variable) < degIn(right, variable)) {
      const swap = left;
      left = right;
      right = swap;
    }
    const remainder = pseudoRemainder(left, right, variable);
    if (isZero(remainder) || sameP(remainder, left)) return constP(a.vars, q(1));
    left = right;
    right = primitivePart(remainder);
  }
  return primitivePart(left);
}

function pseudoRemainder(dividend: Poly, divisor: Poly, variable: number): Poly {
  let coeffs = univ(dividend, variable);
  const divisorCoeffs = univ(divisor, variable);
  const divisorDegree = degreeOf(divisorCoeffs);
  if (divisorDegree < 0) return dividend;
  const lead = divisorCoeffs[divisorDegree];
  for (let guard = 0; guard < STEP_LIMIT && degreeOf(coeffs) >= divisorDegree; guard++) {
    const current = degreeOf(coeffs);
    const shift = current - divisorDegree;
    const currentLead = coeffs[current];
    const scaled = coeffs.map((coef) => mulP(lead, coef));
    const subtracted = Array.from({ length: current + 1 }, () => constP(dividend.vars, q(0)));
    for (let i = 0; i <= divisorDegree; i++) subtracted[i + shift] = mulP(divisorCoeffs[i], currentLead);
    coeffs = scaled.map((coef, index) => subP(coef, subtracted[index] ?? constP(dividend.vars, q(0))));
    while (coeffs.length > 1 && isZero(coeffs[coeffs.length - 1])) coeffs.pop();
  }
  return fromUniv(coeffs, variable, dividend.vars);
}

function polySqrt(poly: Poly): Poly | null {
  if (isZero(poly)) return constP(poly.vars, q(0));
  const lead = leading(poly);
  if (!lead || lead.exp.some((power) => power % 2 !== 0)) return null;
  const coef = rootQ(lead.coef, 2);
  if (!coef) return null;
  let root = monoP(poly.vars, coef, lead.exp.map((power) => power / 2));
  for (let guard = 0; guard < 16; guard++) {
    const remainder = subP(poly, mulP(root, root));
    if (isZero(remainder)) return root;
    const nextLead = leading(remainder);
    const rootLead = leading(root);
    if (!nextLead || !rootLead) return null;
    const exp = nextLead.exp.map((power, index) => power - rootLead.exp[index]);
    if (exp.some((power) => power < 0) || cmpExp(exp, rootLead.exp) >= 0) return null;
    const term = monoP(poly.vars, divQ(nextLead.coef, mulQ(q(2), rootLead.coef)), exp);
    const next = addP(root, term);
    const check = subP(poly, mulP(next, next));
    if (!isZero(check)) {
      const checkLead = leading(check);
      if (checkLead && cmpExp(checkLead.exp, nextLead.exp) >= 0) return null;
    }
    root = next;
  }
  return null;
}

function identityName(poly: Poly, parts: Poly[]): string {
  if (poly.terms.size === 2 && parts.length === 2 && totalDegree(parts[0]) === 1 && totalDegree(parts[1]) === 1) return "Difference of squares";
  if (poly.terms.size === 2) return "Sum or difference of powers";
  return "Algebraic identity";
}

function primeFactor(value: Q): { latex: string; text: string; steps: FactorStep[] } {
  const steps: FactorStep[] = [{ title: "Given", detail: "Factor the numerator and the denominator into primes.", latex: qLatex(value) }];
  if (value.n === 0n) {
    return { latex: "0", text: "0", steps: [...steps, { title: "Final answer", detail: "Zero has no prime factorisation.", latex: "0" }] };
  }
  const sign = value.n < 0n ? -1 : 1;
  const num = primePowers(value.n < 0n ? -value.n : value.n);
  const den = primePowers(value.d);
  const latex = `${sign < 0 ? "-" : ""}${powerLatex(num)}${value.d === 1n ? "" : `/${powerLatex(den)}`}`;
  const text = `${sign < 0 ? "-" : ""}${powerText(num)}${value.d === 1n ? "" : `/${powerText(den)}`}`;
  steps.push({
    title: "Divide by primes",
    detail: "Test 2, then odd primes, and count how many times each prime divides the number.",
    latex,
  });
  steps.push({ title: "Final answer", detail: "Every whole number greater than 1 is a product of primes.", latex });
  return { latex, text, steps };
}

function primePowers(n: bigint): { p: bigint; e: number }[] {
  const powers: { p: bigint; e: number }[] = [];
  let rest = n;
  if (rest === 1n) return [{ p: 1n, e: 1 }];
  const take = (p: bigint) => {
    let e = 0;
    while (rest % p === 0n) {
      rest /= p;
      e++;
    }
    if (e) powers.push({ p, e });
  };
  take(2n);
  for (let p = 3n; p * p <= rest && p < 1000000n; p += 2n) take(p);
  if (rest > 1n) powers.push({ p: rest, e: 1 });
  return powers;
}

function powerLatex(powers: { p: bigint; e: number }[]): string {
  return powers.map(({ p, e }) => (e === 1 ? p.toString() : `${p}^{${e}}`)).join("\\times ");
}

function powerText(powers: { p: bigint; e: number }[]): string {
  return powers.map(({ p, e }) => (e === 1 ? p.toString() : `${p}^${e}`)).join(" × ");
}

function expandNode(node: Node, vars: string[]): Poly | null {
  if (node.type === "ParenthesisNode" && node.content) return expandNode(node.content, vars);
  if (node.type === "ConstantNode") {
    const value = numberToQ(node.value);
    return value ? constP(vars, value) : null;
  }
  if (node.type === "SymbolNode" && node.name) {
    if (KEEP.has(node.name) && node.name !== "e") return null;
    const index = vars.indexOf(node.name);
    if (index < 0) return null;
    return varP(vars, index);
  }
  if (node.type !== "OperatorNode" || !node.args) return null;
  const args = node.args;
  if (node.op === "-" && args.length === 1) {
    const inner = expandNode(args[0], vars);
    return inner ? scaleP(inner, q(-1)) : null;
  }
  if (node.op === "+" || (node.op === "-" && args.length === 2)) {
    let acc = expandNode(args[0], vars);
    if (!acc) return null;
    for (let i = 1; i < args.length; i++) {
      const next = expandNode(args[i], vars);
      if (!next) return null;
      acc = node.op === "-" && i === 1 ? subP(acc, next) : addP(acc, next);
    }
    return acc;
  }
  if (node.op === "*") {
    let acc = constP(vars, q(1));
    for (const arg of args) {
      const next = expandNode(arg, vars);
      if (!next) return null;
      acc = mulP(acc, next);
    }
    return acc;
  }
  if (node.op === "/" && args.length === 2) {
    const left = expandNode(args[0], vars);
    const right = expandNode(args[1], vars);
    if (!left || !right || totalDegree(right) > 0) return null;
    const denom = constValue(right);
    if (!denom || isZeroQ(denom)) return null;
    return scaleP(left, divQ(q(1), denom));
  }
  if (node.op === "^" && args.length === 2) {
    const exp = integerNode(args[1]);
    const base = expandNode(args[0], vars);
    if (!base || exp === null || exp < 0 || exp > 8) return null;
    return powP(base, exp);
  }
  return null;
}

function collectVars(node: Node): string[] {
  const found = new Set<string>();
  const walk = (current: Node) => {
    if (current.type === "SymbolNode" && current.name && !KEEP.has(current.name)) found.add(current.name);
    current.args?.forEach(walk);
    if (current.content) walk(current.content);
  };
  walk(node);
  return [...found].sort();
}

function onlyConstant(node: Node): boolean {
  return collectVars(node).length === 0 && expandNode(node, []) !== null;
}

function constantValue(node: Node): Q | null {
  const poly = expandNode(node, []);
  return poly ? constValue(poly) : null;
}

function constValue(poly: Poly): Q | null {
  if (totalDegree(poly) > 0) return null;
  if (isZero(poly)) return q(0);
  return poly.terms.get(expKey(zeroExp(poly.vars.length))) ?? q(0);
}

function integerNode(node: Node): number | null {
  if (node.type === "ConstantNode" && typeof node.value === "number" && Number.isInteger(node.value) && Math.abs(node.value) <= 12) return node.value;
  if (node.type === "OperatorNode" && node.op === "-" && node.args?.length === 1) {
    const inner = integerNode(node.args[0]);
    return inner === null ? null : -inner;
  }
  return null;
}

function numberToQ(value: unknown): Q | null {
  if (typeof value === "bigint") return q(value);
  if (typeof value === "number" && Number.isFinite(value)) {
    if (Number.isInteger(value)) return q(BigInt(value));
    const text = value.toString();
    if (!/^-?\d+\.\d+$/.test(text)) return null;
    const [whole, frac] = text.replace("-", "").split(".");
    const den = 10n ** BigInt(frac.length);
    const num = BigInt(whole + frac);
    return q(value < 0 ? -num : num, den);
  }
  return null;
}

function algebraImplicit(input: string): string {
  return input.replace(/[A-Za-z_][A-Za-z0-9]*/g, (word) => (KEEP.has(word) || word.length === 1 ? word : word.split("").join("*")));
}

function normalize(input: string): string {
  return input
    .trim()
    .replace(/π/g, "pi")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\s+/g, "");
}

function stripEquation(input: string): string {
  if (!input.includes("=") || /[<>]/.test(input)) return input;
  const [left, right] = input.split("=");
  if (right === undefined || input.split("=").length !== 2) return input;
  if (right.trim() === "0") return left;
  return `(${left})-(${right})`;
}

function tidy(node: Node): string {
  try {
    return (node as unknown as { toTex: (opts: { parenthesis: string }) => string }).toTex({ parenthesis: "auto" }).replace(/\{\s*([A-Za-z])\s*\}/g, "$1");
  } catch {
    return "";
  }
}

function polyOf(vars: string[]): Poly {
  return { vars, terms: new Map() };
}

function zeroExp(count: number): number[] {
  return Array.from({ length: count }, () => 0);
}

function expKey(exp: number[]): string {
  return exp.join(",");
}

function parseKey(key: string, count: number): number[] {
  if (count === 0) return [];
  return key.split(",").map(Number);
}

function addTerm(poly: Poly, coef: Q, exp: number[]) {
  if (isZeroQ(coef)) return;
  const key = expKey(exp);
  const next = addQ(poly.terms.get(key) ?? q(0), coef);
  if (isZeroQ(next)) poly.terms.delete(key);
  else poly.terms.set(key, next);
}

function constP(vars: string[], value: Q): Poly {
  const poly = polyOf(vars);
  if (!isZeroQ(value)) addTerm(poly, value, zeroExp(vars.length));
  return poly;
}

function monoP(vars: string[], coef: Q, exp: number[]): Poly {
  const poly = polyOf(vars);
  addTerm(poly, coef, exp);
  return poly;
}

function varP(vars: string[], index: number): Poly {
  const exp = zeroExp(vars.length);
  exp[index] = 1;
  return monoP(vars, q(1), exp);
}

function isZero(poly: Poly): boolean {
  return poly.terms.size === 0;
}

function isOne(poly: Poly): boolean {
  const value = constValue(poly);
  return !!value && value.n === 1n && value.d === 1n;
}

function scaleP(poly: Poly, factor: Q): Poly {
  if (isZeroQ(factor)) return polyOf(poly.vars);
  const out = polyOf(poly.vars);
  for (const [key, coef] of poly.terms) addTerm(out, mulQ(coef, factor), parseKey(key, poly.vars.length));
  return out;
}

function addP(a: Poly, b: Poly): Poly {
  const out = { vars: a.vars, terms: new Map(a.terms) };
  for (const [key, coef] of b.terms) addTerm(out, coef, parseKey(key, b.vars.length));
  return out;
}

function subP(a: Poly, b: Poly): Poly {
  return addP(a, scaleP(b, q(-1)));
}

function mulP(a: Poly, b: Poly): Poly {
  const out = polyOf(a.vars);
  for (const [leftKey, leftCoef] of a.terms) {
    const leftExp = parseKey(leftKey, a.vars.length);
    for (const [rightKey, rightCoef] of b.terms) {
      const rightExp = parseKey(rightKey, b.vars.length);
      addTerm(out, mulQ(leftCoef, rightCoef), leftExp.map((power, index) => power + rightExp[index]));
    }
  }
  return out;
}

function powP(base: Poly, exp: number): Poly {
  let acc = constP(base.vars, q(1));
  for (let i = 0; i < exp; i++) acc = mulP(acc, base);
  return acc;
}

function sameP(a: Poly, b: Poly): boolean {
  if (a.terms.size !== b.terms.size) return false;
  for (const [key, coef] of a.terms) {
    const other = b.terms.get(key);
    if (!other || other.n !== coef.n || other.d !== coef.d) return false;
  }
  return true;
}

function cmpExp(a: number[], b: number[]): number {
  const degreeA = a.reduce((sum, power) => sum + power, 0);
  const degreeB = b.reduce((sum, power) => sum + power, 0);
  if (degreeA !== degreeB) return degreeA > degreeB ? 1 : -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

function leading(poly: Poly): { coef: Q; exp: number[] } | null {
  let best: { coef: Q; exp: number[] } | null = null;
  for (const [key, coef] of poly.terms) {
    const exp = parseKey(key, poly.vars.length);
    if (!best || cmpExp(exp, best.exp) > 0) best = { coef, exp };
  }
  return best;
}

function totalDegree(poly: Poly): number {
  let degree = -1;
  for (const key of poly.terms.keys()) {
    const exp = parseKey(key, poly.vars.length);
    const sum = exp.reduce((total, power) => total + power, 0);
    if (sum > degree) degree = sum;
  }
  return degree;
}

function degIn(poly: Poly, index: number): number {
  let degree = 0;
  let seen = false;
  for (const key of poly.terms.keys()) {
    seen = true;
    degree = Math.max(degree, parseKey(key, poly.vars.length)[index] ?? 0);
  }
  return seen ? degree : -1;
}

function activeVarIndexes(poly: Poly): number[] {
  const indexes: number[] = [];
  for (let i = 0; i < poly.vars.length; i++) if (degIn(poly, i) > 0) indexes.push(i);
  return indexes;
}

function pullNumeric(poly: Poly): { poly: Poly; content: Q } {
  if (isZero(poly)) return { poly, content: q(1) };
  let denominator = 1n;
  for (const coef of poly.terms.values()) denominator = (denominator / gcd(denominator, coef.d)) * coef.d;
  const keys = [...poly.terms.keys()];
  const ints = keys.map((key) => {
    const coef = poly.terms.get(key)!;
    return coef.n * (denominator / coef.d);
  });
  let shared = 0n;
  for (const value of ints) shared = gcd(shared, value);
  if (shared === 0n) shared = 1n;
  const next = polyOf(poly.vars);
  keys.forEach((key, index) => addTerm(next, q(ints[index] / shared), parseKey(key, poly.vars.length)));
  let content = q(shared, denominator);
  const lead = leading(next);
  if (lead && lead.coef.n < 0n) {
    content = negQ(content);
    for (const [key, coef] of [...next.terms]) next.terms.set(key, negQ(coef));
  }
  return { poly: next, content };
}

function primitivePart(poly: Poly): Poly {
  return pullNumeric(poly).poly;
}

function pullMonomial(poly: Poly): { poly: Poly; mono: number[] } {
  const count = poly.vars.length;
  if (!count || isZero(poly)) return { poly, mono: zeroExp(count) };
  const mins = Array(count).fill(Number.POSITIVE_INFINITY);
  for (const key of poly.terms.keys()) {
    parseKey(key, count).forEach((power, index) => {
      mins[index] = Math.min(mins[index], power);
    });
  }
  const mono = mins.map((power) => (Number.isFinite(power) ? power : 0));
  if (mono.every((power) => power === 0)) return { poly, mono };
  const next = polyOf(poly.vars);
  for (const [key, coef] of poly.terms) {
    addTerm(next, coef, parseKey(key, count).map((power, index) => power - mono[index]));
  }
  return { poly: next, mono };
}

function coeffPoly(poly: Poly, index: number, power: number): Poly {
  const out = polyOf(poly.vars);
  for (const [key, coef] of poly.terms) {
    const exp = parseKey(key, poly.vars.length);
    if (exp[index] !== power) continue;
    const rest = exp.slice();
    rest[index] = 0;
    addTerm(out, coef, rest);
  }
  return out;
}

function exactQuo(dividend: Poly, divisor: Poly): Poly | null {
  if (isZero(divisor)) return null;
  if (isZero(dividend)) return constP(dividend.vars, q(0));
  const quot = polyOf(dividend.vars);
  let remainder = dividend;
  for (let guard = 0; guard < 32 && !isZero(remainder); guard++) {
    const leadR = leading(remainder);
    const leadD = leading(divisor);
    if (!leadR || !leadD) return null;
    const exp = leadR.exp.map((power, index) => power - leadD.exp[index]);
    if (exp.some((power) => power < 0)) return null;
    const coef = divQ(leadR.coef, leadD.coef);
    const term = monoP(dividend.vars, coef, exp);
    const next = subP(remainder, mulP(term, divisor));
    const nextLead = leading(next);
    if (nextLead && cmpExp(nextLead.exp, leadR.exp) >= 0) return null;
    addTerm(quot, coef, exp);
    remainder = next;
  }
  return isZero(remainder) ? quot : null;
}

function univ(poly: Poly, variable: number): Poly[] {
  const degree = Math.max(degIn(poly, variable), 0);
  const coeffs = Array.from({ length: degree + 1 }, () => constP(poly.vars, q(0)));
  for (const [key, coef] of poly.terms) {
    const exp = parseKey(key, poly.vars.length);
    const rest = exp.slice();
    const power = rest[variable];
    rest[variable] = 0;
    addTerm(coeffs[power], coef, rest);
  }
  return coeffs;
}

function degreeOf(coeffs: Poly[]): number {
  for (let i = coeffs.length - 1; i >= 0; i--) if (!isZero(coeffs[i])) return i;
  return -1;
}

function fromUniv(coeffs: Poly[], variable: number, vars: string[]): Poly {
  const out = polyOf(vars);
  coeffs.forEach((coef, power) => {
    for (const [key, value] of coef.terms) {
      const exp = parseKey(key, vars.length);
      exp[variable] += power;
      addTerm(out, value, exp);
    }
  });
  return out;
}

function pickVar(a: Poly, b: Poly): number {
  let best = -1;
  let bestDegree = 0;
  for (let i = 0; i < a.vars.length; i++) {
    const degree = Math.max(degIn(a, i), degIn(b, i));
    if (degree > bestDegree) {
      bestDegree = degree;
      best = i;
    }
  }
  return best;
}

function tooBig(poly: Poly): boolean {
  for (const coef of poly.terms.values()) {
    if (coef.n > 10n ** 12n || coef.n < -(10n ** 12n) || coef.d > 10n ** 12n) return true;
  }
  return false;
}

function productOk(poly: Poly, parts: Poly[]): boolean {
  let acc = constP(poly.vars, q(1));
  for (const part of parts) acc = mulP(acc, part);
  return sameP(acc, poly);
}

function multiplyPieces(pieces: Piece[], vars: string[]): Poly {
  let acc = constP(vars, q(1));
  for (const piece of pieces) {
    for (let i = 0; i < piece.power; i++) acc = mulP(acc, piece.poly);
  }
  return acc;
}

function mergePieces(pieces: Piece[]): Piece[] {
  const merged: Piece[] = [];
  for (const piece of pieces) {
    if (isOne(piece.poly)) continue;
    const hit = merged.find((item) => sameP(item.poly, piece.poly));
    if (hit) hit.power += piece.power;
    else merged.push({ poly: piece.poly, power: piece.power });
  }
  merged.sort((a, b) => totalDegree(a.poly) - totalDegree(b.poly) || formatPoly(a.poly).text.localeCompare(formatPoly(b.poly).text));
  return merged;
}

function formatPiece(piece: Piece): { latex: string; text: string } {
  const body = formatPoly(piece.poly);
  const wrapIt = piece.poly.terms.size > 1 || piece.power > 1;
  const latexBody = wrapIt ? `\\left(${body.latex}\\right)` : body.latex;
  const textBody = wrapIt ? `(${body.text})` : body.text;
  if (piece.power === 1) return { latex: latexBody, text: textBody };
  return { latex: `${latexBody}^{${piece.power}}`, text: `${textBody}^${piece.power}` };
}

function wrap(poly: Poly): { latex: string; text: string } {
  const body = formatPoly(poly);
  if (poly.terms.size <= 1 && (leading(poly)?.coef.n ?? 1n) > 0n) return body;
  return { latex: `\\left(${body.latex}\\right)`, text: `(${body.text})` };
}

function formatPoly(poly: Poly): { latex: string; text: string } {
  if (isZero(poly)) return { latex: "0", text: "0" };
  const terms = [...poly.terms].map(([key, coef]) => ({ coef, exp: parseKey(key, poly.vars.length) }));
  terms.sort((a, b) => cmpExp(b.exp, a.exp));
  let latex = "";
  let text = "";
  terms.forEach((term, index) => {
    const negative = term.coef.n < 0n;
    const mag = negative ? negQ(term.coef) : term.coef;
    const signLatex = index === 0 ? (negative ? "-" : "") : negative ? " - " : " + ";
    const signText = index === 0 ? (negative ? "-" : "") : negative ? " - " : " + ";
    const variable = term.exp.every((power) => power === 0)
      ? ""
      : term.exp
          .map((power, index) => (power === 0 ? "" : power === 1 ? poly.vars[index] : `${poly.vars[index]}^${power}`))
          .join("");
    const variableLatex = term.exp.every((power) => power === 0)
      ? ""
      : term.exp
          .map((power, index) => (power === 0 ? "" : power === 1 ? poly.vars[index] : `${poly.vars[index]}^{${power}}`))
          .join("");
    const omit = !!variable && mag.n === 1n && mag.d === 1n;
    const coefLatex = omit ? "" : qLatex(mag);
    const coefText = omit ? "" : qText(mag);
    latex += `${signLatex}${coefLatex}${variableLatex}`;
    text += `${signText}${coefText}${variable}`;
  });
  return { latex, text };
}

function rootQ(value: Q, k: number): Q | null {
  if (k <= 0) return null;
  if (value.n < 0n) {
    if (k % 2 === 0) return null;
    const root = rootQ(negQ(value), k);
    return root ? negQ(root) : null;
  }
  const numerator = iroot(value.n, k);
  const denominator = iroot(value.d, k);
  if (numerator === null || denominator === null) return null;
  return q(numerator, denominator);
}

function iroot(n: bigint, k: number): bigint | null {
  if (n < 0n) return null;
  if (n <= 1n) return n;
  let lo = 0n;
  let hi = n;
  while (lo <= hi) {
    const mid = (lo + hi) / 2n;
    let power = 1n;
    let overflow = false;
    for (let i = 0; i < k; i++) {
      if (mid !== 0n && power > n / mid) {
        overflow = true;
        break;
      }
      power *= mid;
    }
    if (overflow || power > n) hi = mid - 1n;
    else if (power < n) lo = mid + 1n;
    else return mid;
  }
  return null;
}

function range(bound: number): number[] {
  const values: number[] = [0];
  for (let i = 1; i <= bound; i++) values.push(i, -i);
  return values;
}

function smallDivisors(n: bigint, bound: number): number[] {
  const values = new Set<number>();
  const absN = n < 0n ? -n : n;
  for (let i = 1n; i * i <= absN && i <= 500n; i++) {
    if (absN % i !== 0n) continue;
    for (const divisor of [i, absN / i]) {
      if (divisor <= BigInt(bound) || divisor === absN) {
        values.add(Number(divisor));
        values.add(-Number(divisor));
      }
    }
  }
  values.add(0);
  return [...values].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}
