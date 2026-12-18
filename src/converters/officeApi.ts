export type OfficeBackendMode = 'pdf-to-word' | 'word-to-pdf' | 'excel-to-pdf';
export type BackendEngineKind = 'microsoft-office-com' | 'cloud-pdf2docx' | null;

export interface BackendStatus {
  active: boolean;
  engine: BackendEngineKind;
  baseUrl: string | null;
}

function normalizeUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\/+$/, '');
}

export function resolveApiBaseUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const host = window.location.hostname;

  // Static GitHub Pages host has no built-in backend unless VITE_API_BASE_URL is configured
  if (host.endsWith('.github.io')) {
    const envUrl = normalizeUrl(import.meta.env.VITE_API_BASE_URL as string | undefined);
    if (envUrl) return envUrl;

    try {
      const saved = normalizeUrl(localStorage.getItem('mudahsaja-api-url'));
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }

    return null;
  }

  // Localhost, LAN IP, or Cloudflare Tunnel pointing directly to server/index.mjs
  return '';
}

export async function getBackendStatus(): Promise<BackendStatus> {
  const baseUrl = resolveApiBaseUrl();
  if (baseUrl === null) {
    return { active: false, engine: null, baseUrl: null };
  }

  const timeoutMs = baseUrl === '' ? 1500 : 6000;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { active: false, engine: null, baseUrl };
    }
    const data = (await res.json()) as { ok?: boolean; engine?: string };
    if (data.ok && (data.engine === 'microsoft-office-com' || data.engine === 'cloud-pdf2docx')) {
      return { active: true, engine: data.engine, baseUrl };
    }
    return { active: false, engine: null, baseUrl };
  } catch {
    return { active: false, engine: null, baseUrl };
  }
}

export async function checkOfficeBackend(): Promise<boolean> {
  const status = await getBackendStatus();
  return status.active;
}

export async function convertViaOfficeBackend(
  mode: OfficeBackendMode,
  payload: Blob,
  filename: string
): Promise<{ blob: Blob; engine: string }> {
  const baseUrl = resolveApiBaseUrl();
  if (baseUrl === null) {
    throw new Error('Server konversi backend belum dikonfigurasi.');
  }

  const params = new URLSearchParams({
    mode,
    filename,
  });

  const res = await fetch(`${baseUrl}/api/convert?${params.toString()}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
    },
    body: payload,
  });

  if (!res.ok) {
    let errText = `Server konversi mengembalikan status ${res.status}.`;
    try {
      const json = (await res.json()) as { error?: string; detail?: string };
      if (json.error) errText = json.error;
      else if (json.detail) errText = json.detail;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(errText);
  }

  const blob = await res.blob();
  return {
    blob,
    engine: res.headers.get('X-MudahSaja-Engine') || 'cloud-pdf2docx',
  };
}
