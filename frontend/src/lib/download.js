/** Save rows as a CSV file. Every value is quoted, so commas and quotes in data are safe. */
export function downloadCSV(header, rows, filename) {
  const quote = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [header.map(quote).join(','), ...rows.map(r => r.map(quote).join(','))].join('\n')
  saveBlob(new Blob([csv], { type: 'text/csv' }), filename)
}

/** Open a base64-encoded PDF (as the request endpoints return it) in a new tab. */
export function openBase64Pdf(base64Data) {
  const binary = atob(base64Data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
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
