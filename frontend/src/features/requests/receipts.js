// PDF receipts for accepted requests. jsPDF is large, so it is loaded only when a receipt is downloaded.
const loadJsPdf = () => import('jspdf').then(m => m.jsPDF)

export async function downloadHallReceipt(req) {
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf()
  doc.setFontSize(18)
  doc.setFont('helvetica', 'bold')
  doc.text('Hall Booking Confirmation', 105, 20, { align: 'center' })
  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  doc.text('Your hall booking request has been approved.', 105, 30, { align: 'center' })
  doc.setDrawColor(200)
  doc.line(10, 38, 200, 38)
  doc.setTextColor(0)

  const rows = [
    ['Booking Reference', req._id],
    ['Hall', req.hallName],
    ['Event', req.eventName || '—'],
    ['Date', req.date],
    ['Time', `${req.startTime} – ${req.endTime}`],
    ['Booked By', req.userId],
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
  doc.text('Please carry this receipt when using the hall. This is a system-generated document.', 105, y + 10, { align: 'center' })
  doc.save(`HallBookingReceipt_${req.hallName}_${req.date}.pdf`)
}

export async function downloadAuditoriumReceipt(req) {
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf()
  doc.setFontSize(12)
  doc.text('To,', 10, 20)
  doc.text('The Office Administration,', 10, 27)
  doc.text('College of Engineering Guindy', 10, 34)
  doc.text(`Subject: Auditorium Booking — ${req.status.toUpperCase()}`, 10, 50)
  doc.text('Respected Sir/Madam,', 10, 60)
  const text = `I, ${req.userId}, request your approval to use the ${req.venue} on ${req.date} from ${req.startTime} to ${req.endTime} for the event "${req.eventName}".`
  doc.text(doc.splitTextToSize(text, 180), 10, 70)
  if (req.additionalInfo) {
    doc.text('Additional Information:', 10, 95)
    doc.text(doc.splitTextToSize(req.additionalInfo, 180), 10, 102)
  }
  doc.text(`Status: ${req.status.toUpperCase()}`, 10, 130)
  doc.text(`Booked At: ${new Date(req.bookedAt).toLocaleString()}`, 10, 140)
  doc.save(`AuditoriumBooking_${req.venue}_${req.date}.pdf`)
}
