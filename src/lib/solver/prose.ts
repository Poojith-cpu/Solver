import { addQ, divQ, isZeroQ, mulQ, q, qLatex, qText, subQ, type Q } from "./rational.ts";
import type { SolverMode, SolverResult, Step } from "./engine.ts";

function done(mode: SolverMode, inputLatex: string, resultLatex: string, resultText: string, steps: Step[]): SolverResult {
  return { ok: true, mode, inputLatex, resultLatex, resultText, steps };
}

function dec(raw: string): Q | null {
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  if (!raw.includes(".")) return q(BigInt(raw));
  const [whole, frac] = raw.split(".");
  if (!frac) return null;
  const den = 10n ** BigInt(frac.length);
  return q(BigInt(whole || "0") * den + BigInt(frac), den);
}

function hoursOf(amount: Q, unit: string): Q {
  const name = unit.toLowerCase();
  if (/^sec/.test(name)) return divQ(amount, q(3600));
  if (/^min/.test(name)) return divQ(amount, q(60));
  if (/^(hour|hr)/.test(name)) return amount;
  if (/^day/.test(name)) return mulQ(amount, q(24));
  if (/^week/.test(name)) return mulQ(amount, q(168));
  return amount;
}

export function solveSpoken(raw: string, mode: SolverMode): SolverResult | null {
  const text = raw.trim();
  if (!/[A-Za-z]/.test(text) || text.length < 8) return null;
  return (
    solvePercent(text, mode) ??
    solveRatio(text, mode) ??
    solveProfit(text, mode) ??
    solveAges(text, mode) ??
    solveSpeed(text, mode) ??
    solveTogether(text, mode)
  );
}

function solvePercent(text: string, mode: SolverMode): SolverResult | null {
  const of = text.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)/i);
  if (of) {
    const rate = dec(of[1]);
    const base = dec(of[2]);
    if (!rate || !base) return null;
    const value = divQ(mulQ(rate, base), q(100));
    return done(mode, `${qLatex(rate)}\\% \\times ${qLatex(base)}`, qLatex(value), qText(value), [
      { title: "Percent of a number", detail: "A percent means that many hundredths.", latex: `\\frac{${qLatex(rate)}}{100} \\times ${qLatex(base)}` },
      { title: "Multiply", detail: "Multiply the base by the percent, then divide by 100.", latex: `${qLatex(value)}` },
    ]);
  }
  const change = text.match(/(increase|decrease|increased|decreased)s?\s+(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)\s*(?:%|percent)/i)
    ?? text.match(/(\d+(?:\.\d+)?)\s+(increased|decreased)\s+by\s+(\d+(?:\.\d+)?)\s*(?:%|percent)/i);
  if (!change) return null;
  const word = change[1].toLowerCase();
  const baseRaw = /increase|decrease/.test(word) ? change[2] : change[1];
  const rateRaw = /increase|decrease/.test(word) ? change[3] : change[2];
  const direction = /decrease/.test(change[0].toLowerCase()) ? -1 : 1;
  const base = dec(baseRaw);
  const rate = dec(rateRaw);
  if (!base || !rate) return null;
  const delta = divQ(mulQ(base, rate), q(100));
  const value = direction < 0 ? subQ(base, delta) : addQ(base, delta);
  return done(mode, qLatex(base), qLatex(value), qText(value), [
    {
      title: direction < 0 ? "Decrease" : "Increase",
      detail: `${qText(rate)}% of ${qText(base)} is ${qText(delta)}.`,
      latex: `${qLatex(base)} ${direction < 0 ? "-" : "+"} ${qLatex(delta)} = ${qLatex(value)}`,
    },
  ]);
}

function solveRatio(text: string, mode: SolverMode): SolverResult | null {
  const match = text.match(/(\d+(?:\.\d+)?)\D{0,24}ratio\s+(\d+)\s*(?::|to)\s*(\d+)/i);
  if (!match) return null;
  const total = dec(match[1]);
  const a = dec(match[2]);
  const b = dec(match[3]);
  if (!total || !a || !b || isZeroQ(addQ(a, b))) return null;
  const parts = addQ(a, b);
  const left = divQ(mulQ(total, a), parts);
  const right = divQ(mulQ(total, b), parts);
  return done(mode, `${qLatex(total)} = ${qLatex(a)}:${qLatex(b)}`, `${qLatex(left)} \\text{ and } ${qLatex(right)}`, `${qText(left)} and ${qText(right)}`, [
    { title: "Share in a ratio", detail: "Add the parts, then give each share that fraction of the total.", latex: `${qLatex(a)} + ${qLatex(b)} = ${qLatex(parts)}` },
    { title: "Shares", detail: "Each share is total × its part ÷ the sum of the parts.", latex: `${qLatex(left)} \\text{ and } ${qLatex(right)}` },
  ]);
}

function solveProfit(text: string, mode: SolverMode): SolverResult | null {
  const match = text.match(/(?:bought|buys|cost(?: price)?|cp)[^\d]{0,24}(\d+(?:\.\d+)?)[\s\S]{0,80}(?:sold|sells|selling(?: price)?|sp)[^\d]{0,24}(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const cp = dec(match[1]);
  const sp = dec(match[2]);
  if (!cp || !sp || isZeroQ(cp)) return null;
  const delta = subQ(sp, cp);
  const percent = divQ(mulQ(delta, q(100)), cp);
  const loss = delta.n < 0n;
  const amount = loss ? subQ(cp, sp) : delta;
  const wantPercent = /percent|%/i.test(text);
  const answer = wantPercent ? percent : amount;
  const label = loss ? "loss" : "profit";
  return done(
    mode,
    `CP=${qLatex(cp)},\\ SP=${qLatex(sp)}`,
    wantPercent ? `${qLatex(answer)}\\%` : qLatex(answer),
    wantPercent ? `${qText(answer)}%` : qText(answer),
    [
      {
        title: loss ? "Loss" : "Profit",
        detail: loss ? "The selling price is below the cost, so there is a loss." : "The selling price is above the cost, so there is a profit.",
        latex: `${label} = ${qLatex(amount)}`,
      },
      {
        title: "Percent",
        detail: "Percent is the change divided by the cost price, times 100.",
        latex: `${qLatex(percent)}\\%`,
      },
    ],
  );
}

function solveAges(text: string, mode: SolverMode): SolverResult | null {
  const sum = text.match(/\bsum\b[^\d]{0,40}(\d+)/i);
  if (!sum) return null;
  const total = dec(sum[1]);
  if (!total) return null;
  const older = text.match(/\b([A-Za-z]+)\s+is\s+(\d+)\s+years?\s+older\s+than\s+([A-Za-z]+)/i);
  if (older) {
    const gap = dec(older[2]);
    if (!gap) return null;
    const younger = divQ(subQ(total, gap), q(2));
    const first = addQ(younger, gap);
    return done(mode, qLatex(total), `${older[1]} = ${qLatex(first)},\\ ${older[3]} = ${qLatex(younger)}`, `${older[1]} is ${qText(first)} and ${older[3]} is ${qText(younger)}`, [
      { title: "Ages", detail: `${older[1]} is ${qText(gap)} years older, and the ages add to ${qText(total)}.`, latex: `${older[1]} = ${older[3]} + ${qLatex(gap)}` },
      { title: "Solve", detail: "Substitute into the sum and divide by 2.", latex: `${older[3]} = ${qLatex(younger)}` },
    ]);
  }
  const times = text.match(/\b([A-Za-z]+)\s+is\s+(twice|thrice|\d+)\s+times?\s+as\s+old\s+as\s+([A-Za-z]+)/i);
  if (!times) return null;
  const factor = times[2].toLowerCase() === "twice" ? q(2) : times[2].toLowerCase() === "thrice" ? q(3) : dec(times[2]);
  if (!factor) return null;
  const younger = divQ(total, addQ(factor, q(1)));
  const first = mulQ(factor, younger);
  return done(mode, qLatex(total), `${times[1]} = ${qLatex(first)},\\ ${times[3]} = ${qLatex(younger)}`, `${times[1]} is ${qText(first)} and ${times[3]} is ${qText(younger)}`, [
    { title: "Ages", detail: "Write the older age as a multiple, then use the sum.", latex: `${times[1]} = ${qLatex(factor)}${times[3]}` },
    { title: "Solve", detail: "The ages add to the given total.", latex: `${times[3]} = ${qLatex(younger)}` },
  ]);
}

function solveSpeed(text: string, mode: SolverMode): SolverResult | null {
  if (!/\\b(speed|travels?|covers?|how far|how long)\\b/i.test(text)) return null;
  const dist = text.match(/(\\d+(?:\\.\\d+)?)\\s*(km|kilometers?|meters?|miles?|m)\\b/i);
  const dur = text.match(/(\\d+(?:\\.\\d+)?)\\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b/i);
  const spd = text.match(/(\\d+(?:\\.\\d+)?)\\s*(km\\/h|kmph|m\\/s|mph)\\b/i);
  const asksSpeed = /\\bspeed\\b/i.test(text);
  const asksTime = /\\bhow long\\b|\\bhow many\\s+(hours|minutes|seconds)\\b/i.test(text);
  const asksFar = /\\bhow far\\b|\\bdistance\\b/i.test(text);
  if (asksSpeed && dist && dur && !spd) {
    const distance = dec(dist[1]);
    const time = dec(dur[1]);
    if (!distance || !time || isZeroQ(time)) return null;
    const hours = hoursOf(time, dur[2]);
    const value = divQ(distance, hours);
    const unit = /^m(eters?)?$/i.test(dist[2]) ? "m/s" : /mile/i.test(dist[2]) ? "mph" : "km/h";
    const shown = unit === "m/s" ? divQ(distance, mulQ(hours, q(3600))) : value;
    return done(mode, "\\text{speed} = \\frac{\\text{distance}}{\\text{time}}", `${qLatex(shown)}\\text{ ${unit}}`, `${qText(shown)} ${unit}`, [
      { title: "Speed", detail: "Speed is distance divided by time.", latex: `\\frac{${qLatex(distance)}}{${qLatex(hours)}\\text{ h}} = ${qLatex(shown)}\\text{ ${unit}}` },
    ]);
  }
  if (asksTime && dist && spd) {
    const distance = dec(dist[1]);
    const speed = dec(spd[1]);
    if (!distance || !speed || isZeroQ(speed)) return null;
    const speedUnit = spd[2].toLowerCase();
    const distanceUnit = dist[2].toLowerCase();
    const metricMeters = speedUnit === "m/s";
    const compatible = metricMeters
      ? distanceUnit === "m" || distanceUnit.startsWith("meter")
      : speedUnit === "mph"
        ? distanceUnit.startsWith("mile")
        : distanceUnit === "km" || distanceUnit.startsWith("kilometer");
    if (!compatible) return { ok: false, error: "Use matching distance and speed units (m with m/s, km with km/h, or miles with mph).", parsed: true };
    const baseTime = divQ(distance, speed);
    const unit = metricMeters ? "seconds" : "hours";
    return done(mode, "t = d/s", `${qLatex(baseTime)}\\text{ ${unit}}`, `${qText(baseTime)} ${unit}`, [
      { title: "Time", detail: "Time is distance divided by speed. Keep distance and speed units consistent.", latex: `\\frac{${qLatex(distance)}}{${qLatex(speed)}} = ${qLatex(baseTime)}\\text{ ${unit}}` },
    ]);
  }
  if (asksFar && dur && spd) {
    const time = dec(dur[1]);
    const speed = dec(spd[1]);
    if (!time || !speed) return null;
    const speedUnit = spd[2].toLowerCase();
    const metricMeters = speedUnit === "m/s";
    const compatibleTime = metricMeters
      ? /^(seconds?|secs?)$/i.test(dur[2])
      : /^(hours?|hrs?)$/i.test(dur[2]);
    if (!compatibleTime) return { ok: false, error: metricMeters ? "For m/s, enter time in seconds." : "For km/h or mph, enter time in hours.", parsed: true };
    const distance = mulQ(speed, time);
    const unit = metricMeters ? "m" : speedUnit === "mph" ? "miles" : "km";
    return done(mode, "d = s t", `${qLatex(distance)}\\text{ ${unit}}`, `${qText(distance)} ${unit}`, [
      { title: "Distance", detail: "Distance is speed multiplied by time. Keep distance and speed units consistent.", latex: `${qLatex(speed)} \\times ${qLatex(time)} = ${qLatex(distance)}\\text{ ${unit}}` },
    ]);
  }
  return null;
}

function solveTogether(text: string, mode: SolverMode): SolverResult | null {
  if (!/\b(together|both|combined|fill|empty|empties|drain)\b/i.test(text)) return null;
  const times = [...text.matchAll(/(\d+(?:\.\d+)?)\s+(weeks|week|days|day|hours|hour|hrs|hr|minutes|minute|mins|min|seconds|second|secs|sec)\b/gi)];
  if (times.length < 2) return null;
  let rate = q(0);
  const notes: string[] = [];
  for (const match of times.slice(0, 2)) {
    const amount = dec(match[1]);
    if (!amount || isZeroQ(amount)) return null;
    const hours = hoursOf(amount, match[2]);
    const around = text.slice(Math.max(0, (match.index ?? 0) - 48), match.index ?? 0).toLowerCase();
    const negative = /empty|drain|leak|outlet/.test(around);
    const piece = divQ(q(1), hours);
    rate = negative ? subQ(rate, piece) : addQ(rate, piece);
    notes.push(`${negative ? "-" : "+"}\\frac{1}{${qLatex(hours)}}`);
  }
  if (rate.n <= 0n) {
    return { ok: false, error: "Those rates do not finish the job. The emptying is at least as fast as the filling.", parsed: true };
  }
  const hours = divQ(q(1), rate);
  const unit = /day/i.test(times[0][2]) ? "day" : /min/i.test(times[0][2]) ? "minute" : /sec/i.test(times[0][2]) ? "second" : /week/i.test(times[0][2]) ? "week" : "hour";
  const scale = unit === "day" ? q(24) : unit === "minute" ? q(1, 60) : unit === "second" ? q(1, 3600) : unit === "week" ? q(168) : q(1);
  const shown = divQ(hours, scale);
  const word = shown.n === 1n && shown.d === 1n ? unit : `${unit}s`;
  return done(mode, notes.join(" "), `${qLatex(shown)}\\text{ ${word}}`, `${qText(shown)} ${word}`, [
    {
      title: "Add the rates",
      detail: "Working together, add the fractions of the job done in one hour. An emptying pipe is subtracted.",
      latex: `${notes.join(" ")} = ${qLatex(rate)}`,
    },
    { title: "Time", detail: "Time is 1 divided by the combined hourly rate.", latex: `${qLatex(shown)}\\text{ ${word}}` },
  ]);
}
