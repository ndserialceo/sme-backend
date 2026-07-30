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
  contact_person: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().optional(),
  payment_terms: z.string().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const suppliers = await query('SELECT * FROM suppliers WHERE active = TRUE ORDER BY name');
    res.json(suppliers);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const supplier = await queryOne('SELECT * FROM suppliers WHERE id = ?', [req.params.id]);
    if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
    res.json(supplier);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { name, contact_person, phone, email, address, payment_terms } = req.validated;
    await query(
      'INSERT INTO suppliers (id, name, contact_person, phone, email, address, payment_terms) VALUES (?,?,?,?,?,?,?)',
      [id, name, contact_person || null, phone || null, email || null, address || null, payment_terms || null]
    );
    res.status(201).json({ id, name });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, contact_person, phone, email, address, payment_terms } = req.body;
    await query(
      'UPDATE suppliers SET name=?, contact_person=?, phone=?, email=?, address=?, payment_terms=? WHERE id=?',
      [name, contact_person || null, phone || null, email || null, address || null, payment_terms || null, req.params.id]
    );
    res.json({ message: 'Updated' });
  } catch (err) { next(err); }
});

export default router;
