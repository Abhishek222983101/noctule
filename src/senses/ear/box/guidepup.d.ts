// The few pieces of @guidepup/guidepup the box uses. The package is installed
// inside the box image and is not in the repository's node_modules, so its
// types are declared here; inside.ts must not rely on anything more.
declare module "@guidepup/guidepup" {
  export type OrcaStartOptions = { capture?: "initial" };
  export type OrcaPressOptions = { capture?: boolean };
  export type Orca = {
    start(options?: OrcaStartOptions): Promise<void>;
    stop(): Promise<void>;
    press(key: string, options?: OrcaPressOptions): Promise<void>;
    type(text: string): Promise<void>;
    lastSpokenPhrase(): Promise<string>;
  };
  export const orca: Orca;
}
