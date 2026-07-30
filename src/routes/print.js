import { Router } from 'express';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

function formatReceiptText(sale, items) {
  const line = '='.repeat(40);
  let receipt = `${line}\n`;
  receipt += `         RECEIPT / INVOICE\n`;
  receipt += `${line}\n`;
  receipt += `Invoice: ${sale.invoice_no}\n`;
  receipt += `Date: ${new Date(sale.created_at).toLocaleDateString()}\n`;
  receipt += `Branch: ${sale.branch_name || ''}\n`;
  receipt += `Cashier: ${sale.user_name || ''}\n`;
  if (sale.customer_name) receipt += `Customer: ${sale.customer_name}\n`;
  receipt += `${line}\n`;
  receipt += `  ITEM           QTY    PRICE    TOTAL\n`;
  receipt += `-'.repeat(40)\n`;
  for (const item of items) {
    const name = (item.product_name || '').substring(0, 14).padEnd(14);
    const qty = String(item.quantity).padStart(3);
    const price = item.unit_price.toFixed(2).padStart(8);
    const total = item.line_total.toFixed(2).padStart(8);
    receipt += `${name} ${qty} ${price} ${total}\n`;
  }
  receipt += `${line}\n`;
  receipt += `Subtotal:                ${sale.subtotal.toFixed(2).padStart(8)}\n`;
  if (sale.tax > 0) receipt += `Tax:                     ${sale.tax.toFixed(2).padStart(8)}\n`;
  if (sale.discount > 0) receipt += `Discount:                ${sale.discount.toFixed(2).padStart(8)}\n`;
  receipt += `TOTAL:                   ${sale.total.toFixed(2).padStart(8)}\n`;
  receipt += `${line}\n`;
  if (sale.paid_amount && sale.paid_amount > 0) {
    receipt += `Paid:                    ${sale.paid_amount.toFixed(2).padStart(8)}\n`;
    receipt += `Change:                  ${(sale.paid_amount - sale.total).toFixed(2).padStart(8)}\n`;
  }
  receipt += `${line}\n`;
  receipt += `       Thank you for your patronage!\n`;
  receipt += `       ${sale.branch_phone || ''}\n`;
  receipt += `${line}\n`;
  return receipt;
}

router.get('/receipt/:saleId', async (req, res, next) => {
  try {
    const sale = await queryOne(`SELECT s.*, c.name as customer_name,
      b.name as branch_name, b.address as branch_address, b.phone as branch_phone, b.email as branch_email,
      u.name as user_name FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
      JOIN branches b ON s.branch_id = b.id JOIN users u ON s.user_id = u.id WHERE s.id = ?`, [req.params.saleId]);
    if (!sale) return res.status(404).json({ error: 'Sale not found' });
    sale.paid_amount = (await queryOne('SELECT COALESCE(SUM(amount),0) as total FROM payments_received WHERE sale_id = ?', [req.params.saleId])).total;
    const items = await query(`SELECT si.*, p.name as product_name, p.sku FROM sale_items si JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [req.params.saleId]);
    const receipt = formatReceiptText(sale, items);
    res.setHeader('Content-Type', 'text/plain');
    res.send(receipt);
  } catch (err) { next(err); }
});

router.get('/receipt-json/:saleId', async (req, res, next) => {
  try {
    const sale = await queryOne(`SELECT s.*, c.name as customer_name,
      b.name as branch_name, b.address as branch_address, b.phone as branch_phone, b.email as branch_email,
      u.name as user_name FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
      JOIN branches b ON s.branch_id = b.id JOIN users u ON s.user_id = u.id WHERE s.id = ?`, [req.params.saleId]);
    if (!sale) return res.status(404).json({ error: 'Sale not found' });
    sale.paid_amount = (await queryOne('SELECT COALESCE(SUM(amount),0) as total FROM payments_received WHERE sale_id = ?', [req.params.saleId])).total;
    const items = await query(`SELECT si.*, p.name as product_name, p.sku FROM sale_items si JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [req.params.saleId]);
    res.json({ sale, items, receipt_text: formatReceiptText(sale, items) });
  } catch (err) { next(err); }
});

export default router;
