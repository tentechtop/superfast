// One shutdown path for tray, window close and Windows session shutdown.
// Failed drains keep the application available so the user can retry safely.
export function installLifecycle({
  app,
  window,
  close,
  finish,
  report,
  closeToTray,
}) {
  let quitting = false;
  let closing;
  const quit = () => app.quit();
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    if (closing) return;
    closing = Promise.resolve()
      .then(close)
      .then(() => {
        quitting = true;
        finish();
        app.quit();
      })
      .catch((error) => {
        closing = undefined;
        report(error);
      });
  });
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    if (!closing && closeToTray()) window.hide();
    else quit();
  });
  window.on("query-session-end", (event) => {
    event.preventDefault();
    quit();
  });
  window.on("session-end", quit);
  return { isClosing: () => Boolean(closing) || quitting };
}
