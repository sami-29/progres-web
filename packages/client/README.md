# @progres/client

Transport, auth strategies, branded ids, domain models and wire normalisation. Platform-neutral:
the web proxy and the Expo app both import it.

## The contract is the source

`openapi/mesrs.openapi.yaml` is the authored truth for the MESRS student surface. Every operation
carries an evidence level (`verified`, `inferred`, `unverified`).

Generated from it, and never edited by hand:

| File | Contents |
|---|---|
| `src/generated/mesrs.ts` | Wire types (`openapi-typescript`) |
| `src/generated/allowlist.ts` | Upstream origin, method-and-path allowlist, per-route evidence and rate-limit bucket |
| `openapi/operations.md` | The review table: every operation with its evidence level |

```sh
pnpm --filter @progres/client generate        # rewrite the generated files
pnpm --filter @progres/client check:generated # fail if any is stale
pnpm --filter @progres/client lint            # Redocly plus the evidence/servers rules
```

## One rename, one empty case

The contract keeps upstream wire names verbatim. `src/domain/normalize.ts` is the only place they
are renamed. Below that seam an absent, `null`, empty-string or missing payload is `null`, never
three different empty values. Array endpoints that answer zero or one row (`/annuel/bilan`,
`/quitus`) are read through `single`. The discharge's five `sit_*` flags keep their keys as the five
domain levels.
