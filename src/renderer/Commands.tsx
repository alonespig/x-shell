import { useEffect, useRef, useState } from 'react'
import { ArrowEnterLeft20Regular, ChevronRight16Regular, History16Regular } from '@fluentui/react-icons'
import type { Listing } from '../shared'

type Hint = [string, string]
const catalog: Hint[] = [
  ['docker ps', '运行中的容器'],
  ['docker logs ', '查看容器日志'],
  ['docker compose ', '项目服务管理'],
  ['docker exec -it ', '进入容器'],
  ['docker images', '列出本地镜像'],
  ['docker stats', '实时资源占用'],
  ['docker inspect ', '查看容器详情'],
  ['docker compose ps', '查看项目容器状态'],
  ['docker compose logs -f', '持续跟踪服务日志'],
  ['docker compose logs --tail 80', '最近 80 行日志'],
  ['docker compose logs --since 10m', '最近 10 分钟的日志'],
  ['docker compose logs -t', '显示时间戳'],
  ['docker compose up -d', '后台部署服务'],
  ['docker compose up -d --build', '重新构建并启动'],
  ['docker compose config', '检查合并后的配置'],
  ['docker compose pull', '拉取镜像'],
  ['docker compose restart', '重启项目服务'],
  ['docker ps -a', '包含已停止的容器'],
  ['docker ps -q', '只显示 ID'],
  ['docker ps --no-trunc', '显示完整信息'],
  ['docker logs -f ', '实时跟踪容器日志'],
  ['docker logs --tail 100 ', '最近 100 行日志'],
  ['docker restart ', '重启容器'],
  ['git status -sb', '当前分支与变更'],
  ['git pull --ff-only', '仅允许快进更新'],
  ['git log --oneline -10', '最近 10 次提交'],
  ['git diff', '查看改动'],
  ['git branch -a', '列出分支'],
  ['systemctl status ', '服务状态'],
  ['systemctl restart ', '重启服务'],
  ['systemctl reload ', '重载服务配置'],
  ['systemctl list-units --type=service', '列出服务'],
  ['journalctl -u ', '按服务查看日志'],
  ['journalctl -f', '跟踪系统日志'],
  ['nginx -t', '检查 Nginx 配置'],
  ['nginx -s reload', '重新加载配置'],
  ['ls -lah', '详细列表及隐藏文件'],
  ['ls -lt', '按修改时间排列'],
  ['cd ', '切换目录'],
  ['cat ', '查看文件'],
  ['tail -f ', '实时跟踪日志'],
  ['tail -n 100 ', '最后 100 行'],
  ['less ', '分页查看文件'],
  ['vim ', '编辑文件'],
  ['pwd', '当前目录'],
  ['df -h', '查看磁盘用量'],
  ['du -sh *', '各项目大小'],
  ['free -h', '内存用量'],
  ['ss -lntp', '监听端口'],
  ['ps aux', '进程列表'],
  ['top', '实时进程'],
  ['uname -a', '内核信息'],
  ['uptime', '运行时间'],
  ['whoami', '当前用户'],
  ['clear', '清空终端'],
  ['npm ci', '按锁文件安装'],
  ['npm run build', '构建项目'],
  ['pm2 list', '查看进程'],
  ['pm2 logs', '查看应用日志'],
]
export function quote(path: string) {
  return /^[a-zA-Z0-9_@+./:-]+$/.test(path) ? path : "'" + path.replaceAll("'", "'\\''") + "'"
}
const call = window.shell.call
export function Commands({
  id,
  folder,
  send,
  focus,
  online,
}: {
  id: string
  folder: Listing
  send: (s: string) => void
  focus: () => void
  online: boolean
}) {
  const [value, set] = useState(''),
    [pos, select] = useState(0),
    [hide, close] = useState(false),
    [extra, more] = useState<Hint[]>([]),
    [history, push] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null),
    cache = useRef(new Map<string, { time: number; items: string[] }>())
  const [focused, active] = useState(false)
  const sudo = value.startsWith('sudo ') ? 'sudo ' : ''
  const prefix = value.slice(sudo.length)
  useEffect(() => {
    let alive = true
    more([])
    const timer = setTimeout(async () => {
      try {
        const file =
          /^((?:cd|cat|ls|less|tail|vim|nano|head|stat|du|mkdir) (?:-[\w]+ (?:\d+ )?)?)([^ ]*)$/.exec(
            prefix,
          )
        if (file) {
          const typedDir = file[2].slice(0, file[2].lastIndexOf('/') + 1)
          const dir = typedDir.startsWith('/')
            ? typedDir
            : typedDir
              ? folder.path + '/' + typedDir
              : folder.path
          if (!dir) return
          const data = dir === folder.path ? folder : await call('list', id, dir)
          const start = file[2].split('/').pop()!
          if (/[\x00-\x1f\x7f]/.test(data.path)) return
          const rows: Hint[] = data.entries
            .filter(
              (e) =>
                e.name.startsWith(start) &&
                (!prefix.startsWith('cd ') || e.dir) &&
                !/[\x00-\x1f\x7f]/.test(e.name),
            )
            .slice(0, 15)
            .map((e) => [
              sudo +
                file[1] +
                quote((data.path === '/' ? '' : data.path) + '/' + e.name + (e.dir ? '/' : '')),
              e.dir ? '远程目录' : '远程文件',
            ])
          if (alive) more(rows)
          return
        }
        const dyn =
          /^(docker (?:logs (?:-f |--tail \d+ )?|exec -it |inspect |restart )|systemctl (?:status|restart|reload) |journalctl -u )([\w@.-]*)$/.exec(
            prefix,
          )
        if (!dyn) return
        const kind = prefix.startsWith('docker') ? 'containers' : 'services'
        let entry = cache.current.get(kind)
        if (!entry || Date.now() - entry.time > 15000) {
          entry = { time: Date.now(), items: await call('names', id, kind) }
          cache.current.set(kind, entry)
        }
        if (alive)
          more(
            entry.items
              .filter((n) => n.startsWith(dyn[2]))
              .map((n) => [
                sudo + dyn[1] + n + (prefix.startsWith('docker exec') ? ' sh' : ''),
                kind === 'containers' ? '正在运行的容器' : '远程服务',
              ]),
          )
      } catch {
        /* Remote completion is optional. */
      }
    }, 220)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [value, id, folder])
  const matches: Hint[] = [
    ...history.filter((c) => c.startsWith(value)).map((c) => [c, '本次会话'] as Hint),
    ...extra,
    ...catalog
      .filter(([cmd]) => prefix && cmd.startsWith(prefix))
      .map(([cmd, h]) => [sudo + cmd, h] as Hint),
  ]
  const seen = new Set<string>()
  const visible =
    hide || !focused
      ? []
      : matches.filter(([c]) => c !== value && !seen.has(c) && seen.add(c)).slice(0, 7)
  const chosen = visible[pos] ?? visible[0]
  function accept(cmd: string) {
    set(cmd)
    select(0)
    close(!cmd.endsWith(' ') && !cmd.endsWith('/'))
    input.current?.focus()
  }
  function run() {
    if (!value.trim() || !online || /[\x00-\x1f\x7f]/.test(value)) return
    if (!/password|secret|token|passwd|api.key|authorization|=|--key| -p\S/i.test(value))
      push([value, ...history.filter((x) => x !== value)].slice(0, 80))
    send(value + '\r')
    set('')
    select(0)
    close(true)
    focus()
  }
  return (
    <div className="command">
      {visible.length > 0 && (
        <div className="hints" role="listbox" aria-label="命令提示">
          {visible.map((r, i) => (
            <button
              key={r[0]}
              role="option"
              aria-selected={chosen === r}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => select(i)}
              onClick={() => accept(r[0])}
            >
              {r[1] === '本次会话' ? <History16Regular /> : <ChevronRight16Regular />}
              <code>
                {r[0].startsWith(value) ? (
                  <>
                    <span>{value}</span>
                    {r[0].slice(value.length)}
                  </>
                ) : (
                  r[0]
                )}
              </code>
              <small>{r[1]}</small>
              <kbd>{r === chosen ? 'Tab' : ''}</kbd>
            </button>
          ))}
        </div>
      )}
      <ChevronRight16Regular />
      <input
        ref={input}
        spellCheck={false}
        value={value}
        disabled={!online}
        aria-label="命令输入"
        placeholder="输入命令，Tab 补全，Enter 发送  ·  Ctrl+K"
        onChange={(e) => {
          set(e.target.value)
          close(false)
          select(0)
        }}
        onFocus={() => {
          active(true)
          close(false)
        }}
        onBlur={() => active(false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            close(true)
            focus()
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            run()
          }
          if (e.key === 'Tab' && chosen && !e.shiftKey) {
            e.preventDefault()
            accept(chosen[0])
          }
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault()
            if (hide) {
              close(false)
              select(0)
            } else if (visible.length)
              select((pos + (e.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length)
          }
        }}
      />
      <button className="ico" title="发送到当前终端" onClick={run}>
        <ArrowEnterLeft20Regular />
      </button>
    </div>
  )
}
