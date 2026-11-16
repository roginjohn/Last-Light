import text from 'virtual:content-text';

/**
 * An item's, structure's or tech's description (ADR 0028). They're served apart from the rest of the
 * content, and only the menus that show them import this module, so they stay out of the startup
 * bundle (in `CONTENT` their `description` is empty).
 */
export function textOf(kind: 'items' | 'structures' | 'tech', id: string): string {
  return text[kind][id] ?? '';
}
