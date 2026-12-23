// The model provider the Ear thinks with: one Chat Completions endpoint,
// named by settings, carrying the session id the Command Code needs.
// docs/02-architecture/CREW.md section Ear.

import {
  ChatCompletionsCompatibleProvider,
  createRetryingModelProvider,
  type ModelProvider,
  type ModelRetryOptions,
  withRefusedRetry,
} from "@future-agi/omega-core";

export type EarProviderSettings = {
  // The provider id agents name in `model`.
  readonly id: string;
  readonly baseUrl: string;
  readonly model: string;
  // The environment variable that holds the API key.
  readonly keyEnv: string;
};

// The retry knobs the Ear's tests and callers may set; everything else is
// Omega's own default.
export type EarRetryOptions = Pick<
  ModelRetryOptions,
  "maxRetries" | "baseDelayMs" | "maxDelayMs" | "jitter" | "maxRetryAfterMs" | "sleep" | "totalRetryBudgetMs"
>;

// The Ear waits three minutes for scheduled retries per model call, instead
// of Omega's own five seconds: one refused answer used to cost a listening
// run every key it had heard, so a model service that is briefly gone must
// be waited out, and a dead one still fails inside the budget.
const RETRY_BUDGET_MS = 180_000;

// A request that says nothing for a minute and a half is given up and sent
// again; no single answer may take longer than four. A model that hangs would
// otherwise hold the whole night.
const SILENT_MS = 90_000;
const ANSWER_MS = 240_000;

export function earProvider(
  settings: EarProviderSettings,
  sessionId: string,
  retry: EarRetryOptions = {},
): ModelProvider {
  const key = process.env[settings.keyEnv];
  if (key === undefined || key === "") {
    throw new Error(`environment variable ${settings.keyEnv} is not set, so the Ear has no key`);
  }
  const provider = new ChatCompletionsCompatibleProvider({
    id: settings.id,
    model: settings.model,
    baseUrl: settings.baseUrl,
    apiKey: key,
    timeoutMs: SILENT_MS,
    totalTimeoutMs: ANSWER_MS,
    defaultHeaders: { "CommandCode-Session-Id": sessionId },
  });
  // A refused request (a rate limit) is safe to send again, the same rule
  // Omega's own chat completions providers run with.
  return createRetryingModelProvider(
    provider,
    withRefusedRetry({
      ...retry,
      totalRetryBudgetMs: retry.totalRetryBudgetMs ?? RETRY_BUDGET_MS,
    }),
  );
}
