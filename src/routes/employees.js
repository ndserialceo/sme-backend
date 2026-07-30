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
  role: z.string().optional(),
  branch_id: z.string().uuid().nullable().optional(),
  salary: z.number().min(0),
  bank_name: z.string().optional(),
  bank_account: z.string().optional(),
  tax_id: z.string().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const employees = await query(
      'SELECT e.*, b.name as branch_name FROM employees e LEFT JOIN branches b ON e.branch_id = b.id WHERE e.active = TRUE ORDER BY e.name'
    );
    res.json(employees);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const emp = await queryOne('SELECT e.*, b.name as branch_name FROM employees e LEFT JOIN branches b ON e.branch_id = b.id WHERE e.id = ?', [req.params.id]);
    if (!emp) return res.status(404).json({ error: 'Employee not found' });
    res.json(emp);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { name, email, phone, role, branch_id, salary, bank_name, bank_account, tax_id } = req.validated;
    await query(
      'INSERT INTO employees (id, name, email, phone, role, branch_id, salary, bank_name, bank_account, tax_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [id, name, email || null, phone || null, role || null, branch_id || null, salary, bank_name || null, bank_account || null, tax_id || null]
    );
    res.status(201).json({ id, name });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, email, phone, role, branch_id, salary, bank_name, bank_account, tax_id, active } = req.body;
    await query(
      'UPDATE employees SET name=?, email=?, phone=?, role=?, branch_id=?, salary=?, bank_name=?, bank_account=?, tax_id=?, active=? WHERE id=?',
      [name, email || null, phone || null, role || null, branch_id || null, salary, bank_name || null, bank_account || null, tax_id || null, active ?? true, req.params.id]
    );
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
