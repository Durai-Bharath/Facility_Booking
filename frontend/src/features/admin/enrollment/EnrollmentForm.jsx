import { useState } from 'react'
import { getErrorMessage } from '../../../lib/errors'
import { useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import Notice from '../../../components/ui/Notice'
import { saveEnrollment } from '../api'
import MemberInput from './MemberInput'

const NEW_COURSE = { courseCode: '', courseName: '', lab: false, studentReps: [], students: [] }

const copyCourses = enrollment => (enrollment?.courses || []).map(c => ({
  courseCode: c.courseCode, courseName: c.courseName, lab: Boolean(c.lab),
  studentReps: [...(c.studentReps || [])], students: [...(c.students || [])],
}))

/** Create or replace one faculty member's courses and their students and reps. */
export default function EnrollmentForm({ facultyUsers, enrollments, onSaved }) {
  const toast = useToast()
  const [facultyId, setFacultyId] = useState('')
  const [staffName, setStaffName] = useState('')
  const [courses, setCourses] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const chooseFaculty = id => {
    const existing = enrollments.find(e => e.facultyId === id)
    setFacultyId(id)
    setStaffName(existing?.staffName || '')
    setCourses(copyCourses(existing))
    setError('')
  }

  const updateCourse = (index, changes) => setCourses(list => list.map((c, i) => (i === index ? { ...c, ...changes } : c)))

  const handleSubmit = async e => {
    e.preventDefault()
    const problem = !staffName.trim() ? 'Enter the staff name.'
      : courses.length === 0 ? 'Add at least one course.'
        : courses.some(c => !c.courseCode.trim() || !c.courseName.trim()) ? 'Every course needs a code and a name.'
          : ''
    if (problem) { setError(problem); return }
    setError('')
    setSaving(true)
    try {
      await saveEnrollment({
        facultyId,
        staffName: staffName.trim(),
        courses: courses.map(c => ({ ...c, courseCode: c.courseCode.trim(), courseName: c.courseName.trim() })),
      })
      toast.success(`Enrollment saved for ${facultyId}.`)
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the enrollment.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 card card-body" aria-labelledby="enroll-form">
      <h2 id="enroll-form" className="text-lg font-bold text-slate-900">Set up a faculty member's courses</h2>
      {error && <Notice kind="error">{error}</Notice>}

      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="enroll-faculty" className="text-sm font-medium text-slate-800">Faculty (login ID)</label>
          <select id="enroll-faculty" value={facultyId} onChange={e => chooseFaculty(e.target.value)} className="control w-52">
            <option value="">Select a faculty member</option>
            {facultyUsers.map(u => <option key={u.userId} value={u.userId}>{u.userId}</option>)}
          </select>
        </div>
        {facultyId && (
          <div className="flex flex-col gap-1">
            <label htmlFor="enroll-staff" className="text-sm font-medium text-slate-800">Staff name (shown to users) <span aria-hidden="true" className="text-red-700">*</span></label>
            <input id="enroll-staff" required value={staffName} onChange={e => setStaffName(e.target.value)} placeholder="e.g. Dr. Smith" className="control w-52" />
          </div>
        )}
      </div>

      {facultyId && (
        <>
          {courses.length === 0 && <p className="text-sm text-slate-500">No courses yet. Use “Add course” to begin.</p>}
          <ol className="flex flex-col gap-4">
            {courses.map((course, index) => (
              <li key={index} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <fieldset className="flex flex-wrap items-end gap-3">
                  <legend className="sr-only">Course {index + 1}</legend>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`code-${index}`} className="text-xs font-medium text-slate-800">Course code</label>
                    <input id={`code-${index}`} value={course.courseCode} onChange={e => updateCourse(index, { courseCode: e.target.value })} placeholder="CS101" className="control w-28 !py-1.5" />
                  </div>
                  <div className="flex min-w-[160px] flex-1 flex-col gap-1">
                    <label htmlFor={`name-${index}`} className="text-xs font-medium text-slate-800">Course name</label>
                    <input id={`name-${index}`} value={course.courseName} onChange={e => updateCourse(index, { courseName: e.target.value })} placeholder="Data Structures" className="control !py-1.5" />
                  </div>
                  <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-slate-700">
                    <input type="checkbox" checked={course.lab} onChange={e => updateCourse(index, { lab: e.target.checked })} className="h-4 w-4" />
                    Lab
                  </label>
                  <Button size="sm" variant="danger-ghost" onClick={() => setCourses(list => list.filter((_, i) => i !== index))}>Remove course</Button>
                </fieldset>
                <MemberInput label="Student reps" members={course.studentReps} onChange={studentReps => updateCourse(index, { studentReps })} />
                <MemberInput label="Students" members={course.students} onChange={students => updateCourse(index, { students })} />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setCourses(list => [...list, { ...NEW_COURSE }])}>+ Add course</Button>
            <Button type="submit" loading={saving}>Save enrollment</Button>
          </div>
        </>
      )}
    </form>
  )
}
