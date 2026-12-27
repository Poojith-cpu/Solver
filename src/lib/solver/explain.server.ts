import type { ExplainRequest, Explanation } from "./explain";

export async function runExplanation(
  data: ExplainRequest,
): Promise<{ ok: true; explanation: Explanation } | { ok: false; error: string }> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "Written explanations are not available right now." };
  }

  const derivation = (data.steps ?? [])
    .map((step, index) => `${index + 1}. ${step.title}: ${step.detail}${step.latex ? ` [${step.latex}]` : ""}`)
    .join("\n");

  const prompt = data.unsolved
    ? [
        "Solve this school maths problem. The on-device solver could not read it as a number sentence.",
        "Give a complete worked solution a student can follow.",
        "Family-friendly, clear, and concise. At most 6 steps.",
        "If a number is missing, say what is missing instead of guessing.",
        "",
        `Problem: ${data.input}`,
        "",
        "Return JSON only, with this shape:",
        '{"given":"","goal":"","rules":[{"name":"","statement":"","latex":""}],"steps":[{"why":"","work":"","latex":""}],"answer":"","answerLatex":"","check":""}',
        "answerLatex is the final result in LaTeX. check is one short sanity check.",
      ].join("\n")
    : [
        "Write a short school maths explanation for a student.",
        "Use only the problem and the verified answer. Do not change the final answer.",
        "Family-friendly, clear, and concise. At most 6 steps.",
        "",
        `Mode: ${data.mode}`,
        `Input: ${data.input}`,
        data.input2 ? `Second input: ${data.input2}` : "",
        data.variable ? `Variable: ${data.variable}` : "",
        data.angle ? `Angle mode: ${data.angle}` : "",
        data.lower || data.upper ? `Bounds: ${data.lower || "?"} to ${data.upper || "?"}` : "",
        data.matrixOp ? `Matrix operation: ${data.matrixOp}` : "",
        `Verified answer (text): ${data.resultText ?? ""}`,
        `Verified answer (latex): ${data.resultLatex ?? ""}`,
        derivation ? `On-device derivation:\n${derivation}` : "",
        "",
        "Return JSON only, with this shape:",
        '{"given":"","goal":"","rules":[{"name":"","statement":"","latex":""}],"steps":[{"why":"","work":"","latex":""}],"answer":"","answerLatex":"","check":""}',
        "answerLatex must match the verified latex. check is one short sanity check.",
      ]
        .filter(Boolean)
        .join("\n");

    const body = {
      model: "grok-4.5",
      temperature: 0.2,
      max_tokens: 800,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: data.unsolved
            ? "You solve school maths word problems. Stay on the problem. Reply with JSON only."
            : "You explain school maths. Stay on the maths problem. Do not invent a different answer. Reply with JSON only.",
        },
        { role: "user", content: prompt },
      ],
    };

    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });
      if (response.ok || (response.status !== 429 && response.status < 500)) break;
    }

    if (!response || !response.ok) {
      return { ok: false, error: "The explanation service did not respond. Try again in a moment." };
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const text = messageText(payload.choices?.[0]?.message?.content);
    const parsed = asExplanation(parseJson(text), data.unsolved ? undefined : data.resultLatex);
    if (!parsed) {
      return { ok: false, error: "The explanation came back in an unexpected shape. Try again." };
    }
    return { ok: true, explanation: parsed };
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return String((part as { text: unknown }).text ?? "");
      return "";
    })
    .join("");
}

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    /* keep looking */
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    try {
      return JSON.parse(fenced[1]);
    } catch {
      /* keep looking */
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

function clip(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function asExplanation(value: unknown, verifiedLatex?: string): Explanation | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const given = clip(record.given, 500);
  const goal = clip(record.goal, 500);
  const answer = clip(record.answer, 500);
  const check = clip(record.check, 400);
  if (!given || !goal || !answer) return null;

  const rules = Array.isArray(record.rules)
    ? record.rules.slice(0, 6).flatMap((rule) => {
        if (!rule || typeof rule !== "object") return [];
        const item = rule as Record<string, unknown>;
        const name = clip(item.name, 120);
        const statement = clip(item.statement, 400);
        if (!name || !statement) return [];
        const latex = clip(item.latex, 400);
        return [{ name, statement, ...(latex ? { latex } : {}) }];
      })
    : [];

  const steps = Array.isArray(record.steps)
    ? record.steps.slice(0, 6).flatMap((step) => {
        if (!step || typeof step !== "object") return [];
        const item = step as Record<string, unknown>;
        const why = clip(item.why, 300);
        const work = clip(item.work, 500);
        if (!why && !work) return [];
        const latex = clip(item.latex, 400);
        return [{ why: why || "Next step", work: work || why, ...(latex ? { latex } : {}) }];
      })
    : [];

  const modelLatex = clip(record.answerLatex, 400);
  return {
    given,
    goal,
    rules,
    steps,
    answer,
    answerLatex: verifiedLatex || modelLatex || undefined,
    check: check || "Compare the result with the original problem.",
  };
}
