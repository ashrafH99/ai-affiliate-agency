/** Retrying will not help: bad input, missing configuration, a rule violation. */
export class PermanentError extends Error {
  constructor(message: string) { super(message); this.name = "PermanentError"; }
}
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Work cannot continue until the CEO connects or enables something. Names exactly what is missing. */
export class MissingIntegrationError extends Error {
  constructor(public missing: string) { super(`Missing integration: ${missing}`); this.name = "MissingIntegrationError"; }
}
