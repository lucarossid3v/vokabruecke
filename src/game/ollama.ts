// Accesso a Ollama dal browser, condiviso da Phonon (src/game/speech.ts) e dalla chat
// (src/game/chat.ts). Ollama parla solo http: si usa dalla pagina in http da localhost o dalla
// rete interna, mai da HTTPS (il browser bloccherebbe la chiamata come contenuto misto).

export const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Rete privata: 10.x, 172.16-31.x, 192.168.x e nomi .local.
function isPrivateHost(hostname: string): boolean {
  return (
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname) || hostname.endsWith(".local")
  );
}

export function isOllamaOrigin(): boolean {
  if (typeof window === "undefined" || window.location.protocol !== "http:") {
    return false;
  }
  const { hostname } = window.location;
  return LOOPBACK_HOSTS.includes(hostname) || isPrivateHost(hostname);
}

export function ollamaUrl(path: string): string {
  const url = new URL(
    /^https?:\/\//i.test(__PHONON_ENDPOINT__)
      ? __PHONON_ENDPOINT__
      : `http://${__PHONON_ENDPOINT__}`,
  );
  // Dal telefono "localhost" è il telefono stesso: l'Ollama del Mac è l'host da cui arriva la pagina.
  if (LOOPBACK_HOSTS.includes(url.hostname) && !LOOPBACK_HOSTS.includes(window.location.hostname)) {
    url.hostname = window.location.hostname;
  }
  return `${url.origin}${path}`;
}

let chatAvailable: Promise<boolean> | null = null;

// La chat c'è solo con l'opzione accesa, dall'origine giusta e con il modello installato.
// Il risultato resta in memoria finché la pagina è aperta.
export function checkChatAvailable(): Promise<boolean> {
  if (!__CHAT_ENABLED__ || !isOllamaOrigin()) {
    return Promise.resolve(false);
  }
  chatAvailable ??= fetch(ollamaUrl("/api/tags"), { signal: AbortSignal.timeout(2000) })
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error("tags"))))
    .then((data: { models?: { name: string }[] }) =>
      (data.models ?? []).some(
        (model) => model.name === __CHAT_MODEL__ || model.name === `${__CHAT_MODEL__}:latest`,
      ),
    )
    .catch(() => false);
  return chatAvailable;
}
