// The model provider the Ear thinks with: one Chat Completions endpoint,
// named by settings, carrying the session id the Command Code needs.
// docs/02-architecture/CREW.md section Ear.

import { ChatCompletionsCompatibleProvider } from "@future-agi/omega-core";

export type EarProviderSettings = {
  // The provider id agents name in `model`.
  readonly id: string;
  readonly baseUrl: string;
  readonly model: string;
  // The environment variable that holds the API key.
  readonly keyEnv: string;
};

export function earProvider(
  settings: EarProviderSettings,
  sessionId: string,
): ChatCompletionsCompatibleProvider {
  const key = process.env[settings.keyEnv];
  if (key === undefined || key === "") {
    throw new Error(`environment variable ${settings.keyEnv} is not set, so the Ear has no key`);
  }
  return new ChatCompletionsCompatibleProvider({
    id: settings.id,
    model: settings.model,
    baseUrl: settings.baseUrl,
    apiKey: key,
    defaultHeaders: { "CommandCode-Session-Id": sessionId },
  });
}
