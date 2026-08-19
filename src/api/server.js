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
import { register, login, authMiddleware, optionalAuth } from '../auth/auth.js';
import { saveHistory, getHistory, getHistoryById } from '../data/userStore.js';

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

  // ===== 认证路由 =====

  /**
   * POST /api/auth/register
   * 用户注册
   */
  app.post('/api/auth/register', apiWriteLimiter, (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }
    const result = register(username, password);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    res.json(result);
  });

  /**
   * POST /api/auth/login
   * 用户登录
   */
  app.post('/api/auth/login', apiWriteLimiter, (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }
    const result = login(username, password);
    if (result.error) {
      return res.status(401).json({ error: result.error });
    }
    res.json(result);
  });

  /**
   * GET /api/auth/me
   * 获取当前登录用户信息
   */
  app.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({ username: req.user.username });
  });

  // ===== 历史记录路由 =====

  /**
   * POST /api/history/save
   * 保存推荐方案到历史记录
   */
  app.post('/api/history/save', authMiddleware, apiWriteLimiter, (req, res) => {
    try {
      const { input, engineResult, aiResult, recipePlan } = req.body;
      if (!input) {
        return res.status(400).json({ error: '缺少 input 字段' });
      }
      const entry = saveHistory(req.user.username, {
        input,
        engineResult,
        aiResult,
        recipePlan,
      });
      res.json({ saved: true, id: entry.id, createdAt: entry.createdAt });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * GET /api/history
   * 获取当前用户的历史记录列表
   */
  app.get('/api/history', authMiddleware, (req, res) => {
    const history = getHistory(req.user.username);
    const summary = history.map(h => ({
      id: h.id,
      createdAt: h.createdAt,
      diseases: h.input ? {
        stroke: h.input.stroke?.phase,
        diabetes: h.input.diabetes?.type,
        heartFailure: h.input.heartFailure?.nyha,
      } : null,
    }));
    res.json({ count: summary.length, history: summary });
  });

  /**
   * GET /api/history/:id
   * 获取某条历史记录的完整数据
   */
  app.get('/api/history/:id', authMiddleware, (req, res) => {
    const entry = getHistoryById(req.user.username, req.params.id);
    if (!entry) {
      return res.status(404).json({ error: '记录不存在' });
    }
    res.json(entry);
  });

  // ===== 营养师评估报告路由 =====

  /**
   * POST /api/assessment
   * 生成营养师评估报告
   */
  app.post('/api/assessment', apiWriteLimiter, (req, res) => {
    try {
      const { input, engineResult, aiResult, recipePlan } = req.body;
      if (!input || !engineResult) {
        return res.status(400).json({ error: '缺少 input 或 engineResult' });
      }

      const report = buildAssessmentReport(input, engineResult, aiResult, recipePlan);
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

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
   * 自动调优闭环：AI生成 → 热量校验 → 营养师调优 → A级达标后才输出
   * Body: { input: EngineInput }
   * Returns: { engine, ai: { plan, optimization: { grade, grade_a_achieved, ... } }, blocked }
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

      const opt = aiResult.optimization || {};
      const grade = opt.grade || 'N/A';
      const gradeA = opt.grade_a_achieved || false;

      if (!gradeA) {
        console.warn(`[ai/diet-plan] 评级 ${grade}，未达A级标准（迭代${opt.iterations || 0}次）`);
      } else {
        console.log(`[ai/diet-plan] 评级 A 级达标（迭代${opt.iterations || 0}次）`);
      }

      res.json({
        engine: engineResult,
        ai: aiResult,
        blocked: false,
        grade,
        grade_a_achieved: gradeA,
        optimization: opt,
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

  // ===== 营养师评估报告生成 =====

  function buildAssessmentReport(input, engineResult, aiResult, recipePlan) {
    const v = input.vitals || {};
    const bmi = v.weight && v.height ? (v.weight / Math.pow(v.height / 100, 2)) : null;
    const age = v.age || 0;
    const meds = input.medications || {};

    // 患者概况
    const profile = {
      age,
      weight: v.weight,
      height: v.height,
      bmi: bmi ? bmi.toFixed(1) : null,
      activity: v.activity,
      diseases: [],
    };
    if (input.stroke) profile.diseases.push('脑梗');
    if (input.diabetes) profile.diseases.push(`${input.diabetes.type}型糖尿病`);
    if (input.heartFailure) profile.diseases.push(`心衰${input.heartFailure.nyha || ''}级`);

    // 营养风险评分
    let riskScore = 0;
    const riskItems = [];
    if (age >= 75) { riskScore += 2; riskItems.push('高龄（≥75岁）'); }
    else if (age >= 65) { riskScore += 1; riskItems.push('老年（≥65岁）'); }
    if (bmi && bmi < 18.5) { riskScore += 2; riskItems.push('BMI偏低（<18.5）'); }
    else if (bmi && bmi >= 28) { riskScore += 1; riskItems.push('BMI偏高（≥28）'); }
    if (input.stroke?.dysphagia >= 3) { riskScore += 3; riskItems.push('吞咽障碍≥3级'); }
    if (input.heartFailure?.nyha >= 3) { riskScore += 1; riskItems.push('心衰III-IV级'); }
    if (input.heartFailure?.cachexia === 'yes') { riskScore += 2; riskItems.push('心衰恶病质'); }
    if (input.diabetes?.nephropathy !== 'no') { riskScore += 2; riskItems.push('糖尿病肾病'); }
    if (meds.cardiac?.length > 0 && meds.cardiac.includes('spironolactone')) { riskScore += 1; riskItems.push('螺内酯-高钾风险'); }
    if (meds.cardiac?.includes('digoxin')) { riskScore += 1; riskItems.push('地高辛-低钾敏感'); }
    if (meds.anticoagulant?.includes('warfarin')) { riskScore += 1; riskItems.push('华法林-维生素K敏感'); }

    const riskLevel = riskScore >= 6 ? '高' : riskScore >= 3 ? '中' : '低';

    // 安全边界摘要
    const boundaries = (engineResult.boundaries || []).map(b => ({
      label: b.label,
      value: b.value,
      conflict: b.conflict,
      source: b.source,
    }));

    // 营养目标
    const energyBoundary = boundaries.find(b => b.label?.includes('能量'));
    const proteinBoundary = boundaries.find(b => b.label?.includes('蛋白'));
    const sodiumBoundary = boundaries.find(b => b.label?.includes('钠'));
    const potassiumBoundary = boundaries.find(b => b.label?.includes('钾'));
    const fluidBoundary = boundaries.find(b => b.label?.includes('液体'));

    const nutritionTargets = {
      energy: energyBoundary?.value || null,
      protein: proteinBoundary?.value || null,
      sodium: sodiumBoundary?.value || null,
      potassium: potassiumBoundary?.value || null,
      fluid: fluidBoundary?.value || null,
    };

    // 用药-饮食交互风险
    const interactions = (engineResult.warnings || []).map(w => ({
      level: w.level,
      text: w.text,
    }));

    // 食谱营养达标分析
    let recipeAnalysis = null;
    if (recipePlan && !recipePlan.blocked && recipePlan.weeklySummary) {
      const s = recipePlan.weeklySummary;
      recipeAnalysis = {
        allPassDays: s.allPassDays,
        avgEnergy: s.avgEnergy,
        avgSodium: s.avgSodium,
        avgFluid: s.avgFluid,
        recipePoolSize: s.recipePoolSize,
      };
    }

    // AI建议摘要
    let aiSummary = null;
    if (aiResult?.plan) {
      aiSummary = {
        dailyCalories: aiResult.plan.daily_calories || null,
        macronutrients: aiResult.plan.macronutrients || null,
        diseasePrinciplesCount: aiResult.plan.disease_principles?.length || 0,
        safetyNotesCount: aiResult.plan.safety_notes?.length || 0,
      };
    }

    // 评估建议
    const recommendations = [];
    if (age >= 65) recommendations.push('老年患者，注意优质蛋白摄入（1.0-1.5g/kg/d），预防肌少症');
    if (input.diabetes?.nephropathy === 'advanced') recommendations.push('显性肾病期，蛋白质控制在0.8g/kg/d，优选优质蛋白');
    if (meds.cardiac?.includes('digoxin')) recommendations.push('地高辛用药期间，监测血钾，避免低钾引发中毒');
    if (meds.anticoagulant?.includes('warfarin')) recommendations.push('华法林用药期间，保持维生素K摄入稳定，避免大量绿叶蔬菜');
    if (meds.lipid?.includes('statin') && meds.lipid?.includes('fibrate')) recommendations.push('他汀+贝特联用，避免葡萄柚汁，关注肌肉症状');
    if (input.stroke?.dysphagia >= 2) recommendations.push('吞咽功能异常，食物宜软烂糊状，注意进食体位');
    if (input.heartFailure?.congestion === 'severe') recommendations.push('重度淤血，严格限液限钠，每日称重');
    if (bmi && bmi < 18.5) recommendations.push('BMI偏低，增加能量摄入，少食多餐');
    if (bmi && bmi >= 28) recommendations.push('BMI偏高，控制总能量，增加膳食纤维');
    recommendations.push('定期复诊，根据病情变化调整饮食方案');

    return {
      generatedAt: new Date().toISOString(),
      patientProfile: profile,
      riskAssessment: {
        score: riskScore,
        level: riskLevel,
        items: riskItems,
      },
      nutritionTargets,
      safetyBoundaries: boundaries,
      drugFoodInteractions: interactions,
      recipeAnalysis,
      aiSummary,
      recommendations,
      disclaimer: '本评估报告基于规则引擎和国家卫健委食养指南自动生成，仅供参考，不构成医疗诊断。请在医生或临床营养师指导下使用。',
    };
  }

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
