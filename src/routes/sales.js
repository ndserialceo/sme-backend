import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const itemSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.number().int().min(1),
  unit_price: z.number().min(0),
});

const saleSchema = z.object({
  customer_id: z.string().uuid().nullable().optional(),
  branch_id: z.string().uuid(),
  subtotal: z.number().min(0),
  tax: z.number().optional(),
  discount: z.number().optional(),
  total: z.number().min(0),
  due_date: z.string().optional().nullable(),
  notes: z.string().optional(),
  items: z.array(itemSchema).min(1),
  payment: z.object({
    amount: z.number().min(0),
    method: z.enum(['cash', 'card', 'bank_transfer', 'mobile_money', 'other']).optional(),
    reference: z.string().optional(),
  }).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const { status, branch_id, customer_id, start_date, end_date } = req.query;
    let sql = `SELECT s.*, c.name as customer_name, b.name as branch_name, u.name as user_name,
      (SELECT COALESCE(SUM(amount),0) FROM payments_received WHERE sale_id = s.id) as paid_amount
      FROM sales s LEFT JOIN customers c ON s.customer_id = c.id JOIN branches b ON s.branch_id = b.id JOIN users u ON s.user_id = u.id WHERE 1=1`;
    const params = [];
    if (status) { sql += ` AND s.status = ?`; params.push(status); }
    if (branch_id) { sql += ` AND s.branch_id = ?`; params.push(branch_id); }
    if (customer_id) { sql += ` AND s.customer_id = ?`; params.push(customer_id); }
    if (start_date) { sql += ` AND s.created_at >= ?`; params.push(start_date); }
    if (end_date) { sql += ` AND s.created_at <= ?`; params.push(end_date); }
    sql += ` ORDER BY s.created_at DESC LIMIT 100`;
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const sale = await queryOne(`SELECT s.*, c.name as customer_name, c.phone as customer_phone, c.email as customer_email, c.address as customer_address,
      b.name as branch_name, b.address as branch_address, b.phone as branch_phone, b.email as branch_email, u.name as user_name
      FROM sales s LEFT JOIN customers c ON s.customer_id = c.id JOIN branches b ON s.branch_id = b.id JOIN users u ON s.user_id = u.id WHERE s.id = ?`, [req.params.id]);
    if (!sale) return res.status(404).json({ error: 'Sale not found' });
    sale.items = await query(`SELECT si.*, p.sku, p.name as product_name FROM sale_items si JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [req.params.id]);
    sale.payments = await query('SELECT * FROM payments_received WHERE sale_id = ?', [req.params.id]);
    res.json(sale);
  } catch (err) { next(err); }
});

router.post('/', validate(saleSchema), async (req, res, next) => {
  try {
    const saleId = uuidv4();
    const invoiceNo = `INV-${Date.now()}`;
    const { customer_id, branch_id, subtotal, tax, discount, total, due_date, notes, items, payment } = req.validated;
    await query(
      'INSERT INTO sales (id, invoice_no, customer_id, branch_id, user_id, subtotal, tax, discount, total, status, due_date, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [saleId, invoiceNo, customer_id || null, branch_id, req.user.id, subtotal, tax || 0, discount || 0, total, payment ? 'paid' : 'confirmed', due_date || null, notes || null]
    );
    for (const item of items) {
      const itemId = uuidv4();
      await query('INSERT INTO sale_items (id, sale_id, product_id, quantity, unit_price, line_total) VALUES (?,?,?,?,?,?)',
        [itemId, saleId, item.product_id, item.quantity, item.unit_price, item.quantity * item.unit_price]);
      await query('UPDATE inventory SET quantity = quantity - ? WHERE product_id = ? AND branch_id = ?',
        [item.quantity, item.product_id, branch_id]);
    }
    if (payment) {
      await query('INSERT INTO payments_received (id, sale_id, amount, method, reference, received_date) VALUES (?,?,?,?,?,CURDATE())',
        [uuidv4(), saleId, payment.amount, payment.method || 'cash', payment.reference || null]);
    }
    res.status(201).json({ id: saleId, invoice_no: invoiceNo, total });
  } catch (err) { next(err); }
});

router.post('/:id/payment', async (req, res, next) => {
  try {
    const { amount, method, reference } = req.body;
    const sale = await queryOne('SELECT * FROM sales WHERE id = ?', [req.params.id]);
    if (!sale) return res.status(404).json({ error: 'Sale not found' });
    const paid = (await queryOne('SELECT COALESCE(SUM(amount),0) as total FROM payments_received WHERE sale_id = ?', [req.params.id])).total;
    await query('INSERT INTO payments_received (id, sale_id, amount, method, reference, received_date) VALUES (?,?,?,?,?,CURDATE())',
      [uuidv4(), req.params.id, amount, method || 'cash', reference || null]);
    const newPaid = paid + amount;
    if (newPaid >= sale.total) {
      await query('UPDATE sales SET status = ? WHERE id = ?', ['paid', req.params.id]);
    }
    res.json({ message: 'Payment recorded', amount });
  } catch (err) { next(err); }
});

router.put('/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    await query('UPDATE sales SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ message: `Sale ${status}` });
  } catch (err) { next(err); }
});

export default router;
