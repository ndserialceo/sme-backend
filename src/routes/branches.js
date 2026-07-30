import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const schema = z.object({
  name: z.string().min(1),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  code: z.string().min(1),
});

router.get('/', async (req, res, next) => {
  try {
    const branches = await query('SELECT * FROM branches ORDER BY name');
    res.json(branches);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const branch = await queryOne('SELECT * FROM branches WHERE id = ?', [req.params.id]);
    if (!branch) return res.status(404).json({ error: 'Branch not found' });
    res.json(branch);
  } catch (err) { next(err); }
});

router.post('/', requireRole('admin'), validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { name, address, phone, email, code } = req.validated;
    await query('INSERT INTO branches (id, name, address, phone, email, code) VALUES (?,?,?,?,?,?)',
      [id, name, address || null, phone || null, email || null, code]);
    res.status(201).json({ id, name, code });
  } catch (err) { next(err); }
});

router.put('/:id', requireRole('admin'), validate(schema), async (req, res, next) => {
  try {
    const { name, address, phone, email, code } = req.validated;
    await query('UPDATE branches SET name=?, address=?, phone=?, email=?, code=? WHERE id=?',
      [name, address || null, phone || null, email || null, code, req.params.id]);
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
