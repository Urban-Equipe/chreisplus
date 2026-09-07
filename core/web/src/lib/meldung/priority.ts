export function shouldPrioritize(nichtMehrNonAbgelehntCount: number): boolean {
  return nichtMehrNonAbgelehntCount >= 3;
}
