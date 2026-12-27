import { themes, themeIds } from '../themes'
import { useEffect, useRef } from 'react'
import { editor, KeyCode, KeyMod, languages } from 'monaco-editor/editor'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/yaml/register'
import 'monaco-editor/languages/definitions/ini/register'
import 'monaco-editor/languages/definitions/shell/register'
import 'monaco-editor/languages/definitions/dockerfile/register'
import Worker from 'monaco-editor/editor/editor.worker.js?worker'
import { useApp } from './store'
import type { Doc } from '../shared'
Object.assign(self, { MonacoEnvironment: { getWorker: () => new Worker() } })
languages.register({ id: 'configuration' })
languages.setMonarchTokensProvider('configuration', {
  tokenizer: {
    root: [
      [/#.*$/, 'comment'],
      [/"(?:[^"\\]|\\.)*"/, 'string'],
      [/[0-9]+/, 'number'],
      [/[$][a-zA-Z_]+/, 'variable'],
      [/[a-zA-Z_][\w.-]*/, 'keyword'],
      [/[{};=]/, 'delimiter'],
    ],
  },
})
for (const id of themeIds) {
  const { light, bg, ink, current, muted, active, selection, blue, gold, pop, line } = themes[id]
  editor.defineTheme(id, {
    base: light ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: blue.slice(1) },
      { token: 'string', foreground: (id === 'onyx' ? themes.onyx.brightGreen : active).slice(1) },
      { token: 'number', foreground: gold.slice(1) },
      { token: 'comment', foreground: muted.slice(1) },
      { token: 'variable', foreground: light ? '834693' : id === 'onyx' ? 'D782FF' : 'E6C2FF' },
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': ink,
      'editor.lineHighlightBackground': current,
      'editorLineNumber.foreground': muted,
      'editorLineNumber.activeForeground': active,
      'editorCursor.foreground': active,
      'editor.selectionBackground': selection,
      'editorWidget.background': pop,
      'editorWidget.border': line,
      'editorGutter.background': bg,
    },
  })
}
export default function Editor({
  doc,
  initial,
  change,
  save,
  other,
}: {
  doc: Doc
  initial: string
  change: (value: string) => void
  save: (value: string) => void
  other?: Doc
}) {
  const theme = useApp((state) => state.theme)
  const fontWeight = theme === 'onyx' ? '500' : '400'
  const panes = useRef<editor.ICodeEditor[]>([])
  useEffect(() => {
    editor.setTheme(theme)
    for (const pane of panes.current) pane.updateOptions({ fontWeight })
  }, [theme, fontWeight])
  const el = useRef<HTMLDivElement>(null),
    latest = useRef({ change, save })
  latest.current = { change, save }
  useEffect(() => {
    const path = doc.path,
      language = /\.ya?ml$/.test(path)
        ? 'yaml'
        : /\.sh$/.test(path)
          ? 'shell'
          : /\.ini$/.test(path)
            ? 'ini'
            : /Dockerfile$/.test(path)
              ? 'dockerfile'
              : /\.txt$/i.test(path)
                ? 'plaintext'
                : 'configuration'
    const options = {
      theme,
      fontWeight,
      fontSize: 14,
      fontFamily: 'JetBrains Mono, Consolas, monospace',
      minimap: { enabled: false },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      padding: { top: 12 },
      tabSize: 2,
      renderWhitespace: 'selection' as const,
    }
    const model = editor.createModel(initial, language)
    const base = other ? editor.createModel(other.content, language) : undefined
    const diff = base
      ? editor.createDiffEditor(el.current!, { ...options, renderSideBySide: true })
      : undefined
    if (base && diff) diff.setModel({ original: base, modified: model })
    const view = diff?.getModifiedEditor() ?? editor.create(el.current!, { ...options, model })
    panes.current = diff ? [diff.getOriginalEditor(), view] : [view]
    model.onDidChangeContent(() => latest.current.change(model.getValue(undefined, true)))
    view.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () =>
      latest.current.save(model.getValue(undefined, true)),
    )
    view.focus()
    return () => {
      panes.current = []
      if (diff) diff.dispose()
      else view.dispose()
      model.dispose()
      base?.dispose()
    }
  }, [doc.path, other])
  return <div className="monaco" ref={el} />
}
