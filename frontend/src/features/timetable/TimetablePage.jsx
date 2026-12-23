import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { PERIOD_TIMES, WEEKDAY_NAMES } from '../../constants/periods'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { useApi } from '../../hooks/useApi'
import PageHeader from '../../components/layout/PageHeader'
import Card from '../../components/ui/Card'
import Notice from '../../components/ui/Notice'
import { SelectField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import ClassPicker from './ClassPicker'
import EditEntryDialog from './EditEntryDialog'
import EntryDialog from './EntryDialog'
import OwnBookings from './OwnBookings'
import { getPrograms, getSemesters, getTimetable } from './api'
import { EMPTY_CLASS, classKeyOf, isCompleteClass, openSemesters } from './classes'

const WEEKDAYS = [1, 2, 3, 4, 5]

/** The weekly timetable of a class: student reps see their own class, the admin chooses one. */
export default function TimetablePage() {
  const { user } = useAuth()
  const isAdmin = user.role === ROLES.ADMIN
  const setup = useApi(async () => {
    const [semesters, programs] = await Promise.all([getSemesters(), isAdmin ? getPrograms() : []])
    return { semesters: openSemesters(semesters), programs }
  }, [isAdmin])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        description={isAdmin
          ? 'Choose a class and fill in its weekly classes. Each one reserves its room for every week of the semester.'
          : 'Choose + Add in a period to reserve a facility for your class: every week, or on one date for an extra class. Every rep of your class can edit it.'}
      />
      <QueryView
        query={setup}
        loadingMessage="Loading semesters..."
        errorTitle="Could not load the timetable"
        isEmpty={d => d.semesters.length === 0}
        empty={(
          <EmptyState title="No current semester">
            {isAdmin ? <>Add the semester&apos;s dates under <Link to="/academic">Academic Setup</Link> first.</> : 'The administrator has not entered the semester\'s dates yet.'}
          </EmptyState>
        )}
      >
        {({ semesters, programs }) => <Chooser isAdmin={isAdmin} semesters={semesters} programs={programs} />}
      </QueryView>
    </div>
  )
}

function Chooser({ isAdmin, semesters, programs }) {
  const [semesterId, setSemesterId] = useState(semesters[0]._id)
  const [chosen, setChosen] = useState(EMPTY_CLASS)
  const semester = semesters.find(s => s._id === semesterId)
  const ready = !isAdmin || isCompleteClass(chosen, programs)
  const classKey = isAdmin ? classKeyOf(chosen) : undefined

  return (
    <div className="space-y-6">
      <Card bodyClassName="p-4 space-y-4">
        <SelectField
          label="Semester" className="sm:max-w-md" value={semesterId} onChange={e => setSemesterId(e.target.value)}
          options={semesters.map(s => ({ value: s._id, label: `${s.name} (${formatDate(s.startDate)} – ${formatDate(s.endDate)})` }))}
        />
        {isAdmin && <ClassPicker programs={programs} value={chosen} onChange={setChosen} />}
      </Card>
      {ready
        ? <ClassTimetable key={`${semesterId}|${classKey}`} semester={semester} classKey={classKey} isAdmin={isAdmin} />
        : <EmptyState title="Choose a class">Its timetable appears here.</EmptyState>}
    </div>
  )
}

function ClassTimetable({ semester, classKey, isAdmin }) {
  const query = useApi(() => getTimetable(semester._id, classKey), [semester._id, classKey])
  const [adding, setAdding] = useState(null) // { day, periodNo }
  const [open, setOpen] = useState(null) // the entry being managed
  const [kept, setKept] = useState([])
  const [changes, setChanges] = useState(0) // reloads the rep's extra classes and requests

  const done = result => {
    setAdding(null)
    setOpen(null)
    setKept(result?.keptBookings || [])
    setChanges(n => n + 1)
    query.reload()
  }

  return (
    <QueryView query={query} loadingMessage="Loading timetable..." errorTitle="Could not load this timetable">
      {({ classLabel, entries, classKey: loadedKey }) => (
        <section aria-labelledby="class-name" className="space-y-4">
          <h2 id="class-name" className="section-title">{classLabel}</h2>
          {kept.length > 0 && (
            <Notice kind="warning" title="Already booked on some dates">
              The class is in the timetable, but these bookings stay: {kept.map(k => `${formatDate(k.date)} (${k.bookedBy})`).join(', ')}.
            </Notice>
          )}
          <WeekGrid entries={entries} onAdd={setAdding} onOpen={setOpen} />
          {!isAdmin && <OwnBookings key={changes} />}
          {adding && (
            <EntryDialog
              slot={adding} semesterId={semester._id} classKey={loadedKey} isRep={!isAdmin}
              onClose={() => setAdding(null)} onSaved={done}
            />
          )}
          {open && <EditEntryDialog entry={open} onClose={() => { setOpen(null); query.reload() }} onSaved={done} />}
        </section>
      )}
    </QueryView>
  )
}

function WeekGrid({ entries, onAdd, onOpen }) {
  return (
    <div className="card relative overflow-x-auto">
      <table className="w-full min-w-[58rem] table-fixed border-collapse text-sm">
        <caption className="sr-only">Weekly timetable by day and period</caption>
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            <th scope="col" className="sticky left-0 z-10 w-24 bg-slate-50 px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Day</th>
            {PERIOD_TIMES.map(p => (
              <th key={p.periodNo} scope="col" className="px-2 py-2 text-left text-xs font-semibold text-slate-600">
                <span className="block uppercase tracking-wide">P{p.periodNo}</span>
                <span className="block font-normal tabular-nums">{p.start}–{p.end}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEKDAYS.map(day => (
            <tr key={day} className="border-b border-slate-100 last:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-white px-2 py-2 text-left align-top font-medium text-slate-900">{WEEKDAY_NAMES[day]}</th>
              {PERIOD_TIMES.map(({ periodNo }) => {
                const here = entries.filter(e => e.day === day && e.periodNo === periodNo)
                const where = `${WEEKDAY_NAMES[day]} period ${periodNo}`
                return (
                  <td key={periodNo} className="space-y-1 px-1.5 py-2 align-top">
                    {here.map(e => (
                      <button
                        key={e._id} type="button" onClick={() => onOpen(e)} aria-label={`${e.courseCode} on ${where}: edit or free`}
                        className="block w-full rounded-lg border border-brand-200 bg-brand-50 px-2 py-1.5 text-left text-xs text-slate-700 hover:border-brand-600"
                      >
                        <span className="block font-semibold text-slate-900">{e.courseCode}</span>
                        <span className="block break-words">{e.courseName}</span>
                        <span className="block break-words">{e.facultyName}</span>
                        <span className="block font-medium">{[e.facilityName, ...(e.equipment || [])].join(', ')}</span>
                      </button>
                    ))}
                    <button
                      type="button" onClick={() => onAdd({ day, periodNo })} aria-label={`Add on ${where}`}
                      className="block h-7 w-full rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-brand-600 hover:text-brand-800"
                    >
                      + Add
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
