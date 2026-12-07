// Bejelentkezés megmarad az app újranyitása után is (az eszközön tárolt munkamenet-jelzővel).
const TOKEN_STORAGE_KEY = 'hotiktok_session_token';

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

let memoryToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // privát mód / tiltott tároló esetén is működjön
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  // Ne maradjon örökre "betöltés" állapotban a felület, ha a szerver nem válaszol.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('A szerver nem válaszolt időben. Próbáld újra néhány másodperc múlva.');
    }
    throw err instanceof Error ? err : new Error('Hálózati hiba történt. Próbáld újra.');
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Szerverhiba (${res.status})`;
    throw new Error(msg);
  }

  return data as T;
}

export function uploadFormWithProgress<T = unknown>(
  url: string,
  formData: FormData,
  onProgress: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    if (memoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${memoryToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(json as T);
        } else {
          reject(new Error(json.error || `Feltöltési hiba (${xhr.status})`));
        }
      } catch {
        reject(new Error('Érvénytelen válasz érkezett a szervertől.'));
      }
    };

    xhr.onerror = () => reject(new Error('Hálózati hiba történt a feltöltés közben.'));
    xhr.send(formData);
  });
}

export function formatHuDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'épp most';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} perce`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} órája`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)} napja`;
  return d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace('.', ',')} M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace('.', ',')} E`;
  return String(num);
}
