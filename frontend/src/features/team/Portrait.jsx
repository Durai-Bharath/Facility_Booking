import { initialsOf } from './team'

/** A student's photo, or their initials. Decorative: the name is always written next to it. */
export default function Portrait({ student, className }) {
  if (student.photo) return <img src={student.photo} alt="" className={`object-cover object-top ${className}`} />
  return <span aria-hidden="true" className={`flex items-center justify-center bg-brand-200 font-bold text-brand-800 ${className}`}>{initialsOf(student.name)}</span>
}
