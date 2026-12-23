const PDFDocument = require('pdfkit');

/** Render the hall booking confirmation receipt. bookedBy: the booker's name. Resolves with the PDF bytes. */
function buildHallReceiptPdf(booking, bookedBy = booking.userId) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).font('Helvetica-Bold').text('Hall Booking Confirmation', { align: 'center' });
    doc.moveDown(0.5);
    doc
      .fontSize(11)
      .font('Helvetica')
      .fillColor('#555555')
      .text('Your hall booking is confirmed.', { align: 'center' });
    doc.moveDown(1);

    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#cccccc').stroke();
    doc.moveDown(1);

    const rows = [
      ['Booking Reference', String(booking._id)],
      ['Hall', booking.hallName],
      ['Event', booking.eventName],
      ['Date', booking.date],
      ['Time', `${booking.startTime} – ${booking.endTime}`],
      ['Booked By', bookedBy === booking.userId ? bookedBy : `${bookedBy} (${booking.userId})`],
      ['Status', 'CONFIRMED'],
      [
        'Issued On',
        new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      ],
    ];

    rows.forEach(([label, value]) => {
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#333333').text(`${label}:`, { continued: true, width: 180 });
      doc.font('Helvetica').fillColor('#000000').text(`  ${value}`);
      doc.moveDown(0.3);
    });

    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#cccccc').stroke();
    doc.moveDown(1);

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#888888')
      .text('Please carry this receipt when using the hall. This is a system-generated document.', {
        align: 'center',
      });

    doc.end();
  });
}

module.exports = { buildHallReceiptPdf };
