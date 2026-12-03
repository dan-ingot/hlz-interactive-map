// Icons exported from the Figma file (white glyphs unless the name says otherwise).
const raw = import.meta.glob('./icons/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export function icon(name: string): string {
  const svg = raw[`./icons/${name}.svg`];
  if (!svg) throw new Error(`Missing icon ${name}`);
  return svg.replace(/<svg /, '<svg aria-hidden="true" focusable="false" ');
}
