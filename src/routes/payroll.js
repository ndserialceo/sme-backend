import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const deductionSchema = z.object({
  type: z.string().min(1),
  amount: z.number().min(0),
});

const payrollSchema = z.object({
  employee_id: z.string().uuid(),
  period_start: z.string(),
  period_end: z.string(),
  gross_pay: z.number().min(0),
  deductions: z.array(deductionSchema).optional(),
  notes: z.string().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const { status, employee_id } = req.query;
    let sql = `SELECT p.*, e.name as employee_name, e.salary, b.name as branch_name
      FROM payroll p JOIN employees e ON p.employee_id = e.id LEFT JOIN branches b ON e.branch_id = b.id WHERE 1=1`;
    const params = [];
    if (status) { sql += ` AND p.status = ?`; params.push(status); }
    if (employee_id) { sql += ` AND p.employee_id = ?`; params.push(employee_id); }
    sql += ` ORDER BY p.period_start DESC`;
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const pay = await queryOne(`SELECT p.*, e.name as employee_name, e.salary, e.bank_name, e.bank_account, e.tax_id, b.name as branch_name
      FROM payroll p JOIN employees e ON p.employee_id = e.id LEFT JOIN branches b ON e.branch_id = b.id WHERE p.id = ?`, [req.params.id]);
    if (!pay) return res.status(404).json({ error: 'Payroll record not found' });
    pay.deductions = await query('SELECT * FROM payroll_deductions WHERE payroll_id = ?', [req.params.id]);
    res.json(pay);
  } catch (err) { next(err); }
});

router.post('/', requireRole('admin', 'manager'), validate(payrollSchema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { employee_id, period_start, period_end, gross_pay, deductions, notes } = req.validated;
    const totalDeductions = (deductions || []).reduce((sum, d) => sum + d.amount, 0);
    const netPay = gross_pay - totalDeductions;
    await query(
      'INSERT INTO payroll (id, employee_id, period_start, period_end, gross_pay, total_deductions, net_pay, notes) VALUES (?,?,?,?,?,?,?,?)',
      [id, employee_id, period_start, period_end, gross_pay, totalDeductions, netPay, notes || null]
    );
    for (const d of (deductions || [])) {
      await query('INSERT INTO payroll_deductions (id, payroll_id, type, amount) VALUES (?,?,?,?)',
        [uuidv4(), id, d.type, d.amount]);
    }
    res.status(201).json({ id, employee_id, net_pay: netPay });
  } catch (err) { next(err); }
});

router.put('/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    const params = [status];
    if (status === 'paid') params.push(new Date().toISOString().split('T')[0]);
    else params.push(null);
    params.push(req.params.id);
    await query('UPDATE payroll SET status = ?, paid_date = ? WHERE id = ?', params);
    res.json({ message: `Payroll ${status}` });
  } catch (err) { next(err); }
});

export default router;
