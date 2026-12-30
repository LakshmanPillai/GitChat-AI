import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Moon, Sun, X } from 'lucide-react'

export function Brand({ home }: { home?: () => void }) {
  const label = (
    <>
      <img width="30" height="30" alt="" src="/logo.svg" />
      GitChat
    </>
  )
  return home ? (
    <button aria-label="GitChat home" onClick={home} className="brand">
      {label}
    </button>
  ) : (
    <div className="brand">{label}</div>
  )
}
export function Theme() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
  return (
    <button
      className="icon"
      title={label}
      aria-label={label}
      onClick={() => {
        const theme = dark ? 'light' : 'dark'
        document.documentElement.dataset.theme = theme
        localStorage.setItem('theme', theme)
        setDark(!dark)
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
export function CopyButton({ text, label = 'Copy code' }: { text: string; label?: string }) {
  const [status, set] = useState('')
  return (
    <button
      className="icon"
      title={status || label}
      aria-label={status || label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('Copied')
        } catch {
          set('Copy failed')
        }
        setTimeout(() => set(''), 1800)
      }}
    >
      {status === 'Copied' ? <Check size={15} /> : status ? '!' : <Copy size={15} />}
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  kind = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  kind?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={kind}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalBody">
        <header className="bar">
          <h2 className="truncate">{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
