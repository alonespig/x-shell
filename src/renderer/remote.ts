import type { Listing, QueryKind } from '../shared'
import type { Hint } from './catalog'
import type { options } from './options'
import type { FigResult } from './fig'

const shell = window.shell
const providers: [RegExp, QueryKind][] = [
  [/^git (?:checkout|switch|merge|rebase|branch -d) /, 'branches'],
  [/^git (?:pull|push|fetch) /, 'remotes'],
  [/^(?:npm|pnpm|yarn) (?:run|run-script) /, 'scripts'],
  [/^docker (?:exec(?: -[it]{1,2})?|restart|stop|stats|top) /, 'containers'],
  [/^docker (?:inspect|start|container start) /, 'allContainers'],
  [/^docker (?:run|image inspect|history) /, 'images'],
  [/^systemctl (?:restart|reload|start|stop|enable|disable|is-active) /, 'services'],
]
const labels: Record<QueryKind, string> = {
  containers: '运行中容器',
  allContainers: '容器',
  images: '服务器镜像',
  branches: 'Git 分支',
  remotes: 'Git 远端',
  services: '系统服务',
  scripts: '项目脚本',
}
function quote(name: string) {
  return /^[a-zA-Z0-9_@+./:-]+$/.test(name) ? name : "'" + name.replaceAll("'", "'\\''") + "'"
}

export function remoteSuggestions(id: string) {
  const cache = new Map<string, { time: number; items: string[] }>()
  const pending = new Map<string, Promise<string[]>>()
  const directories = new Map<string, { time: number; data: Listing }>()
  return function dynamic(
    dir: { folder: Listing; home: string },
    fig: FigResult,
    input: string,
    cwd: string,
    context: ReturnType<typeof options>,
  ): { rows: Hint[] } | { load: () => Promise<Hint[]> } {
    const sudo = input.startsWith('sudo ') ? 'sudo ' : ''
    const cmd = input.slice(sudo.length)
    const file =
      /^((?:cd|cat|ls|less|tail|vim|nano|head|stat|du) (?:-[\w]+ (?:\d+ )?)?)([\w@+./:~-]*)$/.exec(cmd)
    const { folder, home } = dir
    const current = cwd.startsWith('/')
      ? cwd
      : cwd === '~' || cwd.startsWith('~/')
        ? home + cwd.slice(1)
        : home || folder.path
    const last = cmd.split(' ').at(-1)!
    const provider = providers.find(
      ([pattern]) => pattern.test(cmd) && !cmd.replace(pattern, '').includes(' '),
    )
    const extraPath =
      !provider && !context.target && fig.path && /^[\w@+./:~-]*$/.test(last) && !last.startsWith('-')
    if ((file && !last.startsWith('-')) || extraPath) {
      const typed = last,
        base = typed.slice(0, typed.lastIndexOf('/') + 1)
      if (!home && (cwd.startsWith('~') || base.startsWith('~/'))) return { rows: [] }
      const path = base.startsWith('/')
        ? base
        : base.startsWith('~/')
          ? home + base.slice(1)
          : current.replace(/\/+$/, '') + '/' + base
      if (!path.startsWith('/') || /[\x00-\x1f\x7f]/.test(path)) return { rows: [] }
      const key = path.replace(/\/+$/, '') || '/'
      const prefix = typed.slice(base.length)
      const matches = (data: Listing): Hint[] =>
        data.entries
          .filter(
            (e) =>
              e.name.startsWith(prefix) &&
              (!(cmd.startsWith('cd ') || fig.path === 'folders') || e.dir) &&
              !e.link &&
              !/[\x00-\x1f\x7f]/.test(e.name) &&
              (!e.name.startsWith('.') || prefix.startsWith('.')),
          )
          .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
          .slice(0, 12)
          .map((e) => [
            input + quote(e.name.slice(prefix.length) + (e.dir ? '/' : '')),
            e.dir ? '远程目录' : '远程文件',
          ])
      if (key === folder.path && folder.entries.length) return { rows: matches(folder) }
      const cached = directories.get(key)
      if (cached && Date.now() - cached.time < 3000) return { rows: matches(cached.data) }
      return {
        load: async () => {
          const data = await shell.call('list', id, key)
          if (directories.size >= 8) directories.clear()
          directories.set(key, { time: Date.now(), data })
          return matches(data)
        },
      }
    }

    const kind = provider?.[1] ?? context.target
    const prefix = provider ? last : context.prefix
    if (!kind || prefix === undefined || !/^[\w@.:/+~-]*$/.test(prefix) || prefix.startsWith('-'))
      return { rows: [] }
    const scope = ['branches', 'remotes', 'scripts'].includes(kind) ? current : ''
    const key = kind + ':' + scope
    const start = input.slice(0, input.length - prefix.length)
    const matches = (items: string[]): Hint[] =>
      items
        .filter((n) => n.startsWith(prefix))
        .slice(0, 10)
        .map((n) => [start + n + (cmd.startsWith('docker exec') ? ' sh' : ''), labels[kind]])
    const entry = cache.get(key)
    if (entry && Date.now() - entry.time < 15000) return { rows: matches(entry.items) }
    return {
      load: async () => {
        let request = pending.get(key)
        if (!request) {
          request = shell
            .call('names', id, { kind, cwd: scope })
            .then((items) => {
              if (cache.size >= 48) cache.clear()
              cache.set(key, { time: Date.now(), items })
              return items
            })
            .finally(() => pending.delete(key))
          pending.set(key, request)
        }
        return matches(await request)
      },
    }
  }
}
