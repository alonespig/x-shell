import { create } from 'zustand'
export const failed = (e: unknown) => String(e).replace(/^.*Error: /, '')
type State = {
  art: boolean
  dirty: Set<string>
  light: boolean
  toggle: () => void
  setDirty: (id: string, b: boolean) => void
  switchTheme: () => void
}
export const useApp = create<State>((set, get) => ({
  art: localStorage.getItem('art') !== 'false',
  dirty: new Set(),
  light: localStorage.getItem('theme') === 'paper',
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
  switchTheme() {
    const light = !get().light
    localStorage.setItem('theme', light ? 'paper' : 'sea')
    set({ light })
  },
}))
