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
  unit_cost: z.number().min(0),
});

const poSchema = z.object({
  supplier_id: z.string().uuid(),
  branch_id: z.string().uuid(),
  expected_date: z.string().optional().nullable(),
  notes: z.string().optional(),
  items: z.array(itemSchema).min(1),
});

router.get('/', async (req, res, next) => {
  try {
    const { status, supplier_id } = req.query;
    let sql = `SELECT po.*, s.name as supplier_name, b.name as branch_name, u.name as user_name
      FROM purchase_orders po JOIN suppliers s ON po.supplier_id = s.id JOIN branches b ON po.branch_id = b.id JOIN users u ON po.user_id = u.id WHERE 1=1`;
    const params = [];
    if (status) { sql += ` AND po.status = ?`; params.push(status); }
    if (supplier_id) { sql += ` AND po.supplier_id = ?`; params.push(supplier_id); }
    sql += ` ORDER BY po.created_at DESC`;
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const po = await queryOne(`SELECT po.*, s.name as supplier_name, b.name as branch_name, u.name as user_name
      FROM purchase_orders po JOIN suppliers s ON po.supplier_id = s.id JOIN branches b ON po.branch_id = b.id JOIN users u ON po.user_id = u.id WHERE po.id = ?`, [req.params.id]);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    po.items = await query(`SELECT poi.*, p.sku, p.name as product_name FROM po_items poi JOIN products p ON poi.product_id = p.id WHERE poi.po_id = ?`, [req.params.id]);
    res.json(po);
  } catch (err) { next(err); }
});

router.post('/', validate(poSchema), async (req, res, next) => {
  try {
    const poId = uuidv4();
    const poNumber = `PO-${Date.now()}`;
    const { supplier_id, branch_id, expected_date, notes, items } = req.validated;
    let total = 0;
    const poItems = items.map(it => {
      const lineTotal = it.quantity * it.unit_cost;
      total += lineTotal;
      return { ...it, id: uuidv4(), line_total: lineTotal };
    });
    await query('INSERT INTO purchase_orders (id, po_number, supplier_id, branch_id, user_id, status, expected_date, total, notes) VALUES (?,?,?,?,?,?,?,?,?)',
      [poId, poNumber, supplier_id, branch_id, req.user.id, 'draft', expected_date || null, total, notes || null]);
    for (const item of poItems) {
      await query('INSERT INTO po_items (id, po_id, product_id, quantity, unit_cost, line_total) VALUES (?,?,?,?,?,?)',
        [item.id, poId, item.product_id, item.quantity, item.unit_cost, item.line_total]);
    }
    res.status(201).json({ id: poId, po_number: poNumber, total });
  } catch (err) { next(err); }
});

router.put('/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    await query('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, req.params.id]);
    if (status === 'received') {
      const items = await query('SELECT * FROM po_items WHERE po_id = ?', [req.params.id]);
      for (const item of items) {
        const existing = await queryOne('SELECT * FROM inventory WHERE product_id = ? AND branch_id = ?',
          [item.product_id, (await queryOne('SELECT branch_id FROM purchase_orders WHERE id = ?', [req.params.id])).branch_id]);
        const branchId = (await queryOne('SELECT branch_id FROM purchase_orders WHERE id = ?', [req.params.id])).branch_id;
        if (existing) {
          await query('UPDATE inventory SET quantity = quantity + ? WHERE product_id = ? AND branch_id = ?',
            [item.quantity, item.product_id, branchId]);
        } else {
          await query('INSERT INTO inventory (id, product_id, branch_id, quantity) VALUES (?,?,?,?)',
            [uuidv4(), item.product_id, branchId, item.quantity]);
        }
        await query('UPDATE po_items SET received_qty = ? WHERE id = ?', [item.quantity, item.id]);
      }
    }
    res.json({ message: `PO ${status}` });
  } catch (err) { next(err); }
});

export default router;
