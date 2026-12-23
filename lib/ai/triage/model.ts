// =============================================================
// lib/ai/triage/model.ts
// =============================================================
// The place where a model plugs in. The rest of the triage knows only
// this small interface, so the tests use a stand-in (tests/ai/stand-in.ts)
// and another model can be tried without touching anything else.
//
// NO MODEL IS CONNECTED. Trustia has no key and pays for nothing: the
// triage answers with the free word rules. Connecting one waits for
// prepaid credit with automatic top-up switched off.
// =============================================================

export interface ModelRequest {
  system: string;
  user:   string;
  schema: object;
  /** Stops the call when the customer has waited long enough */
  signal: AbortSignal;
}

export interface TriageModel {
  name: string;
  /** The answer as text. Throws when the model refused, was cut off or could not be reached. */
  ask(request: ModelRequest): Promise<string>;
}

export function connectedModel(): TriageModel | null {
  return null;
}
