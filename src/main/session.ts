import { Client, type ClientChannel, type SFTPWrapper, type Stats, type FileEntry } from 'ssh2'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { promisify } from 'node:util'
import type { Doc, Login, NameQuery } from '../shared'

const port = process.parentPort
const ssh = new Client()
let shell: ClientChannel | undefined, files: Promise<SFTPWrapper> | undefined
let verify: ((allowed: boolean) => void) | undefined
let error = '连接已关闭'
const send = (type: string, data: unknown) => port.postMessage({ type, data })
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('base64').replace(/=+$/, '')
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const limit = 2 * 1024 * 1024
function connect(p: Login) {
  let attempted = false
  let reason = ''
  let answered = false
  ssh.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
    if (!prompts.length) return finish([])
    if (
      !answered &&
      !p.key &&
      prompts.length === 1 &&
      !prompts[0].echo &&
      /(?:^|\s)(?:password|密码|口令)\s*[:：]?\s*$/i.test(prompts[0].prompt) &&
      !/otp|verification|one.time|new password|验证码/i.test(prompts[0].prompt)
    ) {
      answered = true
      return finish([p.password!])
    }
    reason = '服务器需要额外的交互验证，当前客户端不支持该验证方式。'
    finish([])
  })
  ssh.on('error', (e) => {
    error =
      e.message === 'All configured authentication methods failed'
        ? reason ||
          (p.key
            ? '认证失败。请核对用户名、私钥及服务器授权。'
            : '认证失败。请核对用户名和密码，或改用 SSH 私钥。')
        : e.message
  })
  ssh.once('close', () => {
    send('closed', error)
    setTimeout(() => process.exit(), 40)
  })
  ssh.once('ready', () => {
    p.password = undefined
    ssh.shell({ term: 'xterm-256color', rows: 30, cols: 100 }, (err, ch) => {
      if (err) {
        error = err.message
        ssh.end()
        return
      }
      shell = ch
      send('ready', '')
      ch.on('data', (data: Buffer) => send('data', Uint8Array.from(data)))
      ch.on('error', (e: Error) => {
        error = e.message
      })
      ch.on('close', () => ssh.end())
    })
  })
  ssh.connect({
    host: p.host,
    port: p.port,
    username: p.user,
    readyTimeout: 60000,
    keepaliveInterval: 15000,
    tryKeyboard: !p.key,
    authHandler(methods, partial) {
      if (!methods) return 'none'
      if (partial) reason = '服务器还需要第二种认证方式，当前客户端不支持多因素登录。'
      if (partial || attempted) return false
      attempted = true
      if (p.key && methods.includes('publickey')) return 'publickey'
      if (!p.key && methods.includes('password')) return 'password'
      if (!p.key && methods.includes('keyboard-interactive')) return 'keyboard-interactive'
      reason = p.key
        ? '服务器未提供私钥认证，请检查服务器设置。'
        : methods.includes('publickey')
          ? '服务器未提供密码认证，请选择 SSH 私钥。'
          : '服务器未提供可用的密码认证方式。'
      return false
    },
    ...(p.key
      ? { privateKey: readFileSync(p.keyPath!), passphrase: p.password || undefined }
      : { password: p.password }),
    hostVerifier: (key: Buffer, cb: (ok: boolean) => void) => {
      verify = cb
      send('host', 'SHA256:' + hash(key))
    },
  })
}
function sftp() {
  return (files ??= new Promise<SFTPWrapper>((resolve, reject) =>
    ssh.sftp((err, f) => {
      if (err) {
        files = undefined
        reject(err)
        return
      }
      f.on('error', () => {
        files = undefined
      })
      f.on('close', () => {
        files = undefined
      })
      resolve(f)
    }),
  ))
}
async function read(f: SFTPWrapper, name: string) {
  const path = await promisify(f.realpath.bind(f))(name)
  const info: Stats = await promisify(f.stat.bind(f))(path)
  if (!info.isFile() || info.size > limit) throw Error('仅能编辑不超过 2 MiB 的普通文件')
  const chunks: Buffer[] = []
  let total = 0
  const stream = f.createReadStream(path, { start: 0, end: limit })
  for await (const chunk of stream) {
    const b = Buffer.from(chunk)
    total += b.length
    if (total > limit || b.includes(0)) throw Error('文件过大或包含二进制数据')
    chunks.push(b)
  }
  const bytes = Buffer.concat(chunks)
  if (bytes.length !== info.size) throw Error('文件长度变化，请重新读取')
  const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  return { path, content, hash: hash(bytes), info }
}
const saving = new Set<string>()
async function save(f: SFTPWrapper, doc: Doc) {
  const { path, content } = doc
  if (saving.has(path)) throw Error('正在保存，请稍候')
  if (Buffer.byteLength(content) > limit || content.includes(String.fromCharCode(0)))
    throw Error('仅支持 2 MiB 内的 UTF-8 文本')
  saving.add(path)
  const tmp = posix.join(posix.dirname(path), '.xs-' + randomUUID())
  let created = false
  try {
    const old = await read(f, path)
    if (old.hash !== doc.hash || old.path !== path) throw Error('远程文件已变化，请对比最新版本后再保存')
    const { uid, gid, mode } = old.info
    if (mode & 0o7000) throw Error('为保留特殊权限，此文件只读')
    await new Promise<void>((ok, fail) =>
      f.writeFile(tmp, Buffer.from(content), { flag: 'wx', mode: 0o600 }, (e) => (e ? fail(e) : ok())),
    )
    created = true
    const check = await read(f, tmp)
    if (check.hash !== hash(Buffer.from(content))) throw Error('临时文件校验失败')
    if (check.info.uid !== uid || check.info.gid !== gid) await promisify(f.chown.bind(f))(tmp, uid, gid)
    await promisify(f.chmod.bind(f))(tmp, mode & 0o777)
    const latest = await read(f, path)
    if (
      latest.hash !== doc.hash ||
      latest.path !== path ||
      latest.info.mode !== mode ||
      latest.info.uid !== uid ||
      latest.info.gid !== gid
    )
      throw Error('远程文件或权限已变化，未覆盖')
    await promisify(f.ext_openssh_rename.bind(f))(tmp, path)
    created = false
    return { path, content, hash: check.hash }
  } finally {
    saving.delete(path)
    if (created) f.unlink(tmp, () => {})
  }
}
async function names({ kind, cwd }: NameQuery) {
  // Only fixed, read-only operations. Never evaluate input or third-party spec scripts.
  const valid = (x: string) => /^[a-zA-Z0-9_][a-zA-Z0-9_@./:+-]{0,180}$/.test(x)
  let command: string
  switch (kind) {
    case 'containers':
      command = "docker ps --format '{{.Names}}'"
      break
    case 'allContainers':
      command = "docker ps -a --format '{{.Names}}'"
      break
    case 'images':
      command = "docker image ls --format '{{.Repository}}:{{.Tag}}'"
      break
    case 'services':
      command = 'systemctl list-units --type=service --plain --no-legend --no-pager'
      break
    case 'branches':
    case 'remotes':
      if (!/^\/[a-zA-Z0-9_. /+-]{0,600}$/.test(cwd)) return []
      command =
        "git --no-pager -C '" +
        cwd +
        "' " +
        (kind === 'branches' ? "for-each-ref --format='%(refname:short)' refs/heads" : 'remote')
      break
    case 'scripts': {
      if (!posix.isAbsolute(cwd)) return []
      const { content } = await read(await sftp(), posix.join(cwd, 'package.json'))
      return Object.keys(JSON.parse(content).scripts ?? {})
        .filter(valid)
        .slice(0, 500)
    }
    default:
      return []
  }
  return new Promise<string[]>((resolve, reject) => {
    ssh.exec(command, (err, ch) => {
      if (err) return reject(err)
      let out = ''
      const timer = setTimeout(() => {
        ch.close()
        resolve([])
      }, 4000)
      ch.stderr.resume()
      ch.on('data', (b: Buffer) => {
        if (out.length < 65536) out += b.toString()
      })
      ch.on('error', reject)
      ch.on('close', () => {
        clearTimeout(timer)
        resolve(
          out
            .split(/\r?\n/)
            .map((line) => line.trim().split(/\s/)[0])
            .filter(valid)
            .slice(0, 500),
        )
      })
    })
  })
}
async function request(method: string, arg: any) {
  if (method === 'names') return names(arg)
  const f = await sftp()
  if (method === 'save') return save(f, arg)
  if (method === 'read') {
    const { path, content, hash } = await read(f, arg)
    return { path, content, hash }
  }
  if (method !== 'list') throw Error('不支持的请求')
  const path = await promisify(f.realpath.bind(f))(arg || '.')
  const entries = await new Promise<FileEntry[]>((ok, fail) =>
    f.readdir(path, (e, r) => (e ? fail(e) : ok(r))),
  )
  return {
    path,
    entries: entries
      .filter((r) => !['.', '..'].includes(r.filename) && !r.filename.includes('/'))
      .map(({ filename: name, attrs: a }) => ({
        name,
        dir: (a.mode & 0o170000) === 0o040000,
        link: (a.mode & 0o170000) === 0o120000,
        size: a.size,
      })),
  }
}
port.on('message', ({ data: m }) => {
  try {
    switch (m.type) {
      case 'start':
        connect(m.login)
        break
      case 'verify':
        verify?.(m.ok)
        verify = undefined
        break
      case 'write':
        shell?.write(m.data)
        break
      case 'resize':
        shell?.setWindow(m.rows, m.cols, 0, 0)
        break
      case 'request':
        request(m.method, m.arg).then(
          (result) => send('reply', { seq: m.seq, result }),
          (e) => send('reply', { seq: m.seq, error: message(e) }),
        )
        break
    }
  } catch (e) {
    send('closed', message(e))
    ssh.end()
  }
})
