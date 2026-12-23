const unquote = s => s.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim()

/**
 * Parse "code,name" lines. Everything after the first comma is the name, so it may contain commas.
 * A first line starting with "code," is a header. The server checks each course again.
 */
export function parseCoursesCsv(text) {
  const rows = []
  const errors = []
  const seen = new Set()
  String(text).replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || (i === 0 && /^"?code"?\s*,/i.test(line))) return
    const comma = line.indexOf(',')
    const code = unquote(comma < 0 ? line : line.slice(0, comma)).toUpperCase()
    const name = comma < 0 ? '' : unquote(line.slice(comma + 1))
    if (!code || !name) errors.push(`Line ${i + 1}: needs a code and a name`)
    else if (seen.has(code)) errors.push(`Line ${i + 1}: ${code} is listed twice`)
    else { seen.add(code); rows.push({ code, name }) }
  })
  return { rows, errors }
}
