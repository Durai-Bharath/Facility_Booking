import { useState } from 'react'
import { PERIOD_TIMES } from '../../../constants/periods'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { getCoursesOf, getEnrollments, getTimetable, saveTimetable } from '../api'
import { WEEKDAYS, assign, gridFromServer, gridToServer, slotOf } from './grid'

const DAY_SHORT = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri' }
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'

/** Pick a faculty member and lay out their enrolled courses on the Mon–Fri × 8 period grid. */
export default function TimetableBuilder() {
  const enrollments = useApi(getEnrollments, [])
  const [facultyId, setFacultyId] = useState('')

  return (
    <QueryView
      query={enrollments}
      loadingMessage="Loading faculty..."
      errorTitle="Could not load faculty"
      isEmpty={list => list.length === 0}
      empty={<EmptyState title="No enrolled faculty">Set up a faculty member's courses under Enrollment first.</EmptyState>}
    >
      {list => (
        <div className="rounded-xl bg-white p-6 shadow">
          <div className="mb-4 flex flex-col gap-1">
            <label htmlFor="tt-faculty" className="text-sm font-semibold text-slate-700">Faculty</label>
            <select id="tt-faculty" value={facultyId} onChange={e => setFacultyId(e.target.value)} className={`${INPUT} w-56`}>
              <option value="">Select a faculty member</option>
              {list.map(e => <option key={e.facultyId} value={e.facultyId}>{e.facultyId} ({e.staffName})</option>)}
            </select>
          </div>
          {facultyId && <FacultyTimetable key={facultyId} facultyId={facultyId} />}
        </div>
      )}
    </QueryView>
  )
}

function FacultyTimetable({ facultyId }) {
  const data = useApi(async () => {
    const [courses, timetable] = await Promise.all([getCoursesOf(facultyId), getTimetable(facultyId)])
    return { courses, grid: gridFromServer(timetable.periods) }
  }, [facultyId])
  return (
    <QueryView query={data} loadingMessage="Loading timetable..." errorTitle="Could not load this timetable">
      {({ courses, grid }) => <Editor facultyId={facultyId} courses={courses} initialGrid={grid} onSaved={data.reload} />}
    </QueryView>
  )
}

function Editor({ facultyId, courses, initialGrid, onSaved }) {
  const toast = useToast()
  const [grid, setGrid] = useState(initialGrid)
  const [defaults, setDefaults] = useState({ room: '', lab: '' })
  const [picked, setPicked] = useState(null) // index into courses, for click-to-place
  const [dragged, setDragged] = useState(null)
  const [editing, setEditing] = useState(null) // { index, roomNo, lab }
  const [saving, setSaving] = useState(false)
  const [conflicts, setConflicts] = useState(null)

  const place = (index, courseIndex) => {
    if (courseIndex === null || !courses[courseIndex]) return
    setGrid(g => g.map((cell, i) => (i === index ? assign(courses[courseIndex], index, defaults) : cell)))
  }
  const clear = index => setGrid(g => g.map((cell, i) => (i === index ? null : cell)))
  const saveEdit = () => {
    setGrid(g => g.map((cell, i) => (i === editing.index ? { ...cell, roomNo: editing.roomNo.trim(), lab: editing.lab.trim() } : cell)))
    setEditing(null)
  }

  const handleSave = async () => {
    setSaving(true)
    setConflicts(null)
    try {
      const res = await saveTimetable(facultyId, gridToServer(grid))
      setConflicts(res.conflicts || [])
      toast.success(`Timetable saved for ${facultyId}.`)
      onSaved()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the timetable.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="mb-2 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="tt-room" className="text-sm font-semibold text-slate-700">Default room</label>
          <input id="tt-room" value={defaults.room} onChange={e => setDefaults(d => ({ ...d, room: e.target.value }))} placeholder="e.g. KP101" className={`${INPUT} w-36`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="tt-lab" className="text-sm font-semibold text-slate-700">Default lab</label>
          <input id="tt-lab" value={defaults.lab} onChange={e => setDefaults(d => ({ ...d, lab: e.target.value }))} placeholder="e.g. CS Lab 1" className={`${INPUT} w-36`} />
        </div>
      </div>
      <p className="mb-4 text-xs text-slate-600">New slots get the default room (class courses) or lab (lab courses). You can edit each slot afterwards.</p>

      {courses.length === 0 ? (
        <p className="mb-4 text-sm text-slate-600">This faculty member has no enrolled courses.</p>
      ) : (
        <div className="mb-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">Courses — choose one, then choose free slots (or drag it onto a slot)</p>
          <div role="group" aria-label="Courses" className="flex flex-wrap gap-2">
            {courses.map((c, i) => (
              <button
                key={c.courseCode} type="button" draggable aria-pressed={picked === i}
                onClick={() => setPicked(p => (p === i ? null : i))}
                onDragStart={() => setDragged(i)}
                className={`cursor-grab rounded-lg border px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${picked === i ? 'border-primary bg-primary text-white' : 'border-indigo-200 bg-indigo-50 text-indigo-800'}`}
              >
                {c.courseCode} — {c.courseName} ({c.lab ? 'Lab' : 'Room'})
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-1 text-xs">
          <caption className="sr-only">Weekly timetable of {facultyId}</caption>
          <thead>
            <tr>
              <th scope="col" className="w-12" />
              {PERIOD_TIMES.map(p => (
                <th key={p.periodNo} scope="col" className="font-semibold text-slate-700">
                  P{p.periodNo}<span className="block text-[10px] font-normal text-slate-500">{p.start}–{p.end}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map(day => (
              <tr key={day}>
                <th scope="row" className="text-left font-semibold text-slate-700">{DAY_SHORT[day]}</th>
                {PERIOD_TIMES.map(p => {
                  const index = slotOf(day, p.periodNo)
                  const cell = grid[index]
                  return (
                    <td
                      key={p.periodNo}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => { e.preventDefault(); place(index, dragged); setDragged(null) }}
                      className={`h-[88px] rounded-lg border p-1.5 align-top ${cell ? 'border-green-300 bg-green-50' : 'border-slate-200 bg-white'}`}
                    >
                      {editing?.index === index ? (
                        <div className="flex flex-col gap-1">
                          <input aria-label="Room" value={editing.roomNo} onChange={e => setEditing(x => ({ ...x, roomNo: e.target.value }))} placeholder="Room" className="w-full rounded border px-1 py-0.5" />
                          <input aria-label="Lab" value={editing.lab} onChange={e => setEditing(x => ({ ...x, lab: e.target.value }))} placeholder="Lab" className="w-full rounded border px-1 py-0.5" />
                          <div className="flex gap-1">
                            <button type="button" onClick={saveEdit} className="rounded bg-primary px-2 py-0.5 text-[10px] text-white">Save</button>
                            <button type="button" onClick={() => setEditing(null)} className="rounded bg-slate-400 px-2 py-0.5 text-[10px] text-white">Cancel</button>
                          </div>
                        </div>
                      ) : cell ? (
                        <div>
                          <div className="truncate font-semibold text-slate-900">{cell.courseCode}</div>
                          {cell.roomNo && <div className="text-slate-600">Room: {cell.roomNo}</div>}
                          {cell.lab && <div className="text-slate-600">Lab: {cell.lab}</div>}
                          <div className="mt-1 flex gap-1">
                            <button type="button" onClick={() => setEditing({ index, roomNo: cell.roomNo, lab: cell.lab })} aria-label={`Edit ${DAY_SHORT[day]} period ${p.periodNo}`} className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] text-white">Edit</button>
                            <button type="button" onClick={() => clear(index)} aria-label={`Clear ${DAY_SHORT[day]} period ${p.periodNo}`} className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">Clear</button>
                          </div>
                        </div>
                      ) : picked !== null ? (
                        <button type="button" onClick={() => place(index, picked)} className="h-full w-full rounded text-slate-500 hover:bg-beige-50">
                          Place {courses[picked].courseCode}
                        </button>
                      ) : (
                        <span className="mt-2 block text-center text-slate-400">Free</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-col items-center gap-3">
        <Button loading={saving} onClick={handleSave}>Save timetable</Button>
        {conflicts?.length > 0 && (
          <div role="status" className="w-full rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="mb-1 font-semibold">These existing bookings clash with the new classes. They were kept; free them on the Dashboard if needed:</p>
            <ul className="list-disc pl-5">
              {conflicts.map(c => <li key={`${c.facilityName}-${c.date}-${c.periodNo}`}>{c.facilityName}, {c.date}, period {c.periodNo} (booked by {c.bookedBy})</li>)}
            </ul>
          </div>
        )}
      </div>
    </>
  )
}
