import { Download, WifiOff } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { Modal } from './ui'

type Prompt = Event & { prompt: () => Promise<unknown> }
let prompt: Prompt | null = null
let installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

// Browsers fire this once, often before React has started.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as Prompt; changed() })
window.addEventListener('appinstalled', () => { installed = true; prompt = null; changed() })
if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => null) })

const agent = navigator.userAgent
const ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
const macSafari = !ios && /Macintosh/.test(agent) && /Version\/[\d.]+ Safari/.test(agent)
const STEPS = ios
  ? ['Open this page in Safari.', 'Tap the Share button, the square with an arrow pointing up.', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”, then open TraceTruck from your home screen and sign in.']
  : macSafari
    ? ['Open the File menu at the top of the screen.', 'Choose “Add to Dock”.', 'Click “Add”, then open TraceTruck from the Dock.']
    : ['Open this page in Chrome or Edge.', 'Open the browser menu, the three dots.', 'Choose “Install app” or “Add to Home screen”.']

export function InstallButton({ className, size = 18 }: { className: string; size?: number }) {
  const [help, setHelp] = useState(false)
  const done = useSyncExternalStore(subscribe, () => installed)
  if (done) return null
  const install = async () => {
    if (!prompt) return setHelp(true)
    const p = prompt
    prompt = null // each one works only once
    await p.prompt()
  }
  return <>
    <button type="button" onClick={install} className={className}><Download size={size} />Install app</button>
    {help && <Modal title="Install TraceTruck" onClose={() => setHelp(false)}>
      <ol className="grid gap-3">{STEPS.map((s, i) => <li key={s} className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-sign text-sm font-bold text-white">{i + 1}</span><span className="pt-0.5">{s}</span></li>)}</ol>
    </Modal>}
  </>
}

const network = (l: () => void) => { window.addEventListener('online', l); window.addEventListener('offline', l); return () => { window.removeEventListener('online', l); window.removeEventListener('offline', l) } }
export function OfflineBar() {
  const online = useSyncExternalStore(network, () => navigator.onLine)
  return online ? null : <p role="status" className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm font-semibold text-white"><WifiOff size={16} />No internet. Positions on screen are not live.</p>
}
