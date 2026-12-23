/** Joins class names. The borrowed parts expect it at this path. */
export const cn = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" ");
