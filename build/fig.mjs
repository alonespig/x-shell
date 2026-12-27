// Extract data at build time. No Fig code, scripts, or generator functions ship to the terminal.
import specs from '@withfig/autocomplete/dynamic'
import { mkdir, writeFile } from 'node:fs/promises'

const dir = 'out/fig'
await mkdir(dir, { recursive: true })
const array = (x) => (Array.isArray(x) ? x : x == null ? [] : [x])
const words = (x) => array(x).filter((v) => typeof v === 'string' && /^[\w@.:/+-]{1,100}$/.test(v))
function arg(a) {
  if (!a) return undefined
  const values = words(
    array(a.suggestions).flatMap((v) => (typeof v === 'string' ? v : array(v?.name))),
  ).slice(0, 120)
  const path = array(a.template).find((t) => t === 'filepaths' || t === 'folders')
  return {
    values: values.length ? values : undefined,
    path,
    variadic: a.isVariadic || undefined,
    optional: a.isOptional || undefined,
  }
}
function node(item, depth = 0) {
  if (!item || item.hidden || depth > 14) return []
  const names = words(item.name)
  if (!names.length) return []
  const sub = array(item.subcommands).flatMap((s) => node(s, depth + 1))
  const flags = array(item.options)
    .filter((f) => f && !f.hidden && words(f.name).length)
    .map((f) => ({
      names: words(f.name),
      arg: arg(array(f.args)[0]),
      repeat: f.isRepeatable || undefined,
      persistent: f.isPersistent || undefined,
      separator: f.requiresSeparator === true ? '=' : f.requiresSeparator === '=' ? '=' : undefined,
    }))
  const args = array(item.args).map(arg).filter(Boolean)
  const link =
    typeof item.loadSpec === 'string' && Object.hasOwn(specs, item.loadSpec) ? item.loadSpec : undefined
  return [
    {
      names,
      sub: sub.length ? sub : undefined,
      flags: flags.length ? flags : undefined,
      args: args.length ? args : undefined,
      link,
    },
  ]
}
const index = Object.create(null)
let count = 0
for (const [key, load] of Object.entries(specs)) {
  const spec = (await load()).default
  const tree = node(spec)[0]
  if (!tree) continue
  const id = count++
  index[key] = id
  if (!key.includes('/')) for (const name of tree.names) index[name] ??= id
  await writeFile(dir + '/' + id + '.json', JSON.stringify(tree))
}
for (const key of ['git', 'docker', 'docker-compose', 'kubectl', 'npm'])
  if (!Object.hasOwn(index, key)) throw Error('Missing Fig spec ' + key)
await writeFile(dir + '/index.json', JSON.stringify(index))
console.log(
  'Fig:',
  count,
  'static specs,',
  Object.keys(index).filter((k) => !k.includes('/')).length,
  'top-level names',
)
