// =============================================================
// tests/ai/stand-in.ts: a pretend model
// =============================================================
// Answers what the test tells it to, so that every way a model can go
// wrong is tried without a key, without a network and without cost.
//
// It understands nothing. Its answers say how OUR code behaves, never
// how good a real model is: that is measured only with a real one.
// =============================================================
import type { ModelRequest, TriageModel } from "@/lib/ai/triage/model";

export function standIn(reply: string | object | ((request: ModelRequest) => Promise<string>)) {
  const seen: ModelRequest[] = [];
  const model: TriageModel = {
    name: "stand-in",
    async ask(request) {
      seen.push(request);
      if (typeof reply === "function") return reply(request);
      return typeof reply === "string" ? reply : JSON.stringify(reply);
    },
  };
  return { model, /** What the model was sent */ seen };
}
