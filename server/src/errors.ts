/** Fehler mit einem Text, den der Spieler lesen darf. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
export function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new ApiError(status, message) }
