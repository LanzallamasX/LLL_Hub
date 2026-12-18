/** Refresh on return to the app and while a visible owner inbox is open. */
export function watchAbsenceChanges(refresh: () => Promise<void>, intervalMs = 30000) {
  const reload = () => {
    if (document.visibilityState === "visible") void refresh();
  };
  const timer = window.setInterval(reload, intervalMs);
  window.addEventListener("focus", reload);
  window.addEventListener("absences:changed", reload);
  document.addEventListener("visibilitychange", reload);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", reload);
    window.removeEventListener("absences:changed", reload);
    document.removeEventListener("visibilitychange", reload);
  };
}
