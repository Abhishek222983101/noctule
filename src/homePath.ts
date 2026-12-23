// A home folder names a person. What the crew writes for others says ~ instead.
const HOME = /\/(?:home|Users)\/[A-Za-z0-9._-]+/g;

export function withoutHome(text: string): string {
  return text.replace(HOME, "~");
}
