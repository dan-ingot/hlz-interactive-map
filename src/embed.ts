// Talks to the Rocketspark page that holds the iframe. Harmless when opened directly.
const send = (message: object) => {
  if (window.parent !== window) window.parent.postMessage({ source: 'hlz-map', ...message }, '*');
};

export function track(name: string, data: Record<string, string | number> = {}) {
  send({ type: 'event', name, data });
}

export function reportHeight() {
  const update = () => send({ type: 'height', height: Math.ceil(document.documentElement.getBoundingClientRect().height) });
  new ResizeObserver(update).observe(document.body);
  update();
}
