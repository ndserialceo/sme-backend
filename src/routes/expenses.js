import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const schema = z.object({
  category: z.string().min(1),
  description: z.string().optional(),
  amount: z.number().min(0),
  expense_date: z.string(),
  branch_id: z.string().uuid(),
  payment_method: z.enum(['cash','card','bank_transfer','mobile_money','other']).optional(),
  reference: z.string().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const { branch_id, category, start_date, end_date } = req.query;
    let sql = `SELECT e.*, b.name as branch_name, u.name as user_name FROM expenses e JOIN branches b ON e.branch_id = b.id JOIN users u ON e.user_id = u.id WHERE 1=1`;
    const params = [];
    if (branch_id) { sql += ` AND e.branch_id = ?`; params.push(branch_id); }
    if (category) { sql += ` AND e.category = ?`; params.push(category); }
    if (start_date) { sql += ` AND e.expense_date >= ?`; params.push(start_date); }
    if (end_date) { sql += ` AND e.expense_date <= ?`; params.push(end_date); }
    sql += ` ORDER BY e.expense_date DESC LIMIT 200`;
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.get('/categories', async (req, res, next) => {
  try {
    const cats = await query('SELECT DISTINCT category FROM expenses ORDER BY category');
    res.json(cats.map(c => c.category));
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { category, description, amount, expense_date, branch_id, payment_method, reference } = req.validated;
    await query(
      'INSERT INTO expenses (id, category, description, amount, expense_date, branch_id, user_id, payment_method, reference) VALUES (?,?,?,?,?,?,?,?,?)',
      [id, category, description || null, amount, expense_date, branch_id, req.user.id, payment_method || 'cash', reference || null]
    );
    res.status(201).json({ id, category, amount });
  } catch (err) { next(err); }
});

export default router;
