import assert from "node:assert/strict";
import { solveProblem } from "./engine.ts";

const cases: { name: string; fn: () => void }[] = [];
function check(name: string, fn: () => void) {
  cases.push({ name, fn });
}

function run(input: string, mode: Parameters<typeof solveProblem>[0]["mode"], extra: Partial<Parameters<typeof solveProblem>[0]> = {}) {
  const result = solveProblem({ mode, input, ...extra });
  if (!result.ok) throw new Error(`${mode} ${input} -> ${result.error}`);
  return result;
}

check("arithmetic", () => {
  const r = run("(2+3)*4", "calculate");
  assert.equal(r.resultText, "20");
  assert.ok(r.steps.length >= 2);
});

check("fraction", () => {
  const r = run("1/2+1/3", "calculate");
  assert.equal(r.resultText, "5/6");
});

check("sin pi/6", () => {
  const r = run("sin(pi/6)", "calculate");
  assert.equal(r.resultText, "1/2");
});

check("sin degrees", () => {
  const r = run("sin(30)", "calculate", { angle: "deg" });
  assert.equal(r.resultText, "1/2");
});

check("expand square of a sum", () => {
  const r = run("(a+b)^2", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^a\^2\+2ab\+b\^2$/);
});

check("expand square of a difference", () => {
  const r = run("(a-b)^2", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^a\^2-2ab\+b\^2$/);
});

check("expand difference of squares", () => {
  const r = run("(a+b)*(a-b)", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^a\^2-b\^2$/);
});

check("expand product of binomials", () => {
  const r = run("(x+a)*(x+b)", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^x\^2\+ax\+bx\+ab$/);
});

check("expand square of a trinomial", () => {
  const r = run("(a+b+c)^2", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /a\^2/);
  assert.match(r.resultText, /2/);
});

check("expand cube of a sum", () => {
  const r = run("(a+b)^3", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^a\^3\+3a\^2b\+3ab\^2\+b\^3$/);
});

check("expand cube of a difference", () => {
  const r = run("(a-b)^3", "expand");
  assert.match(r.resultText.replace(/\s/g, ""), /^a\^3-3a\^2b\+3ab\^2-b\^3$/);
});

check("simplify like terms", () => {
  const r = run("2x+3x-x", "simplify");
  assert.match(r.resultLatex.replace(/\s/g, ""), /4/);
});

check("identity", () => {
  const r = run("sin(x)^2+cos(x)^2", "simplify");
  assert.equal(r.resultText, "1");
});

check("work days", () => {
  const r = run("If 6 men can complete a work in 10 days, how many days will 15 men take?", "solve");
  assert.equal(r.resultText, "4 days");
  assert.match(r.resultLatex, /4/);
  assert.ok(r.steps.some((step) => step.latex?.includes("M_1")));
});

check("work workers", () => {
  const r = run("If 8 workers finish a job in 6 hours, how many workers are needed to finish it in 4 hours?", "solve");
  assert.equal(r.resultText, "12 workers");
});

check("work one man", () => {
  const r = run("If a man can complete a work in 12 days, how many days will 4 men take?", "solve");
  assert.equal(r.resultText, "3 days");
});

check("work mixed units", () => {
  const r = run("If 6 men can complete a work in 10 days, how many hours will 15 men take?", "solve");
  assert.equal(r.resultText, "96 hours");
  assert.ok(r.steps.some((step) => step.title === "Use the same time unit"));
});

check("work hours to days", () => {
  const r = run("If 6 men can complete a work in 48 hours, how many days will 3 men take?", "solve");
  assert.equal(r.resultText, "4 days");
});

check("work mixed people", () => {
  const r = run("If 6 men can complete a work in 10 days, how many men are needed to finish it in 8 hours?", "solve");
  assert.equal(r.resultText, "180 men");
});

check("train speed is not a time-and-work problem", () => {
  const r = run("What is the speed of a train that travels 120 km in 2 hours?", "solve");
  assert.equal(r.resultText, "60 km/h");
  assert.ok(r.steps.some((step) => step.title === "Speed"));
});

check("speed word problem keeps metres and seconds consistent", () => {
  const r = run("How far does a runner travel at 2 m/s for 5 seconds?", "solve");
  assert.equal(r.resultText, "10 m");
});

check("speed word problem reports seconds for m/s", () => {
  const r = run("How long does it take to travel 10 m at 2 m/s?", "solve");
  assert.equal(r.resultText, "5 seconds");
});

check("speed word problem keeps miles and mph consistent", () => {
  const r = run("How far does a car travel at 60 mph for 2 hours?", "solve");
  assert.equal(r.resultText, "120 miles");
});

check("linear", () => {
  const r = run("2x+3=11", "solve");
  assert.match(r.resultText, /x = 4/);
});

check("quadratic integer", () => {
  const r = run("x^2-5x+6=0", "solve");
  assert.match(r.resultText, /2/);
  assert.match(r.resultText, /3/);
});

check("surd quadratic", () => {
  const r = run("2x^2-2*sqrt(6)*x+3=0", "solve");
  assert.equal(r.resultText.replace(/\s/g, ""), "x=sqrt(6)/2");
  assert.match(r.resultLatex, /\\sqrt\{6\}/);
  assert.ok(r.steps.some((step) => step.latex?.includes("D")));
});

check("surd unicode", () => {
  const r = run("2x²-2√6x+3=0", "solve");
  assert.equal(r.resultText.replace(/\s/g, ""), "x=sqrt(6)/2");
});

check("surd two roots", () => {
  const r = run("x^2+2*sqrt(3)*x-1=0", "solve");
  assert.match(r.resultText, /2 - sqrt\(3\)/);
  assert.match(r.resultText, /-2 - sqrt\(3\)/);
});

check("surd linear", () => {
  const r = run("sqrt(2)*x-4=0", "solve");
  assert.equal(r.resultText.replace(/\s/g, ""), "x=2sqrt(2)");
});

check("quadratic complex", () => {
  const r = run("x^2+1=0", "solve");
  assert.match(r.resultLatex, /i/);
});

check("expanded square", () => {
  const r = run("(x+1)^2=9", "solve");
  assert.match(r.resultText, /2/);
  assert.match(r.resultText, /-4|−4/);
});

check("rational eq", () => {
  const r = run("1/x=2", "solve");
  assert.match(r.resultText, /1\/2/);
});

check("cubic", () => {
  const r = run("x^3-6x^2+11x-6=0", "solve");
  assert.match(r.resultText, /1/);
  assert.match(r.resultText, /2/);
  assert.match(r.resultText, /3/);
});

check("factor", () => {
  const r = run("x^2-5x+6", "factor");
  assert.match(r.resultText, /x - 2|x-2/);
  assert.match(r.resultText, /x - 3|x-3/);
});

check("difference of squares", () => {
  const r = run("4x^2-9", "factor");
  assert.match(r.resultLatex, /2x/);
});

check("derivative poly", () => {
  const r = run("x^3+2x", "derivative");
  assert.match(r.resultText.replace(/\s/g, ""), /3\*?\(?x\)?\^2\+2|3x\^2\+2/);
});

check("derivative chain", () => {
  const r = run("sin(x^2)", "derivative");
  assert.match(r.resultText, /cos/);
});

check("integral poly", () => {
  const r = run("x^2", "integral");
  assert.match(r.resultLatex, /frac\{1\}\{3\}/);
  assert.match(r.resultLatex, /C/);
});

check("integral sin", () => {
  const r = run("sin(x)", "integral");
  assert.match(r.resultLatex, /cos/);
});

check("integral cos 2x", () => {
  const r = run("cos(2x)", "integral");
  assert.match(r.resultLatex, /sin/);
});

check("integral 1/x", () => {
  const r = run("1/x", "integral");
  assert.match(r.resultLatex, /ln/);
});


check("integration by parts cubic times sine", () => {
  const r = run("x^3*sin(x)", "integral");
  assert.ok(r.resultText.includes("sin(") && r.resultText.includes("cos("));
  assert.ok(r.steps.some((step) => step.title === "Repeated integration by parts"));
});

check("integration by parts quartic times cosine", () => {
  const r = run("x^4*cos(2x)", "integral");
  assert.ok(r.resultText.includes("sin(") && r.resultText.includes("cos("));
  assert.ok(r.steps.some((step) => step.title === "Repeated integration by parts"));
});

check("integration by parts quintic times exponential", () => {
  const r = run("x^5*exp(2x)", "integral");
  assert.ok(r.resultText.includes("exp("));
  assert.ok(r.steps.some((step) => step.title === "Repeated integration by parts"));
});

check("integral exp", () => {
  const r = run("exp(x)", "integral");
  assert.match(r.resultLatex, /e/);
});

check("partial fractions with mixed repeated linear factors", () => {
  const r = run("1/((x-1)^2*(x+1))", "integral");
  assert.match(r.resultText, /ln\|x - 1\|/);
  assert.match(r.resultText, /ln\|x \+ 1\|/);
  assert.match(r.resultText, /\(x - 1\)\^-1/);
  assert.ok(r.steps.some((step) => step.title === "Partial fractions with repeated factors"));
});

check("partial fractions repeated factors with polynomial numerator", () => {
  const r = run("x/((x-1)^2*(x+1))", "integral");
  assert.match(r.resultText, /ln\|x - 1\|/);
  assert.match(r.resultText, /ln\|x \+ 1\|/);
  assert.ok(r.steps.some((step) => step.title === "Partial fractions with repeated factors"));
});

check("definite", () => {
  const r = run("x^2", "integral", { lower: "0", upper: "2" });
  assert.equal(r.resultText, "8/3");
});

check("limit at infinity uses denominator leading sign", () => {
  const r = run("lim(x^2/(-x),x,inf)", "calculate");
  assert.equal(r.resultText, "-infinity");
});

check("limit at infinity compares both leading signs", () => {
  const r = run("lim(-x^3/(-x),x,inf)", "calculate");
  assert.equal(r.resultText, "infinity");
});

check("det", () => {
  const r = run("[[1,2],[3,4]]", "matrix", { matrixOp: "det" });
  assert.equal(r.resultText, "-2");
});

check("trig solve", () => {
  const r = run("sin(x)=1/2", "solve");
  assert.match(r.resultLatex, /pi/);
});


// Curriculum-style regression samples: these validate the shared maths engine,
// not official board-specific syllabus coverage or exam-paper equivalence.
check("Tamil Nadu State Board sample: linear equation", () => {
  const r = run("2x+5=17", "solve");
  assert.match(r.resultText.replace(/\\s/g, ""), /x=6/);
});

check("Tamil Nadu State Board sample: fractions", () => {
  const r = run("3/4+1/8", "calculate");
  assert.equal(r.resultText, "7/8");
});

check("Tamil Nadu State Board sample: trigonometry in degrees", () => {
  const r = run("sin(30)", "calculate", { angle: "deg" });
  assert.equal(r.resultText, "1/2");
});

check("CBSE sample: quadratic equation", () => {
  const r = run("x^2-7x+12=0", "solve");
  assert.match(r.resultText, /3/);
  assert.match(r.resultText, /4/);
});

check("CBSE sample: polynomial differentiation", () => {
  const r = run("x^3-4x", "derivative");
  assert.match(r.resultText.replace(/\\s/g, ""), /3x\\^2-4|3\\*x\\^2-4/);
});

check("CBSE sample: factorisation", () => {
  const r = run("x^2-9", "factor");
  assert.match(r.resultText, /x/);
  assert.match(r.resultText, /3/);
});

check("Cambridge IGCSE-style sample: surd quadratic", () => {
  const r = run("x^2-2=0", "solve");
  assert.match(r.resultText, /sqrt\\(2\\)/);
});

check("Cambridge IGCSE-style sample: exact trigonometric value", () => {
  const r = run("sin(pi/6)", "calculate");
  assert.equal(r.resultText, "1/2");
});

check("Cambridge IGCSE-style sample: differentiation", () => {
  const r = run("2x^2+3x", "derivative");
  assert.match(r.resultText.replace(/\\s/g, ""), /4x\\+3|4\\*x\\+3/);
});

let failed = 0;
for (const c of cases) {
  try {
    c.fn();
    console.log("ok", c.name);
  } catch (error) {
    failed++;
    console.log("FAIL", c.name, error instanceof Error ? error.message : error);
  }
}
if (failed) {
  process.exitCode = 1;
  console.log(`${failed} failed`);
} else {
  console.log("all passed");
}
