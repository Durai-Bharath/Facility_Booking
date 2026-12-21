import { useState } from 'react'
import PageHeader from '../../../components/layout/PageHeader'
import Tabs from '../../../components/ui/Tabs'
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
      <PageHeader description="Faculty timetables and the academic calendar. Generate weeks after changing timetables or the calendar." />
      <Tabs label="Timetable and calendar" tabs={TABS} value={tab} onChange={setTab}><Panel /></Tabs>
    </div>
  )
}
