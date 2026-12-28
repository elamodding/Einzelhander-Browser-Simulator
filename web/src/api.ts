export class RequestError extends Error { constructor(readonly status: number, message: string) { super(message) } }

export async function request<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/v1${path}`, { method, headers: { 'X-Einzelhandel': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  } catch { throw new RequestError(0, 'Der Server ist nicht erreichbar. Prüfe deine Verbindung.') }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new RequestError(res.status, data?.message ?? 'Der Server hat nicht richtig geantwortet.')
  return data
}
