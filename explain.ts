import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type Explanation = {
  given: string;
  goal: string;
  rules: { name: string; statement: string; latex?: string }[];
  steps: { why: string; work: string; latex?: string }[];
  answer: string;
  answerLatex?: string;
  check: string;
};

export type ExplainRequest = {
  mode: string;
  input: string;
  unsolved?: boolean;
  input2?: string;
  variable?: string;
  angle?: "rad" | "deg";
  lower?: string;
  upper?: string;
  matrixOp?: string;
  resultText?: string;
  resultLatex?: string;
  steps?: { title: string; detail: string; latex?: string }[];
};

const stepSchema = z.object({
  title: z.string().max(240),
  detail: z.string().max(1200),
  latex: z.string().max(2000).optional(),
});

const requestSchema = z.object({
  mode: z.string().max(40),
  input: z.string().min(1).max(800),
  unsolved: z.boolean().optional(),
  input2: z.string().max(600).optional(),
  variable: z.string().max(20).optional(),
  angle: z.enum(["rad", "deg"]).optional(),
  lower: z.string().max(80).optional(),
  upper: z.string().max(80).optional(),
  matrixOp: z.string().max(40).optional(),
  resultText: z.string().max(2500).optional(),
  resultLatex: z.string().max(4000).optional(),
  steps: z.array(stepSchema).max(24).optional(),
});

export const explainSolution = createServerFn({ method: "POST" })
  .validator((input: unknown) => requestSchema.parse(input))
  .handler(async ({ data }) => {
    const { runExplanation } = await import("./explain.server");
    return runExplanation(data);
  });
