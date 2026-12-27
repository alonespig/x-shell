import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronRight16Regular,
  History16Regular,
  Folder16Regular,
  Document16Regular,
  Box16Regular,
} from '@fluentui/react-icons'
import type { Terminal } from '@xterm/xterm'
import { options } from './options'
import { catalog, type Hint } from './catalog'
import type { Listing } from '../shared'

// Read only the remote echo. Never assemble a command from raw keystrokes:
// sudo, ssh and other programs may switch echo off for secret input.
function prompt(t: Terminal) {
  const b = t.buffer.active
  if (b.type !== 'normal' || b.baseY !== b.viewportY || t.hasSelection()) return
  const index = b.baseY + b.cursorY
  let line = b.getLine(index)
  // Readline may erase a character with a literal space and move the cursor back.
  if (!line || line.translateToString(true, b.cursorX).trimEnd() || b.getLine(index + 1)?.isWrapped)
    return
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
  line: number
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
    let expiry: number | undefined
    let lastQuery = ''
    const cache = new Map<string, { time: number; items: string[] }>()
    const pending = new Map<string, Promise<string[]>>()
    const directories = new Map<string, { time: number; data: Listing }>()
    function show(v?: View) {
      if (!v && !menu) return
      menu = v
      render(v)
    }
    function invalidate() {
      version++
      window.clearTimeout(timer)
      window.clearTimeout(expiry)
      lastQuery = ''
    }
    function dismiss() {
      armed = false
      expected = undefined
      invalidate()
      show()
    }
    function expire(ms: number) {
      window.clearTimeout(expiry)
      if (menu) expiry = window.setTimeout(() => show(), ms)
    }
    function dynamic(
      input: string,
      cwd: string,
      context: ReturnType<typeof options>,
    ): { rows: Hint[] } | { load: () => Promise<Hint[]> } {
      const sudo = input.startsWith('sudo ') ? 'sudo ' : ''
      const cmd = input.slice(sudo.length)
      const file =
        /^((?:cd|cat|ls|less|tail|vim|nano|head|stat|du) (?:-[\w]+ (?:\d+ )?)?)([\w@+./:~-]*)$/.exec(cmd)
      if (file) {
        const typed = file[2],
          base = typed.slice(0, typed.lastIndexOf('/') + 1)
        const { folder, home } = dir.current
        if (!home && (cwd.startsWith('~') || base.startsWith('~/'))) return { rows: [] }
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
        if (!path.startsWith('/') || /[\x00-\x1f\x7f]/.test(path)) return { rows: [] }
        const key = path.replace(/\/+$/, '') || '/'
        const prefix = typed.slice(base.length)
        const matches = (data: Listing): Hint[] =>
          data.entries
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
        if (key === folder.path) return { rows: matches(folder) }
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
      const dyn =
        /^(docker (?:exec -it |inspect |restart )|systemctl (?:restart|reload) )([\w@.-]*)$/.exec(cmd)
      const prefix = dyn?.[2] ?? context.prefix
      const kind = dyn ? (cmd.startsWith('docker') ? 'containers' : 'services') : context.target
      if (!kind || prefix === undefined || !/^[\w@.-]*$/.test(prefix)) return { rows: [] }
      const start = input.slice(0, input.length - prefix.length)
      const matches = (items: string[]): Hint[] =>
        items
          .filter((n) => n.startsWith(prefix))
          .slice(0, 10)
          .map((n) => [
            start + n + (cmd.startsWith('docker exec') ? ' sh' : ''),
            kind === 'containers' ? '运行中容器' : '系统服务',
          ])
      const entry = cache.get(kind)
      if (entry && Date.now() - entry.time < 15000) return { rows: matches(entry.items) }
      return {
        load: async () => {
          let request = pending.get(kind)
          if (!request) {
            request = shell
              .call('names', id, kind)
              .then((items) => {
                cache.set(kind, { time: Date.now(), items })
                return items
              })
              .finally(() => pending.delete(kind))
            pending.set(kind, request)
          }
          return matches(await request)
        },
      }
    }
    function update(manual = false) {
      if (!armed) return
      const state = prompt(term)
      if (!state || document.activeElement !== term.textarea) {
        dismiss()
        return
      }
      const { value, cwd } = state
      // Keep the last frame during a partial echo, but never accept a stale result.
      if (!manual && expected !== undefined && expected !== value.length) return
      if (!manual && !value) {
        dismiss()
        return
      }
      expected = undefined
      const line = term.buffer.active.cursorY
      const query = JSON.stringify([line, cwd, value])
      if (!manual && query === lastQuery) return
      invalidate()
      lastQuery = query
      const stamp = version
      const context = options(value)
      const sudo = value.startsWith('sudo ') ? 'sudo ' : ''
      const prefix = value.slice(sudo.length)
      const local: Hint[] = [
        ...history.filter((c) => c.startsWith(value)).map((c) => [c, '本次会话'] as Hint),
        ...context.rows,
        ...catalog.filter(([c]) => c.startsWith(prefix)).map(([c, h]) => [sudo + c, h] as Hint),
      ]
      function display(extra: Hint[], loading = false) {
        if (stamp !== version || prompt(term)?.value !== value) return
        const seen = new Set<string>()
        const rows = [...local, ...extra]
          .filter(([cmd]) => cmd.startsWith(value) && cmd !== value && !seen.has(cmd) && seen.add(cmd))
          .slice(0, 7)
        if (!rows.length) {
          expire(loading ? 420 : 85)
          return
        }
        window.clearTimeout(expiry)
        if (menu && menu.line === line) {
          show({ ...menu, value, rows, pos: 0 })
          return
        }
        const r = screen.getBoundingClientRect(),
          bounds = box.getBoundingClientRect()
        const rowH = r.height / term.rows
        const y = r.top - bounds.top + term.buffer.active.cursorY * rowH
        const below = bounds.height - y - rowH - 11
        // Keep the opening edge fixed for this row, even if the number of matches changes.
        const above = below < 232 && y - 9 > below
        const left = Math.max(
          6,
          Math.min(
            bounds.width - 466,
            r.left -
              bounds.left +
              (Math.max(0, term.buffer.active.cursorX - value.length) * r.width) / term.cols -
              32,
          ),
        )
        show({
          value,
          rows,
          pos: 0,
          left: Math.round(left),
          line,
          top: above ? y - 4 : y + rowH + 4,
          above,
          max: Math.max(35, Math.floor(above ? y - 9 : below)),
        })
      }
      const source = dynamic(value, cwd, context)
      if ('rows' in source) {
        display(source.rows)
        return
      }
      display([], true)
      timer = window.setTimeout(() => {
        if (stamp !== version) return
        void source
          .load()
          .then((rows) => display(rows))
          .catch(() => display([]))
      }, 125)
    }
    function accept(i: number) {
      const cmd = menu?.rows[i]?.[0]
      if (
        expected !== undefined ||
        !menu ||
        !cmd ||
        prompt(term)?.value !== menu.value ||
        !cmd.startsWith(menu.value)
      ) {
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
      const erase = d === '\x7f' || d === '\b'
      if (!erase && !/^[^\x00-\x1f\x7f]+$/.test(d)) {
        dismiss()
        return
      }
      invalidate()
      armed = true
      expire(800)
      if (length !== undefined) expected = Math.max(0, length + (erase ? -1 : d.length))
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
      else if (!['Tab', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
      else if (expected !== undefined || prompt(term)?.value !== menu.value) {
        dismiss()
        return
      } else if (e.key === 'Tab') accept(menu.pos)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        version++
        show({
          ...menu,
          pos:
            (menu.pos + ((e.key === 'ArrowDown') !== menu.above ? 1 : -1) + menu.rows.length) %
            menu.rows.length,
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
      invalidate()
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
      className={view.above ? 'hints above' : 'hints'}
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
