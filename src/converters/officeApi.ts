export type OfficeBackendMode = 'pdf-to-word' | 'word-to-pdf' | 'excel-to-pdf';

export async function checkOfficeBackend(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    return false;
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean; engine?: string };
    return Boolean(data.ok && data.engine === 'microsoft-office-com');
  } catch {
    return false;
  }
}

export async function convertViaOfficeBackend(
  mode: OfficeBackendMode,
  payload: Blob,
  filename: string
): Promise<{ blob: Blob; engine: string }> {
  const params = new URLSearchParams({
    mode,
    filename,
  });

  const res = await fetch(`/api/convert?${params.toString()}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
    },
    body: payload,
  });

  if (!res.ok) {
    let errText = `Server konversi mengembalikan status ${res.status}.`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(errText);
  }

  const blob = await res.blob();
  return {
    blob,
    engine: res.headers.get('X-MudahSaja-Engine') || 'microsoft-office-com',
  };
}
