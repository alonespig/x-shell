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
for (const light of [false, true]) {
  editor.defineTheme(light ? 'paper' : 'sea', {
    base: light ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: light ? '195FB0' : '81BAFF' },
      { token: 'string', foreground: light ? '096D57' : '7BE0C0' },
      { token: 'number', foreground: light ? '8D5114' : 'F2BC83' },
      { token: 'comment', foreground: light ? '62707A' : '8CA1B5' },
      { token: 'variable', foreground: light ? '834693' : 'CAA5FC' },
    ],
    colors: {
      'editor.background': light ? '#fffefa' : '#10151e',
      'editor.foreground': light ? '#203345' : '#e5ecf5',
      'editor.lineHighlightBackground': light ? '#edf4f5' : '#172534',
      'editorLineNumber.foreground': light ? '#61717e' : '#8599ae',
      'editorLineNumber.activeForeground': light ? '#08735b' : '#63e1b6',
      'editorCursor.foreground': light ? '#08735b' : '#63e1b6',
      'editor.selectionBackground': light ? '#b9dfed' : '#294965',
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
  const theme = useApp((state) => state.light) ? 'paper' : 'sea'
  useEffect(() => {
    editor.setTheme(theme)
  }, [theme])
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
    model.onDidChangeContent(() => latest.current.change(model.getValue(undefined, true)))
    view.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () =>
      latest.current.save(model.getValue(undefined, true)),
    )
    view.focus()
    return () => {
      if (diff) diff.dispose()
      else view.dispose()
      model.dispose()
      base?.dispose()
    }
  }, [doc.path, other])
  return <div className="monaco" ref={el} />
}
