import { useState } from 'react'
import { formatDate } from '../../../lib/campusTime'
import PageHeader from '../../../components/layout/PageHeader'
import Card from '../../../components/ui/Card'
import Tabs from '../../../components/ui/Tabs'
import BulkImport from '../BulkImport'
import { addCourses } from '../api'
import { parseCoursesCsv } from './coursesCsv'
import Holidays from './Holidays'
import SetupList from './SetupList'
import SpecialDays from './SpecialDays'

const splitList = text => text.split(',').map(s => s.trim()).filter(Boolean)

const Semesters = () => (
  <SetupList
    kind="semesters" noun="Semester" nameOf={s => s.name}
    intro="Timetabled classes reserve their rooms every week from the first to the last day of the semester."
    fields={[
      { name: 'name', label: 'Name', required: true, maxLength: 100, placeholder: 'e.g. Even 2026-27' },
      { name: 'startDate', label: 'First day', required: true, type: 'date' },
      { name: 'endDate', label: 'Last day', required: true, type: 'date' },
    ]}
    columns={[
      { key: 'name', label: 'Name', className: 'font-medium' },
      { key: 'startDate', label: 'First day', render: s => formatDate(s.startDate) },
      { key: 'endDate', label: 'Last day', render: s => formatDate(s.endDate) },
    ]}
    toForm={s => s} fromForm={v => v}
  />
)

const Programs = () => (
  <SetupList
    kind="programs" noun="Program" nameOf={p => p.name}
    intro="One class is a program, a year and a batch. Student reps are registered for one of these classes."
    fields={[
      { name: 'name', label: 'Name', required: true, maxLength: 100, placeholder: 'e.g. BE CSE' },
      { name: 'years', label: 'Number of years', required: true, type: 'number', min: 1, max: 6 },
      { name: 'batches', label: 'Batches', placeholder: 'P, Q, N', hint: 'Separate with commas. Leave empty if there are none.' },
    ]}
    columns={[
      { key: 'name', label: 'Name', className: 'font-medium' },
      { key: 'years', label: 'Years' },
      { key: 'batches', label: 'Batches', render: p => p.batches.join(', ') || 'None' },
    ]}
    toForm={p => ({ name: p.name, years: String(p.years), batches: p.batches.join(', ') })}
    fromForm={v => ({ name: v.name, years: Number(v.years), batches: splitList(v.batches) })}
  />
)

const COURSE_COLUMNS = [{ key: 'code', label: 'Code', className: 'font-medium' }, { key: 'name', label: 'Name' }]
const COURSE_SAMPLE = `code,name
CS101,DBMS
MA201,Probability and Statistics`

const BulkCourses = ({ onDone }) => (
  <Card title="Add many courses">
    <BulkImport
      noun="course" idKey="code" sample={COURSE_SAMPLE} columns={COURSE_COLUMNS}
      hint="Courses that are already in the list are left as they are."
      parse={parseCoursesCsv} save={addCourses} onDone={onDone}
    />
  </Card>
)

const Courses = () => (
  <SetupList
    kind="courses" noun="Course" nameOf={c => c.code}
    intro="Timetables pick their courses from this list. The code can't be changed later."
    fields={[
      { name: 'code', label: 'Code', required: true, fixed: true, maxLength: 30, placeholder: 'e.g. CS101' },
      { name: 'name', label: 'Name', required: true, maxLength: 200, placeholder: 'e.g. DBMS' },
    ]}
    columns={COURSE_COLUMNS} bulk={reload => <BulkCourses onDone={reload} />}
    toForm={c => ({ code: c.code, name: c.name })} fromForm={v => v}
  />
)

const TABS = [
  { key: 'semesters', label: 'Semesters', Panel: Semesters },
  { key: 'programs', label: 'Programs', Panel: Programs },
  { key: 'courses', label: 'Courses', Panel: Courses },
  { key: 'holidays', label: 'Holidays', Panel: Holidays },
  { key: 'special', label: 'Special working days', Panel: SpecialDays },
]

/** What class timetables are built from: semester dates, programs, courses and the calendar. */
export default function AcademicSetupPage() {
  const [tab, setTab] = useState(TABS[0].key)
  const { Panel } = TABS.find(t => t.key === tab)
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Semesters, programs, courses and the calendar that class timetables use. Changes apply at once." />
      <Tabs label="Academic setup" tabs={TABS} value={tab} onChange={setTab}><Panel /></Tabs>
    </div>
  )
}
