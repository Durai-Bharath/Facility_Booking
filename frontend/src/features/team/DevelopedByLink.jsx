import { Link } from 'react-router-dom'
import { DEVELOPED_BY_PATH } from '../../app/routes'
import Portrait from './Portrait'
import { TEAM } from './team'

const FACES = 4 // more would push the text off the button

/** On the signed-out pages: the students' faces, leading to their page. */
export default function DevelopedByLink({ className = '' }) {
  return (
    <Link
      to={DEVELOPED_BY_PATH}
      className={`group w-fit items-center gap-3 rounded-full border border-brand-600 bg-brand-800 py-1.5 pl-1.5 pr-4 text-sm font-medium text-brand-50 transition-colors hover:border-brand-400 hover:bg-brand-700 hover:no-underline focus-visible:outline-brand-300 ${className}`}
    >
      <span className="flex -space-x-2.5">
        {TEAM.slice(0, FACES).map(s => <Portrait key={s.name} student={s} className="h-9 w-9 rounded-full text-xs ring-2 ring-brand-300" />)}
      </span>
      {TEAM.length === 1 ? `Developed by ${TEAM[0].name}` : 'Developed by our students'}
      <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
    </Link>
  )
}
