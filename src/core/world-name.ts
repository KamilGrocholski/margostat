/**
 * What a world's name may be. A name goes into a URL and into a file path, so it is checked
 * against `[a-z0-9-]` before either (`CONTEXT.md`, world): a "../" or a "?" never reaches one.
 */

const WORLD_TEXT = /^[a-z0-9-]+$/;

export function isWorldName(text: string): boolean {
  return WORLD_TEXT.test(text);
}
