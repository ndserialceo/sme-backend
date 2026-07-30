import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { generatePosts, generateWithAI } from '../services/contentGenerator.js';

const router = Router();
router.use(authenticate);

const accountSchema = z.object({
  platform: z.enum(['facebook', 'instagram', 'twitter']),
  account_name: z.string().min(1),
  credentials: z.object({
    username: z.string().optional(),
    email: z.string().optional(),
    password: z.string().min(1),
    api_key: z.string().optional(),
    api_secret: z.string().optional(),
    access_token: z.string().optional(),
  }),
});

const generateSchema = z.object({
  locality: z.string().min(1),
  topics: z.array(z.string()).min(3).max(3),
  platforms: z.array(z.enum(['facebook', 'instagram', 'twitter'])).min(1),
  count: z.number().min(1).max(5).optional(),
  use_ai: z.boolean().optional(),
});

// ─── Social Accounts ───

router.get('/accounts', async (req, res, next) => {
  try {
    const accounts = await query(
      'SELECT id, user_id, platform, account_name, active, created_at, updated_at FROM social_accounts WHERE user_id = ? ORDER BY platform',
      [req.user.id]
    );
    res.json(accounts);
  } catch (err) { next(err); }
});

router.post('/accounts', validate(accountSchema), async (req, res, next) => {
  try {
    const id = uuidv4();
    const { platform, account_name, credentials } = req.validated;
    await query(
      'INSERT INTO social_accounts (id, user_id, platform, account_name, credentials) VALUES (?, ?, ?, ?, ?)',
      [id, req.user.id, platform, account_name, JSON.stringify(credentials)]
    );
    res.status(201).json({ id, platform, account_name });
  } catch (err) { next(err); }
});

router.put('/accounts/:id', validate(accountSchema), async (req, res, next) => {
  try {
    const { platform, account_name, credentials } = req.validated;
    await query(
      'UPDATE social_accounts SET platform = ?, account_name = ?, credentials = ? WHERE id = ? AND user_id = ?',
      [platform, account_name, JSON.stringify(credentials), req.params.id, req.user.id]
    );
    res.json({ message: 'Account updated' });
  } catch (err) { next(err); }
});

router.delete('/accounts/:id', async (req, res, next) => {
  try {
    await query('DELETE FROM social_accounts WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ message: 'Account deleted' });
  } catch (err) { next(err); }
});

// ─── Content Generation ───

router.post('/generate', validate(generateSchema), async (req, res, next) => {
  try {
    const { locality, topics, platforms, count = 1, use_ai = false } = req.validated;

    const accounts = await query(
      'SELECT id, platform FROM social_accounts WHERE user_id = ? AND platform IN (?) AND active = TRUE',
      [req.user.id, platforms]
    );

    if (accounts.length === 0) {
      return res.status(400).json({ error: 'No active social accounts found for selected platforms. Add account credentials first.' });
    }

    const generator = use_ai ? generateWithAI : generatePosts;
    const generated = await generator({ locality, topics, platforms, count });

    const saved = [];
    for (const post of generated) {
      const account = accounts.find(a => a.platform === post.platform);
      if (!account) continue;
      const postId = uuidv4();
      await query(
        'INSERT INTO social_posts (id, account_id, content, image_prompt, locality, topic, scheduled_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [postId, account.id, post.content, post.imagePrompt, post.locality, post.topic, post.scheduledAt, 'scheduled']
      );
      saved.push({ id: postId, ...post, account_id: account.id });
    }

    res.status(201).json({ posts: saved, message: `${saved.length} posts generated and scheduled` });
  } catch (err) { next(err); }
});

router.post('/regenerate-image/:id', async (req, res, next) => {
  try {
    const post = await queryOne('SELECT * FROM social_posts WHERE id = ?', [req.params.id]);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const { generateImagePrompt } = await import('../services/contentGenerator.js');
    const newPrompt = generateImagePrompt(post.locality || 'unknown', post.topic || 'general');
    await query('UPDATE social_posts SET image_prompt = ? WHERE id = ?', [newPrompt, req.params.id]);
    res.json({ image_prompt: newPrompt });
  } catch (err) { next(err); }
});

// ─── Posts ───

router.get('/posts', async (req, res, next) => {
  try {
    const { status, platform } = req.query;
    let sql = `SELECT p.*, a.platform, a.account_name
      FROM social_posts p
      JOIN social_accounts a ON p.account_id = a.id
      WHERE a.user_id = ?`;
    const params = [req.user.id];
    if (status) { sql += ' AND p.status = ?'; params.push(status); }
    if (platform) { sql += ' AND a.platform = ?'; params.push(platform); }
    sql += ' ORDER BY p.scheduled_at DESC LIMIT 100';
    res.json(await query(sql, params));
  } catch (err) { next(err); }
});

router.put('/posts/:id', async (req, res, next) => {
  try {
    const { content, scheduled_at, status } = req.body;
    const updates = [];
    const params = [];
    if (content !== undefined) { updates.push('content = ?'); params.push(content); }
    if (scheduled_at !== undefined) { updates.push('scheduled_at = ?'); params.push(scheduled_at); }
    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
    params.push(req.params.id);
    await query(`UPDATE social_posts SET ${updates.join(', ')} WHERE id = ?`, params);
    res.json({ message: 'Post updated' });
  } catch (err) { next(err); }
});

router.post('/posts/:id/post-now', async (req, res, next) => {
  try {
    const post = await queryOne(
      `SELECT p.*, a.platform FROM social_posts p JOIN social_accounts a ON p.account_id = a.id WHERE p.id = ?`,
      [req.params.id]
    );
    if (!post) return res.status(404).json({ error: 'Post not found' });

    const account = await queryOne('SELECT * FROM social_accounts WHERE id = ?', [post.account_id]);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    const credentials = typeof account.credentials === 'string' ? JSON.parse(account.credentials) : account.credentials;

    try {
      let platformPostId = null;

      // Simulated posting — replace with actual API calls
      console.log(`[MOCK] Posting to ${post.platform} as ${account.account_name}: ${post.content.substring(0, 50)}...`);
      platformPostId = `mock_${Date.now()}`;

      await query(
        'UPDATE social_posts SET status = ?, posted_at = NOW(), platform_post_id = ? WHERE id = ?',
        ['posted', platformPostId, req.params.id]
      );
      res.json({ message: 'Post published successfully', platform_post_id: platformPostId });
    } catch (postErr) {
      await query('UPDATE social_posts SET status = ? WHERE id = ?', ['failed', req.params.id]);
      throw postErr;
    }
  } catch (err) { next(err); }
});

router.delete('/posts/:id', async (req, res, next) => {
  try {
    await query('DELETE FROM social_posts WHERE id = ?', [req.params.id]);
    res.json({ message: 'Post deleted' });
  } catch (err) { next(err); }
});

export default router;