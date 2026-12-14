/**
 * The binary size ladder, and nothing else (AGENTS.md C12): `1024` and its powers, spelled once.
 * Binary, not decimal: this measures files and transfers, where a kilobyte is 1024 bytes, which is
 * also what GitHub Pages means by its 1 GB limit. Carried over from `main:src/lib/byte-size.ts` with the
 * rungs a consumer reads; the formatting stays with the reader it is for.
 */

export const BYTES_IN_KILOBYTE = 1024;
export const BYTES_IN_MEGABYTE = BYTES_IN_KILOBYTE * 1024;
export const BYTES_IN_GIGABYTE = BYTES_IN_MEGABYTE * 1024;
