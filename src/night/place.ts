// Where one night lives and what it was told. Made once at the start and
// handed to every part.
import type { App } from "../jobs/app.ts";

export type ModelChoice = { model: string; baseUrl: string; keyEnv: string };

export type NightConfig = {
  repo: string; // "owner/name" of the fork the crew may write to
  base: string; // the branch fixes are merged into
  sonar: { project: string; organization: string };
  models: { hands: ModelChoice; handsStrong: ModelChoice; ear: ModelChoice };
};

export type Place = {
  app: App;
  appFolder: string; // the folder that holds app.json
  work: string; // the app's git checkout, app.bench.folder
  night: string; // runs/<night id>, everything that is written goes here
  config: NightConfig;
  env: Record<string, string | undefined>; // tokens and keys, never written
};

// The folder of one job, and of one try of it.
export const jobFolder = (place: Place, job: string): string => `${place.night}/jobs/${job}`;
export const tryFolder = (place: Pick<Place, "night">, job: string, tryNumber: number): string =>
  `${place.night}/jobs/${job}/try-${tryNumber}`;
