/** Splits a search box value into patterns. Each one must match somewhere. */
export function searchTerms(search: string): RegExp[] {
  return search
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
}
