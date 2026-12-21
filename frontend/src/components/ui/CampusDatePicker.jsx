import ReactDatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'

// react-datepicker works with local Date objects; dates here are campus 'YYYY-MM-DD' strings.
// Local midnight of the same calendar date keeps the picker and the string in agreement.
const toLocal = dateStr => new Date(`${dateStr}T00:00:00`)
const toStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Inline calendar limited to the given campus dates. value/onChange use 'YYYY-MM-DD'. */
export default function CampusDatePicker({ id, value, dates, onChange }) {
  return (
    <ReactDatePicker
      id={id}
      inline
      calendarStartDay={1}
      selected={value ? toLocal(value) : null}
      includeDates={dates.map(toLocal)}
      onChange={d => d && onChange(toStr(d))}
    />
  )
}
