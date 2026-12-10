// Brücke zur Webview-API von VS Code (darf nur einmal geholt werden).
declare function acquireVsCodeApi(): { postMessage(msg: unknown): void; getState(): any; setState(s: any): void };

const api = acquireVsCodeApi();

export function post<T>(msg: T): void { api.postMessage(msg); }
export function getState<T>(): T | undefined { return api.getState() as T | undefined; }
export function setState<T>(s: T): void { api.setState(s); }

/** Akzentfarbe (Einstellung levity.accent) gilt für alle Webviews – hier zentral gesetzt. */
function applyTheme(data: any): boolean {
  if (data?.type !== "theme") return false;
  const root = document.documentElement.style;
  root.setProperty("--lv-brand", data.brand);
  root.setProperty("--lv-brand-2", data.brand2);
  return true;
}

export function onHostMessage<T>(handler: (msg: T) => void): () => void {
  const fn = (e: MessageEvent) => { if (!applyTheme(e.data)) handler(e.data as T); };
  window.addEventListener("message", fn);
  return () => window.removeEventListener("message", fn);
}
