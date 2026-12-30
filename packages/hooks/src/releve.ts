/** Letters only, lower case and without accents, so "UE fondamentale 1" contains "Fondamentale". */
const plain = (text: string): string =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * The type of a teaching unit, when its name does not already say it: "UE fondamentale 1" is
 * already fundamental, so the type is dropped there and kept for a unit whose name is silent.
 * Both arguments are the texts already picked for the screen's locale.
 */
export function unitNature(name: string | null, nature: string | null): string | null {
  if (nature === null || nature === '') return null
  return plain(name ?? '').includes(plain(nature)) ? null : nature
}
