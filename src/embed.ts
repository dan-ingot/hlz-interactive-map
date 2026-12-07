// Talks to the Rocketspark page that holds the iframe. Harmless when opened directly.
// The map and the carousel each label their messages so the page can tell them apart.
let source = 'hlz-map';
export const setEmbedSource = (name: string) => { source = name; };

export const embedded = window.parent !== window;

export const send = (message: object) => {
  if (embedded) window.parent.postMessage({ source, ...message }, '*');
};

export function track(name: string, data: Record<string, string | number> = {}) {
  send({ type: 'event', name, data });
}

export function reportHeight() {
  const update = () => send({ type: 'height', height: Math.ceil(document.documentElement.getBoundingClientRect().height) });
  new ResizeObserver(update).observe(document.body);
  update();
}
