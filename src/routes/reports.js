import { Router } from 'express';
import { query } from '../models/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

function dateRange(defaultMonths = 1) {
  const end = new Date().toISOString().split('T')[0];
  const start = new Date(Date.now() - defaultMonths * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  return { start, end };
}

router.get('/pnl', async (req, res, next) => {
  try {
    const { start_date, end_date, branch_id } = req.query;
    const sd = start_date || dateRange(1).start;
    const ed = end_date || dateRange(1).end;
    let params = [sd, ed];
    let branchSql = '';
    if (branch_id) { branchSql = ' AND branch_id = ?'; params.push(branch_id); }

    const totalRevenue = (await query(
      `SELECT COALESCE(SUM(total), 0) as total FROM sales WHERE status IN ('paid','confirmed') AND created_at >= ? AND created_at <= ? ${branchSql}`, params
    ))[0].total;

    const totalExpenses = (await query(
      `SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE expense_date >= ? AND expense_date <= ? ${branchSql}`, params
    ))[0].total;

    const totalCOGS = (await query(
      `SELECT COALESCE(SUM(p.cost_price * si.quantity), 0) as total FROM sale_items si JOIN products p ON si.product_id = p.id JOIN sales s ON si.sale_id = s.id WHERE s.status IN ('paid','confirmed') AND s.created_at >= ? AND s.created_at <= ? ${branchSql.replaceAll('branch_id', 's.branch_id')}`,
      params
    ))[0].total;

    res.json({
      period: { start: sd, end: ed },
      revenue: totalRevenue,
      cogs: totalCOGS,
      gross_profit: totalRevenue - totalCOGS,
      expenses: totalExpenses,
      net_profit: totalRevenue - totalCOGS - totalExpenses,
    });
  } catch (err) { next(err); }
});

router.get('/balance-sheet', async (req, res, next) => {
  try {
    const { branch_id } = req.query;
    let branchSql = '';
    const params = [];
    if (branch_id) { branchSql = ' WHERE branch_id = ?'; params.push(branch_id); }

    const inventoryValue = (await query(
      `SELECT COALESCE(SUM(i.quantity * p.cost_price), 0) as total FROM inventory i JOIN products p ON i.product_id = p.id ${branchSql.replaceAll('branch_id', 'i.branch_id')}`, params
    ))[0].total;

    const receivables = (await query(
      `SELECT COALESCE(SUM(s.total - COALESCE((SELECT SUM(amount) FROM payments_received WHERE sale_id = s.id), 0)), 0) as total FROM sales s WHERE s.status = 'confirmed' ${branchSql.replaceAll('branch_id', 's.branch_id')}`, params
    ))[0].total;

    res.json({ assets: { inventory: inventoryValue, receivables }, total_assets: inventoryValue + receivables });
  } catch (err) { next(err); }
});

router.get('/cash-flow', async (req, res, next) => {
  try {
    const { start_date, end_date, branch_id } = req.query;
    const sd = start_date || dateRange(3).start;
    const ed = end_date || dateRange(3).end;

    let coreSql = ' WHERE created_at >= ? AND created_at <= ?';
    const coreParams = [sd, ed];
    if (branch_id) { coreSql += ' AND branch_id = ?'; coreParams.push(branch_id); }

    const salesCash = (await query(
      `SELECT DATE(created_at) as date, SUM(total) as inflows FROM sales WHERE status IN ('paid','confirmed') ${coreSql} GROUP BY DATE(created_at) ORDER BY date`, coreParams
    ));

    const expenseCash = (await query(
      `SELECT DATE(expense_date) as date, SUM(amount) as outflows FROM expenses ${coreSql.replaceAll('created_at', 'expense_date')} GROUP BY DATE(expense_date) ORDER BY date`, coreParams
    ));

    res.json({ inflows: salesCash, outflows: expenseCash });
  } catch (err) { next(err); }
});

router.get('/sales-analytics', async (req, res, next) => {
  try {
    const { start_date, end_date, branch_id, group_by } = req.query;
    const sd = start_date || dateRange(3).start;
    const ed = end_date || dateRange(3).end;
    const group = group_by || 'daily';

    let dateExpr = 'DATE(s.created_at)';
    if (group === 'monthly') dateExpr = "DATE_FORMAT(s.created_at, '%Y-%m')";
    else if (group === 'weekly') dateExpr = "DATE_FORMAT(s.created_at, '%Y-%u')";

    let params = [sd, ed];
    let branchSql = '';
    if (branch_id) { branchSql = ' AND s.branch_id = ?'; params.push(branch_id); }

    const trends = await query(
      `SELECT ${dateExpr} as period, COUNT(*) as order_count, SUM(s.total) as revenue, AVG(s.total) as avg_order_value
       FROM sales s WHERE s.status IN ('paid','confirmed') AND s.created_at >= ? AND s.created_at <= ? ${branchSql}
       GROUP BY period ORDER BY period`, params
    );

    const topProducts = await query(
      `SELECT p.id, p.name, p.sku, SUM(si.quantity) as qty_sold, SUM(si.line_total) as revenue
       FROM sale_items si JOIN products p ON si.product_id = p.id JOIN sales s ON si.sale_id = s.id
       WHERE s.status IN ('paid','confirmed') AND s.created_at >= ? AND s.created_at <= ?
       GROUP BY p.id, p.name, p.sku ORDER BY revenue DESC LIMIT 20`, [sd, ed]
    );

    res.json({ trends, top_products: topProducts });
  } catch (err) { next(err); }
});

router.get('/dashboard', async (req, res, next) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const branchId = req.query.branch_id || req.user.branch_id;
    const bParams = [today];
    let bSql = '';
    if (branchId) { bSql = ' AND branch_id = ?'; bParams.push(branchId); }

    const todaySales = (await query(
      `SELECT COALESCE(SUM(total), 0) as total FROM sales WHERE DATE(created_at) = ? AND status IN ('paid','confirmed') ${bSql}`, bParams
    ))[0].total;

    const bParams2 = [];
    let bSql2 = '';
    if (branchId) { bSql2 = ' WHERE i.branch_id = ?'; bParams2.push(branchId); }
    const lowStockCount = (await query(
      `SELECT COUNT(*) as cnt FROM inventory i JOIN products p ON i.product_id = p.id ${bSql2} AND i.quantity <= p.reorder_level`, bParams2
    ))[0].cnt;

    const allParams = [];
    let allSql = '';
    if (branchId) { allSql = ' WHERE s.branch_id = ?'; allParams.push(branchId); }
    const pendingInvoices = (await query(
      `SELECT COUNT(*) as cnt FROM sales s WHERE s.status = 'confirmed' ${allSql}`, allParams
    ))[0].cnt;

    res.json({ today_sales: todaySales, low_stock_count: lowStockCount, pending_invoices: pendingInvoices });
  } catch (err) { next(err); }
});

export default router;
