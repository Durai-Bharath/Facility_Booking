import logo from '../../assets/logo.png'
import DevelopedByLink from '../team/DevelopedByLink'

const FEATURES = ['Classrooms and laboratories', 'Projectors', 'Seminar halls', 'Timetables and requests in one place']

/** The frame of the signed-out pages: the university on the left, the page's form on the right. */
export default function AuthLayout({ title, description, children }) {
  return (
    <div className="flex min-h-screen">
      <aside className="relative hidden w-1/2 flex-col justify-center bg-brand-900 pb-24 pt-10 px-12 text-white md:flex lg:px-20">
        <img src={logo} alt="" width="72" height="72" className="mb-8 h-[72px] w-[72px] rounded-full bg-white p-1" />
        <p className="text-4xl font-bold tracking-tight">Anna University</p>
        <p className="mt-2 text-xl text-brand-100">Facility Booking System</p>
        <ul className="mt-10 space-y-3 text-brand-50">
          {FEATURES.map(text => (
            <li key={text} className="flex items-center gap-3">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand-300" />
              {text}
            </li>
          ))}
        </ul>
        <DevelopedByLink className="absolute bottom-8 left-12 flex lg:left-20" />
      </aside>

      <main className="flex w-full items-center justify-center px-4 py-10 md:w-1/2">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <img src={logo} alt="" width="40" height="40" className="h-10 w-10" />
            <p className="font-semibold">Anna University · Facility Booking</p>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
          <div className="mt-8">{children}</div>
          <DevelopedByLink className="mx-auto mt-12 flex md:hidden" />
        </div>
      </main>
    </div>
  )
}
