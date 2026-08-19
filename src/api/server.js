/**
 * @file Express API 服务层
 * 提供冲突协调引擎和食谱生成的 REST API
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { runEngine, getRuleInfo } from '../engine/engine.js';
import { generateWeeklyPlan } from '../engine/generator.js';
import {
  searchFoods,
  getFoodById,
  calculateNutrition,
  filterByNutrient,
  findLowPotassiumAlternative,
  getDBInfo,
} from '../data/foodDB.js';
import { isConfigured as isAIConfigured, generateAIDietPlan } from '../ai/dietAdvisor.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const BODY_LIMIT = (parseFloat(process.env.BODY_LIMIT_MB) || 0.1) * 1024 * 1024;

export function createServer() {
  const app = express();

  // ===== 安全中间件 =====

  // Helmet: HTTP 安全头
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));

  // CORS
  app.use(cors({ origin: CORS_ORIGIN }));

  // 请求体大小限制
  app.use(express.json({ limit: BODY_LIMIT }));

  // 全局速率限制：每个 IP 每分钟最多 60 次请求
  const globalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: '请求过于频繁，请稍后再试' },
  });
  app.use(globalLimiter);

  // API 速率限制：写操作每分钟最多 20 次
  const apiWriteLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'API 调用过于频繁，请稍后再试' },
  });

  // 静态文件服务（前端页面）
  app.use(express.static(join(__dirname, '../../public')));

  /**
   * GET /api/health
   * 健康检查
   */
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      version: '0.2.0',
      engine: 'conflict-coordinator-v1',
      ai_enabled: isAIConfigured(),
      ai_model: isAIConfigured() ? (process.env.DEEPSEEK_MODEL || 'deepseek-chat') : null,
    });
  });

  /**
   * POST /api/ai/diet-plan
   * AI 个性化饮食推荐（基于 DeepSeek 大模型）
   * Body: { input: EngineInput }
   * Returns: { engine: EngineResult, ai: { plan, model } }
   */
  app.post('/api/ai/diet-plan', apiWriteLimiter, async (req, res) => {
    try {
      const { input } = req.body;
      if (!input) {
        return res.status(400).json({ error: '缺少 input 字段' });
      }
      if (!isAIConfigured()) {
        return res.status(503).json({ error: 'AI 功能未启用，请在 .env 中配置 DEEPSEEK_API_KEY' });
      }

      const engineResult = runEngine(input);

      if (engineResult.recipeBlocked) {
        return res.status(200).json({
          engine: engineResult,
          ai: null,
          blocked: true,
          reason: '吞咽障碍等级≥3，食谱生成功能已暂停，建议就医评估',
        });
      }

      const aiResult = await generateAIDietPlan(input, engineResult);
      res.json({
        engine: engineResult,
        ai: aiResult,
        blocked: false,
      });
    } catch (err) {
      console.error('[ai/diet-plan]', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * GET /api/rules
   * 获取引擎规则列表
   */
  app.get('/api/rules', (req, res) => {
    res.json({ rules: getRuleInfo() });
  });

  /**
   * POST /api/engine/run
   * 运行冲突协调引擎
   * Body: EngineInput
   * Returns: EngineResult
   */
  app.post('/api/engine/run', apiWriteLimiter, (req, res) => {
    try {
      const result = runEngine(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  /**
   * POST /api/recipes/generate
   * 生成一周食谱
   * Body: { input: EngineInput }
   */
  app.post('/api/recipes/generate', apiWriteLimiter, (req, res) => {
    try {
      const { input, seed } = req.body;
      if (!input) {
        return res.status(400).json({ error: '缺少 input 字段' });
      }
      const engineResult = runEngine(input);
      const plan = generateWeeklyPlan(input, engineResult, { seed: typeof seed === 'number' ? seed : undefined });
      res.json({ engine: engineResult, plan });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  /**
   * GET /api/foods/search?q=鸡蛋&limit=20
   * 搜索食物成分数据库
   */
  app.get('/api/foods/search', (req, res) => {
    const { q = '', limit = 20 } = req.query;
    const results = searchFoods(q, parseInt(limit));
    res.json({ query: q, count: results.length, foods: results });
  });

  /**
   * GET /api/foods/:id
   * 获取单个食物完整营养信息
   */
  app.get('/api/foods/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const food = getFoodById(id);
    if (!food) {
      return res.status(404).json({ error: `食物ID ${id} 不存在` });
    }
    res.json(food);
  });

  /**
   * POST /api/foods/calculate
   * 计算食材组合的营养总量
   * Body: { ingredients: [{ foodId, grams }] }
   */
  app.post('/api/foods/calculate', apiWriteLimiter, (req, res) => {
    try {
      const { ingredients } = req.body;
      if (!Array.isArray(ingredients)) {
        return res.status(400).json({ error: '缺少 ingredients 数组' });
      }
      const nutrition = calculateNutrition(ingredients);
      res.json({ ingredients, nutrition });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  /**
   * GET /api/foods/nutrient/:nutrient?min=&max=&limit=&sort=
   * 按营养素范围筛选食物
   */
  app.get('/api/foods/nutrient/:nutrient', (req, res) => {
    const { nutrient } = req.params;
    const { min, max, limit = 20, sort = 'desc' } = req.query;
    const results = filterByNutrient(
      nutrient,
      min ? parseFloat(min) : undefined,
      max ? parseFloat(max) : undefined,
      parseInt(limit),
      sort
    );
    res.json({ nutrient, count: results.length, foods: results });
  });

  /**
   * GET /api/foods/alternatives/:name?maxK=150&limit=5
   * 查找低钾替代食材
   */
  app.get('/api/foods/alternatives/:name', (req, res) => {
    const { name } = req.params;
    const { maxK = 150, limit = 5 } = req.query;
    const alternatives = findLowPotassiumAlternative(
      name,
      parseInt(maxK),
      parseInt(limit)
    );
    res.json({ original: name, alternatives });
  });

  /**
   * GET /api/foods
   * 食物数据库信息
   */
  app.get('/api/foods', (req, res) => {
    res.json(getDBInfo());
  });

  // 404 — 未匹配路由
  app.use((req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });

  // 全局错误处理
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: '请求体 JSON 格式错误' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: '请求体超出大小限制' });
    }
    console.error('[unhandled]', err.message);
    res.status(500).json({ error: '服务器内部错误' });
  });

  return app;
}
