(() => {
  // The child intentionally has an opaque origin. Only accept height reports
  // from this article's exact, same-site sandboxed chart window.
  const selector = 'iframe.plneuro-milestone-frame[src="/images/blog/2026-in-neuro/milestones.html"]';
  const request = (frame) => frame.contentWindow?.postMessage({ type: 'plneuro:milestones:measure' }, '*');
  window.addEventListener('message', (event) => {
    const frame = document.querySelector(selector);
    if (!frame || event.origin !== 'null' || event.source !== frame.contentWindow) return;
    const { type, height } = event.data ?? {};
    if (type !== 'plneuro:milestones:height' || !Number.isInteger(height) || height < 50 || height > 16000) return;
    frame.style.height = `${height}px`;
  });
  // Measure even when a lazy frame finishes before this script runs, and
  // request again on load for frames not yet navigated to the chart.
  document.addEventListener('load', (event) => {
    if (event.target instanceof HTMLIFrameElement && event.target.matches(selector)) request(event.target);
  }, true);
  for (const frame of document.querySelectorAll(selector)) request(frame);
})();
