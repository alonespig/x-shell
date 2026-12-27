import { resolveTheme, type ThemeId } from '../themes'
import { create } from 'zustand'
export const failed = (e: unknown) => String(e).replace(/^.*Error: /, '')
type State = {
  art: boolean
  dirty: Set<string>
  theme: ThemeId
  toggle: () => void
  setDirty: (id: string, b: boolean) => void
  switchTheme: (theme: ThemeId) => void
}
export const useApp = create<State>((set, get) => ({
  art: localStorage.getItem('art') !== 'false',
  dirty: new Set(),
  theme: resolveTheme(localStorage.getItem('theme')),
  toggle() {
    const art = !get().art
    localStorage.setItem('art', String(art))
    set({ art })
  },
  setDirty(id, b) {
    const dirty = new Set(get().dirty)
    if (b) dirty.add(id)
    else dirty.delete(id)
    window.shell.dirty(dirty.size > 0)
    set({ dirty })
  },
  switchTheme(theme) {
    localStorage.setItem('theme', theme)
    set({ theme })
  },
}))
