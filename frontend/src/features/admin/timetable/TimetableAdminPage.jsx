import { useState } from 'react'
import PageHeader from '../../../components/layout/PageHeader'
import TimetableBuilder from './TimetableBuilder'
import WeekGeneration from './WeekGeneration'
import SpecialDays from './SpecialDays'
import Holidays from './Holidays'

const TABS = [
  { key: 'timetable', label: 'Build timetable', Panel: TimetableBuilder },
  { key: 'weeks', label: 'Generate weeks', Panel: WeekGeneration },
  { key: 'special', label: 'Special working days', Panel: SpecialDays },
  { key: 'holidays', label: 'Holidays', Panel: Holidays },
]

/** Faculty timetables and the academic calendar (week generation, special Saturdays, holidays). */
export default function TimetableAdminPage() {
  const [tab, setTab] = useState(TABS[0].key)
  const { Panel } = TABS.find(t => t.key === tab)
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Timetable & Calendar" />
      <div role="tablist" aria-label="Timetable and calendar" className="mx-auto mb-6 flex w-fit flex-wrap gap-1 rounded-xl bg-white p-1 shadow">
        {TABS.map(t => (
          <button
            key={t.key} id={`tt-tab-${t.key}`} type="button" role="tab" aria-selected={tab === t.key} aria-controls="tt-panel"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${tab === t.key ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="tt-panel" aria-labelledby={`tt-tab-${tab}`}><Panel /></div>
    </div>
  )
}
