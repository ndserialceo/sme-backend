import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.post('/quick-sale', async (req, res, next) => {
  try {
    const { items, branch_id, customer_id, amount_paid, payment_method } = req.body;
    if (!items || items.length === 0) return res.status(400).json({ error: 'No items' });

    let subtotal = 0;
    const saleItems = [];
    for (const item of items) {
      const product = await queryOne('SELECT * FROM products WHERE id = ? AND active = TRUE', [item.product_id]);
      if (!product) return res.status(404).json({ error: `Product ${item.product_id} not found` });
      const price = item.unit_price || product.unit_price;
      const qty = item.quantity || 1;
      subtotal += price * qty;
      saleItems.push({ product_id: product.id, quantity: qty, unit_price: price, line_total: price * qty, product_name: product.name, sku: product.sku });
    }

    const saleId = uuidv4();
    const invoiceNo = `POS-${Date.now()}`;
    const total = subtotal;

    await query(
      'INSERT INTO sales (id, invoice_no, customer_id, branch_id, user_id, subtotal, tax, discount, total, status) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [saleId, invoiceNo, customer_id || null, branch_id, req.user.id, subtotal, 0, 0, total, amount_paid ? 'paid' : 'confirmed']
    );

    for (const item of saleItems) {
      await query('INSERT INTO sale_items (id, sale_id, product_id, quantity, unit_price, line_total) VALUES (?,?,?,?,?,?)',
        [uuidv4(), saleId, item.product_id, item.quantity, item.unit_price, item.line_total]);
      await query('UPDATE inventory SET quantity = quantity - ? WHERE product_id = ? AND branch_id = ?',
        [item.quantity, item.product_id, branch_id]);
    }

    if (amount_paid) {
      await query('INSERT INTO payments_received (id, sale_id, amount, method, received_date) VALUES (?,?,?,?,CURDATE())',
        [uuidv4(), saleId, amount_paid, payment_method || 'cash']);
    }

    res.status(201).json({ id: saleId, invoice_no: invoiceNo, total, items: saleItems });
  } catch (err) { next(err); }
});

export default router;
