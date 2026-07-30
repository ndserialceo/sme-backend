import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const { branch_id } = req.query;
    let sql = `SELECT i.*, p.sku, p.name as product_name, p.reorder_level, p.unit_price, p.cost_price, b.name as branch_name
      FROM inventory i JOIN products p ON i.product_id = p.id JOIN branches b ON i.branch_id = b.id WHERE 1=1`;
    const params = [];
    if (branch_id) { sql += ` AND i.branch_id = ?`; params.push(branch_id); }
    sql += ` ORDER BY p.name`;
    const items = await query(sql, params);
    res.json(items);
  } catch (err) { next(err); }
});

router.get('/low-stock', async (req, res, next) => {
  try {
    const items = await query(
      `SELECT i.*, p.sku, p.name as product_name, p.reorder_level, p.cost_price, b.name as branch_name
       FROM inventory i JOIN products p ON i.product_id = p.id JOIN branches b ON i.branch_id = b.id
       WHERE i.quantity <= p.reorder_level ORDER BY (i.quantity - p.reorder_level) ASC`
    );
    res.json(items);
  } catch (err) { next(err); }
});

router.get('/valuation', async (req, res, next) => {
  try {
    const { branch_id } = req.query;
    let sql = `SELECT i.branch_id, b.name as branch_name, SUM(i.quantity * p.cost_price) as total_value, COUNT(DISTINCT i.product_id) as product_count
      FROM inventory i JOIN products p ON i.product_id = p.id JOIN branches b ON i.branch_id = b.id WHERE 1=1`;
    const params = [];
    if (branch_id) { sql += ` AND i.branch_id = ?`; params.push(branch_id); }
    sql += ` GROUP BY i.branch_id, b.name`;
    const valuation = await query(sql, params);
    res.json(valuation);
  } catch (err) { next(err); }
});

router.post('/adjust', async (req, res, next) => {
  try {
    const { product_id, branch_id, quantity, reason } = req.body;
    const existing = await queryOne('SELECT * FROM inventory WHERE product_id = ? AND branch_id = ?', [product_id, branch_id]);
    if (existing) {
      await query('UPDATE inventory SET quantity = quantity + ? WHERE product_id = ? AND branch_id = ?', [quantity, product_id, branch_id]);
    } else {
      await query('INSERT INTO inventory (id, product_id, branch_id, quantity) VALUES (?,?,?,?)', [uuidv4(), product_id, branch_id, Math.max(0, quantity)]);
    }
    res.json({ message: 'Adjusted', quantity });
  } catch (err) { next(err); }
});

router.post('/transfer', async (req, res, next) => {
  try {
    const { product_id, from_branch_id, to_branch_id, quantity } = req.body;
    const source = await queryOne('SELECT * FROM inventory WHERE product_id = ? AND branch_id = ?', [product_id, from_branch_id]);
    if (!source || source.quantity < quantity) return res.status(400).json({ error: 'Insufficient stock' });
    await query('UPDATE inventory SET quantity = quantity - ? WHERE product_id = ? AND branch_id = ?', [quantity, product_id, from_branch_id]);
    const dest = await queryOne('SELECT * FROM inventory WHERE product_id = ? AND branch_id = ?', [product_id, to_branch_id]);
    if (dest) {
      await query('UPDATE inventory SET quantity = quantity + ? WHERE product_id = ? AND branch_id = ?', [quantity, product_id, to_branch_id]);
    } else {
      await query('INSERT INTO inventory (id, product_id, branch_id, quantity) VALUES (?,?,?,?)', [uuidv4(), product_id, to_branch_id, quantity]);
    }
    res.json({ message: 'Transferred', quantity });
  } catch (err) { next(err); }
});

export default router;
