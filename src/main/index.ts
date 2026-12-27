import { themes, resolveTheme } from '../themes'
import {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  dialog,
  utilityProcess,
  safeStorage,
  type UtilityProcess,
} from 'electron'
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Profile, Login, Connected } from '../shared'

let db: DatabaseSync,
  win: BrowserWindow,
  dirty = false
let selected: { token: string; path: string } | undefined
type Job = { resolve: (v: any) => void; reject: (e: Error) => void }
type Live = { worker: UtilityProcess; calls: Map<number, Job>; finish: (msg: string) => void }
const live = new Map<string, Live>()
let counter = 0
function load(id: string) {
  const row = db.prepare('SELECT profile,secret FROM hosts WHERE id=?').get(id)
  if (row)
    return { p: JSON.parse(String(row.profile)) as Profile, secret: row.secret as Uint8Array | null }
}
function connect(id: string, arg: Login) {
  if (
    live.has(id) ||
    !arg.host.trim() ||
    !arg.user.trim() ||
    !Number.isInteger(arg.port) ||
    arg.port < 1 ||
    arg.port > 65535
  )
    throw Error('请检查主机、端口和账号')
  const prior = load(arg.id)
  const keyPath = arg.key
    ? selected && selected.token === arg.keyToken
      ? selected.path
      : prior?.p.keyPath
    : undefined
  if (arg.key && !keyPath) throw Error('请选择私钥文件')
  const p: Profile = {
    id: prior?.p.id ?? randomUUID(),
    label: arg.label.trim() || arg.host.trim(),
    host: arg.host.trim(),
    user: arg.user.trim(),
    port: arg.port,
    key: arg.key,
    remember: arg.remember,
    keyPath,
  }
  const same =
    prior && (['host', 'port', 'user', 'keyPath', 'key'] as const).every((k) => p[k] === prior.p[k])
  let password = arg.password ?? ''
  const reuse = !password && same && prior.secret
  if (!password && !reuse && !p.key) throw Error('请输入密码')
  return new Promise<Connected>((resolve, reject) => {
    const worker = utilityProcess.fork(join(__dirname, 'session.js'), [], { serviceName: 'X-Shell SSH' })
    const calls = new Map<number, Job>()
    let ready = false,
      done = false
    function finish(reason: string) {
      if (done) return
      password = ''
      done = true
      live.delete(id)
      worker.kill()
      for (const job of calls.values()) job.reject(Error(reason))
      if (!ready) reject(Error(reason))
      else if (!win.isDestroyed()) win.webContents.send('session', { id, type: 'closed', data: reason })
    }
    live.set(id, { worker, calls, finish })
    worker.on('exit', () => finish('SSH 进程已退出'))
    worker.on('message', async ({ type, data }) => {
      if (done) return
      try {
        switch (type) {
          case 'host': {
            const address = p.host + ':' + p.port
            let known = db.prepare('SELECT fp FROM fingerprints WHERE address=?').get(address)
            if (known && known.fp !== data) {
              finish('服务器指纹已变化，已阻止连接。请独立核对服务器身份。')
              return
            }
            if (!known) {
              const result = await dialog.showMessageBox(win, {
                type: 'warning',
                title: '验证服务器身份',
                message: '首次连接 ' + address,
                detail: '请与服务器管理员核对指纹后再信任。' + String.fromCharCode(10) + data,
                buttons: ['取消', '信任并连接'],
                cancelId: 0,
                defaultId: 0,
              })
              if (done) return
              if (result.response !== 1) {
                finish('已取消信任')
                return
              }
              db.prepare('INSERT OR IGNORE INTO fingerprints VALUES (?,?)').run(address, data)
              known = db.prepare('SELECT fp FROM fingerprints WHERE address=?').get(address)
            }
            worker.postMessage({ type: 'verify', ok: known?.fp === data })
            break
          }
          case 'ready': {
            // A local storage failure must not tear down an authenticated shell.
            let warning: string | undefined
            let secret: Buffer | null = null
            if (p.remember && password) {
              try {
                if (!(await safeStorage.isAsyncEncryptionAvailable())) throw Error()
                if (done) return
                secret = await safeStorage.encryptStringAsync(password)
              } catch {
                warning = 'SSH 已连接。本机加密不可用，口令未保存。'
              }
              if (done) return
            }
            password = ''
            p.remember = secret !== null
            try {
              db.prepare('INSERT OR REPLACE INTO hosts VALUES(?,?,?)').run(
                p.id,
                JSON.stringify(p),
                secret,
              )
            } catch {
              warning = 'SSH 已连接。写入本地连接记录失败，原记录未更新。'
            }
            ready = true
            resolve({ profile: p, warning })
            break
          }
          case 'closed':
            finish(
              !ready && reuse && String(data).startsWith('认证失败')
                ? '已保存的口令未通过认证。请重新输入口令。'
                : data,
            )
            break
          case 'data':
            win.webContents.send('session', { id, type, data })
            break
          case 'reply': {
            const job = calls.get(data.seq)
            calls.delete(data.seq)
            if (data.error) job?.reject(Error(data.error))
            else job?.resolve(data.result)
          }
        }
      } catch (e) {
        finish(String(e))
      }
    })
    async function start() {
      if (reuse) {
        try {
          const decoded = await safeStorage.decryptStringAsync(Buffer.from(reuse))
          if (done) return
          password = decoded.result
        } catch {
          finish('无法解密原口令。请重新输入，连接成功后可更新保存的口令。')
          return
        }
      }
      worker.postMessage({ type: 'start', login: { ...p, password } })
      if (!p.remember) password = ''
    }
    void start().catch((e) => finish(String(e)))
  })
}

const figDir = join(__dirname, '../fig')
let figIndex: Record<string, number> | undefined
async function fig(name: string) {
  const index = (figIndex ??= JSON.parse(await readFile(join(figDir, 'index.json'), 'utf8')) as Record<
    string,
    number
  >)
  if (!name)
    return { names: Object.keys(index).filter((k) => !k.includes('/') && /^[a-zA-Z0-9]/.test(k)) }
  if (!Object.hasOwn(index, name)) return null
  return JSON.parse(await readFile(join(figDir, index[name] + '.json'), 'utf8'))
}
app.whenReady().then(() => {
  db = new DatabaseSync(join(app.getPath('userData'), 'connections.sqlite'))
  db.exec(
    'CREATE TABLE IF NOT EXISTS hosts(id TEXT PRIMARY KEY,profile TEXT,secret BLOB); CREATE TABLE IF NOT EXISTS fingerprints(address TEXT PRIMARY KEY,fp TEXT)',
  )
  const { width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize
  const minWidth = Math.min(810, width),
    minHeight = Math.min(540, height)
  win = new BrowserWindow({
    width: Math.max(minWidth, Math.min(960, Math.floor(width * 0.88))),
    height: Math.max(minHeight, Math.min(620, Math.floor(height * 0.9))),
    minWidth,
    minHeight,
    title: 'X-Shell',
    backgroundColor: themes.onyx.bg,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: themes.onyx.base, symbolColor: themes.onyx.sub, height: 42 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.setMenu(null)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false))
  win.on('close', (e) => {
    if (
      dirty &&
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: '还有未保存的远程文件，确定退出？',
        buttons: ['继续编辑', '丢弃并退出'],
        cancelId: 0,
      }) !== 1
    )
      e.preventDefault()
  })
  ipcMain.handle('request', async (e, method, id, arg) => {
    if (e.senderFrame !== win.webContents.mainFrame) throw Error('无效请求')
    switch (method) {
      case 'fig':
        return fig(id)
      case 'theme': {
        const colors = themes[resolveTheme(id)]
        win.setTitleBarOverlay({ color: colors.base, symbolColor: colors.sub })
        win.setBackgroundColor(colors.bg)
        return
      }
      case 'profiles':
        return db
          .prepare('SELECT profile FROM hosts ORDER BY rowid DESC')
          .all()
          .map((r) => JSON.parse(String(r.profile)))
      case 'remove':
        db.prepare('DELETE FROM hosts WHERE id=?').run(id)
        return
      case 'selectKey': {
        const choice = await dialog.showOpenDialog(win, {
          title: '选择 SSH 私钥',
          properties: ['openFile'],
        })
        if (choice.canceled) return null
        selected = { token: randomUUID(), path: choice.filePaths[0] }
        return selected
      }
      case 'connect':
        return connect(id, arg)
      case 'close':
        live.get(id)?.finish('连接已断开')
        return
      case 'list':
      case 'read':
      case 'save':
      case 'names': {
        const ctx = live.get(id)
        if (!ctx) throw Error('未连接')
        return new Promise((resolve, reject) => {
          const seq = ++counter
          ctx.calls.set(seq, { resolve, reject })
          ctx.worker.postMessage({ type: 'request', seq, method, arg })
        })
      }
      default:
        throw Error('无效操作')
    }
  })
  ipcMain.on('dirty', (e, b) => {
    if (e.senderFrame === win.webContents.mainFrame) dirty = !!b
  })
  ipcMain.on('input', (e, id, data) => {
    if (e.senderFrame === win.webContents.mainFrame)
      live.get(id)?.worker.postMessage({ type: 'write', data })
  })
  ipcMain.on('resize', (e, id, cols, rows) => {
    if (e.senderFrame === win.webContents.mainFrame)
      live.get(id)?.worker.postMessage({ type: 'resize', cols, rows })
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL)
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
})
app.on('window-all-closed', () => {
  for (const ctx of live.values()) ctx.finish('退出')
  db.close()
  app.quit()
})
