const RAW_API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
export const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function wsUrl(path: string): string {
  if (API_BASE) {
    const parsed = new URL(API_BASE);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${parsed.host}${path}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

export async function readJsonOrThrow<T = Record<string, unknown>>(
  res: Response,
  fallbackMessage = 'Request failed'
): Promise<T> {
  const rawText = await res.text();
  const contentType = res.headers.get('content-type') ?? '';
  let parsed: unknown = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    if (
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
    ) {
      throw new Error((parsed as { error: string }).error);
    }
    if (res.status === 404 && !contentType.includes('application/json')) {
      throw new Error(
        'API endpoint returned 404. Ensure the /api serverless route or backend server is running.'
      );
    }
    const snippet = rawText.trim().slice(0, 140);
    throw new Error(snippet || `${fallbackMessage} (HTTP ${res.status})`);
  }

  if (parsed === null) {
    throw new Error('Server returned an unexpected non-JSON response.');
  }

  return parsed as T;
}
