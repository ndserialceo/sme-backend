import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  credit_limit: z.number().min(0).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const { search } = req.query;
    let sql = 'SELECT * FROM customers WHERE active = TRUE';
    const params = [];
    if (search) { sql += ` AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)`; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    sql += ' ORDER BY name';
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const customer = await queryOne('SELECT * FROM customers WHERE id = ?', [req.params.id]);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    customer.purchase_history = await query(
      'SELECT s.*, COUNT(si.id) as items_count FROM sales s LEFT JOIN sale_items si ON s.id = si.sale_id WHERE s.customer_id = ? AND s.status != ? GROUP BY s.id ORDER BY s.created_at DESC LIMIT 50',
      [req.params.id, 'cancelled']);
    customer.total_spent = (await queryOne(
      'SELECT COALESCE(SUM(total), 0) as total FROM sales WHERE customer_id = ? AND status = ?', [req.params.id, 'paid'])).total;
    res.json(customer);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { name, email, phone, address, credit_limit } = req.validated;
    await query('INSERT INTO customers (id, name, email, phone, address, credit_limit) VALUES (?,?,?,?,?,?)',
      [id, name, email || null, phone || null, address || null, credit_limit || 0]);
    res.status(201).json({ id, name });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, email, phone, address, credit_limit } = req.body;
    await query('UPDATE customers SET name=?, email=?, phone=?, address=?, credit_limit=? WHERE id=?',
      [name, email || null, phone || null, address || null, credit_limit || 0, req.params.id]);
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
