import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export function settings(template) {
  return template.replace(/^(APP_PASSWORD|DB_PASSWORD|MYSQL_ROOT_PASSWORD)=$/gm,
    (_, key) => key + '=' + randomBytes(24).toString('base64url'))
}

export async function init(root = new URL('../', import.meta.url)) {
  const template = await readFile(new URL('.env.example', root), 'utf8')
  const config = settings(template.replaceAll('\r\n', '\n'))
  await writeFile(new URL('.env', root), config, { flag: 'wx', mode: 0o600 })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await init()
    console.log('已创建 .env。请在本机查看 APP_PASSWORD 登录，不要上传或分享这个文件。')
  } catch (error) {
    console.error(error.code === 'EEXIST' ? '.env 已存在，未覆盖。' : '创建 .env 失败，请检查权限和配置模板。')
    process.exitCode = 1
  }
}
