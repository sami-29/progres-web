import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import openapiTS, { astToString } from 'openapi-typescript'
import { parse } from 'yaml'

const packageRoot = new URL('../', import.meta.url)
const contractPath = new URL('openapi/mesrs.openapi.yaml', packageRoot)
const checkOnly = process.argv.includes('--check')

const EXPECTED_ORIGIN = 'https://progres.mesrs.dz'
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']

const HEADER = `/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Source: openapi/mesrs.openapi.yaml
 * Regenerate: pnpm --filter @progres/client generate
 */
`

const MARKDOWN_HEADER = `<!--
  GENERATED FILE — DO NOT EDIT.
  Source: openapi/mesrs.openapi.yaml
  Regenerate: pnpm --filter @progres/client generate
-->
`

const escapeString = (value) => JSON.stringify(value)

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const UUID_SEGMENT =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const INTEGER_SEGMENT = '[0-9]+'
// One RFC 3986 path segment, starting alphanumeric so `.`, `..` and a literal `{param}`
// cannot stand in for a value; an encoded separator inside it is refused too.
const TOKEN_SEGMENT = "[A-Za-z0-9](?:(?!%(?:2[fF]|5[cC]))[A-Za-z0-9._~%!$&'()*+,;=:@-])*"

const resolveRef = (contract, ref) => {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) {
    throw new Error(`Unsupported parameter reference ${JSON.stringify(ref)}`)
  }
  return ref
    .slice(2)
    .split('/')
    .reduce((node, key) => node?.[key], contract)
}

const pathParameters = (contract, item, operation) => {
  const schemas = new Map()
  for (const parameter of [...(item.parameters ?? []), ...(operation.parameters ?? [])]) {
    const resolved = parameter.$ref ? resolveRef(contract, parameter.$ref) : parameter
    if (resolved?.in !== 'path') continue
    schemas.set(resolved.name, resolved.schema ?? {})
  }
  return schemas
}

const segmentSource = (template, name, schema) => {
  if (schema.format === 'uuid') return UUID_SEGMENT
  if (schema.type === 'integer') return INTEGER_SEGMENT
  if (schema.type === 'string') return TOKEN_SEGMENT
  throw new Error(
    `Parameter ${name} in ${template} must declare a uuid, integer or string schema; got ${JSON.stringify(schema)}`,
  )
}

const templateToPatternSource = (template, schemas) => {
  const source = template
    .split(/(\{[^{}]+\})/)
    .map((piece) => {
      if (!piece.startsWith('{')) return escapeRegex(piece)
      const name = piece.slice(1, -1)
      const schema = schemas.get(name)
      if (schema === undefined) {
        throw new Error(`Parameter ${name} is used by ${template} but not declared as a path parameter`)
      }
      return segmentSource(template, name, schema)
    })
    .join('')
  return `^${source}$`.replaceAll('/', '\\/')
}

const readContract = async () => parse(await readFile(contractPath, 'utf8'))

const generateTypes = async () => {
  const ast = await openapiTS(contractPath)
  return `${HEADER}\n${astToString(ast).trim()}\n`
}

const generateAllowlist = (contract) => {
  const origins = (contract.servers ?? []).map((server) => server.url)
  if (origins.length !== 1 || origins[0] !== EXPECTED_ORIGIN) {
    throw new Error(
      `The contract must name exactly one server, ${EXPECTED_ORIGIN} (ADR 0007); got ${JSON.stringify(origins)}`,
    )
  }

  const routes = []
  for (const [template, item] of Object.entries(contract.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const operation = item[method]
      if (!operation) continue
      routes.push({
        method: method.toUpperCase(),
        template,
        pattern: templateToPatternSource(template, pathParameters(contract, item, operation)),
        operationId: operation.operationId,
        evidence: operation['x-evidence'],
        rateLimit: operation['x-rate-limit'] ?? null,
        authenticated: (operation.security ?? contract.security ?? []).length > 0,
      })
    }
  }

  const routeLines = routes.map(
    (route) => `  {
    method: ${escapeString(route.method)},
    template: ${escapeString(route.template)},
    pattern: /${route.pattern}/,
    operationId: ${escapeString(route.operationId)},
    evidence: ${escapeString(route.evidence)},
    rateLimit: ${route.rateLimit === null ? 'null' : escapeString(route.rateLimit)},
    authenticated: ${route.authenticated},
  },`,
  )

  return `${HEADER}
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'TRACE'

export type Evidence = 'verified' | 'inferred' | 'unverified'

export type RateLimitBucket = 'login'

export interface AllowedRoute {
  readonly method: HttpMethod
  readonly template: string
  readonly pattern: RegExp
  readonly operationId: string
  readonly evidence: Evidence
  readonly rateLimit: RateLimitBucket | null
  /** Whether the contract requires the Credential for this operation. */
  readonly authenticated: boolean
}

/** The upstream origins named by the contract. ADR 0007 allows exactly one. */
export const UPSTREAM_ORIGIN = ${escapeString(origins[0])} as const

export const UPSTREAM_HOST = ${escapeString(new URL(origins[0]).host)} as const

/** Every method-and-path pair the web proxy may forward. Everything else is not found. */
export const ALLOWED_ROUTES: readonly AllowedRoute[] = [
${routeLines.join('\n')}
]
`
}

const generateOperationsTable = (contract) => {
  const rows = []
  const counts = { verified: 0, inferred: 0, unverified: 0 }
  for (const [template, item] of Object.entries(contract.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const operation = item[method]
      if (!operation) continue
      const evidence = operation['x-evidence']
      counts[evidence] += 1
      rows.push(
        `| \`${method.toUpperCase()}\` | \`${template}\` | \`${operation.operationId}\` | ${operation.summary ?? ''} | ${evidence} |`,
      )
    }
  }

  return `${MARKDOWN_HEADER}
# MESRS operations and their evidence

${rows.length} operations: ${counts.verified} verified, ${counts.inferred} inferred, ${counts.unverified} unverified.
Generated from \`openapi/mesrs.openapi.yaml\`; do not edit by hand.

| Method | Path | Operation | Summary | Evidence |
|---|---|---|---|---|
${rows.join('\n')}
`
}

const emit = async (relativePath, contents) => {
  const path = new URL(relativePath, packageRoot)
  if (checkOnly) {
    const current = await readFile(path, 'utf8')
    if (current !== contents) throw new Error(`${relativePath} is out of date; run the generator`)
  } else {
    await writeFile(path, contents)
  }
}

const contract = await readContract()

await emit('src/generated/mesrs.ts', await generateTypes())
await emit('src/generated/allowlist.ts', generateAllowlist(contract))
await emit('openapi/operations.md', generateOperationsTable(contract))
