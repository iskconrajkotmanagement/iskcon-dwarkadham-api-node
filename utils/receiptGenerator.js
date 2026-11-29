import PDFDocument from 'pdfkit';

/**
 * Generate a donation receipt PDF
 * @param {Object} donation - Donation details (name, amount, txnid, date, cause)
 * @returns {Promise<Buffer>} - PDF buffer
 */
export const generateDonationReceipt = (donation) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ 
        size: 'A4',
        margin: 50 
      });
      let buffers = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        let pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // Subtle Border Container
      doc.rect(40, 40, 515, 762).strokeColor('#e0e0e0').lineWidth(0.5).stroke();

      // Header Section
      // doc.image('path/to/logo.png', 60, 60, { width: 60 }); // Add logo if available
      doc.fillColor('#d14312')
         .font('Helvetica-Bold')
         .fontSize(24)
         .text('ISKCON DWARKA DHAM', 60, 65)
         .fontSize(10)
         .font('Helvetica')
         .fillColor('#555555')
         .text('Sri Sri Rukminidevi Dwarkadhish Dham', 60, 95)
         .text('Bharatiya Bhavan, Near Teen Batti Chowk, Ramdhun Rd, Dwarka 361335', 60, 110)
         .text('Email: iskcondwarka108@gmail.com', 60, 125);

      doc.moveTo(60, 150).lineTo(535, 150).strokeColor('#eeeeee').lineWidth(1).stroke();

      // Receipt Title Section
      doc.moveDown(2.5);
      doc.fillColor('#333333')
         .font('Helvetica-Bold')
         .fontSize(20)
         .text('DONATION RECEIPT', { align: 'center', characterSpacing: 1 });
      
      doc.moveDown(0.5);
      doc.font('Helvetica')
         .fontSize(10)
         .fillColor('#777777')
         .text(`Receipt generated on ${new Date().toLocaleDateString()}`, { align: 'center' });

      // Donation Details Container
      const startY = 240;
      doc.rect(60, startY, 475, 180).fillColor('#fffbf5').fill(); // Very subtle devotional background
      doc.rect(60, startY, 475, 180).strokeColor('#f3e5f5').lineWidth(0.5).stroke(); // Light purple/devotional border

      // Details Logic
      const leftCol = 80;
      const rightCol = 220;
      const rowHeight = 30;

      doc.fontSize(11).fillColor('#555555').font('Helvetica-Bold');
      
      // Labels and Values
      doc.text('Donor Name:', leftCol, startY + 25);
      doc.font('Helvetica').fillColor('#000000').text(donation.name, rightCol, startY + 25);

      doc.font('Helvetica-Bold').fillColor('#555555').text('Transaction ID:', leftCol, startY + 25 + rowHeight);
      doc.font('Helvetica').fillColor('#000000').text(donation.txnid, rightCol, startY + 25 + rowHeight);

      doc.font('Helvetica-Bold').fillColor('#555555').text('Date:', leftCol, startY + 25 + (rowHeight * 2));
      doc.font('Helvetica').fillColor('#000000').text(new Date(donation.date).toLocaleDateString(), rightCol, startY + 25 + (rowHeight * 2));

      doc.font('Helvetica-Bold').fillColor('#555555').text('Purpose:', leftCol, startY + 25 + (rowHeight * 3));
      doc.font('Helvetica').fillColor('#000000').text(donation.cause, rightCol, startY + 25 + (rowHeight * 3));

      doc.font('Helvetica-Bold').fillColor('#555555').text('Donation Amount:', leftCol, startY + 25 + (rowHeight * 4));
      doc.font('Helvetica-Bold').fillColor('#2e7d32').fontSize(16).text(`INR ${donation.amount}`, rightCol, startY + 22 + (rowHeight * 4));

      // Gratitude Message
      doc.moveDown(3);
      doc.font('Helvetica-Bold')
         .fontSize(12)
         .fillColor('#d14312')
         .text('Thank You!', 50, doc.y, { align: 'center', width: 495 });
      
      doc.moveDown(0.8);
      doc.font('Helvetica')
         .fontSize(11)
         .fillColor('#444444')
         .text('Your generous contribution helps us in our mission to serve the society and spread Krishna consciousness.', 50, doc.y, { align: 'center', width: 495 });

      // Disclaimer Footer
      doc.moveDown(6);
      doc.moveTo(60, doc.y).lineTo(535, doc.y).strokeColor('#eeeeee').stroke();
      doc.moveDown(1);
      doc.font('Helvetica')
         .fontSize(9)
         .fillColor('#999999')
         .text('This is an electronically generated receipt and does not require a physical signature.', 50, doc.y, { align: 'center', width: 495 });
      doc.text('Please keep this for your records.', 50, doc.y, { align: 'center', width: 495 });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};
