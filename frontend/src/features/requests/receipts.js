// PDF receipts for accepted requests. jsPDF is large, so it is loaded only when a receipt is downloaded.
const loadJsPdf = () => import('jspdf').then(m => m.jsPDF)

export async function downloadReceipt(req) {
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf()
  doc.setFontSize(18)
  doc.setFont('helvetica', 'bold')
  doc.text('Facility Booking Confirmation', 105, 20, { align: 'center' })
  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  doc.text('Your booking is confirmed.', 105, 30, { align: 'center' })
  doc.setDrawColor(200)
  doc.line(10, 38, 200, 38)
  doc.setTextColor(0)

  const rows = [
    ['Booking Reference', req._id],
    ['Facility', req.facilityName],
    ['Event', req.eventName || '—'],
    ['Date', req.date],
    ['Time', `${req.startTime} – ${req.endTime}`],
    ['Booked By', req.userName && req.userName !== req.userId ? `${req.userName} (${req.userId})` : req.userId],
    ['Status', 'CONFIRMED'],
    ['Booked At', new Date(req.bookedAt).toLocaleString()],
  ]
  let y = 48
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold')
    doc.text(`${label}:`, 12, y)
    doc.setFont('helvetica', 'normal')
    doc.text(String(value), 70, y)
    y += 10
  }
  doc.setDrawColor(200)
  doc.line(10, y + 2, 200, y + 2)
  doc.setFontSize(9)
  doc.setTextColor(150)
  doc.text('Please carry this receipt when using the facility. This is a system-generated document.', 105, y + 10, { align: 'center' })
  doc.save(`BookingReceipt_${req.facilityName}_${req.date}.pdf`)
}
