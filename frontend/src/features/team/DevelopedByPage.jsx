import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { HOME_PATH, LOGIN_PATH } from '../../app/routes'
import StudentCard from './StudentCard'
import { TEAM } from './team'

/** The students who developed the website, as ID cards hanging from a rail. Open without signing in. */
export default function DevelopedByPage() {
  const { user } = useAuth()
  useEffect(() => { document.title = 'Developed by · Facility Booking' }, [])

  return (
    <div className="min-h-screen overflow-x-clip bg-brand-900 text-white">
      <header className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <Link to={user ? HOME_PATH : LOGIN_PATH} className="text-sm font-medium text-brand-100 focus-visible:outline-brand-300">
          <span aria-hidden="true">← </span>{user ? 'Back to Home' : 'Back to sign in'}
        </Link>
      </header>
      <main className="pb-16 pt-8 text-center">
        <div className="px-4">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Developed by</h1>
          <p className="mt-3 text-brand-100">The {TEAM.length === 1 ? 'student' : 'students'} behind Anna University&apos;s Facility Booking System</p>
        </div>
        <div aria-hidden="true" className="mt-10 h-2 bg-brand-500" />
        <ul className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-12 gap-y-14 px-4">
          {TEAM.map((student, i) => <StudentCard key={student.name} student={student} index={i} />)}
        </ul>
      </main>
    </div>
  )
}
