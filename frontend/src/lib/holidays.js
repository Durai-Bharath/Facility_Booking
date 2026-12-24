// Holidays as the API lists them: [{ date, label }].

export const holidayOn = (holidays, date) => holidays.find(h => h.date === date)

/** "Holiday: Pongal" */
export const holidayName = ({ label }) => `Holiday${label ? `: ${label}` : ''}`
