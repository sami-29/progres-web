import { SESSION_STORAGE_KEY, sessionIsLive } from '@progres/client'
import type { ScreenName } from '../routes'
import { scriptJson } from '../scriptJson'
import { LAST_ACTIVITY_KEY, activityIsRecent } from './idle'

/**
 * Whether a page's head carries the signed-out redirect: every screen but Connexion, which is
 * where the redirect leads. A new page is guarded unless it is added here on purpose.
 */
export function guardsSession(screen: ScreenName): boolean {
  return screen !== 'signIn'
}

/**
 * The inline script sits inside a `<script>` element, where `</script` ends it and `<!--` changes
 * how the parser reads what follows. Escaped values cannot produce either, but the inlined
 * function source can, after a future edit; this fails the build instead of shipping a broken
 * head on every protected page.
 */
export function assertInlineScriptSafe(script: string): string {
  if (/<\/script|<!--/i.test(script)) {
    throw new Error('the inline head script contains "</script" or "<!--"; it cannot be inlined')
  }
  return script
}

/**
 * The inline head script of a protected page. Before the body paints, it reads the stored
 * Session identity and the last activity and, when the identity is missing or expired by the
 * rule restore applies (`sessionIsLive`), or nobody has used the session for the idle limit
 * (`activityIsRecent`), both inlined from their own source, hides the page and replaces it with
 * `signIn`. An idle end found here wipes nothing; Connexion ends that session (cache, identity,
 * cookie). It runs again when the browser restores the page from the back/forward cache
 * (`pageshow`, persisted), which does not parse the head a second time, and then also leaves when
 * the stored session belongs to a different student than the one the page was rendered for. It
 * only reads storage, and it never sees the Credential, which stays in an HttpOnly cookie. Storage that throws is not
 * a missing session: the script does nothing and the boot module, which stays the final check,
 * decides.
 */
export function signedOutRedirectScript(signIn: string): string {
  return assertInlineScriptSafe(`(function () {
  var booted = null;
  function check(initial) {
    var raw;
    var activity;
    try {
      raw = localStorage.getItem(${scriptJson(SESSION_STORAGE_KEY)});
      activity = localStorage.getItem(${scriptJson(LAST_ACTIVITY_KEY)});
    } catch (error) {
      return;
    }
    var value = null;
    if (raw !== null) {
      try {
        value = JSON.parse(raw);
      } catch (error) {
        value = null;
      }
    }
    var now = Date.now();
    var live =
      (${String(sessionIsLive)})(value, now) && (${String(activityIsRecent)})(activity, now);
    if (live && initial) booted = value.uuid;
    if (live && (booted === null || value.uuid === booted)) return;
    try {
      location.replace(${scriptJson(signIn)});
    } catch (error) {
      return;
    }
    document.documentElement.style.visibility = 'hidden';
  }
  check(true);
  try {
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) check(false);
    });
  } catch (error) {
    return;
  }
})();`)
}
