export type Q = { n: bigint; d: bigint };

export function q(n: bigint | number, d: bigint | number = 1): Q {
  let N = typeof n === "bigint" ? n : BigInt(n);
  let D = typeof d === "bigint" ? d : BigInt(d);
  if (D === 0n) throw new Error("Division by zero");
  if (D < 0n) {
    N = -N;
    D = -D;
  }
  const g = gcd(abs(N), D);
  return { n: N / g, d: D / g };
}

export function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

export function gcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function lcm(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return (abs(a) / gcd(a, b)) * abs(b);
}

export function addQ(a: Q, b: Q): Q {
  return q(a.n * b.d + b.n * a.d, a.d * b.d);
}
export function subQ(a: Q, b: Q): Q {
  return q(a.n * b.d - b.n * a.d, a.d * b.d);
}
export function mulQ(a: Q, b: Q): Q {
  return q(a.n * b.n, a.d * b.d);
}
export function divQ(a: Q, b: Q): Q {
  if (b.n === 0n) throw new Error("Division by zero");
  return q(a.n * b.d, a.d * b.n);
}
export function negQ(a: Q): Q {
  return q(-a.n, a.d);
}
export function isZeroQ(a: Q): boolean {
  return a.n === 0n;
}
export function cmpQ(a: Q, b: Q): number {
  const d = a.n * b.d - b.n * a.d;
  return d === 0n ? 0 : d > 0n ? 1 : -1;
}

export function qText(a: Q): string {
  if (a.d === 1n) return a.n.toString();
  return `${a.n}/${a.d}`;
}

export function qLatex(a: Q): string {
  if (a.d === 1n) return a.n.toString();
  if (a.n < 0n) return `-\\frac{${-a.n}}{${a.d}}`;
  return `\\frac{${a.n}}{${a.d}}`;
}

export function trim(poly: Q[]): Q[] {
  const out = poly.slice();
  while (out.length > 1 && out[out.length - 1].n === 0n) out.pop();
  return out.length ? out : [q(0)];
}

export function isZeroPoly(poly: Q[]): boolean {
  return trim(poly).every(isZeroQ);
}

export function degree(poly: Q[]): number {
  const t = trim(poly);
  if (t.length === 1 && t[0].n === 0n) return -1;
  return t.length - 1;
}

export function addPoly(a: Q[], b: Q[]): Q[] {
  const n = Math.max(a.length, b.length);
  const out: Q[] = [];
  for (let i = 0; i < n; i++) out.push(addQ(a[i] ?? q(0), b[i] ?? q(0)));
  return trim(out);
}

export function subPoly(a: Q[], b: Q[]): Q[] {
  return addPoly(a, b.map(negQ));
}

export function mulPoly(a: Q[], b: Q[]): Q[] {
  if (isZeroPoly(a) || isZeroPoly(b)) return [q(0)];
  const out = Array.from({ length: a.length + b.length - 1 }, () => q(0));
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) out[i + j] = addQ(out[i + j], mulQ(a[i], b[j]));
  }
  return trim(out);
}

export function scalePoly(poly: Q[], k: Q): Q[] {
  if (isZeroQ(k)) return [q(0)];
  return trim(poly.map((c) => mulQ(c, k)));
}

export function polyMath(coeffs: Q[], v: string): string {
  const t = trim(coeffs);
  const parts: string[] = [];
  for (let k = t.length - 1; k >= 0; k--) {
    if (t[k].n === 0n) continue;
    const coef =
      t[k].d === 1n ? `(${t[k].n.toString()})` : `(${t[k].n.toString()}/${t[k].d.toString()})`;
    if (k === 0) parts.push(coef);
    else if (k === 1) parts.push(`${coef} * ${v}`);
    else parts.push(`${coef} * ${v} ^ ${k}`);
  }
  return parts.length ? parts.join(" + ") : "0";
}

export function polyLatex(coeffs: Q[], v: string): string {
  const t = trim(coeffs);
  const vtex = texVar(v);
  let out = "";
  let first = true;
  for (let k = t.length - 1; k >= 0; k--) {
    if (t[k].n === 0n) continue;
    const neg = t[k].n < 0n;
    const mag: Q = neg ? negQ(t[k]) : t[k];
    const sign = first ? (neg ? "-" : "") : neg ? " - " : " + ";
    first = false;
    const omit = mag.n === 1n && mag.d === 1n && k > 0;
    const coef = omit ? "" : qLatex(mag);
    if (k === 0) {
      out += sign + coef;
      continue;
    }
    const pow = k === 1 ? vtex : `${vtex}^{${k}}`;
    out += sign + (omit ? pow : `${coef}${pow}`);
  }
  return out || "0";
}

export function polyText(coeffs: Q[], v: string): string {
  const t = trim(coeffs);
  let out = "";
  let first = true;
  for (let k = t.length - 1; k >= 0; k--) {
    if (t[k].n === 0n) continue;
    const neg = t[k].n < 0n;
    const mag: Q = neg ? negQ(t[k]) : t[k];
    const sign = first ? (neg ? "-" : "") : neg ? " - " : " + ";
    first = false;
    const omit = mag.n === 1n && mag.d === 1n && k > 0;
    const coef = omit ? "" : mag.d === 1n ? qText(mag) : `(${qText(mag)})`;
    if (k === 0) out += sign + coef;
    else if (k === 1) out += `${sign}${omit ? v : `${coef}${v}`}`;
    else out += `${sign}${omit ? `${v}^${k}` : `${coef}${v}^${k}`}`;
  }
  return out || "0";
}

export function texVar(v: string): string {
  if (v.length === 1) return v;
  return `\\mathrm{${v}}`;
}

export function toIntegerPoly(coeffs: Q[]): { coeffs: bigint[]; scale: Q } {
  const t = trim(coeffs);
  let L = 1n;
  for (const c of t) L = lcm(L, c.d);
  const ints = t.map((c) => c.n * (L / c.d));
  let g = 0n;
  for (const c of ints) g = gcd(g, c);
  if (g === 0n) return { coeffs: [0n], scale: q(0) };
  return { coeffs: ints.map((c) => c / g), scale: q(g, L) };
}

export type LinearFactor = { q: bigint; p: bigint };

export type QuadraticFactor = { coeffs: bigint[] };

export function factorRationalPoly(coeffs: Q[]): {
  content: Q;
  factors: LinearFactor[];
  quadratics: QuadraticFactor[];
  higher: QuadraticFactor[];
  rest: bigint[];
} {
  const converted = toIntegerPoly(coeffs);
  let content = converted.scale;
  let poly = converted.coeffs.slice();
  if (poly.length && poly[poly.length - 1] < 0n) {
    content = negQ(content);
    poly = poly.map((c) => -c);
  }
  const factors: LinearFactor[] = [];
  const quadratics: QuadraticFactor[] = [];
  const higher: QuadraticFactor[] = [];
  const absorbLinears = () => {
    while (poly.length > 1 && poly[0] === 0n) {
      factors.push({ q: 1n, p: 0n });
      poly = poly.slice(1);
      if (poly.length === 0) poly = [0n];
    }
    let guard = 0;
    while (poly.length - 1 >= 2 && guard < 24) {
      guard++;
      const nextHit = firstRationalRoot(poly);
      if (!nextHit) break;
      factors.push({ q: nextHit.q, p: nextHit.p });
      const pulled = pullContent(nextHit.quot);
      if (pulled.g !== 1n) content = mulQ(content, q(pulled.g));
      poly = pulled.poly;
      if (poly.length && poly[poly.length - 1] < 0n) {
        content = negQ(content);
        poly = poly.map((c) => -c);
      }
    }
  };
  absorbLinears();
  let splitGuard = 0;
  while (poly.length - 1 >= 4 && splitGuard < 8) {
    splitGuard++;
    const found = findNonLinearFactor(poly);
    if (!found) break;
    if (found.factor.length - 1 === 2) quadratics.push({ coeffs: found.factor });
    else higher.push({ coeffs: found.factor });
    const pulled = pullContent(found.quot);
    if (pulled.g !== 1n) content = mulQ(content, q(pulled.g));
    poly = pulled.poly;
    if (poly.length && poly[poly.length - 1] < 0n) {
      content = negQ(content);
      poly = poly.map((c) => -c);
    }
    absorbLinears();
  }
  if (poly.length === 3) {
    const pulled = pullContent(poly);
    if (pulled.g !== 1n) content = mulQ(content, q(pulled.g));
    let coeffs = pulled.poly;
    if ((coeffs[coeffs.length - 1] ?? 0n) < 0n) {
      coeffs = coeffs.map((c) => -c);
      content = negQ(content);
    }
    quadratics.push({ coeffs });
    poly = [1n];
  }
  if (poly.length === 2) {
    let b = poly[1];
    let c0 = poly[0];
    if (b < 0n) {
      b = -b;
      c0 = -c0;
      content = negQ(content);
    }
    const g = gcd(b, c0);
    if (g > 1n) {
      content = mulQ(content, q(g));
      b /= g;
      c0 /= g;
    }
    factors.push({ q: b, p: -c0 });
    poly = [1n];
  }
  if (poly.length === 1) {
    if (poly[0] !== 1n && poly[0] !== 0n) content = mulQ(content, q(poly[0]));
    poly = [1n];
  }
  return { content, factors, quadratics, higher, rest: poly };
}

function normalizeFactor(factor: bigint[], quot: bigint[]): { factor: bigint[]; quot: bigint[] } {
  let nextFactor = factor.slice();
  let nextQuot = quot.slice();
  let g = 0n;
  for (const c of nextFactor) g = gcd(g, c);
  if (g > 1n) {
    nextFactor = nextFactor.map((c) => c / g);
    nextQuot = nextQuot.map((c) => c * g);
  }
  if (nextFactor[nextFactor.length - 1] < 0n) {
    nextFactor = nextFactor.map((c) => -c);
    nextQuot = nextQuot.map((c) => -c);
  }
  return { factor: nextFactor, quot: nextQuot };
}

function findNonLinearFactor(poly: bigint[]): { factor: bigint[]; quot: bigint[] } | null {
  const deg = poly.length - 1;
  const maxDegree = Math.min(4, Math.floor(deg / 2));
  for (let degree = 2; degree <= maxDegree; degree++) {
    const found = degree === 2 ? findQuadraticFactor(poly) : searchBoundedFactor(poly, degree);
    if (found) return found;
  }
  return null;
}

function searchBoundedFactor(poly: bigint[], degree: number): { factor: bigint[]; quot: bigint[] } | null {
  const lead = poly[poly.length - 1];
  const constant = poly[0];
  if (lead === 0n || constant === 0n) return null;
  const leads = positiveDivisors(lead).slice(0, degree === 3 ? 12 : 8);
  const consts = signedDivisors(constant).slice(0, degree === 3 ? 24 : 16);
  const bound = degree === 3 ? 8 : 4;
  let trials = 0;
  const mids = degree - 1;
  const coeffs = Array.from({ length: mids }, () => -bound);
  const bump = (): boolean => {
    for (let i = 0; i < mids; i++) {
      if (coeffs[i] < bound) {
        coeffs[i]++;
        return true;
      }
      coeffs[i] = -bound;
    }
    return false;
  };
  for (const leadCoef of leads) {
    for (const constCoef of consts) {
      coeffs.fill(-bound);
      while (trials < 250000) {
        trials++;
        const factor = [constCoef, ...coeffs.map((coef) => BigInt(coef)), leadCoef];
        const quot = divideExact(poly, factor);
        if (quot && quot.length + 1 < poly.length) return normalizeFactor(factor, quot);
        if (!bump()) break;
      }
    }
  }
  return null;
}

function findQuadraticFactor(poly: bigint[]): { factor: bigint[]; quot: bigint[] } | null {
  const lead = poly[poly.length - 1];
  const constant = poly[0];
  if (lead === 0n || constant === 0n) return null;
  const leads = positiveDivisors(lead).slice(0, 24);
  const consts = signedDivisors(constant).slice(0, 48);
  for (const p of leads) {
    for (const r of consts) {
      for (let q = -16; q <= 16; q++) {
        const factor = [r, BigInt(q), p];
        const quot = divideExact(poly, factor);
        if (!quot || quot.length + 1 >= poly.length) continue;
        return normalizeFactor(factor, quot);
      }
    }
  }
  return null;
}

function positiveDivisors(n: bigint): bigint[] {
  return factorList(n);
}

function signedDivisors(n: bigint): bigint[] {
  const absDivs = factorList(n);
  const out: bigint[] = [];
  for (const d of absDivs) out.push(d, -d);
  return out;
}

function divideExact(poly: bigint[], factor: bigint[]): bigint[] | null {
  if (factor.length < 2 || poly.length < factor.length) return null;
  const rem = poly.slice();
  const degF = factor.length - 1;
  const leadF = factor[degF];
  if (leadF === 0n) return null;
  const quot: bigint[] = [];
  while (rem.length - 1 >= degF) {
    const leadR = rem[rem.length - 1];
    if (leadR % leadF !== 0n) return null;
    const coef = leadR / leadF;
    const k = rem.length - 1 - degF;
    while (quot.length <= k) quot.push(0n);
    quot[k] = coef;
    for (let i = 0; i <= degF; i++) rem[i + k] = (rem[i + k] ?? 0n) - coef * factor[i];
    while (rem.length > 1 && rem[rem.length - 1] === 0n) rem.pop();
  }
  if (rem.some((c) => c !== 0n)) return null;
  return quot.length ? quot : [0n];
}

function pullContent(poly: bigint[]): { poly: bigint[]; g: bigint } {
  let g = 0n;
  for (const c of poly) g = gcd(g, c);
  if (g <= 1n) return { poly, g: 1n };
  return { poly: poly.map((c) => c / g), g };
}

function factorList(n: bigint): bigint[] {
  const absn = abs(n);
  const out: bigint[] = [];
  if (absn === 0n) return [1n];
  const limit = absn > 100000n ? 300n : absn;
  for (let i = 1n; i * i <= absn && i <= limit; i++) {
    if (absn % i === 0n) {
      out.push(i);
      const other = absn / i;
      if (other !== i && (absn <= 100000n || other <= limit)) out.push(other);
    }
  }
  if (!out.includes(absn) && absn <= 100000n) out.push(absn);
  return out.length ? out : [1n, absn];
}

function rationalRootCandidates(poly: bigint[]): { p: bigint; q: bigint }[] {
  const c0 = poly[0];
  const lead = poly[poly.length - 1];
  if (c0 === 0n || lead === 0n) return [];
  const ps = factorList(c0);
  const qs = factorList(lead);
  const seen = new Set<string>();
  const out: { p: bigint; q: bigint }[] = [];
  for (const pAbs of ps) {
    for (const qv of qs) {
      if (gcd(pAbs, qv) !== 1n) continue;
      for (const p of [pAbs, -pAbs]) {
        const key = `${p}/${qv}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ p, q: qv });
      }
    }
  }
  return out;
}

function firstRationalRoot(poly: bigint[]): { p: bigint; q: bigint; quot: bigint[] } | null {
  for (const cand of rationalRootCandidates(poly)) {
    const quot = deflate(poly, cand.p, cand.q);
    if (quot) return { ...cand, quot };
  }
  return null;
}

export function deflate(coeffsLow: bigint[], p: bigint, qq: bigint): bigint[] | null {
  if (qq === 0n) return null;
  const r = divQ(q(p), q(qq));
  const high = [...coeffsLow].reverse().map((c) => q(c));
  if (!high.length) return null;
  let acc = high[0];
  const quotHigh: Q[] = [acc];
  for (let i = 1; i < high.length - 1; i++) {
    acc = addQ(high[i], mulQ(acc, r));
    quotHigh.push(acc);
  }
  const last = high[high.length - 1];
  const rem = high.length === 1 ? last : addQ(last, mulQ(acc, r));
  if (rem.n !== 0n) return null;
  if (high.length === 1) return [0n];
  const scaled = quotHigh.map((c) => divQ(c, q(qq)));
  if (scaled.some((c) => c.d !== 1n)) return null;
  return scaled.reverse().map((c) => c.n);
}

export function evalPolyNum(coeffs: Q[], x: number): number {
  let y = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) y = y * x + Number(coeffs[i].n) / Number(coeffs[i].d);
  return y;
}

export type QuadRoot = {
  latex: string;
  text: string;
  re: number;
  im: number;
};

export function quadraticExact(a: Q, b: Q, c: Q): {
  combinedLatex: string;
  combinedText: string;
  roots: QuadRoot[];
  discriminant: Q;
  kind: "real" | "double" | "complex";
} {
  const cleared = toIntegerPoly([c, b, a]);
  const [C, B, A] = [cleared.coeffs[0] ?? 0n, cleared.coeffs[1] ?? 0n, cleared.coeffs[2] ?? 0n];
  const D = B * B - 4n * A * C;
  const disc = subQ(mulQ(b, b), mulQ(q(4), mulQ(a, c)));
  if (D === 0n) {
    const root = divQ(negQ(b), mulQ(q(2), a));
    const latex = qLatex(root);
    return {
      combinedLatex: latex,
      combinedText: qText(root),
      roots: [{ latex, text: qText(root), re: Number(root.n) / Number(root.d), im: 0 }],
      discriminant: disc,
      kind: "double",
    };
  }
  const neg = D < 0n;
  const core = sqrtCore(abs(D));
  let P = -B;
  let S = core.out;
  let Den = 2n * A;
  const g = gcd(gcd(abs(P), abs(S)), abs(Den));
  P /= g;
  S /= g;
  Den /= g;
  if (Den < 0n) {
    Den = -Den;
    P = -P;
    S = -S;
  }
  if (S < 0n) S = -S;
  const R = core.inside;
  if (!neg && R === 1n) {
    const r1 = q(P + S, Den);
    const r2 = q(P - S, Den);
    return {
      combinedLatex: `${qLatex(r1)}\\; ,\\; ${qLatex(r2)}`,
      combinedText: `${qText(r1)}, ${qText(r2)}`,
      roots: [
        { latex: qLatex(r1), text: qText(r1), re: Number(r1.n) / Number(r1.d), im: 0 },
        { latex: qLatex(r2), text: qText(r2), re: Number(r2.n) / Number(r2.d), im: 0 },
      ],
      discriminant: disc,
      kind: "real",
    };
  }
  const combined = formatPm(P, S, R, Den, neg);
  const roots = [-1, 1].map((sign) => {
    const re = Number(P) / Number(Den);
    const mag = (Number(S) * Math.sqrt(Number(R))) / Number(Den);
    return {
      latex: formatSigned(P, S, R, Den, sign as 1 | -1, neg),
      text: formatSignedText(P, S, R, Den, sign as 1 | -1, neg),
      re: neg ? re : re + sign * mag,
      im: neg ? sign * mag : 0,
    };
  });
  return {
    combinedLatex: combined.latex,
    combinedText: combined.text,
    roots,
    discriminant: disc,
    kind: neg ? "complex" : "real",
  };
}

function sqrtCore(n: bigint): { out: bigint; inside: bigint } {
  let inside = n;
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

function formatPm(P: bigint, S: bigint, R: bigint, Den: bigint, complex: boolean): { latex: string; text: string } {
  const radical = R === 1n ? (complex ? "i" : "1") : complex ? `\\sqrt{${R}}\\, i` : `\\sqrt{${R}}`;
  const sAbs = S < 0n ? -S : S;
  const coef = sAbs === 1n ? radical : `${sAbs}${radical.startsWith("\\") ? "" : ""}${radical}`;
  const coefText = sAbs === 1n ? (R === 1n ? (complex ? "i" : "1") : complex ? `sqrt(${R}) i` : `sqrt(${R})`) : `${sAbs}${R === 1n ? (complex ? "i" : "") : complex ? `sqrt(${R}) i` : `sqrt(${R})`}`;
  if (P === 0n && Den === 1n) {
    return { latex: `\\pm ${coef}`, text: `± ${coefText}` };
  }
  if (P === 0n) {
    return {
      latex: `\\pm \\frac{${coef}}{${Den}}`,
      text: `± ${coefText}/${Den}`,
    };
  }
  const ptex = P.toString();
  if (Den === 1n) return { latex: `${ptex} \\pm ${coef}`, text: `${P} ± ${coefText}` };
  return {
    latex: `\\frac{${ptex} \\pm ${coef}}{${Den}}`,
    text: `(${P} ± ${coefText})/${Den}`,
  };
}

function formatSigned(P: bigint, S: bigint, R: bigint, Den: bigint, sign: 1 | -1, complex: boolean): string {
  const radical = R === 1n ? (complex ? "i" : "") : complex ? `\\sqrt{${R}}\\, i` : `\\sqrt{${R}}`;
  const sAbs = abs(S);
  const mag = sAbs === 1n && radical ? radical : radical ? `${sAbs}${radical}` : sAbs.toString();
  if (!complex && R === 1n) return qLatex(q(P + BigInt(sign) * S, Den));
  const num =
    P === 0n
      ? `${sign < 0 ? "-" : ""}${mag}`
      : `${P} ${sign < 0 ? "-" : "+"} ${mag}`;
  if (Den === 1n) return num;
  return `\\frac{${num}}{${Den}}`;
}

function formatSignedText(P: bigint, S: bigint, R: bigint, Den: bigint, sign: 1 | -1, complex: boolean): string {
  if (!complex && R === 1n) return qText(q(P + BigInt(sign) * S, Den));
  const unit = R === 1n ? (complex ? "i" : "") : complex ? `sqrt(${R})i` : `sqrt(${R})`;
  const mag = `${abs(S) === 1n && unit ? "" : abs(S)}${unit}`;
  const num = P === 0n ? `${sign < 0 ? "-" : ""}${mag}` : `${P} ${sign < 0 ? "-" : "+"} ${mag}`;
  return Den === 1n ? num : `(${num})/${Den}`;
}

export function renderLinearFactor(factor: LinearFactor, v: string): { latex: string; text: string } {
  const { q: qq, p } = factor;
  const name = texVar(v);
  if (qq === 1n && p === 0n) return { latex: name, text: v };
  const constTerm = -p;
  const coef = qq === 1n ? "" : qq.toString();
  let body: string;
  let text: string;
  if (constTerm === 0n) {
    body = `${coef}${name}`;
    text = `${qq === 1n ? "" : qq}${v}`;
  } else if (constTerm > 0n) {
    body = `${coef}${name} + ${constTerm}`;
    text = `${qq === 1n ? "" : qq}${v} + ${constTerm}`;
  } else {
    body = `${coef}${name} - ${-constTerm}`;
    text = `${qq === 1n ? "" : qq}${v} - ${-constTerm}`;
  }
  return { latex: `\\left(${body}\\right)`, text: `(${text})` };
}

export function contentLatex(content: Q): string | null {
  if (content.n === 1n && content.d === 1n) return null;
  return qLatex(content);
}

export function prettyNumeric(n: number): { text: string; latex: string } {
  if (!Number.isFinite(n)) return { text: "undefined", latex: "\\text{undefined}" };
  if (Math.abs(n) < 1e-12) return { text: "0", latex: "0" };
  if (Math.abs(n - Math.round(n)) < 1e-9 && Math.abs(n) < 1e12) {
    return { text: String(Math.round(n)), latex: String(Math.round(n)) };
  }
  const frac = continuedFraction(n, 64n);
  if (frac) return { text: qText(frac), latex: qLatex(frac) };
  for (const inside of [2, 3, 5, 6, 7, 10, 11, 13]) {
    const s = Math.sqrt(inside);
    for (let den = 1; den <= 12; den++) {
      for (let num = -24; num <= 24; num++) {
        if (num === 0) continue;
        if (Math.abs(n - (num / den) * s) < 1e-8) return formatRadical(num, den, inside);
      }
    }
  }
  for (let den = 1; den <= 12; den++) {
    for (let num = -12; num <= 12; num++) {
      if (num === 0) continue;
      if (Math.abs(n - (num / den) * Math.PI) < 1e-8) return formatPi(num, den);
    }
  }
  const text = String(Number(n.toPrecision(10)));
  return { text, latex: text };
}

function formatRadical(num: number, den: number, inside: number): { text: string; latex: string } {
  const sign = num < 0 ? "-" : "";
  const an = Math.abs(num);
  const g = Number(gcd(BigInt(an), BigInt(den)));
  const n2 = an / g;
  const d2 = den / g;
  const coef = n2 === 1 ? "" : String(n2);
  if (d2 === 1) {
    return {
      text: `${sign}${coef || ""}sqrt(${inside})`.replace("sqrt", coef ? " sqrt" : "sqrt").replace("- sqrt", "-sqrt"),
      latex: `${sign}${coef}\\sqrt{${inside}}`,
    };
  }
  return {
    text: `${sign}${coef || "1"}sqrt(${inside})/${d2}`,
    latex: n2 === 1 ? `${sign}\\frac{\\sqrt{${inside}}}{${d2}}` : `${sign}\\frac{${n2}\\sqrt{${inside}}}{${d2}}`,
  };
}

function formatPi(num: number, den: number): { text: string; latex: string } {
  const sign = num < 0 ? "-" : "";
  const an = Math.abs(num);
  if (an === 1 && den === 1) return { text: `${sign}pi`, latex: `${sign}\\pi` };
  if (den === 1) return { text: `${sign}${an}pi`, latex: `${sign}${an}\\pi` };
  if (an === 1) return { text: `${sign}pi/${den}`, latex: `${sign}\\frac{\\pi}{${den}}` };
  return { text: `${sign}${an}pi/${den}`, latex: `${sign}\\frac{${an}\\pi}{${den}}` };
}

function continuedFraction(n: number, maxDen: bigint): Q | null {
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) return null;
  const sign = n < 0 ? -1n : 1n;
  let v = Math.abs(n);
  let h0 = 0n;
  let h1 = 1n;
  let k0 = 1n;
  let k1 = 0n;
  for (let i = 0; i < 18; i++) {
    const a = Math.floor(v + 1e-12);
    if (!Number.isFinite(a) || a > 1e6) break;
    const aa = BigInt(a);
    const h2 = aa * h1 + h0;
    const k2 = aa * k1 + k0;
    h0 = h1;
    h1 = h2;
    k0 = k1;
    k1 = k2;
    if (k1 > maxDen) return null;
    if (k1 > 0n && Math.abs(Number(h1) / Number(k1) - Math.abs(n)) < 1e-9) {
      return q(sign * h1, k1);
    }
    const frac = v - a;
    if (frac < 1e-12) break;
    v = 1 / frac;
  }
  return null;
}

export function toExactQ(n: number): Q | null {
  if (!Number.isFinite(n)) return null;
  if (Math.abs(n - Math.round(n)) < 1e-10 && Math.abs(n) < 1e12) return q(Math.round(n));
  return continuedFraction(n, 4096n);
}
