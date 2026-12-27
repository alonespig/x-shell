import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronRight16Regular,
  History16Regular,
  Folder16Regular,
  Document16Regular,
  Box16Regular,
} from '@fluentui/react-icons'
import type { Terminal } from '@xterm/xterm'
import { figSuggestions } from './fig'
import { remoteSuggestions } from './remote'
import { remember, predict } from './history'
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
  return parseLine(text)
}
function parseLine(text: string) {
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
  ghost?: { left: number; top: number; height: number; text: string }
}
const shell = window.shell
export function Commands({
  term,
  historyKey,
  id,
  home,
  folder,
}: {
  historyKey: string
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
    let submitted: { row: number; length: number; prefix: string; time: number } | undefined
    let expiry: number | undefined
    let lastQuery = ''
    const dynamic = remoteSuggestions(id)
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
    async function update(manual = false) {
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
      const fig = await figSuggestions(value)
      if (stamp !== version) return
      const context = options(value)
      const sudo = value.startsWith('sudo ') ? 'sudo ' : ''
      const prefix = value.slice(sudo.length)
      const local: Hint[] = [
        ...predict(historyKey, value, cwd),
        ...context.rows,
        ...catalog.filter(([c]) => c.startsWith(prefix)).map(([c, h]) => [sudo + c, h] as Hint),
      ]
      function display(extra: Hint[], loading = false) {
        if (stamp !== version || prompt(term)?.value !== value) return
        const seen = new Set<string>()
        const rows = [...local, ...extra, ...fig.rows]
          .filter(([cmd]) => {
            const key = cmd.trimEnd()
            if (!cmd.startsWith(value) || cmd === value || seen.has(key)) return false
            seen.add(key)
            return true
          })
          .slice(0, 60)
        if (!rows.length) {
          expire(loading ? 420 : 85)
          return
        }
        window.clearTimeout(expiry)
        const r = screen.getBoundingClientRect(),
          bounds = box.getBoundingClientRect()
        const rowH = r.height / term.rows
        const y = r.top - bounds.top + term.buffer.active.cursorY * rowH
        const tail = rows[0][1] === '历史' ? rows[0][0].slice(value.length) : ''
        const ghost =
          tail && term.buffer.active.cursorX + tail.length < term.cols
            ? {
                text: tail,
                left: r.left - bounds.left + (term.buffer.active.cursorX * r.width) / term.cols,
                top: y,
                height: rowH,
              }
            : undefined
        if (menu && menu.line === line) {
          show({ ...menu, value, rows, pos: 0, ghost })
          return
        }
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
          ghost,
          top: above ? y - 4 : y + rowH + 4,
          above,
          max: Math.min(232, Math.max(35, Math.floor(above ? y - 9 : below))),
        })
      }
      const source = dynamic(dir.current, fig, value, cwd, context)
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
      expected = cmd.length
      shell.write(id, suffix)
      term.focus()
    }
    const typed = term.onData((d) => {
      if (d === '\r') {
        const state = prompt(term)
        submitted = undefined
        if (state) {
          if (expected === undefined || state.value.length === expected)
            remember(historyKey, state.value, state.cwd)
          else
            submitted = {
              row: term.buffer.active.baseY + term.buffer.active.cursorY,
              length: expected,
              prefix: state.value,
              time: Date.now(),
            }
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
    const parsed = term.onWriteParsed(() => {
      // Enter may precede the last remote echo on a slow connection.
      if (submitted) {
        const b = term.buffer.active
        if (Date.now() - submitted.time > 2500 || b.type !== 'normal') submitted = undefined
        else if (b.baseY + b.cursorY > submitted.row) {
          // A previous, longer input can leave space cells after the submitted text.
          const line = parseLine(b.getLine(submitted.row)?.translateToString(true).trimEnd() ?? '')
          if (line && line.value.length === submitted.length && line.value.startsWith(submitted.prefix))
            remember(historyKey, line.value, line.cwd)
          submitted = undefined
        }
      }
      void update()
    })
    const resized = term.onResize(dismiss)
    const scrolled = term.onScroll(dismiss)
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.altKey || e.shiftKey || e.metaKey) return
      if (e.ctrlKey && e.code === 'Space' && prompt(term)) {
        armed = true
        update(true)
      } else if (e.ctrlKey || !menu) return
      else if (e.key === 'Escape') dismiss()
      else if (e.key === 'ArrowRight' && menu.ghost && menu.pos === 0 && expected === undefined)
        accept(0)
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
  }, [term, id, historyKey])
  if (!view) return null
  return (
    <>
      {view.ghost && view.pos === 0 && (
        <span
          className="prediction"
          aria-hidden
          style={{ left: view.ghost.left, top: view.ghost.top, lineHeight: view.ghost.height + 'px' }}
        >
          {view.ghost.text}
        </span>
      )}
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
            {desc === '历史' ? (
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
    </>
  )
}
