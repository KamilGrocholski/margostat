/**
 * The terminal, as a port (design §7). Text is written as it is, with no line added, so a walk can
 * rewrite its progress line with "\r". The real one is built in a tool's `import.meta.main` block,
 * the only place that touches `process` (AGENTS.md E12).
 */

export const STREAM = { out: "out", error: "error" } as const;

export type Stream = (typeof STREAM)[keyof typeof STREAM];

export interface Console {
  write(stream: Stream, text: string): void;
}
