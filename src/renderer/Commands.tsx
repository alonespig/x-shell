import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronRight16Regular,
  History16Regular,
  Folder16Regular,
  Document16Regular,
  Box16Regular,
} from '@fluentui/react-icons'
import type { Terminal } from '@xterm/xterm'
import { catalog, type Hint } from './catalog'
import type { Listing } from '../shared'

// Read only the remote echo. Never assemble a command from raw keystrokes:
// sudo, ssh and other programs may switch echo off for secret input.
function prompt(t: Terminal) {
  const b = t.buffer.active
  if (b.type !== 'normal' || b.baseY !== b.viewportY || t.hasSelection()) return
  const index = b.baseY + b.cursorY
  let line = b.getLine(index)
  if (!line || line.translateToString(true, b.cursorX).length || b.getLine(index + 1)?.isWrapped) return
  let text = line.translateToString(false, 0, b.cursorX)
  for (let i = 1; line.isWrapped && i <= 3; i++) {
    line = b.getLine(index - i)
    if (!line) return
    text = line.translateToString(false) + text
  }
  const match =
    /^(?:\([^\r\n)]{1,48}\) )?(?:([\w.-]+@[\w.-]+):([^$#\r\n]*)|(?:\[[^\r\n\]]+\]|[\w.-]+@[\w.-]+(?: [^%$#]*)?|(?:bash|sh)-[\d.]+|[~\/][^$#]*)?)[$#%❯➜] ([^\r\n]*)$/u.exec(
      text,
    )
  if (!match || match[3].length > 320) return
  return { value: match[3], cwd: match[2] || '' }
}

type View = {
  value: string
  rows: Hint[]
  pos: number
  left: number
  top: number
  above: boolean
  max: number
}
const shell = window.shell
function quote(name: string) {
  return /^[a-zA-Z0-9_@+./:-]+$/.test(name) ? name : "'" + name.replaceAll("'", "'\\''") + "'"
}
export function Commands({
  term,
  id,
  home,
  folder,
}: {
  term: Terminal
  id: string
  home: string
  folder: Listing
}) {
  const [view, render] = useState<View>()
  const selected = useRef<HTMLButtonElement>(null)
  const pick = useRef<(index: number) => void>(undefined)
  const dir = useRef({ folder, home })
  dir.current = { folder, home }
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
  }, [view?.pos, view?.value])
  useEffect(() => {
    const el = term.element!,
      screen = el.querySelector<HTMLElement>('.xterm-screen')!,
      box = el.closest<HTMLElement>('.console')!
    let menu: View | undefined,
      version = 0,
      timer: number | undefined,
      armed = false
    // Only a length, never the text of pending keystrokes. A delayed partial
    // echo must not offer a completion for an earlier prefix.
    let expected: number | undefined
    const history: string[] = []
    const cache = new Map<string, { time: number; items: string[] }>()
    function show(v?: View) {
      if (!v && !menu) return
      menu = v
      render(v)
    }
    function dismiss() {
      armed = false
      expected = undefined
      version++
      window.clearTimeout(timer)
      show()
    }
    async function dynamic(input: string, cwd: string): Promise<Hint[]> {
      const sudo = input.startsWith('sudo ') ? 'sudo ' : ''
      const cmd = input.slice(sudo.length)
      const file =
        /^((?:cd|cat|ls|less|tail|vim|nano|head|stat|du) (?:-[\w]+ (?:\d+ )?)?)([\w@+./:~-]*)$/.exec(cmd)
      if (file) {
        const typed = file[2],
          base = typed.slice(0, typed.lastIndexOf('/') + 1)
        const { folder, home } = dir.current
        if (!home && (cwd.startsWith('~') || base.startsWith('~/'))) return []
        const current = cwd.startsWith('/')
          ? cwd
          : cwd === '~' || cwd.startsWith('~/')
            ? home + cwd.slice(1)
            : folder.path
        const path = base.startsWith('/')
          ? base
          : base.startsWith('~/')
            ? home + base.slice(1)
            : current + '/' + base
        if (!path.startsWith('/') || /[\x00-\x1f\x7f]/.test(path)) return []
        const data =
          path.replace(/\/+$/, '') === folder.path ? folder : await shell.call('list', id, path)
        const prefix = typed.slice(base.length)
        return data.entries
          .filter(
            (e) =>
              e.name.startsWith(prefix) &&
              (!cmd.startsWith('cd ') || e.dir) &&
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
      }
      const dyn =
        /^(docker (?:logs (?:-f |--tail \d+ )?|exec -it |inspect |restart )|systemctl (?:status|restart|reload) |journalctl -u )([\w@.-]*)$/.exec(
          cmd,
        )
      if (!dyn) return []
      const kind = cmd.startsWith('docker') ? 'containers' : 'services'
      let entry = cache.get(kind)
      if (!entry || Date.now() - entry.time > 15000) {
        entry = { time: Date.now(), items: await shell.call('names', id, kind) }
        cache.set(kind, entry)
      }
      return entry.items
        .filter((n) => n.startsWith(dyn[2]))
        .map((n) => [
          sudo + dyn[1] + n + (cmd.startsWith('docker exec') ? ' sh' : ''),
          kind === 'containers' ? '运行中容器' : '系统服务',
        ])
    }
    function update(manual = false) {
      if (!armed) return
      const state = prompt(term)
      const stamp = ++version
      window.clearTimeout(timer)
      if (!state || (!state.value && !manual) || document.activeElement !== term.textarea) {
        show()
        return
      }
      const { value, cwd } = state
      if (!manual && expected !== undefined && expected !== value.length) {
        show()
        return
      }
      expected = undefined
      const sudo = value.startsWith('sudo ') ? 'sudo ' : ''
      const prefix = value.slice(sudo.length)
      const local: Hint[] = [
        ...history.filter((c) => c.startsWith(value)).map((c) => [c, '本次会话'] as Hint),
        ...catalog.filter(([c]) => c.startsWith(prefix)).map(([c, h]) => [sudo + c, h] as Hint),
      ]
      function display(extra: Hint[]) {
        if (stamp !== version || prompt(term)?.value !== value) return
        const seen = new Set<string>()
        const rows = [...extra, ...local]
          .filter(([cmd]) => cmd.startsWith(value) && cmd !== value && !seen.has(cmd) && seen.add(cmd))
          .slice(0, 7)
        if (!rows.length) {
          show()
          return
        }
        const r = screen.getBoundingClientRect(),
          bounds = box.getBoundingClientRect()
        const rowH = r.height / term.rows
        const y = r.top - bounds.top + term.buffer.active.cursorY * rowH
        const below = bounds.height - y - rowH - 11
        const above = below < Math.min(rows.length * 32 + 10, 195) && y - 9 > below
        const left = Math.max(
          6,
          Math.min(
            bounds.width - 466,
            r.left - bounds.left + (term.buffer.active.cursorX * r.width) / term.cols - 16,
          ),
        )
        show({
          value,
          rows,
          pos: 0,
          left,
          top: above ? y - 4 : y + rowH + 4,
          above,
          max: Math.max(35, Math.floor(above ? y - 9 : below)),
        })
      }
      display([])
      timer = window.setTimeout(() => {
        void dynamic(value, cwd)
          .then((extra) => {
            if (extra.length) display(extra)
          })
          .catch(() => {})
      }, 160)
    }
    function accept(i: number) {
      const cmd = menu?.rows[i]?.[0]
      if (!menu || !cmd || prompt(term)?.value !== menu.value || !cmd.startsWith(menu.value)) {
        dismiss()
        return
      }
      const suffix = cmd.slice(menu.value.length)
      dismiss()
      if (!suffix || /[\x00-\x1f\x7f]/.test(suffix)) return
      armed = cmd.endsWith(' ') || cmd.endsWith('/')
      if (armed) expected = cmd.length
      shell.write(id, suffix)
      term.focus()
    }
    const typed = term.onData((d) => {
      if (d === '\r') {
        const cmd = prompt(term)?.value
        if (cmd && catalog.some(([c]) => cmd === c)) {
          const i = history.indexOf(cmd)
          if (i >= 0) history.splice(i, 1)
          history.unshift(cmd)
        }
      }
      const length = expected ?? prompt(term)?.value.length
      dismiss()
      armed = d === '\x7f' || /^[^\x00-\x1f\x7f]+$/.test(d)
      if (armed && length !== undefined) expected = Math.max(0, length + (d === '\x7f' ? -1 : d.length))
    })
    const parsed = term.onWriteParsed(() => update())
    const resized = term.onResize(dismiss)
    const scrolled = term.onScroll(dismiss)
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.altKey || e.shiftKey || e.metaKey) return
      if (e.ctrlKey && e.code === 'Space' && prompt(term)) {
        armed = true
        update(true)
      } else if (e.ctrlKey || !menu) return
      else if (e.key === 'Escape') dismiss()
      else if (e.key === 'Tab') accept(menu.pos)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        version++
        show({
          ...menu,
          pos: (menu.pos + (e.key === 'ArrowDown' ? 1 : -1) + menu.rows.length) % menu.rows.length,
        })
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener('keydown', key, true)
    el.addEventListener('focusout', dismiss)
    el.addEventListener('pointerdown', dismiss)
    pick.current = accept
    return () => {
      version++
      window.clearTimeout(timer)
      typed.dispose()
      parsed.dispose()
      resized.dispose()
      scrolled.dispose()
      el.removeEventListener('keydown', key, true)
      el.removeEventListener('focusout', dismiss)
      el.removeEventListener('pointerdown', dismiss)
      pick.current = undefined
    }
  }, [term, id])
  if (!view) return null
  return (
    <div
      className="hints"
      role="listbox"
      aria-label="命令提示"
      style={{
        left: view.left,
        top: view.top,
        maxHeight: view.max,
        transform: view.above ? 'translateY(-100%)' : undefined,
      }}
    >
      {view.rows.map(([cmd, desc], i) => (
        <button
          type="button"
          key={cmd}
          role="option"
          ref={i === view.pos ? selected : undefined}
          aria-selected={i === view.pos}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick.current?.(i)}
        >
          {desc === '本次会话' ? (
            <History16Regular />
          ) : desc === '远程目录' ? (
            <Folder16Regular />
          ) : desc === '远程文件' ? (
            <Document16Regular />
          ) : desc === '运行中容器' ? (
            <Box16Regular />
          ) : (
            <ChevronRight16Regular />
          )}
          <code title={cmd}>
            <span>{view.value}</span>
            {cmd.slice(view.value.length)}
          </code>
          <small>{desc}</small>
          <kbd>{i === view.pos ? 'Tab' : ''}</kbd>
        </button>
      ))}
    </div>
  )
}
