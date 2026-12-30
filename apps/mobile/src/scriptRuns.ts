export type ScriptRun = { script: 'arabic' | 'latin'; text: string }

const ARABIC = /\p{Script_Extensions=Arabic}/u
const LATIN_OR_DIGIT = /[\p{Script=Latin}0-9]/u

/**
 * Splits a string into Arabic and Latin runs so the phone can set each in its own font. The
 * bundled Alexandria faces hold Arabic letters only, so digits and Latin words inside Arabic would
 * otherwise fall back to the system font; the web sets them in Bricolage Grotesque through its
 * font stack. Spaces and punctuation stay with the run before them, and a leading neutral
 * stretch joins the first run. A string in one script comes back as a single run.
 */
export function splitScriptRuns(text: string): ScriptRun[] {
  const runs: ScriptRun[] = []
  let pending = ''
  for (const char of text) {
    const script = ARABIC.test(char) ? 'arabic' : LATIN_OR_DIGIT.test(char) ? 'latin' : null
    const last = runs[runs.length - 1]
    if (script === null) {
      if (last === undefined) pending += char
      else last.text += char
    } else if (last?.script === script) {
      last.text += char
    } else {
      runs.push({ script, text: pending + char })
      pending = ''
    }
  }
  if (pending !== '') runs.push({ script: 'latin', text: pending })
  return runs
}
