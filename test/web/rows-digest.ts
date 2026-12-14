/**
 * Which rows of a snapshot a filter admits, as a count and a short digest: how
 * `test/transcripts/` holds the reference's row-by-row answers without one boolean per row.
 */

export type RowsDigest = { readonly matched: number; readonly sha256: string };

export function composeRowsDigest(isAdmitted: readonly boolean[]): RowsDigest {
  const text = isAdmitted.map((admitted) => (admitted ? "1" : "0")).join("");
  return { matched: isAdmitted.filter(Boolean).length, sha256: new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 16) };
}
