/** Save rows as a CSV file. Every value is quoted, so commas and quotes in data are safe. */
export function downloadCSV(header, rows, filename) {
  const quote = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [header.map(quote).join(','), ...rows.map(r => r.map(quote).join(','))].join('\n')
  saveBlob(new Blob([csv], { type: 'text/csv' }), filename)
}

/**
 * Open a PDF that has to be fetched first. The tab is opened at once (inside the click, so pop-up
 * blockers allow it) and pointed at the file when it arrives; on failure it is closed again.
 */
export async function openPdf(fetchBlob) {
  const tab = window.open('', '_blank')
  try {
    const blob = await fetchBlob()
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
    if (tab) {
      tab.opener = null
      tab.location.href = url
    } else {
      window.open(url, '_blank', 'noopener')
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (err) {
    tab?.close()
    throw err
  }
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
