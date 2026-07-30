import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);
router.use(requireRole('admin'));

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6).optional(),
  role: z.enum(['admin', 'manager', 'staff']),
  branch_id: z.string().uuid().nullable().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const users = await query(
      'SELECT u.id, u.name, u.email, u.role, u.branch_id, u.active, b.name as branch_name, u.created_at FROM users u LEFT JOIN branches b ON u.branch_id = b.id ORDER BY u.name'
    );
    res.json(users);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const { name, email, password, role, branch_id } = req.validated;
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) return res.status(409).json({ error: 'Email already exists' });
    const id = uuidv4();
    const password_hash = await bcrypt.hash(password || 'changeme', 10);
    await query('INSERT INTO users (id, name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?,?)',
      [id, name, email, password_hash, role, branch_id || null]);
    res.status(201).json({ id, name, email, role });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, email, role, branch_id, active } = req.body;
    if (req.body.password) {
      const password_hash = await bcrypt.hash(req.body.password, 10);
      await query('UPDATE users SET name=?, email=?, password_hash=?, role=?, branch_id=?, active=? WHERE id=?',
        [name, email, password_hash, role, branch_id || null, active ?? true, req.params.id]);
    } else {
      await query('UPDATE users SET name=?, email=?, role=?, branch_id=?, active=? WHERE id=?',
        [name, email, role, branch_id || null, active ?? true, req.params.id]);
    }
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
