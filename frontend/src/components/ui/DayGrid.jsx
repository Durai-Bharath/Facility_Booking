import { PERIOD_TIMES } from '../../constants/periods'

/**
 * Facilities × the eight periods of one day, as a table. The facility column stays in view while
 * the periods scroll sideways on narrow screens. renderCell(facility, period) draws each cell.
 */
export default function DayGrid({ caption, facilities, renderCell, rowLabel }) {
  return (
    <div className="card relative overflow-x-auto">
      <table className="w-full min-w-[46rem] table-fixed border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            <th scope="col" className="sticky left-0 z-10 w-28 bg-slate-50 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 sm:w-36">Facility</th>
            {PERIOD_TIMES.map(p => (
              <th key={p.periodNo} scope="col" className="px-2 py-2 text-left text-xs font-semibold text-slate-600">
                <span className="block uppercase tracking-wide">P{p.periodNo}</span>
                <span className="block font-normal tabular-nums">{p.start}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {facilities.map(f => (
            <tr key={f.name} className="border-b border-slate-100 last:border-0">
              <th scope="row" className="sticky left-0 z-10 break-words bg-white px-3 py-2 text-left align-top font-medium text-slate-900">
                {f.name}
                {rowLabel && <span className="block text-xs font-normal text-slate-500">{rowLabel(f)}</span>}
              </th>
              {PERIOD_TIMES.map(p => (
                <td key={p.periodNo} className="px-2 py-2 align-top">{renderCell(f, p)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** An empty cell: a faint dash on screen, the word for screen readers. */
export function EmptyCell({ label }) {
  return (
    <>
      <span aria-hidden="true" className="text-slate-300">–</span>
      <span className="sr-only">{label}</span>
    </>
  )
}
