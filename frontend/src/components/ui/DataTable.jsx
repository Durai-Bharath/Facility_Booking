/**
 * A simple accessible table. columns: [{ key, label, render?(row), className? }].
 * Scrolls sideways inside its own box on narrow screens instead of widening the page.
 */
export default function DataTable({ columns, rows, rowKey, caption, rowClassName }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            {columns.map(c => (
              <th key={c.key} scope="col" className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={rowKey(row, i)} className={`border-b border-slate-100 even:bg-slate-50/60 ${rowClassName?.(row) || ''}`}>
              {columns.map(c => (
                <td key={c.key} className={`px-3 py-2 text-slate-800 ${c.className || ''}`}>{c.render ? c.render(row) : row[c.key] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
