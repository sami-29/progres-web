# Reporting a security problem

Progres handles a student's university password, so a real vulnerability matters more here than in a typical side project.

If you find one, write to **sami@samibentaleb.com** instead of opening a public issue. Say what you did, what happened, and how someone else could repeat it. A proof of concept helps but a clear description is enough.

I answer within a few days. If the report holds up, I fix it and credit you in the commit unless you would rather stay anonymous. If it does not, I will tell you what I found.

## What is in scope

- The proxy in `apps/web/src/server/proxy.ts`: an allowlisted request escaping the allowlist, a response leaking the session token, a write accepted from a foreign `Origin`, or a way to make the proxy forward a password somewhere it should not go.
- The session layer: the `__Host-progres_session` cookie becoming readable by page scripts, a token surviving sign-out, or the idle end failing to end the session.
- Anything that lets the app change a student's university, speciality or password, or write to their record beyond the one grade-appeal route the allowlist carries.
- The phone app's keychain handling and its offline cache.

## What is not

- MESRS's own servers. Report those to the ministry; this project cannot patch them.
- Findings that need the victim's device to be already compromised.
- Missing hardening headers with no demonstrated impact, and version disclosure.
- Rate limiting on MESRS's own endpoints.

## The design you are testing against

`README.md` states what the proxy stores and where the session lives, and `docs/adr/` records why each decision went that way. A report that shows those claims are wrong is the most valuable kind. Please do not test against other people's accounts: use your own, or demo mode, which touches no real data.
