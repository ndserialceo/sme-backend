import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { generateToken, authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  branch_id: z.string().uuid().optional(),
});

router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validated;
    const user = await queryOne(`SELECT u.*, b.name as branch_name, b.code as branch_code
      FROM users u LEFT JOIN branches b ON u.branch_id = b.id WHERE u.email = ?`, [email]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (!user.active) return res.status(403).json({ error: 'Account deactivated' });
    const token = generateToken({ id: user.id, email: user.email, role: user.role, branch_id: user.branch_id, name: user.name });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, branch_id: user.branch_id, branch_name: user.branch_name, branch_code: user.branch_code } });
  } catch (err) { next(err); }
});

router.post('/register', validate(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, branch_id } = req.validated;
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) return res.status(409).json({ error: 'Email already registered' });
    const id = uuidv4();
    const password_hash = await bcrypt.hash(password, 10);
    await query('INSERT INTO users (id, name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?,?)',
      [id, name, email, password_hash, 'staff', branch_id || null]);
    res.status(201).json({ message: 'User created' });
  } catch (err) { next(err); }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await queryOne(`SELECT u.id, u.name, u.email, u.role, u.branch_id, b.name as branch_name, b.code as branch_code
      FROM users u LEFT JOIN branches b ON u.branch_id = b.id WHERE u.id = ?`, [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) { next(err); }
});

export default router;
