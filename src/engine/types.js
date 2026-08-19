/**
 * @file 引擎类型定义（JSDoc）
 * 所有输入输出的数据结构定义，供引擎和 API 共用
 */

/**
 * 脑卒中信息
 * @typedef {Object} StrokeProfile
 * @property {'recovery'|'sequelae'} phase - 分期：恢复期 / 后遗症期
 * @property {0|1|2|3|4|5} dysphagia - 吞咽障碍等级（改良洼田饮水试验 0-5 级）
 */

/**
 * 糖尿病信息
 * @typedef {Object} DiabetesProfile
 * @property {1|2} type - 糖尿病类型
 * @property {'no'|'early'|'advanced'} nephropathy - 糖尿病肾病分期
 */

/**
 * 心力衰竭信息
 * @typedef {Object} HeartFailureProfile
 * @property {1|2|3|4} nyha - NYHA 功能分级
 * @property {'none'|'mild'|'moderate'|'severe'} congestion - 淤血症状程度
 * @property {'no'|'yes'} cachexia - 心衰恶病质
 */

/**
 * 用药方案
 * @typedef {Object} Medications
 * @property {string[]} cardiac - 心衰药物：'acei_arb'|'spironolactone'|'loop_diuretic'|'thiazide'
 * @property {string[]} anticoagulant - 抗凝/抗血小板药：'warfarin'|'aspirin'|'clopidogrel'
 * @property {string[]} diabetes - 降糖药：'metformin'|'insulin'|'sglt2'|'sulfonylurea'
 */

/**
 * 体征数据
 * @typedef {Object} Vitals
 * @property {number} weight - 体重 kg
 * @property {number} height - 身高 cm
 * @property {'bed'|'limited'|'moderate'} activity - 活动能力
 */

/**
 * 引擎完整输入
 * @typedef {Object} EngineInput
 * @property {StrokeProfile} stroke
 * @property {DiabetesProfile} diabetes
 * @property {HeartFailureProfile} heartFailure
 * @property {Medications} medications
 * @property {Vitals} vitals
 */

/**
 * 冲突级别
 * @typedef {'high'|'mid'|'low'} ConflictLevel
 */

/**
 * 饮食边界
 * @typedef {Object} Boundary
 * @property {string} label - 指标名称
 * @property {string} value - 推荐值
 * @property {string} source - 数据来源
 * @property {ConflictLevel} conflict - 冲突级别
 * @property {string} rule - 规则编号
 * @property {string} [explanation] - 裁决说明
 */

/**
 * 冲突预警
 * @typedef {Object} Warning
 * @property {'high'|'mid'} level - 预警级别
 * @property {string} text - 预警内容
 * @property {string} rule - 规则编号
 */

/**
 * 引擎完整输出
 * @typedef {Object} EngineResult
 * @property {Boundary[]} boundaries - 安全饮食边界列表
 * @property {Warning[]} warnings - 冲突预警列表
 * @property {number} conflictCount - 冲突总数
 * @property {string} summary - 概要
 */

export {};
