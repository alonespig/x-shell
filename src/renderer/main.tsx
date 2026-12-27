import { themes, themeIds } from '../themes'
import type { CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Checkbox,
  Field,
  FluentProvider,
  Input,
  Spinner,
  Tab,
  TabList,
  webDarkTheme,
  webLightTheme,
} from '@fluentui/react-components'
import {
  Add20Regular,
  Color20Regular,
  Checkmark16Regular,
  Delete16Regular,
  Dismiss16Regular,
  Server20Regular,
  FolderOpen20Regular,
  ArrowRight20Regular,
  Eye20Regular,
  EyeOff20Regular,
  Key16Regular,
  LockClosed16Regular,
  Image20Regular,
  Person16Regular,
  Tag16Regular,
} from '@fluentui/react-icons'
import { forget, scope } from './history'
import { Session } from './Session'
import { Landscape } from './Landscape'
import type { Profile, Login } from '../shared'
import { failed, useApp } from './store'
import 'allotment/dist/style.css'
import '@xterm/xterm/css/xterm.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './style.css'

const empty: Login = { id: '', label: '', host: '', port: 22, user: '', remember: false, key: false }
const api = window.shell
type TabInfo = { id: string; profile: Profile; pending: boolean; warning?: string; offline?: boolean }
function App() {
  const [hosts, update] = useState<Profile[]>([]),
    [login, set] = useState<Login>(empty),
    [error, warn] = useState(''),
    [sessions, tabs] = useState<TabInfo[]>([]),
    [active, activate] = useState(''),
    [busy, busyId] = useState('')
  const { art, toggle, dirty, setDirty, theme, switchTheme } = useApp()
  const colors = themes[theme]
  const { light } = colors
  const palette = Object.fromEntries(
    Object.entries(colors)
      .filter(([, v]) => typeof v === 'string' && v.startsWith('#'))
      .map(([key, v]) => ['--' + key, v]),
  ) as CSSProperties
  useEffect(() => {
    void api.call('theme', theme)
  }, [theme])
  const [reveal, showPassword] = useState(false)
  const hostInput = useRef<HTMLInputElement>(null)
  const secretInput = useRef<HTMLInputElement>(null)
  const hasSaved = hosts.some(
    (p) =>
      p.remember &&
      login.id === p.id &&
      login.host.trim() === p.host &&
      login.user.trim() === p.user &&
      login.port === p.port &&
      login.key === p.key &&
      (!login.key || login.keyPath === p.keyPath),
  )
  const refresh = () =>
    api
      .call('profiles')
      .then(update)
      .catch((e) => warn(failed(e)))
  useEffect(() => {
    void refresh()
  }, [])
  function patch(part: Partial<Login>) {
    warn('')
    set({ ...login, ...part })
  }
  function edit(p: Login = empty) {
    if (busy) return
    showPassword(false)
    set(p)
    activate('')
    warn('')
    requestAnimationFrame(() => (p.id ? secretInput : hostInput).current?.focus())
  }
  async function connect() {
    if (busy) return
    showPassword(false)
    const id = crypto.randomUUID()
    const { password, keyToken, ...profile } = login
    tabs((old) => [...old, { id, profile, pending: true }])
    busyId(id)
    warn('')
    try {
      const saved = await api.call('connect', id, login)
      tabs((old) => old.map((t) => (t.id === id ? { id, ...saved, pending: false } : t)))
      set(empty)
      activate(id)
      void refresh()
    } catch (e) {
      tabs((old) => old.filter((t) => t.id !== id))
      warn(failed(e))
      requestAnimationFrame(() => secretInput.current?.select())
    } finally {
      busyId('')
    }
  }
  function endSession(id: string, keepDraft: boolean, reason?: string) {
    tabs((old) =>
      keepDraft
        ? old.map((t) => (t.id === id ? { ...t, offline: true } : t))
        : old.filter((t) => t.id !== id),
    )
    if (active !== id) return
    activate('')
    if (reason && reason !== '连接已关闭' && reason !== '连接已断开') warn('连接已断开。' + reason)
    requestAnimationFrame(() => hostInput.current?.focus())
  }
  async function close(id: string) {
    if (dirty.has(id) && !confirm('该会话有未保存的远程文件，仍要关闭？')) return
    if (!dirty.has(id) && !sessions.find((t) => t.id === id)?.offline && !confirm('断开此 SSH 会话？'))
      return
    setDirty(id, false)
    endSession(id, false)
    await api.call('close', id)
  }
  return (
    <FluentProvider
      theme={{
        ...(light ? webLightTheme : webDarkTheme),
        borderRadiusSmall: '2px',
        borderRadiusMedium: '2px',
        borderRadiusLarge: '3px',
        colorBrandBackground: theme === 'onyx' ? '#245ec1' : light ? '#006e60' : '#116959',
        colorBrandBackgroundHover: theme === 'onyx' ? '#2d6acd' : '#0b7966',
        colorBrandBackgroundPressed: theme === 'onyx' ? '#194d9f' : '#075447',
        colorCompoundBrandStroke: colors.active,
        colorNeutralBackground1: colors.pop,
        colorNeutralBackground2: colors.side,
        colorNeutralStroke1: colors.stroke,
        colorNeutralBackgroundDisabled: colors.base,
        colorNeutralForegroundDisabled: colors.muted,
        colorNeutralBackground1Hover: colors.picked,
        fontFamilyBase: 'Segoe UI, Microsoft YaHei UI, sans-serif',
      }}
      className="app"
      data-theme={theme}
      style={{ ...palette, colorScheme: light ? 'light' : 'dark' }}
    >
      <header>
        <button title="连接管理" className="brand" onClick={() => edit()}>
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m4 5 7 7-7 7" />
            <path d="M13 19h8" stroke="var(--gold)" />
          </svg>
          X-Shell
        </button>
        <div className="tabs">
          {sessions
            .filter((t) => !t.pending)
            .map((t) => (
              <div key={t.id} className={'tab ' + (active === t.id ? 'active' : '')}>
                <button
                  onClick={() => {
                    showPassword(false)
                    activate(t.id)
                  }}
                  title={t.profile.user + '@' + t.profile.host}
                >
                  <i className={t.offline ? 'off' : ''} />
                  {t.profile.label}
                  {t.offline && <small>离线草稿</small>}
                </button>
                <button className="ico" onClick={() => close(t.id)} title="关闭会话">
                  <Dismiss16Regular />
                </button>
              </div>
            ))}
        </div>
        {(sessions.length > 0 || login.id) && (
          <button className="ico" title="新建连接" onClick={() => edit()}>
            <Add20Regular />
          </button>
        )}
        <div id="session-tools" hidden={!active} />
        {!active && (
          <button
            className="ico art-toggle"
            title={art ? '隐藏背景画' : '显示背景画'}
            aria-pressed={art}
            onClick={toggle}
          >
            <Image20Regular />
          </button>
        )}
        <button
          className="ico theme-toggle"
          popoverTarget="theme-picker"
          title={'界面配色 · ' + colors.label}
          aria-label="界面配色"
        >
          <Color20Regular />
        </button>
        <div id="theme-picker" popover="auto" role="group" aria-label="选择配色">
          {themeIds.map((id) => (
            <button
              key={id}
              aria-pressed={theme === id}
              onClick={(e) => {
                switchTheme(id)
                e.currentTarget.parentElement?.hidePopover()
              }}
            >
              <span
                className="swatch"
                aria-hidden
                style={{
                  background: themes[id].bg,
                  color: themes[id].active,
                  borderColor: themes[id].line,
                }}
              >
                &gt;_
              </span>
              {themes[id].label}
              {theme === id && <Checkmark16Regular />}
            </button>
          ))}
        </div>
      </header>
      <div className="welcome" hidden={!!active}>
        {hosts.length > 0 && (
          <aside>
            <div className="bar">
              <strong>我的服务器</strong>
              <div className="grow" />
            </div>
            <div className="entries">
              {hosts.map((p) => (
                <div className={'saved ' + (login.id === p.id ? 'selected' : '')} key={p.id}>
                  <button onClick={() => edit(p)}>
                    <Server20Regular />
                    <span>
                      {p.label}
                      <small>
                        {p.user}@{p.host}
                      </small>
                    </span>
                  </button>
                  <button
                    className="ico"
                    title="移除记录"
                    disabled={!!busy}
                    onClick={async () => {
                      if (confirm('移除这条本地连接记录及保存的凭据？')) {
                        await api.call('remove', p.id)
                        forget(scope(p))
                        edit()
                        void refresh()
                      }
                    }}
                  >
                    <Delete16Regular />
                  </button>
                </div>
              ))}
            </div>
          </aside>
        )}
        <main>
          <div className="login-pane">
            <form
              className="login"
              onSubmit={(e) => {
                e.preventDefault()
                void connect()
              }}
            >
              <h1>{login.id ? '连接服务器' : '新建 SSH 连接'}</h1>
              <fieldset disabled={!!busy}>
                <div className="cols">
                  <Field label="主机地址">
                    <Input
                      ref={hostInput}
                      contentBefore={<Server20Regular />}
                      autoFocus
                      required
                      placeholder="IP 或域名"
                      value={login.host}
                      onChange={(_, d) => patch({ host: d.value })}
                    />
                  </Field>
                  <Field label="端口">
                    <Input
                      type="number"
                      min={1}
                      max={65535}
                      required
                      value={String(login.port || '')}
                      onChange={(_, d) => patch({ port: Number(d.value) })}
                    />
                  </Field>
                </div>
                <div className="cols equal">
                  <Field label="用户名">
                    <Input
                      contentBefore={<Person16Regular />}
                      required
                      placeholder="登录账号"
                      value={login.user}
                      onChange={(_, d) => patch({ user: d.value })}
                    />
                  </Field>
                  <Field label="连接名称">
                    <Input
                      contentBefore={<Tag16Regular />}
                      placeholder="可选"
                      value={login.label}
                      onChange={(_, d) => patch({ label: d.value })}
                    />
                  </Field>
                </div>
                <TabList
                  size="small"
                  selectedValue={login.key ? 'key' : 'pass'}
                  aria-label="认证方式"
                  onTabSelect={(_, d) => {
                    if (login.key === (d.value === 'key')) return
                    showPassword(false)
                    patch({ key: d.value === 'key', password: '' })
                  }}
                >
                  <Tab icon={<LockClosed16Regular />} value="pass">
                    密码
                  </Tab>
                  <Tab icon={<Key16Regular />} value="key">
                    SSH 私钥
                  </Tab>
                </TabList>
                {login.key && (
                  <Button
                    type="button"
                    className="key-picker"
                    icon={<FolderOpen20Regular />}
                    onClick={async () => {
                      const key = await api.call('selectKey')
                      if (key) patch({ keyPath: key.path, keyToken: key.token })
                    }}
                  >
                    <span title={login.keyPath}>{login.keyPath || '选择本地私钥'}</span>
                  </Button>
                )}
                <Input
                  ref={secretInput}
                  type={reveal ? 'text' : 'password'}
                  contentAfter={
                    <button
                      className="ico"
                      type="button"
                      aria-label={reveal ? '隐藏口令' : '显示口令'}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => showPassword(!reveal)}
                    >
                      {reveal ? <EyeOff20Regular /> : <Eye20Regular />}
                    </button>
                  }
                  aria-label="认证口令"
                  autoComplete="off"
                  placeholder={
                    hasSaved
                      ? login.remember
                        ? '已保存，留空可直接连接'
                        : '留空使用原口令，连接成功后移除'
                      : login.key
                        ? '私钥口令（可选）'
                        : '服务器密码'
                  }
                  value={login.password ?? ''}
                  onChange={(_, d) => patch({ password: d.value })}
                />
                <Checkbox
                  label="在本机加密保存口令"
                  checked={login.remember}
                  onChange={(_, d) => patch({ remember: !!d.checked })}
                />
              </fieldset>
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              <div className="actions">
                {busy ? (
                  <Button type="button" onClick={() => api.call('close', busy)}>
                    取消连接
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  appearance="primary"
                  disabled={!!busy}
                  iconPosition="after"
                  icon={busy ? <Spinner size="tiny" /> : <ArrowRight20Regular />}
                >
                  {busy ? '正在连接' : '连接'}
                </Button>
              </div>
            </form>
          </div>
          {art && <Landscape />}
        </main>
      </div>
      {sessions.map((t) => (
        <Session key={t.id} {...t} onEnd={endSession} active={active === t.id} />
      ))}
    </FluentProvider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
