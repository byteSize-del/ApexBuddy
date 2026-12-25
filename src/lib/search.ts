/**
 * Neutralizes characters that would break a PostgREST `or=(...)` / `ilike`
 * filter or turn user input into unintended wildcards. Shared by the activity
 * log and viewer points search boxes (and unit-tested).
 */
export function sanitizeSearch(raw: string, maxLength = 60): string {
  return raw
    .replace(/[%*_\\"(),]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}
