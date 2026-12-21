import { useState } from 'react'
import { ROLES } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import PageHeader from '../../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { deleteEnrollment, getEnrollments, getUsers } from '../api'
import EnrollmentForm from './EnrollmentForm'

/** Which faculty teaches which courses, and which students and reps belong to each course. */
export default function EnrollmentPage() {
  const query = useApi(async () => {
    const [users, enrollments] = await Promise.all([getUsers(), getEnrollments()])
    return { facultyUsers: users.filter(u => u.role === ROLES.FACULTY), enrollments }
  }, [])

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <PageHeader title="Course Enrollment" description="A booking for a course is shown to that faculty member's students and reps for the course." />
      <QueryView query={query} loadingMessage="Loading enrollments..." errorTitle="Could not load enrollments">
        {({ facultyUsers, enrollments }) => (
          <>
            <EnrollmentForm facultyUsers={facultyUsers} enrollments={enrollments} onSaved={query.reload} />
            <section aria-labelledby="all-enrollments">
              <h2 id="all-enrollments" className="mb-4 text-lg font-bold text-slate-900">All enrollments ({enrollments.length})</h2>
              {enrollments.length === 0
                ? <EmptyState title="No enrollments yet" />
                : <EnrollmentList enrollments={enrollments} onChanged={query.reload} />}
            </section>
          </>
        )}
      </QueryView>
    </div>
  )
}

function EnrollmentList({ enrollments, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(null)

  const remove = async facultyId => {
    const ok = await confirm({ title: `Delete the enrollment of ${facultyId}?`, message: 'All of their courses, students and reps are removed.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    setBusy(facultyId)
    try {
      await deleteEnrollment(facultyId)
      toast.success(`Enrollment deleted for ${facultyId}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the enrollment.'))
    } finally {
      setBusy(null)
      onChanged()
    }
  }

  return (
    <ul className="flex flex-col gap-4">
      {enrollments.map(doc => (
        <li key={doc.facultyId} className="rounded-xl border-l-4 border-primary bg-white p-5 shadow">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">
              {doc.staffName} <span className="ml-1 text-xs font-normal text-slate-500">({doc.facultyId}) · {doc.courses.length} course(s)</span>
            </h3>
            <Button size="sm" variant="danger" loading={busy === doc.facultyId} disabled={busy !== null} onClick={() => remove(doc.facultyId)}>Delete</Button>
          </div>
          <ul className="flex flex-col gap-3">
            {doc.courses.map(c => (
              <li key={c.courseCode} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                <p className="mb-2"><strong className="text-primary">{c.courseCode}</strong> {c.courseName} <span className="text-xs text-slate-600">· {c.lab ? 'Lab' : 'Room'}</span></p>
                <p className="text-xs text-slate-700"><strong>Student reps ({c.studentReps.length}):</strong> {c.studentReps.join(', ') || '—'}</p>
                <p className="text-xs text-slate-700"><strong>Students ({c.students.length}):</strong> {c.students.join(', ') || '—'}</p>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}
