import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const schema = z.object({
  customer_id: z.string().uuid(),
  type: z.enum(['call', 'email', 'meeting', 'note']),
  subject: z.string().optional(),
  notes: z.string().optional(),
  contact_date: z.string(),
});

router.get('/:customerId', async (req, res, next) => {
  try {
    const logs = await query(
      `SELECT cl.*, u.name as user_name FROM communication_log cl JOIN users u ON cl.user_id = u.id
       WHERE cl.customer_id = ? ORDER BY cl.contact_date DESC LIMIT 100`,
      [req.params.customerId]
    );
    res.json(logs);
  } catch (err) { next(err); }
});

router.post('/', validate(schema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { customer_id, type, subject, notes, contact_date } = req.validated;
    await query(
      'INSERT INTO communication_log (id, customer_id, user_id, type, subject, notes, contact_date) VALUES (?,?,?,?,?,?,?)',
      [id, customer_id, req.user.id, type, subject || null, notes || null, contact_date]
    );
    res.status(201).json({ id });
  } catch (err) { next(err); }
});

export default router;
