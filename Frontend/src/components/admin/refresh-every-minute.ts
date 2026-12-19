const REFRESH_INTERVAL_MS = 60_000;

export function refreshEveryMinute(
  load: (signal: AbortSignal) => Promise<void>,
) {
  const controller = new AbortController();
  let pending = false;

  function refresh() {
    if (pending || controller.signal.aborted) return;
    pending = true;
    void load(controller.signal).finally(() => {
      pending = false;
    });
  }

  refresh();
  const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
  return () => {
    window.clearInterval(timer);
    controller.abort();
  };
}
