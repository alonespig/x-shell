import type { FigArg, FigFlag, FigNode } from '../shared'
import type { Hint } from './catalog'

const cache = new Map<string, Promise<FigNode | null>>()
function load(name: string) {
  const hit = cache.get(name)
  if (hit) return hit
  const next = window.shell.call('fig', name).catch(() => {
    cache.delete(name)
    return null
  })
  if (cache.size >= 32) cache.delete([...cache.keys()].find((k) => k !== '')!)
  cache.set(name, next)
  return next
}
export type FigResult = { rows: Hint[]; path?: FigArg['path'] }
const empty: FigResult = { rows: [] }
export async function figSuggestions(input: string): Promise<FigResult> {
  const cmd = input.replace(/^sudo +/, '')
  if (!cmd || !/^[\w@.:/+= -]+$/.test(cmd)) return empty
  const words = cmd.split(/ +/)
  const prefix = words.pop()!
  const base = input.slice(0, input.length - prefix.length)
  const root = await load('')
  if (!root) return empty
  if (!words.length)
    return {
      rows: root.names
        .filter((n) => n.startsWith(prefix) && n !== prefix)
        .map((n) => [base + n, '命令']),
    }
  const name = words.shift()!
  if (!root.names.includes(name)) return empty
  let node = await load(name)
  if (!node) return empty
  let flags = node.flags ?? [],
    position = 0,
    pending: FigArg | undefined
  const used = new Set<FigFlag>()
  for (const word of words) {
    if (pending) {
      if (!pending.optional || !word.startsWith('-')) {
        pending = undefined
        continue
      }
      pending = undefined
    }
    if (word === '--') return empty
    if (word.startsWith('-')) {
      const flag = flags.find((f) => f.names.includes(word.split('=')[0]))
      if (flag) {
        used.add(flag)
        if (!word.includes('=')) pending = flag.arg
      }
      continue
    }
    const sub: FigNode | undefined = node.sub?.find((s) => s.names.includes(word))
    if (sub && !position) {
      node = sub.link ? ((await load(sub.link)) ?? sub) : sub
      flags = [...(node.flags ?? []), ...flags.filter((f) => f.persistent)]
    } else if (!node.args?.[position]?.variadic) position++
  }
  let arg = pending ?? node.args?.[position]
  let text = prefix,
    start = base
  if (!pending && prefix.startsWith('-')) {
    const eq = prefix.indexOf('=')
    if (eq < 0) {
      const rows: Hint[] = []
      for (const f of flags) {
        if (used.has(f) && !f.repeat) continue
        const option = f.names.find((n) => n.startsWith(prefix) && n !== prefix)
        if (option) rows.push([base + option + (f.arg ? (f.separator ?? ' ') : ''), '选项'])
      }
      return { rows }
    }
    arg = flags.find((f) => f.names.includes(prefix.slice(0, eq)))?.arg
    text = prefix.slice(eq + 1)
    start = base + prefix.slice(0, eq + 1)
  }
  const rows: Hint[] = []
  if (!pending && !position && !prefix.startsWith('-')) {
    for (const sub of node.sub ?? []) {
      const choice = sub.names.find((n) => n.startsWith(prefix) && n !== prefix)
      if (choice) rows.push([base + choice, '子命令'])
    }
  }
  for (const v of arg?.values ?? []) if (v.startsWith(text)) rows.push([start + v, '参数'])
  return { rows, path: arg?.path }
}
