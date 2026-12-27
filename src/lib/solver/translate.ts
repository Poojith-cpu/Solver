import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type WordTranslation = {
  mode: "solve";
  input: string;
  variable: string;
};

const translationSchema = z.object({
  mode: z.literal("solve"),
  input: z.string().min(1).max(500),
  variable: z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/).max(8),
});

export const translateWordProblem = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ prompt: z.string().trim().min(5).max(1200) }).parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: true; translation: WordTranslation } | { ok: false; error: string }> => {
    const { runTranslation } = await import("./translate.server");
    const result = await runTranslation(data.prompt);
    if (!result.ok) return result;
    const parsed = translationSchema.safeParse(result.translation);
    if (!parsed.success) {
      return { ok: false, error: "I couldn't turn that wording into a valid equation. Please rephrase the problem." };
    }
    return { ok: true, translation: parsed.data };
  });
