import { type ReactNode, useEffect, useRef } from 'react'
import { ChevronDown, Play, Square, X } from 'lucide-react'
import stickers from './stickers.webp'

export function fretLabel(label: string) {
  return Array.from(label, (char, i) =>
    char === '♭' || char === '♯' ? <i className="accidental" key={i}>{char}</i> : char
  )
}

export function PlayIcon({ active, size = 15 }: { active: boolean; size?: number }) {
  return active ? <Square size={size} fill="currentColor" /> : <Play size={size} fill="currentColor" />
}

export function Sticker({ n }: { n: number }) {
  return (
    <span className={'sticker s' + n}>
      <i style={{ backgroundImage: 'url(' + stickers + ')' }} />
    </span>
  )
}

export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: number
  onChange: (v: number) => void
  options: string[]
  label: string
}) {
  return (
    <label className="select">
      <span>{options[value]}</span>
      <ChevronDown size={15} />
      <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((opt, i) => (
          <option value={i} key={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-body">
        <div className="row spaced">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
