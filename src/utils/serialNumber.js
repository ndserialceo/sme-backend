export function generateInvoiceNo(type = 'INV') {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `${type}-${ts}${rand}`;
}

export function generatePONo() {
  return generateInvoiceNo('PO');
}
