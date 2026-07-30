import sgMail from '@sendgrid/mail';

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL || 'noreply@sme.local';

if (SENDGRID_API_KEY) {
  sgMail.setApiKey(SENDGRID_API_KEY);
}

export async function sendEmail({ to, subject, text, html }) {
  if (!SENDGRID_API_KEY) {
    console.log('SendGrid not configured. Skipping email to', to);
    return;
  }
  try {
    await sgMail.send({ to, from: FROM_EMAIL, subject, text, html });
    console.log('Email sent to', to);
  } catch (err) {
    console.error('SendGrid error:', err.message);
  }
}

export async function sendInvoiceEmail(customerEmail, invoiceNo, pdfBase64) {
  await sendEmail({
    to: customerEmail,
    subject: `Invoice ${invoiceNo} from Your Company`,
    text: `Please find attached invoice ${invoiceNo}.`,
    html: `<p>Dear Customer,</p><p>Please find attached invoice <strong>${invoiceNo}</strong>.</p><p>Thank you for your business.</p>`,
    attachments: pdfBase64 ? [{ content: pdfBase64, filename: `${invoiceNo}.pdf`, type: 'application/pdf', disposition: 'attachment' }] : [],
  });
}
