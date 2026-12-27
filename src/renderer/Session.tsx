import { themes, type ThemeId } from '../themes'
import { useEffectEvent, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { Allotment } from 'allotment'
import { Button, Spinner } from '@fluentui/react-components'
import {
  ArrowUp16Regular,
  HistoryDismissRegular,
  ArrowClockwise16Regular,
  Folder16Filled,
  Home16Regular,
  Eye16Regular,
  EyeOff16Regular,
  DocumentSettings16Regular,
  Code16Regular,
  ChevronRight16Regular,
  WindowConsoleRegular,
  Document16Regular,
  Dismiss16Regular,
  Save16Regular,
  PanelLeft20Regular,
  Search20Regular,
  BranchCompare16Regular,
  LockClosed16Regular,
  Image20Regular,
} from '@fluentui/react-icons'
import { scope, forget } from './history'
import { Commands } from './Commands'
import { night } from './night'
import type { Listing, Doc, Profile } from '../shared'
import { useApp, failed } from './store'

function terminalTheme(theme: ThemeId) {
  const { light, ink, active, blue, gold: yellow, bg, selection, muted } = themes[theme]
  const vivid = theme === 'onyx'
  const red = light ? '#b53834' : vivid ? '#ff585e' : '#ffb9b3'
  const cyan = light ? '#006d84' : vivid ? '#18d6f7' : '#9ce5f7'
  const magenta = light ? '#8642aa' : vivid ? '#d782ff' : '#e6c2ff'
  return {
    background: bg + '00',
    foreground: ink,
    cursor: active,
    selectionBackground: selection,
    red,
    brightRed: vivid ? '#ff7671' : red,
    green: vivid ? themes.onyx.green : active,
    brightGreen: vivid ? themes.onyx.brightGreen : active,
    blue: vivid ? active : blue,
    brightBlue: blue,
    yellow,
    brightYellow: vivid ? '#ffdb57' : yellow,
    cyan,
    brightCyan: vivid ? '#45ecff' : cyan,
    magenta,
    brightMagenta: vivid ? '#f092ff' : magenta,
    brightBlack: muted,
    white: ink,
    brightWhite: vivid ? '#ffffff' : ink,
  }
}

const Editor = lazy(() => import('./Editor'))
const api = window.shell
export function Scene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    night(ref.current!)
  }, [])
  return <canvas className="scene" width="420" height="200" ref={ref} />
}
type Page = { base: Doc; draft: string }
export function Session({
  id,
  profile,
  active,
  pending,
  warning,
  onEnd,
}: {
  id: string
  profile: Profile
  active: boolean
  pending: boolean
  warning?: string
  onEnd: (id: string, keepDraft: boolean, reason?: string) => void
}) {
  const { setDirty, theme } = useApp()
  const [home, setHome] = useState(''),
    [hidden, reveal] = useState(false),
    [editing, editPath] = useState(false)
  const [art, toggle] = useState(localStorage.getItem('terminalArt') === 'true')
  const [notice, notify] = useState('')
  useEffect(() => {
    if (warning) notify(warning)
  }, [warning])
  const [online, status] = useState(true),
    [folder, show] = useState<Listing>({ path: '', entries: [] }),
    [path, address] = useState(''),
    [error, report] = useState(''),
    [rail, setRail] = useState(true)
  const [docs, pages] = useState<Page[]>([]),
    [which, choose] = useState(''),
    [other, compare] = useState<Doc>(),
    [writing, busy] = useState(false),
    [loading, wait] = useState(false)
  const [search, find] = useState(false),
    [smart, mode] = useState(localStorage.getItem('hints') !== 'false'),
    [msg, tell] = useState('')
  const mount = useRef<HTMLDivElement>(null),
    terminal = useRef<Terminal>(null),
    addon = useRef<SearchAddon>(null),
    listSeq = useRef(0)
  const current = docs.find((d) => d.base.path === which)
  const selection = useRef(0)
  const dirty = docs.some((d) => d.base.content !== d.draft)
  const ended = useEffectEvent((reason: string) => {
    status(false)
    if (dirty) notify('连接已断开。请复制未保存的内容，关闭此会话会丢弃草稿。')
    onEnd(id, dirty, reason)
  })
  useEffect(() => {
    setDirty(id, dirty)
  }, [id, dirty])
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => tell(''), 4000)
      return () => clearTimeout(t)
    }
  }, [msg])
  const fail = (e: unknown) => report(failed(e))
  async function list(dir = '.') {
    const n = ++listSeq.current
    try {
      wait(true)
      report('')
      const result = await api.call('list', id, dir)
      if (n === listSeq.current) {
        if (dir === '.' && !home) setHome(result.path)
        show(result)
        address(result.path)
      }
    } catch (e) {
      if (n === listSeq.current) fail(e)
    } finally {
      if (n === listSeq.current) wait(false)
    }
  }
  useEffect(() => {
    if (!pending) void list()
  }, [pending])
  useEffect(() => {
    const t = (terminal.current = new Terminal({
      fontFamily: 'JetBrains Mono, Consolas, monospace',
      fontSize: 14,
      lineHeight: 1.38,
      cursorStyle: 'bar',
      cursorWidth: 2,
      allowTransparency: true,
      cursorBlink: true,
      scrollback: 8000,
      theme: terminalTheme(theme),
    }))
    const fit = new FitAddon()
    t.loadAddon(fit)
    addon.current = new SearchAddon()
    t.loadAddon(addon.current)
    t.open(mount.current!)
    function resize() {
      if (!mount.current || mount.current.clientWidth < 200 || mount.current.clientHeight < 60) return
      const size = fit.proposeDimensions()
      if (!size || size.cols < 12) return
      fit.fit()
      api.resize(id, t.cols, t.rows)
    }
    const watch = new ResizeObserver(resize)
    watch.observe(mount.current!)
    t.onData((d) => api.write(id, d))
    t.attachCustomKeyEventHandler((e) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyC' && t.hasSelection()) {
        if (e.type === 'keydown') void navigator.clipboard.writeText(t.getSelection())
        return false
      }
      return true
    })
    const off = api.listen((e) => {
      if (e.id !== id) return
      if (e.type === 'data') t.write(e.data)
      if (e.type === 'closed') {
        ended(String(e.data))
        t.writeln('\r\n[断开] ' + String(e.data))
      }
    })
    return () => {
      watch.disconnect()
      off()
      t.dispose()
    }
  }, [id])
  useEffect(() => {
    if (pending || !active) return
    const t = terminal.current!
    api.resize(id, t.cols, t.rows)
    if (!current) t.focus()
  }, [active, pending, current?.base.path])
  useEffect(() => {
    if (terminal.current) {
      terminal.current.options.theme = terminalTheme(theme)
      terminal.current.options.fontWeight = theme === 'onyx' ? 500 : 400
    }
  }, [theme])
  function select(name: string) {
    selection.current++
    choose(name)
    compare(undefined)
  }
  function returnToTerminal() {
    select('')
    terminal.current?.focus()
  }
  async function open(path: string) {
    if (writing) return
    if (docs.some((page) => page.base.path === path)) {
      select(path)
      return
    }
    const token = ++selection.current
    report('')
    try {
      const doc = await api.call('read', id, path)
      if (token !== selection.current) return
      pages((old) =>
        old.some((p) => p.base.path === doc.path) ? old : [...old, { base: doc, draft: doc.content }],
      )
      select(doc.path)
    } catch (e) {
      fail(e)
    }
  }
  function closeFile(page: Page) {
    if (
      writing ||
      (page.draft !== page.base.content && !confirm('放弃对 ' + page.base.path + ' 的修改？'))
    )
      return
    pages((d) => d.filter((p) => p !== page))
    if (page === current) select('')
  }
  async function save(value = current?.draft) {
    if (!current || writing || !online || value === undefined || value === current.base.content) return
    if (other && other.path !== current.base.path) return
    if (
      other &&
      other.hash !== current.base.hash &&
      !confirm('远端有新内容。确认用右侧编辑结果替换左侧远程版本？')
    )
      return
    try {
      busy(true)
      report('')
      const result = await api.call('save', id, {
        ...current.base,
        hash: other?.hash ?? current.base.hash,
        content: value,
      })
      pages((d) => d.map((p) => (p.base.path === result.path ? { ...p, base: result } : p)))
      compare(undefined)
      tell('已保存 ' + result.path)
    } catch (e) {
      fail(e)
    } finally {
      busy(false)
    }
  }
  async function diff() {
    if (!current) return
    if (other) {
      compare(undefined)
      return
    }
    const token = ++selection.current
    try {
      busy(true)
      const remote = await api.call('read', id, which)
      if (token !== selection.current) return
      if (remote.path !== which) throw Error('文件路径已变化，请重新打开')
      compare(remote)
      report('')
    } catch (e) {
      fail(e)
    } finally {
      busy(false)
    }
  }
  const tools = document.getElementById('session-tools')
  const segments = folder.path.split('/').filter(Boolean)
  const hasDotfiles = folder.entries.some((e) => e.name.startsWith('.'))
  return (
    <section className="session" hidden={!active}>
      {active &&
        tools &&
        createPortal(
          <>
            <button
              className="ico"
              title="切换远程文件"
              aria-pressed={rail}
              onClick={() => setRail(!rail)}
            >
              <PanelLeft20Regular />
            </button>
            <button
              className="ico"
              title="切换终端背景"
              aria-pressed={art}
              onClick={() => {
                toggle(!art)
                localStorage.setItem('terminalArt', String(!art))
              }}
            >
              <Image20Regular />
            </button>
            <button
              className="ico"
              title="查找终端输出"
              aria-pressed={search}
              onClick={() => find(!search)}
            >
              <Search20Regular />
            </button>
          </>,
          tools,
        )}
      {docs.length > 0 && (
        <div className="bar">
          <button
            className={'text back-terminal ' + (!current ? 'selected' : '')}
            onClick={returnToTerminal}
            title={current ? '收起编辑器并保留草稿 (Esc)' : '聚焦终端'}
          >
            <WindowConsoleRegular fontSize={16} />
            {current ? (
              <>
                返回终端 <kbd>Esc</kbd>
              </>
            ) : (
              '终端'
            )}
          </button>
          <div className="files">
            {docs.map((p) => (
              <div className={'tab ' + (p === current ? 'selected' : '')} key={p.base.path}>
                <button title={p.base.path} disabled={writing} onClick={() => select(p.base.path)}>
                  {p.base.path.split('/').pop()}
                  {p.draft !== p.base.content ? ' •' : ''}
                </button>
                <button className="ico" title="关闭文件" onClick={() => closeFile(p)}>
                  <Dismiss16Regular />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {notice && (
        <div className="error" role="alert">
          {notice}
          <button className="ico" title="关闭提示" onClick={() => notify('')}>
            <Dismiss16Regular />
          </button>
        </div>
      )}
      {error && (
        <div className="error">
          {error}
          <button className="ico" onClick={() => report('')}>
            <Dismiss16Regular />
          </button>
        </div>
      )}
      <div className="body">
        <Allotment>
          <Allotment.Pane visible={rail} minSize={206} preferredSize={227} maxSize={450}>
            <aside>
              <div className="bar">
                <strong>远程文件</strong>
                <div className="grow" />
                {loading && <Spinner size="tiny" />}
                <button className="ico" title="主目录" onClick={() => list('.')}>
                  <Home16Regular />
                </button>
                <button className="ico" title="上一级" onClick={() => list(folder.path + '/..')}>
                  <ArrowUp16Regular />
                </button>
                <button className="ico" title="刷新" onClick={() => list(folder.path)}>
                  <ArrowClockwise16Regular />
                </button>
              </div>
              {editing ? (
                <form
                  className="dir-edit"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) editPath(false)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                      editPath(false)
                      terminal.current?.focus()
                    }
                  }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    editPath(false)
                    list(path)
                  }}
                >
                  <input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    aria-label="远程目录"
                    value={path}
                    onChange={(e) => address(e.target.value)}
                    placeholder="输入目录后回车"
                  />
                  <button
                    type="button"
                    className="ico"
                    title="取消输入 (Esc)"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      editPath(false)
                      terminal.current?.focus()
                    }}
                  >
                    <Dismiss16Regular />
                  </button>
                </form>
              ) : (
                <div className="crumbs">
                  <button onClick={() => list('/')} title="根目录">
                    /
                  </button>
                  {segments.slice(-2).map((name, i, parts) => {
                    const target =
                      '/' + segments.slice(0, segments.length - parts.length + i + 1).join('/')
                    return (
                      <span key={target}>
                        {(i > 0 || parts.length < segments.length) && <ChevronRight16Regular />}
                        <button
                          title={target}
                          onClick={() => {
                            if (target === folder.path) {
                              address(target)
                              editPath(true)
                            } else void list(target)
                          }}
                        >
                          {name}
                        </button>
                      </span>
                    )
                  })}
                  <button
                    className="edit-path"
                    aria-label="编辑远程目录"
                    title="编辑远程目录"
                    onClick={() => {
                      address(folder.path)
                      editPath(true)
                    }}
                  >
                    …
                  </button>
                </div>
              )}
              <div className="entries">
                {folder.entries
                  .filter((e) => !hidden || !e.name.startsWith('.'))
                  .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
                  .map((e) => {
                    const full = (folder.path === '/' ? '' : folder.path) + '/' + e.name
                    return (
                      <button
                        key={e.name}
                        className={'entry ' + (which === full ? 'selected' : '')}
                        title={e.name + (e.link ? '（符号链接）' : '')}
                        onClick={() => (e.dir ? list(full) : open(full))}
                      >
                        {e.dir ? (
                          <Folder16Filled className="folder-icon" />
                        ) : /\.(sh|py|js|json|yaml|yml|ts)$/.test(e.name) ? (
                          <Code16Regular className="code-icon" />
                        ) : /^\.|\.(conf|ini|toml)$/.test(e.name) ? (
                          <DocumentSettings16Regular />
                        ) : (
                          <Document16Regular />
                        )}
                        <span>{e.name}</span>
                      </button>
                    )
                  })}
              </div>
              {(hasDotfiles || hidden) && (
                <button className="show-dot" onClick={() => reveal(!hidden)}>
                  {hidden ? <EyeOff16Regular /> : <Eye16Regular />}
                  {hidden ? '显示隐藏文件' : '隐藏以 . 开头的文件'}
                </button>
              )}
            </aside>
          </Allotment.Pane>
          <Allotment.Pane minSize={380}>
            <Allotment vertical>
              <Allotment.Pane visible={!!current} minSize={155} preferredSize="62%">
                {current && (
                  <div
                    className="editpane"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        returnToTerminal()
                      }
                    }}
                  >
                    <div className="bar">
                      <span title={which}>{other ? '远程版本 ↔ 本地草稿' : which}</span>
                      <div className="grow" />
                      {other && (
                        <Button
                          size="small"
                          disabled={writing}
                          onClick={() => {
                            if (!confirm('使用对比中的远程版本，丢弃本地草稿？')) return
                            pages((old) =>
                              old.map((p) =>
                                p === current ? { base: other, draft: other.content } : p,
                              ),
                            )
                            compare(undefined)
                          }}
                        >
                          采用远端
                        </Button>
                      )}
                      <Button
                        size="small"
                        disabled={writing}
                        icon={<BranchCompare16Regular />}
                        onClick={diff}
                      >
                        {other ? '返回' : '对比远端'}
                      </Button>
                      <Button
                        size="small"
                        appearance="primary"
                        disabled={!online || writing || current.draft === current.base.content}
                        icon={<Save16Regular />}
                        onClick={() => save()}
                      >
                        {writing ? '保存中' : '保存'}
                      </Button>
                    </div>
                    <Suspense fallback={<Spinner />}>
                      <Editor
                        key={which}
                        doc={current.base}
                        initial={current.draft}
                        save={save}
                        other={other}
                        change={(value) =>
                          pages((ds) =>
                            ds.map((p) => (p.base.path === which ? { ...p, draft: value } : p)),
                          )
                        }
                      />
                    </Suspense>
                  </div>
                )}
              </Allotment.Pane>
              <Allotment.Pane minSize={160}>
                <div className="console">
                  {art && <Scene />}
                  {search && (
                    <input
                      autoFocus
                      className="search"
                      placeholder="搜索输出 · Enter 下一项"
                      onChange={(e) => addon.current?.findNext(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addon.current?.findNext(e.currentTarget.value)
                        if (e.key === 'Escape') {
                          find(false)
                          terminal.current?.focus()
                        }
                      }}
                    />
                  )}
                  <div className="term" ref={mount} />
                  {smart && active && online && !pending && terminal.current && (
                    <Commands
                      historyKey={scope(profile)}
                      id={id}
                      folder={folder}
                      home={home}
                      term={terminal.current}
                    />
                  )}
                </div>
              </Allotment.Pane>
            </Allotment>
          </Allotment.Pane>
        </Allotment>
      </div>
      <footer>
        <LockClosed16Regular />
        {profile.user}@{profile.host}:{profile.port}{' '}
        <span>{pending ? '连接中' : online ? '已连接' : '已断开'}</span>
        <div className="grow" />
        {msg}
        <button
          className="ico"
          title="清空此服务器账号的命令预测历史"
          onClick={() => {
            if (confirm('清空当前服务器账号在本次运行中记录的预测历史？')) {
              forget(scope(profile))
              tell('已清空预测历史')
            }
            terminal.current?.focus()
          }}
        >
          <HistoryDismissRegular fontSize={16} />
        </button>
        <button
          className="text smart"
          role="switch"
          aria-checked={smart}
          title="直接在终端输入，Tab 补全 · → 接受灰色预测 · Esc 收起 · Ctrl+空格 唤起"
          onClick={() => {
            mode(!smart)
            localStorage.setItem('hints', String(!smart))
            terminal.current?.focus()
          }}
        >
          命令提示 <i />
        </button>
        UTF-8
      </footer>
    </section>
  )
}
