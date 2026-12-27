import type { Hint } from './catalog'

// Only literal suggestions. Remote lookups are limited to the existing named providers.
type Option = [names: string, description: string, values?: string[]]
const logs: Option[] = [
  ['--follow -f', '持续跟踪日志'],
  ['--tail -n', '末尾行数', ['50', '100', '200']],
  ['--since', '起始时间', ['10m', '1h', '24h']],
  ['--until', '截止时间', ['10m', '1h']],
  ['--timestamps -t', '显示时间戳'],
]
const specs: Record<string, Option[]> = {
  'docker logs': [...logs, ['--details', '显示额外信息']],
  'docker compose logs': [...logs, ['--no-color', '纯文本输出'], ['--no-log-prefix', '不显示服务前缀']],
  'docker compose up': [
    ['--detach -d', '后台启动'],
    ['--build', '启动前构建镜像'],
    ['--no-deps', '不启动依赖服务'],
    ['--pull', '镜像拉取策略', ['always', 'missing', 'never']],
    ['--wait', '等待服务就绪'],
  ],
  'docker ps': [
    ['--all -a', '包含已停止的容器'],
    ['--quiet -q', '只显示容器 ID'],
    ['--no-trunc', '完整显示信息'],
    ['--size -s', '显示磁盘占用'],
    ['--filter -f', '按状态筛选', ['status=running', 'status=exited', 'status=paused']],
  ],
  'docker compose ps': [
    ['--all -a', '列出所有容器'],
    ['--quiet -q', '只显示容器 ID'],
    ['--services', '只列出服务名'],
  ],
  'git status': [
    ['--short -s', '简短格式'],
    ['--branch -b', '显示分支'],
    ['--ignored', '显示被忽略的文件'],
    ['--porcelain', '机器可读格式'],
  ],
  'git log': [
    ['--oneline', '每条提交一行'],
    ['--graph', '显示分支图'],
    ['--decorate', '显示引用名称'],
    ['--all', '全部引用'],
    ['--stat', '变更统计'],
    ['--max-count -n', '提交数量', ['5', '10', '20']],
  ],
  'git diff': [
    ['--stat', '变更统计'],
    ['--cached --staged', '查看暂存区'],
    ['--name-only', '只显示文件名'],
    ['--name-status', '文件名及状态'],
  ],
  'systemctl status': [
    ['--no-pager', '禁用分页'],
    ['--full -l', '不截断输出'],
    ['--lines -n', '日志行数', ['20', '50', '100']],
  ],
  journalctl: [
    ['--follow -f', '跟踪日志'],
    ['--unit -u', '指定服务', []],
    ['--lines -n', '日志行数', ['50', '100', '200']],
    ['--no-pager', '禁用分页'],
    ['--since -S', '起始时间', ['today', 'yesterday']],
  ],
  ls: [
    ['-l', '详细列表'],
    ['--all -a', '显示隐藏文件'],
    ['--human-readable -h', '易读的文件大小'],
    ['--reverse -r', '反向排序'],
    ['-t', '按修改时间排序'],
  ],
}
export function options(value: string): {
  rows: Hint[]
  target?: 'services' | 'containers'
  prefix?: string
} {
  const cmd = value.replace(/^sudo +/, '')
  const base = Object.keys(specs).find((name) => cmd.startsWith(name + ' '))
  if (!base) return { rows: [] }
  const spec = specs[base]
  const args = cmd.slice(base.length).trimStart().split(/ +/)
  const prefix = args.pop()!
  const start = value.slice(0, value.length - prefix.length)
  const used = new Set<Option>()
  let pending: Option | undefined,
    hasTarget = false
  for (const word of args) {
    if (pending) {
      pending = undefined
      continue
    }
    if (word === '--') return { rows: [] }
    const flag = spec.find(([names]) => names.split(' ').includes(word.split('=')[0]))
    if (!flag) {
      if (word.startsWith('-')) return { rows: [] }
      hasTarget = true
      continue
    }
    used.add(flag)
    if (flag[2] && !word.includes('=')) pending = flag
  }
  if (pending) {
    if (pending[0] === '--unit -u') return { rows: [], target: 'services', prefix }
    return { rows: pending[2]!.filter((x) => x.startsWith(prefix)).map((x) => [start + x, pending![1]]) }
  }
  const rows: Hint[] = []
  if (prefix.startsWith('-') || (!prefix && args.length > 0)) {
    for (const option of spec) {
      if (used.has(option)) continue
      const [names, desc, values] = option
      const name = names.split(' ').find((n) => n.startsWith(prefix))
      if (name) rows.push([start + name + (values ? ' ' : ''), desc])
    }
  }
  const target =
    !hasTarget && !prefix.startsWith('-')
      ? base === 'docker logs'
        ? 'containers'
        : base === 'systemctl status'
          ? 'services'
          : undefined
      : undefined
  return { rows, target, prefix }
}
