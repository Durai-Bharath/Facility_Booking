import { useId, useRef } from 'react'

/**
 * Accessible tabs (WAI-ARIA tabs pattern): the selected tab is in the tab order, arrow keys,
 * Home and End move between tabs. tabs: [{ key, label }]. children: the selected panel's content.
 */
export default function Tabs({ label, tabs, value, onChange, children }) {
  const baseId = useId()
  const refs = useRef({})
  const index = tabs.findIndex(t => t.key === value)

  const select = i => {
    const tab = tabs[(i + tabs.length) % tabs.length]
    onChange(tab.key)
    refs.current[tab.key]?.focus()
  }
  const onKeyDown = e => {
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }
    if (e.key in moves) { e.preventDefault(); select(moves[e.key]) }
  }

  return (
    <div>
      <div className="mb-6 border-b border-slate-200">
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="scrollbar-thin flex gap-1 overflow-x-auto">
        {tabs.map(t => {
          const selected = t.key === value
          return (
            <button
              key={t.key}
              ref={el => { refs.current[t.key] = el }}
              id={`${baseId}-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(t.key)}
              className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${selected ? 'border-brand-700 text-brand-800' : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'}`}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${value}`} tabIndex={0} className="focus-visible:outline-offset-4">
        {children}
      </div>
    </div>
  )
}
