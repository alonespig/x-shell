import type { ThemeId } from './themes'
export type Profile = {
  id: string
  label: string
  host: string
  port: number
  user: string
  key: boolean
  remember: boolean
  keyPath?: string
}
export type Login = Profile & { password?: string; keyToken?: string }
export type Connected = { profile: Profile; warning?: string }
export type Entry = { name: string; dir: boolean; link: boolean; size: number }
export type Listing = { path: string; entries: Entry[] }
export type Doc = { path: string; content: string; hash: string }
export type FigArg = {
  values?: string[]
  path?: 'filepaths' | 'folders'
  variadic?: boolean
  optional?: boolean
}
export type FigFlag = {
  names: string[]
  arg?: FigArg
  repeat?: boolean
  persistent?: boolean
  separator?: '='
}
export type FigNode = {
  names: string[]
  sub?: FigNode[]
  args?: FigArg[]
  flags?: FigFlag[]
  link?: string
}
export type QueryKind =
  'containers' | 'allContainers' | 'services' | 'images' | 'branches' | 'remotes' | 'scripts'
export type NameQuery = { kind: QueryKind; cwd: string }
export type RequestMap = {
  theme: [[ThemeId], void]
  profiles: [[], Profile[]]
  remove: [[string], void]
  selectKey: [[], { path: string; token: string } | null]
  connect: [[string, Login], Connected]
  close: [[string], void]
  list: [[string, string], Listing]
  read: [[string, string], Doc]
  save: [[string, Doc], Doc]
  names: [[string, NameQuery], string[]]
  fig: [[string], FigNode | null]
}
export type EventData = { id: string; type: 'data' | 'closed' | 'ready'; data: string | Uint8Array }
export type Bridge = {
  call: <K extends keyof RequestMap>(method: K, ...args: RequestMap[K][0]) => Promise<RequestMap[K][1]>
  write: (id: string, data: string) => void
  resize: (id: string, cols: number, rows: number) => void
  listen: (fn: (event: EventData) => void) => () => void
  dirty: (hasChanges: boolean) => void
}
declare global {
  interface Window {
    shell: Bridge
  }
}
