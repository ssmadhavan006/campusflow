import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface ODLetterData {
  studentName: string;
  rollNumber: string;
  department: string;
  eventName: string;
  eventDate: string;
  eventDuration: string;
  facultyName: string;
  approvalTimestamp: string;
  verificationId: string;
  referenceNumber?: string;
  academicTerm?: string;
  verificationUrl?: string;
  verificationQrDataUrl?: string;
}

export interface ConsolidatedODData {
  eventName: string;
  eventDate: string;
  eventDuration: string;
  hostName: string;
  hodName: string;
  departmentName: string;
  students: {
    name: string;
    rollNumber: string;
    class: string;
    section: string;
  }[];
}

/**
 * Renders the verification QR before PDFKit starts streaming, since PDFKit's
 * document stream is synchronous once started.
 */
export const renderVerificationQR = async (verificationUrl: string): Promise<string | undefined> => {
  try {
    return await QRCode.toDataURL(verificationUrl, { margin: 0, width: 220 });
  } catch (err) {
    // A missing QR must never block issuing the letter — the printed verification ID remains valid.
    console.error('[OD_QR_ERROR] Failed to render verification QR:', err);
    return undefined;
  }
};

function drawDocumentHeader(doc: PDFKit.PDFDocument, titleSize: number, subtitle: string) {
  doc.fillColor('#1a237e').rect(0, 0, doc.page.width, 30).fill();
  doc.moveDown(2);

  doc
    .fillColor('#0d47a1')
    .fontSize(titleSize)
    .font('Helvetica-Bold')
    .text('CAMPUSFLOW OFFICIAL PORTAL', { align: 'center' });

  doc
    .fillColor('#424242')
    .fontSize(10)
    .font('Helvetica')
    .text(subtitle, { align: 'center' });

  doc.moveDown(2);
  doc.strokeColor('#e0e0e0').lineWidth(1).moveTo(50, doc.y).lineTo(doc.page.width - 50, doc.y).stroke();
  doc.moveDown(2);
}

function drawDocumentFooter(doc: PDFKit.PDFDocument, text: string, bottomOffset: number) {
  const footerY = doc.page.height - bottomOffset;
  doc
    .strokeColor('#e0e0e0')
    .lineWidth(1)
    .moveTo(50, footerY - 10)
    .lineTo(doc.page.width - 50, footerY - 10)
    .stroke();

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#757575')
    .text(text, 50, footerY, { align: 'center' });
}

function buildPdfBuffer(render: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    render(doc);
    doc.end();
  });
}

export const generateODPDFBuffer = (data: ODLetterData): Promise<Buffer> =>
  buildPdfBuffer((doc) => {
    drawDocumentHeader(doc, 24, 'Automated Event Verification & On-Duty Letter');

    doc
      .fillColor('#212121')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text('ON-DUTY REQUEST REQUISITION');

    doc.moveDown(1.5);

    doc
      .fontSize(11)
      .font('Helvetica')
      .text(
        'This is to certify that the student whose details are given below has registered and successfully attended the college event. As per college regulation rules, the student is eligible for On-Duty (OD) attendance credit for the duration of the event.',
        { align: 'justify' }
      );

    doc.moveDown(2);

    const tableLeft = 70;
    const drawRow = (label: string, value: string) => {
      const currentY = doc.y;
      doc
        .font('Helvetica-Bold')
        .fillColor('#1a237e')
        .text(label, tableLeft, currentY, { width: 150 });
      doc
        .font('Helvetica')
        .fillColor('#212121')
        .text(value, tableLeft + 160, currentY, { width: 280 });
      doc.moveDown(1.2);
    };

    drawRow('Student Name', data.studentName);
    drawRow('Roll Number', data.rollNumber);
    drawRow('Department', data.department);
    if (data.referenceNumber) drawRow('Reference No', data.referenceNumber);
    if (data.academicTerm) drawRow('Academic Term', data.academicTerm);
    drawRow('Event Attended', data.eventName);
    drawRow('Event Date', data.eventDate);
    drawRow('Event Duration', `${data.eventDuration} minutes`);

    doc.moveDown(2);

    doc
      .font('Helvetica-Bold')
      .fillColor('#212121')
      .text('VERIFICATION AND APPROVAL', 50, doc.y);

    doc.moveDown(1);

    const signY = doc.y;
    doc
      .font('Helvetica')
      .fontSize(10)
      .text(`Approved By Faculty: ${data.facultyName}`, 50, signY);
    doc.text(`Timestamp: ${data.approvalTimestamp}`, 50, signY + 15);

    doc
      .font('Helvetica-Bold')
      .fillColor('#212121')
      .text('Unique Verification ID:', 320, signY);
    doc
      .font('Helvetica')
      .fillColor('#d32f2f')
      .text(data.verificationId, 320, signY + 15);

    if (data.verificationQrDataUrl) {
      try {
        doc.image(data.verificationQrDataUrl, 320, signY + 34, { width: 84 });
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#757575')
          .text('Scan to verify', 320, signY + 122, { width: 84, align: 'center' });
      } catch (err) {
        console.error('[OD_QR_ERROR] Failed to embed verification QR:', err);
      }
    }

    if (data.verificationUrl) {
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0d47a1')
        .text(`Verify at: ${data.verificationUrl}`, 50, signY + 60, { width: 250 });
    }

    doc.fillColor('#212121').fontSize(10);
    drawDocumentFooter(
      doc,
      'This is an electronically generated and validated certificate. No physical signature is required.',
      60
    );
  });

function drawConsolidatedTableHeader(doc: PDFKit.PDFDocument, startY: number) {
  doc.fillColor('#f5f5f5').rect(50, startY - 5, 495, 20).fill();
  doc.fillColor('#1a237e').font('Helvetica-Bold').fontSize(9.5);
  doc.text('S.No', 55, startY);
  doc.text('Student Name', 95, startY);
  doc.text('Register No', 270, startY);
  doc.text('Class & Section', 390, startY);
  doc.strokeColor('#e0e0e0').lineWidth(1).moveTo(50, startY + 15).lineTo(545, startY + 15).stroke();
  doc.moveDown(1.8);
  doc.font('Helvetica').fontSize(9).fillColor('#212121');
}

export const generateConsolidatedODPDFBuffer = (data: ConsolidatedODData): Promise<Buffer> =>
  buildPdfBuffer((doc) => {
    drawDocumentHeader(doc, 22, `Department of ${data.departmentName} - Official Requisition`);

    doc
      .fillColor('#212121')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text('CONSOLIDATED ON-DUTY (OD) ATTENDANCE LIST');

    doc.moveDown(1.5);

    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#212121')
      .text(
        `This is to certify that the students listed below from the Department of ${data.departmentName} have registered, attended, and successfully completed the department event: "${data.eventName}" held on ${data.eventDate} (Duration: ${data.eventDuration} minutes). Therefore, they are officially eligible to receive academic On-Duty (OD) attendance credit.`,
        { align: 'justify', lineGap: 2 }
      );

    doc.moveDown(1.5);
    drawConsolidatedTableHeader(doc, doc.y);

    data.students.forEach((student, index) => {
      if (doc.y > doc.page.height - 130) {
        doc.addPage();
        drawConsolidatedTableHeader(doc, doc.y + 15);
      }

      const rowY = doc.y;
      doc.text((index + 1).toString(), 55, rowY);
      doc.text(student.name, 95, rowY, { width: 165 });
      doc.text(student.rollNumber || 'N/A', 270, rowY);
      doc.text(`${student.class || 'N/A'} - ${student.section || 'N/A'}`, 390, rowY);

      doc.strokeColor('#f5f5f5').lineWidth(0.5).moveTo(50, rowY + 13).lineTo(545, rowY + 13).stroke();
      doc.moveDown(1.4);
    });

    doc.moveDown(2.5);

    if (doc.y > doc.page.height - 100) {
      doc.addPage();
    }

    const signY = doc.y;
    doc.strokeColor('#e0e0e0').lineWidth(1).moveTo(50, signY - 10).lineTo(doc.page.width - 50, signY - 10).stroke();

    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#212121')
      .text('Event Coordinator / Host', 50, signY);
    doc.font('Helvetica').text(data.hostName, 50, signY + 15);

    doc.font('Helvetica-Bold').text('Approving HOD / Head of Dept', 320, signY);
    doc.font('Helvetica').text(data.hodName, 320, signY + 15);

    drawDocumentFooter(
      doc,
      'This is an electronically generated and validated consolidated OD letter. No physical signature is required.',
      50
    );
  });
