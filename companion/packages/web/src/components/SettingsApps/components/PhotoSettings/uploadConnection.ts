// Keep the current upload ID across outages, including a lost server reply.
// An offline browser should not exhaust the retries for every subsequent file.
export function waitForUploadConnection(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted || navigator.onLine !== false) return Promise.resolve(!signal.aborted);
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      signal.removeEventListener("abort", finish);
      resolve(!signal.aborted && navigator.onLine !== false);
    };
    const timer = setTimeout(finish, 60_000);
    window.addEventListener("online", finish);
    signal.addEventListener("abort", finish);
  });
}
