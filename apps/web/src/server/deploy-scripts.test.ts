import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../../../..')
const DEPLOY = join(ROOT, 'scripts/deploy-web.sh')
const SERVE = join(ROOT, 'scripts/serve-web.sh')
const FAKE_BUILD = join(ROOT, 'apps/web/src/server/fixtures/fake-build.sh')

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'progres-deploy-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const run = (script: string, env: Record<string, string>) =>
  spawnSync('bash', [script], {
    env: { PATH: process.env.PATH ?? '', HOME: dir, ...env },
    encoding: 'utf8',
    timeout: 60_000,
  })

const deploy = (extra: Record<string, string> = {}) =>
  run(DEPLOY, { DEPLOY_DIR: dir, BUILD_CMD: FAKE_BUILD, RESTART: '0', ...extra })

const current = () => readlinkSync(join(dir, 'current'))
const releases = () => (existsSync(join(dir, 'releases')) ? readdirSync(join(dir, 'releases')) : [])

describe('deploy-web.sh', () => {
  it('builds a release, validates it and points current at it', () => {
    const result = deploy()
    expect(result.status, result.stderr + result.stdout).toBe(0)
    expect(releases()).toHaveLength(1)
    expect(current()).toBe(join(dir, 'releases', releases()[0] as string))
    expect(existsSync(join(dir, 'current/server/entry.mjs'))).toBe(true)
  })

  it('keeps the previous build serving when the build fails', () => {
    expect(deploy().status).toBe(0)
    const before = current()

    const result = deploy({ BUILD_CMD: 'false' })

    expect(result.status).not.toBe(0)
    expect(current()).toBe(before)
    expect(releases()).toHaveLength(1)
  })

  it('keeps the previous build serving when validation fails', () => {
    expect(deploy().status).toBe(0)
    const before = current()

    const result = deploy({ FAKE_BROKEN: '1' })

    expect(result.status).not.toBe(0)
    expect(current()).toBe(before)
    expect(releases()).toHaveLength(1)
  })

  it('keeps the previous build serving when the grade-detail page is missing', () => {
    expect(deploy().status).toBe(0)
    const before = current()

    const result = deploy({ FAKE_BROKEN_DETAIL: '1' })

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('notes-detail')
    expect(current()).toBe(before)
  })

  it('refuses to run beside another deploy and leaves the serving release alone', () => {
    expect(deploy().status).toBe(0)
    const before = current()
    const holder = spawn('flock', [join(dir, '.deploy.lock'), 'sleep', '30'])
    spawnSync('sleep', ['0.5'])
    try {
      const result = deploy()
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('another deploy is running')
      expect(current()).toBe(before)
      expect(releases()).toHaveLength(1)
    } finally {
      holder.kill()
    }
  })

  it('does not switch when the first release fails', () => {
    const result = deploy({ FAKE_BROKEN: '1' })
    expect(result.status).not.toBe(0)
    expect(existsSync(join(dir, 'current'))).toBe(false)
  })
})

describe('serve-web.sh', () => {
  it('serves the current build for the public origin with dev origins off, without building', () => {
    expect(deploy().status).toBe(0)
    const out = join(dir, 'env.json')

    const result = run(SERVE, {
      DEPLOY_DIR: dir,
      FAKE_ENV_OUT: out,
      PROGRES_DEV_ORIGINS: '1',
      BUILD_CMD: 'false',
    })

    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual({
      origin: 'https://progres.samibentaleb.com',
      dev: null,
      host: '127.0.0.1',
      port: '4321',
    })
    expect(releases()).toHaveLength(1)
  })

  it('refuses to start when nothing has been deployed', () => {
    const result = run(SERVE, { DEPLOY_DIR: dir })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('deploy-web.sh')
  })
})
