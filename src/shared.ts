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
export type RequestMap = {
  theme: [[boolean], void]
  profiles: [[], Profile[]]
  remove: [[string], void]
  selectKey: [[], { path: string; token: string } | null]
  connect: [[string, Login], Connected]
  close: [[string], void]
  list: [[string, string], Listing]
  read: [[string, string], Doc]
  save: [[string, Doc], Doc]
  names: [[string, 'containers' | 'services'], string[]]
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
