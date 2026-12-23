import { useMemo } from "react";
import katex from "katex";

export function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex || "", {
        throwOnError: false,
        displayMode: display,
        output: "html",
        strict: "ignore",
      });
    } catch {
      return "";
    }
  }, [tex, display]);

  if (!html) return null;

  return (
    <span
      className={display ? "tex-display" : "tex-inline"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
