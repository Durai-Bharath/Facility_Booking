import { useId, useState } from 'react'

/** Build a list of user ids: type an id and press Enter or Add; remove with ×. */
export default function MemberInput({ label, members, onChange }) {
  const id = useId()
  const [input, setInput] = useState('')
  const add = () => {
    const value = input.trim()
    if (value && !members.includes(value)) onChange([...members, value])
    setInput('')
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-slate-700">{label} ({members.length})</label>
      <div className="flex flex-wrap items-center gap-1.5">
        {members.map(m => (
          <span key={m} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700">
            {m}
            <button type="button" onClick={() => onChange(members.filter(x => x !== m))} aria-label={`Remove ${m}`} className="font-bold leading-none text-slate-500 hover:text-red-600">×</button>
          </span>
        ))}
        <input
          id={id} value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          placeholder="User ID, then Enter"
          className="w-36 rounded border border-slate-300 px-2 py-0.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button type="button" onClick={add} className="rounded bg-primary px-2 py-0.5 text-xs text-white hover:bg-primary-dark">Add</button>
      </div>
    </div>
  )
}
