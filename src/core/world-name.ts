/**
 * What a world's name may be. A name goes into a URL and into a file path, so it is checked
 * against `[a-z0-9-]` before either (`CONTEXT.md`, world): a "../" or a "?" never reaches one.
 * A player reads it with a capital, and only the page writes it so; the address and the files
 * keep it as the ranking spells it.
 */

const WORLD_TEXT = /^[a-z0-9-]+$/;

export function isWorldName(text: string): boolean {
  return WORLD_TEXT.test(text);
}

/** "aether" → "Aether", as a player reads a world's name. */
export function formatWorldName(world: string): string {
  return `${world.charAt(0).toUpperCase()}${world.slice(1)}`;
}
