import { useEffect, useRef } from 'react'
import { editor, KeyCode, KeyMod, languages } from 'monaco-editor/editor'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/yaml/register'
import 'monaco-editor/languages/definitions/ini/register'
import 'monaco-editor/languages/definitions/shell/register'
import 'monaco-editor/languages/definitions/dockerfile/register'
import Worker from 'monaco-editor/editor/editor.worker.js?worker'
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
editor.defineTheme('shell', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#1d1f29',
    'editor.lineHighlightBackground': '#252936',
    'editorLineNumber.foreground': '#858ba3',
  },
})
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
              : 'configuration'
    const options = {
      theme: 'shell',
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
