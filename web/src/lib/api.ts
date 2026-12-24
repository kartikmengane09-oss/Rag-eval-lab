export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = body as { message?: string | string[]; error?: string };
    throw new Error(Array.isArray(error.message) ? error.message.join(', ') : error.message || error.error || `Request failed (${response.status})`);
  }
  return body as T;
}
