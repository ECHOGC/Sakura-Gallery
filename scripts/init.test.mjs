import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'
import { init } from './init.mjs'

test('independent credentials, offline defaults and no overwrite', async t => {
  const tmp = await mkdtemp(join(tmpdir(), 'sakura-init-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  await copyFile(new URL('../.env.example', import.meta.url), join(tmp, '.env.example'))
  const root = pathToFileURL(tmp + '/')
  await init(root)
  const env = parseEnv(await readFile(new URL('.env', root), 'utf8'))
  const values = [env.APP_PASSWORD, env.DB_PASSWORD, env.MYSQL_ROOT_PASSWORD]
  assert.ok(values.every(value => /^[A-Za-z0-9_-]{32}$/.test(value)))
  assert.equal(new Set(values).size, 3)
  assert.equal(env.AI_ENABLED, 'false')
  assert.equal(env.BIND_ADDRESS, '127.0.0.1')
  await assert.rejects(init(root), { code: 'EEXIST' })
})
