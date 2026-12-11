# The proxy and contract use progres.mesrs.dz alone, and the quittance route is dropped

The official app sends all student data and auth traffic to `api-webetu.mesrs.dz`, and the captured Quitus shape comes from that host. `progres.mesrs.dz` resolves to the same server, so the proxy allowlist and the OpenAPI contract name one host only.

**Amended 2026-12-01:** that host is now `progres.mesrs.dz`. The two names reach the same server but are not treated the same: MESRS refuses `api-webetu.mesrs.dz` requests (HTTP/2 `REFUSED_STREAM`, seen by us as a 502 `upstream_unreachable` on every sign-in) unless the user agent is the official app's `okhttp`, while `progres.mesrs.dz` answers the same paths for any agent. The proxy and the mobile app now call `progres.mesrs.dz`, and the proxy names itself with a fixed `ProgresWeb/1` user agent. It never imitates the official app's agent and never forwards the browser's. The `quittance.mesrs.dz` route is removed: that host did not resolve from a home connection on 2026-10-28, its discharge data is already captured on `api-webetu.mesrs.dz`, and the proxy should not attach a Credential to a host it cannot verify. The official app still calls the legacy host, so this is revisited if a capture shows that call returns data the new endpoint lacks. This amends ADR 0001 and ADR 0003.

## Considered Options

- **Keep the quittance route, attaching the Credential, until the host is checked from another network.** Rejected: it sends a Credential to a destination nobody has verified, for data the Quitus screen does not need.
- **Allowlist both hosts.** Rejected: the second name adds nothing, because it resolves to the same server.

## Resource ownership

The Credential is a student's own token, but a path can still name a resource that belongs to
someone else. The proxy compares the `{uuid}` segment of every authenticated allowlisted path
with the `uuid` claim of the session token and answers **404** — the same status and empty body as
an unknown path — when they differ, before anything reaches MESRS. That removes the probing
oracle: a student cannot use our cookie-attached proxy to ask whether another `uuid` exists.

`{diaId}` (and `{yearId}`) cannot be checked locally: the token carries no enrolment list, and
the proxy is stateless by design. The residual, recorded rather than implied, is that the proxy
forwards a `diaId` supplied in the path with the student's own Credential, and **we have not
verified that MESRS scopes that enrolment to the caller**. If a capture shows it does not, this
finding becomes High and the fix has to be a local enrolment check (a read of the student's own
`/dias` cached at the edge/isolate, or an upstream ownership read) rather than an allowlist
change. Until then the `{uuid}` check at least prevents the easy cross-account probe.

The check also depends on the token still carrying a `uuid` claim in the payload. A token that is
readable but has no such claim is left to upstream rather than 404ed, because failing closed there
would sign every student out the moment MESRS changed the claim name. That is a second residual:
if the live token ever omits `uuid`, ownership silently stops being checked. A capture of a real
login token is the check that would remove this doubt.
