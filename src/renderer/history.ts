import type { Profile } from '../shared'
import type { Hint } from './catalog'

type Entry = { line: string; cwd: string; count: number; last: number }
const records = new Map<string, Entry[]>()
export function scope(profile: Profile) {
  return JSON.stringify([profile.host.toLowerCase(), profile.port, profile.user])
}
export function forget(key: string) {
  records.delete(key)
}
// In memory only. Ignore free-form shell input, assignments and credential-bearing commands.
const allowed =
  /^(?:sudo +)?(?:(?:docker(?: compose)?|git|systemctl|journalctl|kubectl|helm|npm|pnpm|yarn|pm2|nginx|ls|cd|pwd|cat|tail|head|less|vim|nano|du|df|free|ps|top|ss|uname|uptime|whoami|stat)(?: |$))/
const sensitive =
  /password|passwd|passphrase|token|secret|authorization|credential|cookie|private|api[-_]?key|\.env|\.ssh|login|--env|--header|--from-literal|--set|--config|--key|(?:^| )-(?:e|p|H|i|u)\S*|[a-zA-Z0-9_+-]{32,}/i
export function remember(key: string, line: string, cwd: string) {
  line = line.trimEnd()
  if (line.length > 200 || !allowed.test(line) || !/^[\w./:+@ -]+$/.test(line) || sensitive.test(line))
    return
  if (
    /^(?:sudo +)?(?:git (?:config|commit)|docker (?:run|exec|build)|kubectl (?:exec|create)|(?:npm|pnpm|yarn) config)(?: |$)/.test(
      line,
    )
  )
    return
  const list = records.get(key) ?? []
  const at = list.findIndex((e) => e.line === line)
  const count = at < 0 ? 1 : list.splice(at, 1)[0].count + 1
  list.unshift({ line, cwd, count, last: Date.now() })
  if (list.length > 100) list.pop()
  records.set(key, list)
}
export function predict(key: string, input: string, cwd: string): Hint[] {
  if (!input) return []
  const now = Date.now()
  const score = (e: Entry) =>
    Math.log2(e.count) + 2 / (1 + (now - e.last) / 600000) + (cwd && e.cwd === cwd ? 2 : 0)
  return (records.get(key) ?? [])
    .filter((e) => e.line.startsWith(input) && e.line !== input)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3)
    .map((e) => [e.line, '历史'])
}
