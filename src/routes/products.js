import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const schema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  category_id: z.string().uuid().nullable().optional(),
  unit_price: z.number().min(0),
  cost_price: z.number().min(0),
  barcode: z.string().optional().nullable(),
  image_url: z.string().optional().nullable(),
  reorder_level: z.number().int().min(0).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const { search, category_id, active } = req.query;
    let sql = `SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1`;
    const params = [];
    if (search) { sql += ` AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)`; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (category_id) { sql += ` AND p.category_id = ?`; params.push(category_id); }
    if (active !== undefined) { sql += ` AND p.active = ?`; params.push(active === 'true' ? 1 : 0); }
    sql += ` ORDER BY p.name`;
    const products = await query(sql, params);
    res.json(products);
  } catch (err) { next(err); }
});

router.get('/low-stock', async (req, res, next) => {
  try {
    const items = await query(
      `SELECT p.id, p.sku, p.name, p.reorder_level, i.quantity, i.branch_id, b.name as branch_name
       FROM products p JOIN inventory i ON p.id = i.product_id JOIN branches b ON i.branch_id = b.id
       WHERE i.quantity <= p.reorder_level AND p.active = TRUE ORDER BY (i.quantity - p.reorder_level) ASC`
    );
    res.json(items);
  } catch (err) { next(err); }
});

router.get('/barcode/:barcode', async (req, res, next) => {
  try {
    const product = await queryOne(`SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.barcode = ?`, [req.params.barcode]);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const product = await queryOne(`SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?`, [req.params.id]);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { sku, name, description, category_id, unit_price, cost_price, barcode, image_url, reorder_level } = req.validated;
    await query(
      'INSERT INTO products (id, sku, name, description, category_id, unit_price, cost_price, barcode, image_url, reorder_level) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [id, sku, name, description || null, category_id || null, unit_price, cost_price, barcode || null, image_url || null, reorder_level ?? 10]
    );
    res.status(201).json({ id, sku, name });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'SKU already exists' });
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { sku, name, description, category_id, unit_price, cost_price, barcode, image_url, reorder_level, active } = req.body;
    await query(
      'UPDATE products SET sku=?, name=?, description=?, category_id=?, unit_price=?, cost_price=?, barcode=?, image_url=?, reorder_level=?, active=? WHERE id=?',
      [sku, name, description || null, category_id || null, unit_price, cost_price, barcode || null, image_url || null, reorder_level ?? 10, active ?? true, req.params.id]
    );
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
