import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, EventData } from '../shared'
const bridge: Bridge = {
  call: (method, ...args) => ipcRenderer.invoke('request', method, ...args),
  write: (id, data) => ipcRenderer.send('input', id, data),
  resize: (id, cols, rows) => ipcRenderer.send('resize', id, cols, rows),
  listen: (fn) => {
    const cb = (_: unknown, e: EventData) => fn(e)
    ipcRenderer.on('session', cb)
    return () => {
      ipcRenderer.off('session', cb)
    }
  },
  dirty: (value) => ipcRenderer.send('dirty', value),
}
contextBridge.exposeInMainWorld('shell', bridge)
