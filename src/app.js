/* =========================================================
   轻燃 · 应用逻辑
   单页、本地优先、可选 DeepSeek 教练
   ========================================================= */

"use strict";

/* ---------------- Basic helpers ---------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function icon(name, cls = "") {
  return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function round(n, digits = 0) {
  const p = 10 ** digits;
  return Math.round((Number(n) + Number.EPSILON) * p) / p;
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parsedNumOrNull(value) {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDateKey(key) {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDaysKey(key, delta) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + delta);
  return dateKey(d);
}

function todayKey() {
  return dateKey(new Date());
}

function formatDateCN(key, withWeekday = true) {
  const d = parseDateKey(key);
  const base = `${d.getMonth() + 1}月${d.getDate()}日`;
  return withWeekday ? `${base} · ${WEEKDAY_FULL[d.getDay()]}` : base;
}

function formatShortDate(key) {
  const d = parseDateKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h} 小时 ${m % 60} 分`;
  }
  return rest && m < 3 ? `${m} 分 ${rest} 秒` : `${m} 分钟`;
}

function formatTimer(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

function dayDiff(aKey, bKey) {
  return Math.round((parseDateKey(bKey) - parseDateKey(aKey)) / 86400000);
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  if (h < 23) return "晚上好";
  return "夜深了";
}

function firstName(name) {
  const n = String(name || "").trim();
  return n ? Array.from(n)[0] : "你";
}

/* ---------------- State ---------------- */

function emptyDay() {
  return {
    weight: null,
    waist: null,
    steps: null,
    sleep: null,
    water: 0,
    note: "",
    meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
    workouts: [],
  };
}

function defaultState() {
  return {
    version: APP_VERSION,
    createdAt: new Date().toISOString(),
    profile: null,
    targets: null,
    plan: null,
    logs: {},
    chat: [],
    customFoods: [],
    favorites: [],
    settings: {
      apiKey: "",
      model: "deepseek-chat",
      baseUrl: "https://api.deepseek.com",
    },
    activeSession: null,
  };
}

function mergeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const merged = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings || {}) },
    logs: raw.logs && typeof raw.logs === "object" ? raw.logs : {},
    chat: Array.isArray(raw.chat) ? raw.chat : [],
    customFoods: Array.isArray(raw.customFoods) ? raw.customFoods : [],
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
  };
  return merged;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return mergeState(JSON.parse(raw));
  } catch (err) {
    console.warn("读取本地数据失败", err);
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("保存失败", err);
    showToast("本地存储空间不足，建议先导出备份", "error");
    return false;
  }
}

let state = defaultState();
let currentView = "today";
let selectedDate = todayKey();
let onboardingStep = 1;
let onboardingDraft = {
  sex: "female",
  age: "",
  height: "",
  weight: "",
  waist: "",
  name: "",
  activity: "moderate",
  goal: 0.5,
  trainingDays: 3,
  equipment: "bodyweight",
  experience: "beginner",
};
let foodPicker = { meal: "lunch", date: todayKey(), cat: "all", query: "" };
let amountContext = null;
let manualFoodContext = null;
let chatStreaming = false;
let chatAbort = null;
let restTimer = { remaining: 0, total: 0, tick: null };
let sessionTicker = null;
let toastTimer = null;
let pendingImport = null;
let onboardingPreviewTimer = null;
let bodyContextDate = todayKey();

/* ---------------- Calculations ---------------- */

function computeTargets(profile) {
  const p = profile || {};
  const sex = p.sex === "male" ? "male" : "female";
  const weight = clamp(num(p.weight, 60), 25, 300);
  const height = clamp(num(p.height, 165), 100, 230);
  const age = clamp(num(p.age, 30), 14, 100);
  const activity = ACTIVITY_LEVELS[p.activity] || ACTIVITY_LEVELS.moderate;
  const bmrRaw = 10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);
  const bmr = Math.max(900, Math.round(bmrRaw));
  const tdee = Math.round(bmr * activity.factor);
  const desiredDeficit = num(p.goal, 0.5) * 7700 / 7;
  const maxDeficit = tdee * 0.2;
  const rawDeficit = Math.min(desiredDeficit, maxDeficit);
  const floor = sex === "male" ? 1500 : 1200;
  const formulaCalories = Math.min(
    Math.max(floor, Math.round((tdee - rawDeficit) / 10) * 10),
    Math.round(tdee / 10) * 10
  );
  const manualRaw = Number(p.calorieOverride);
  const manual = Number.isFinite(manualRaw) && manualRaw > 0;
  let calories = manual ? Math.round(manualRaw / 10) * 10 : formulaCalories;
  const manualBelowFloor = manual && calories < floor;
  const manualAboveTdee = manual && calories > Math.round(tdee / 10) * 10;
  calories = clamp(calories, floor, Math.round(tdee / 10) * 10);
  const deficit = Math.max(0, tdee - calories);
  const protein = Math.round(weight * (num(p.trainingDays, 3) >= 3 ? 1.8 : 1.6));
  let fat = Math.round(Math.max(weight * 0.75, (calories * 0.25) / 9));
  if (protein * 4 + fat * 9 > calories * 0.86) {
    fat = Math.max(28, Math.round((calories * 0.86 - protein * 4) / 9));
  }
  let carbs = Math.round((calories - protein * 4 - fat * 9) / 4);
  if (carbs < 50) {
    fat = Math.max(28, Math.round(fat - ((50 - carbs) * 4) / 9));
    carbs = Math.max(50, Math.round((calories - protein * 4 - fat * 9) / 4));
  }
  const water = Math.max(1200, Math.round((weight * 35) / 50) * 50);
  return {
    bmr,
    tdee,
    deficit,
    calories,
    protein,
    carbs,
    fat,
    water,
    fiber: sex === "male" ? 30 : 25,
    activityFactor: activity.factor,
    activityLabel: activity.label,
    floor,
    cappedByFloor: !manual && tdee - rawDeficit < floor,
    cappedByDeficit: !manual && desiredDeficit > maxDeficit,
    manual,
    manualBelowFloor,
    manualAboveTdee,
    manualDeficitPct: tdee > 0 ? round((deficit / tdee) * 100, 1) : 0,
    formulaCalories,
  };
}

function buildPlan(profile) {
  const p = profile || {};
  const days = clamp(num(p.trainingDays, 3), 1, 5);
  const equip = MOVES[p.equipment] ? p.equipment : "bodyweight";
  const moves = MOVES[equip];
  const defs = SESSION_DEFS[days] || SESSION_DEFS[3];
  const assigned = WEEKDAY_ASSIGN[days] || WEEKDAY_ASSIGN[3];
  const week = {};
  for (let d = 0; d <= 6; d += 1) {
    week[d] = {
      type: "rest",
      title: "恢复日",
      desc: "轻松走 20–30 分钟，做 5 分钟拉伸。恢复也是计划的一部分。",
      suggestedMinutes: 25,
    };
  }
  defs.forEach((def, idx) => {
    const day = assigned[idx];
    if (day == null) return;
    const exercises = def.keys
      .map((key) => moves[key])
      .filter(Boolean)
      .map((m) => ({
        name: m.name,
        sets: m.sets,
        reps: m.reps,
        unit: m.unit,
        rest: m.rest,
        load: !!m.load,
        side: !!m.side,
      }));
    const totalSets = exercises.reduce((sum, ex) => sum + ex.sets, 0);
    const avgRest = exercises.length
      ? exercises.reduce((sum, ex) => sum + ex.rest, 0) / exercises.length
      : 60;
    week[day] = {
      type: "strength",
      title: def.title,
      exercises,
      estimatedMin: Math.max(18, Math.round((totalSets * (45 + avgRest)) / 60 + 7)),
    };
  });
  return {
    daysPerWeek: days,
    equipment: equip,
    experience: p.experience || "beginner",
    week,
    createdAt: new Date().toISOString(),
  };
}

function ensurePlan() {
  if (!state.plan && state.profile) {
    state.plan = buildPlan(state.profile);
    saveState();
  }
  return state.plan;
}

function planForDate(key) {
  const plan = ensurePlan();
  if (!plan) return null;
  const weekday = parseDateKey(key).getDay();
  return plan.week?.[weekday] || null;
}

function planForToday() {
  return planForDate(todayKey());
}

function getDay(key, create = false) {
  if (!state.logs[key] && create) {
    state.logs[key] = emptyDay();
  }
  return state.logs[key] || emptyDay();
}

function ensureDay(key) {
  if (!state.logs[key]) {
    state.logs[key] = emptyDay();
  }
  const day = state.logs[key];
  day.meals = day.meals || { breakfast: [], lunch: [], dinner: [], snack: [] };
  MEALS.forEach((m) => {
    if (!Array.isArray(day.meals[m.key])) day.meals[m.key] = [];
  });
  if (!Array.isArray(day.workouts)) day.workouts = [];
  return day;
}

function mealTotals(items) {
  return (items || []).reduce(
    (acc, it) => {
      acc.kcal += num(it.kcal);
      acc.p += num(it.p);
      acc.c += num(it.c);
      acc.f += num(it.f);
      return acc;
    },
    { kcal: 0, p: 0, c: 0, f: 0 }
  );
}

function dayTotals(day) {
  const totals = { kcal: 0, p: 0, c: 0, f: 0 };
  MEALS.forEach((m) => {
    const mt = mealTotals(day?.meals?.[m.key]);
    totals.kcal += mt.kcal;
    totals.p += mt.p;
    totals.c += mt.c;
    totals.f += mt.f;
  });
  totals.kcal = Math.round(totals.kcal);
  totals.p = round(totals.p, 1);
  totals.c = round(totals.c, 1);
  totals.f = round(totals.f, 1);
  return totals;
}

function latestWeights(limit = 60) {
  return Object.entries(state.logs)
    .filter(([, day]) => day && Number.isFinite(Number(day.weight)) && Number(day.weight) > 0)
    .map(([key, day]) => ({ key, weight: Number(day.weight) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-limit);
}

function avg(values) {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function weightStats(endKey = todayKey()) {
  const entries = latestWeights(60);
  const today = endKey;
  const start7 = addDaysKey(today, -6);
  const startPrev = addDaysKey(today, -13);
  const endPrev = addDaysKey(today, -7);
  const e7 = entries.filter((e) => e.key >= start7 && e.key <= today);
  const p7 = entries.filter((e) => e.key >= startPrev && e.key <= endPrev);
  const latest = entries.length ? entries[entries.length - 1] : null;
  const average7 = avg(e7.map((e) => e.weight));
  const averagePrev = avg(p7.map((e) => e.weight));
  let change = null;
  if (average7 != null && averagePrev != null) {
    change = average7 - averagePrev;
  } else if (entries.length >= 2) {
    const recent = entries.filter((e) => e.key >= addDaysKey(today, -14));
    if (recent.length >= 2) {
      const first = recent[0];
      const last = recent[recent.length - 1];
      const span = Math.max(1, dayDiff(first.key, last.key));
      change = ((last.weight - first.weight) / span) * 7;
    }
  }
  return {
    entries,
    latest,
    average7: average7 == null ? null : round(average7, 1),
    averagePrev: averagePrev == null ? null : round(averagePrev, 1),
    change: change == null ? null : round(change, 2),
    pct: change == null || !latest ? null : round((change / latest.weight) * 100, 2),
  };
}

function estimateTdee() {
  const end = todayKey();
  const start = addDaysKey(end, -13);
  let intakeDays = 0;
  let kcalSum = 0;
  let weights = [];
  for (let i = 0; i < 14; i += 1) {
    const key = addDaysKey(start, i);
    const day = state.logs[key];
    if (!day) continue;
    const t = dayTotals(day);
    if (t.kcal > 0) {
      intakeDays += 1;
      kcalSum += t.kcal;
    }
    if (day.weight) weights.push({ key, weight: Number(day.weight) });
  }
  if (intakeDays < 10 || weights.length < 2) return null;
  weights = weights.sort((a, b) => a.key.localeCompare(b.key));
  const span = dayDiff(weights[0].key, weights[weights.length - 1].key);
  if (span < 7) return null;
  const avgIntake = kcalSum / intakeDays;
  const bmr = num(state.targets?.bmr, 1200);
  if (avgIntake < Math.max(900, bmr * 0.85)) return null;
  const change = weights[weights.length - 1].weight - weights[0].weight;
  const tdee = avgIntake - (change * 7700) / span;
  if (!Number.isFinite(tdee) || tdee < bmr * 0.9 || tdee > bmr * 3.2) return null;
  return {
    tdee: Math.round(tdee / 10) * 10,
    avgIntake: Math.round(avgIntake),
    days: intakeDays,
    span,
    change: round(change, 1),
  };
}

function weeklySummary(endKey = todayKey()) {
  const keys = [];
  for (let i = 6; i >= 0; i -= 1) keys.push(addDaysKey(endKey, -i));
  let loggedDays = 0;
  let kcalSum = 0;
  let proteinSum = 0;
  let cardioCount = 0;
  let strengthCount = 0;
  let workoutMinutes = 0;
  keys.forEach((key) => {
    const day = state.logs[key];
    if (!day) return;
    const t = dayTotals(day);
    if (t.kcal > 0) {
      loggedDays += 1;
      kcalSum += t.kcal;
      proteinSum += t.p;
    }
    (day.workouts || []).forEach((w) => {
      workoutMinutes += num(w.durationSec) / 60;
      if (w.type === "cardio") cardioCount += 1;
      else strengthCount += 1;
    });
  });
  const ws = weightStats(endKey);
  const avgKcal = loggedDays ? Math.round(kcalSum / loggedDays) : null;
  const avgProtein = loggedDays ? Math.round(proteinSum / loggedDays) : null;
  return {
    avgKcal,
    avgProtein,
    loggedDays,
    strengthCount,
    cardioCount,
    workoutMinutes: Math.round(workoutMinutes),
    weightChange: ws.change,
    weightPct: ws.pct,
  };
}

function weeklyNote(summary) {
  const t = state.targets;
  if (!t) return "";
  if (!summary.loggedDays) return "先记录几天饮食，趋势才有意义。不用追求完美，先让数据连续起来。";
  if (summary.loggedDays >= 4 && summary.avgKcal != null && summary.avgKcal < t.bmr * 0.9) {
    return "近 7 天平均摄入低于基础代谢。先确认是不是漏记了油、主食或零食，不建议继续压低热量。";
  }
  if (summary.weightPct != null && summary.weightPct < -1.1) {
    return "体重下降偏快。先确认饮食记录是否完整，并考虑把热量提高 100–150 kcal，优先补碳水和睡眠。";
  }
  if (summary.weightPct != null && summary.weightPct > -0.1 && summary.loggedDays >= 5) {
    return "近一周趋势基本持平。如果执行度不错，可以每天少 100 kcal，或多走 1500 步，二选一即可。";
  }
  if (summary.avgProtein != null && summary.avgProtein < t.protein * 0.8) {
    return `蛋白质平均还差约 ${t.protein - summary.avgProtein} g。优先把早餐和训练后的一餐补够。`;
  }
  return "节奏在合理区间。别急着加码，先保持一周，让体重均线说话。";
}

function getDailyInsight() {
  const day = getDay(todayKey());
  const t = state.targets;
  const totals = dayTotals(day);
  const ws = weightStats();
  const plan = planForToday();
  const hour = new Date().getHours();
  const trained = (day.workouts || []).length > 0;

  if (!t) return "先完成身体档案，我才能算出你的热量预算。";
  if (day.sleep != null && Number(day.sleep) < 6.5 && hour < 18) {
    return `昨晚睡了 <b>${Number(day.sleep).toFixed(1)} 小时</b>，今天训练先降一档强度，或者改成散步 + 拉伸。睡眠不足时硬练，恢复成本更高。`;
  }
  if (!totals.kcal) {
    return `今天还没有记录饮食。先记下第一餐，比追求完美更重要。你的目标是 <b>${t.calories} kcal</b> 和 <b>${t.protein} g 蛋白质</b>。`;
  }
  if (ws.pct != null && ws.pct < -1.1) {
    return `体重下降速度超过每周 1%。先别继续压低热量，今天把蛋白质和主食吃够，睡眠优先。`;
  }
  const proteinGap = t.protein - totals.p;
  if (proteinGap >= 25 && hour >= 14) {
    return `蛋白质还差 <b>${Math.round(proteinGap)} g</b>。下一餐优先加一份鸡胸、鱼虾、鸡蛋或希腊酸奶，比少吃一顿更有效。`;
  }
  if (totals.kcal > t.calories + 150) {
    return `今天已超出预算约 <b>${Math.round(totals.kcal - t.calories)} kcal</b>。不用补偿性节食，下一餐回到正常份量，明天继续。`;
  }
  if (plan?.type === "strength" && !trained && hour >= 17) {
    return `今天的 <b>${escapeHtml(plan.title)}</b> 还没开始。哪怕只做前两个动作、15 分钟，也比完全跳过更接近目标。`;
  }
  if (plan?.type === "rest" && !trained && hour >= 15) {
    return "今天是恢复日。饭后走 20 分钟，或者做 5 分钟髋部拉伸，就足够支持恢复。";
  }
  if (day.steps != null && Number(day.steps) < 5000 && hour >= 19) {
    return `今天步数 <b>${Number(day.steps).toLocaleString("zh-CN")}</b>，活动量偏少。饭后走 10–15 分钟就能补上一点，不用把它当成额外训练。`;
  }
  if (totals.p >= t.protein * 0.8 && trained) {
    return "今天蛋白质和训练都到位了。剩下的交给恢复：正常吃晚餐，别用运动消耗给自己加餐。";
  }
  return `今天已摄入 <b>${totals.kcal} kcal</b>，距离预算还有 <b>${Math.max(0, t.calories - totals.kcal)} kcal</b>。优先把蛋白质补足，再考虑主食。`;
}

/* ---------------- Sparkline ---------------- */

function sparkline(entries) {
  if (!entries || !entries.length) {
    return `<div class="spark-empty">记录第一次体重，开始看趋势</div>`;
  }
  const width = 330;
  const height = 58;
  const padX = 7;
  const padY = 9;
  const times = entries.map((e) => parseDateKey(e.key).getTime());
  const values = entries.map((e) => e.weight);
  let minT = Math.min(...times);
  let maxT = Math.max(...times);
  if (minT === maxT) {
    minT -= 86400000;
    maxT += 86400000;
  }
  let minV = Math.min(...values);
  let maxV = Math.max(...values);
  if (minV === maxV) {
    minV -= 0.6;
    maxV += 0.6;
  } else {
    const pad = Math.max(0.2, (maxV - minV) * 0.25);
    minV -= pad;
    maxV += pad;
  }
  const points = entries.map((e, i) => {
    const x = padX + ((times[i] - minT) / (maxT - minT)) * (width - padX * 2);
    const y = padY + ((maxV - e.weight) / (maxV - minV)) * (height - padY * 2);
    return { x, y, ...e };
  });
  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = `M ${points[0].x.toFixed(1)} ${height - 1} L ${points
    .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" L ")} L ${points[points.length - 1].x.toFixed(1)} ${height - 1} Z`;
  const last = points[points.length - 1];
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="体重趋势">
    <defs>
      <linearGradient id="sparkGradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2f6b4f" stop-opacity=".20"/>
        <stop offset="100%" stop-color="#2f6b4f" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path class="spark-fill" d="${area}"/>
    <polyline class="spark-line" points="${line}"/>
    <circle class="spark-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.4"/>
  </svg>`;
}

/* ---------------- Common renders ---------------- */

function ringSvg(consumed, target) {
  const circumference = 389.56;
  const pct = target > 0 ? clamp(consumed / target, 0, 1) : 0;
  const offset = circumference * (1 - pct);
  return `<div class="ring ${consumed > target ? "over" : ""}">
    <svg viewBox="0 0 144 144" aria-hidden="true">
      <circle class="ring-track" cx="72" cy="72" r="62"/>
      <circle class="ring-bar" cx="72" cy="72" r="62" style="stroke-dashoffset:${offset.toFixed(1)}"/>
    </svg>
    <div class="ring-core">
      <span class="ring-label">${consumed > target ? "已超出" : "还可摄入"}</span>
      <strong class="ring-value">${Math.abs(target - consumed)}</strong>
      <span class="ring-unit">kcal</span>
    </div>
  </div>`;
}

function macroRows(totals, t) {
  const items = [
    { key: "protein", label: "蛋白质", val: totals.p, target: t.protein, unit: "g" },
    { key: "carbs", label: "碳水", val: totals.c, target: t.carbs, unit: "g" },
    { key: "fat", label: "脂肪", val: totals.f, target: t.fat, unit: "g" },
  ];
  return items
    .map((m) => {
      const pct = m.target ? clamp((m.val / m.target) * 100, 0, 100) : 0;
      return `<div class="macro-row">
        <div class="macro-line"><span class="macro-name">${m.label}</span><span class="macro-num"><b>${Math.round(m.val)}</b> / ${m.target}${m.unit}</span></div>
        <div class="macro-track"><div class="macro-fill ${m.key}" style="width:${pct.toFixed(1)}%"></div></div>
      </div>`;
    })
    .join("");
}

function miniMacros(totals, t) {
  return `<div class="mini-macros">
    ${[
      { key: "protein", label: "蛋白", val: totals.p, target: t.protein },
      { key: "carbs", label: "碳水", val: totals.c, target: t.carbs },
      { key: "fat", label: "脂肪", val: totals.f, target: t.fat },
    ]
      .map(
        (m) => `<div class="mini-macro"><span>${m.label}</span><div class="mini-track"><div class="mini-fill ${m.key}" style="width:${clamp(
          (m.val / m.target) * 100,
          0,
          100
        ).toFixed(1)}%"></div></div><b>${Math.round(m.val)}/${m.target}g</b></div>`
      )
      .join("")}
  </div>`;
}

function weekStrip(plan) {
  const today = todayKey();
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const todayWd = new Date().getDay();
  return `<div class="week-strip">
    ${weekdays
      .map((wd) => {
        const item = plan?.week?.[wd];
        const type = item?.type === "strength" ? "strength" : "rest";
        return `<div class="week-day ${wd === todayWd ? "today" : ""}">
          <span>${WEEKDAY_NAMES[wd]}</span>
          <div class="week-dot ${type} ${wd === todayWd ? "today" : ""}"></div>
        </div>`;
      })
      .join("")}
  </div>`;
}

function setAvatar() {
  const name = state.profile?.name || "";
  const avatar = firstName(name);
  $("#todayAvatar").textContent = avatar;
}

/* ---------------- Today ---------------- */

function renderToday() {
  if (!state.profile || !state.targets) return;
  const t = state.targets;
  const key = todayKey();
  const day = getDay(key);
  const totals = dayTotals(day);
  const plan = planForToday();
  const ws = weightStats();
  const trained = (day.workouts || []).some((w) => w.type !== "cardio");
  const anyWorkout = (day.workouts || []).length > 0;
  const latestWorkout = anyWorkout ? day.workouts[day.workouts.length - 1] : null;
  const activeSession = state.activeSession;
  const name = state.profile.name ? escapeHtml(state.profile.name) : "";
  const hour = new Date().getHours();
  const greetingText = greeting();

  $("#todayEyebrow").innerHTML = `<span class="dot"></span><span>${formatDateCN(key)}</span>`;
  $("#todayGreeting").innerHTML = name
    ? `${greetingText}，<em>${name}</em>`
    : `${greetingText}，今天也在变好`;
  setAvatar();

  const remaining = t.calories - totals.kcal;
  const hero = `<section class="hero">
    <div class="hero-top">
      <div class="hero-kicker">${icon("flame")}<span>今日热量预算</span></div>
      <span class="hero-badge">缺口 ${t.deficit} kcal</span>
    </div>
    <div class="hero-body">
      ${ringSvg(totals.kcal, t.calories)}
      <div class="macros">${macroRows(totals, t)}</div>
    </div>
    <div class="hero-foot">
      <span>目标 <strong>${t.calories} kcal</strong> · 已摄入 <strong>${totals.kcal}</strong></span>
      <span>运动不计入</span>
    </div>
  </section>`;

  const quick = `<div class="quick-grid">
    <button class="quick-btn" data-action="quick-food"><span class="quick-ico">${icon("utensils")}</span>记饮食</button>
    <button class="quick-btn" data-action="quick-training"><span class="quick-ico">${icon("dumbbell")}</span>练一下</button>
    <button class="quick-btn" data-action="body-log" data-date="${key}"><span class="quick-ico">${icon("scale")}</span>记体重</button>
    <button class="quick-btn" data-action="body-log" data-date="${key}" data-focus="steps"><span class="quick-ico">${icon("steps")}</span>手环数据</button>
  </div>`;

  let weightCard = `<div class="card weight-card">
    <div class="weight-top">
      <div>
        <div class="weight-value"><strong>${ws.latest ? ws.latest.weight.toFixed(1) : "—"}</strong><span>kg</span></div>
        <div class="weight-sub">${
          ws.average7 != null ? `7 日均线 ${ws.average7.toFixed(1)} kg` : "今天称一次，开始记录趋势"
        }</div>
      </div>
      ${
        ws.change == null
          ? `<span class="delta-pill flat">等趋势</span>`
          : `<span class="delta-pill ${ws.change < -0.05 ? "down" : ws.change > 0.05 ? "up" : "flat"}">${
              ws.change < -0.05 ? "↓" : ws.change > 0.05 ? "↑" : "•"
            } ${Math.abs(ws.change).toFixed(1)} kg/周</span>`
      }
    </div>
    <div class="spark-wrap">${sparkline(ws.entries.slice(-14))}</div>
  </div>`;

  let planCard = "";
  if (activeSession) {
    planCard = `<div class="card plan-card">
      <div class="plan-head">
        <div class="plan-title">
          <div class="plan-ico">${icon("dumbbell")}</div>
          <div><h3>训练进行中</h3><p>${escapeHtml(activeSession.title)} · 已开始</p></div>
        </div>
        <span class="plan-status">${icon("clock")}继续</span>
      </div>
      <div class="plan-actions">
        <button class="btn btn-primary btn-sm" data-action="resume-session">回到训练 ${icon("arrow-right")}</button>
      </div>
    </div>`;
  } else if (plan?.type === "strength") {
    const isDone = trained;
    planCard = `<div class="card plan-card">
      <div class="plan-head">
        <div class="plan-title">
          <div class="plan-ico ${isDone ? "done" : ""}">${icon(isDone ? "check" : "dumbbell")}</div>
          <div>
            <h3>${escapeHtml(plan.title)}</h3>
            <p>${isDone ? "今天已完成 · 做得不错" : `约 ${plan.estimatedMin} 分钟 · ${plan.exercises.length} 个动作`}</p>
          </div>
        </div>
        ${isDone ? `<span class="plan-status">${icon("check")}完成</span>` : `<span class="hero-badge badge-soft">推荐</span>`}
      </div>
      <div class="plan-body">
        <div class="exercise-chips">${plan.exercises
          .map((ex) => `<span class="exercise-chip">${escapeHtml(ex.name)}</span>`)
          .join("")}</div>
      </div>
      <div class="plan-actions">
        ${
          isDone
            ? `<button class="btn btn-ghost btn-sm" data-action="start-today">再练一次</button>
               <button class="btn btn-primary btn-sm" data-action="log-cardio">记录有氧</button>`
            : `<button class="btn btn-primary btn-sm" data-action="start-today">${icon("play")}开始训练</button>
               <button class="btn btn-ghost btn-sm" data-action="start-free">自由训练</button>`
        }
      </div>
      ${weekStrip(state.plan)}
    </div>`;
  } else if (anyWorkout) {
    planCard = `<div class="card plan-card">
      <div class="plan-head">
        <div class="plan-title">
          <div class="plan-ico done">${icon("check")}</div>
          <div><h3>今天已训练</h3><p>${escapeHtml(latestWorkout.title)} · ${formatDuration(latestWorkout.durationSec || 0)}${latestWorkout.rpe ? ` · RPE ${latestWorkout.rpe}` : ""}</p></div>
        </div>
        <span class="plan-status">${icon("check")}完成</span>
      </div>
      <div class="plan-actions">
        <button class="btn btn-ghost btn-sm" data-action="start-free">再练一次</button>
        <button class="btn btn-primary btn-sm" data-action="log-cardio">记录有氧</button>
      </div>
      ${weekStrip(state.plan)}
    </div>`;
  } else {
    planCard = `<div class="card plan-card">
      <div class="plan-head">
        <div class="plan-title">
          <div class="plan-ico rest">${icon("moon")}</div>
          <div><h3>恢复日</h3><p>${escapeHtml(plan?.desc || "轻松活动，给身体恢复的时间。")}</p></div>
        </div>
        <span class="plan-status">${icon("activity")}轻松</span>
      </div>
      <div class="plan-actions">
        <button class="btn btn-primary btn-sm" data-action="log-cardio">记录快走 / 有氧</button>
        <button class="btn btn-ghost btn-sm" data-action="start-free">自由训练</button>
      </div>
      ${weekStrip(state.plan)}
    </div>`;
  }

  const insight = `<div class="card coach-note">
    <div class="coach-note-head">
      <div class="coach-orb">${icon("sparkle")}</div>
      <div><h3>轻燃教练</h3><span>根据今天的数据生成</span></div>
    </div>
    <p>${getDailyInsight()}</p>
    <button class="text-btn" data-action="open-coach">和教练聊聊 ${icon("arrow-right")}</button>
  </div>`;

  $("#todayContent").innerHTML = `${hero}${quick}
    <div class="section-head"><div><h2>体重趋势</h2><p>看 7 日均线，不被单日波动带跑</p></div><button class="section-link" data-action="body-log" data-date="${key}">记录 ${icon("chevron-right")}</button></div>
    ${weightCard}
    <div class="section-head"><div><h2>今日训练</h2><p>${WEEKDAY_FULL[new Date().getDay()]} · ${plan?.type === "strength" ? "力量日" : trained ? "已完成训练" : "恢复日"}</p></div><button class="section-link" data-action="switch-view" data-view="profile">本周计划 ${icon("chevron-right")}</button></div>
    ${planCard}
    <div class="section-head"><div><h2>今日建议</h2><p>${hour >= 18 ? "睡前也可以只做一件小事" : "把注意力放在下一步"}</p></div></div>
    ${insight}`;
}

/* ---------------- Log ---------------- */

function renderLog() {
  if (!state.profile || !state.targets) return;
  const t = state.targets;
  const day = getDay(selectedDate);
  const totals = dayTotals(day);
  const ws = weightStats();
  const summary = weeklySummary(selectedDate);
  const isToday = selectedDate === todayKey();

  $("#logDateLabel").textContent = isToday
    ? "今天"
    : selectedDate === addDaysKey(todayKey(), -1)
    ? "昨天"
    : formatDateCN(selectedDate, false);
  $("#dateNext").disabled = selectedDate >= todayKey();

  const mealsHtml = MEALS.map((meal) => {
    const items = day.meals?.[meal.key] || [];
    const mt = mealTotals(items);
    return `<div class="card meal-card">
      <div class="meal-head">
        <div class="meal-name">
          <div class="meal-ico">${icon(meal.icon)}</div>
          <div><h3>${meal.label}</h3><span>${items.length ? `${Math.round(mt.kcal)} kcal · 蛋白 ${Math.round(mt.p)} g` : "还没有记录"}</span></div>
        </div>
        <button class="meal-add" data-action="add-food" data-meal="${meal.key}" data-date="${selectedDate}" aria-label="添加${meal.label}"><svg class="icon"><use href="#i-plus"/></svg></button>
      </div>
      ${
        items.length
          ? `<div class="meal-items">${items
              .map(
                (it) => `<div class="food-item" data-action="edit-food" data-id="${escapeHtml(it.id)}" data-meal="${meal.key}" role="button" tabindex="0">
                  <div class="food-item-main"><b>${escapeHtml(it.name)}</b><span>${it.grams ? `${round(it.grams, 0)} g` : "1 份"} · 蛋白 ${round(it.p, 1)} g</span></div>
                  <span class="food-item-kcal">${Math.round(it.kcal)} kcal</span>
                  <button class="food-del" data-action="delete-food" data-id="${escapeHtml(it.id)}" data-meal="${meal.key}" aria-label="删除"><svg class="icon"><use href="#i-x"/></svg></button>
                </div>`
              )
              .join("")}</div>`
          : `<div class="empty-line">点右上角 + 记录</div>`
      }
    </div>`;
  }).join("");

  const workouts = (day.workouts || []).slice().reverse();
  const workoutHtml = workouts.length
    ? workouts
        .map((w) => {
          const exCount = (w.exercises || []).length;
          const doneSets = (w.exercises || []).reduce(
            (sum, ex) => sum + (ex.sets || []).filter((s) => s.done).length,
            0
          );
          const volume = (w.exercises || []).reduce(
            (sum, ex) =>
              sum +
              (ex.sets || []).reduce(
                (s, set) => s + (set.done ? num(set.weight) * num(set.reps) : 0),
                0
              ),
            0
          );
          return `<div class="card workout-card">
            <div class="workout-top">
              <div class="workout-title">
                <div class="workout-ico">${icon(w.type === "cardio" ? "activity" : "dumbbell")}</div>
                <div><h3>${escapeHtml(w.title)}</h3><p>${formatDateCN(w.date || selectedDate, false)} · ${w.type === "cardio" ? "有氧" : "力量"}</p></div>
              </div>
              <button class="food-del workout-del" data-action="delete-workout" data-id="${escapeHtml(w.id)}" aria-label="删除训练"><svg class="icon"><use href="#i-trash"/></svg></button>
            </div>
            <div class="workout-meta">
              <span class="meta-chip">${formatDuration(w.durationSec || 0)}</span>
              ${w.rpe ? `<span class="meta-chip">RPE ${w.rpe}/10</span>` : ""}
              ${w.type === "cardio" ? (w.avgHr ? `<span class="meta-chip">平均心率 ${w.avgHr}</span>` : "") : ""}
              ${w.type === "cardio" ? (w.distance ? `<span class="meta-chip">${w.distance} km</span>` : "") : ""}
              ${w.type !== "cardio" ? `<span class="meta-chip">${exCount} 个动作 · ${doneSets} 组</span>` : ""}
              ${w.type !== "cardio" && volume > 0 ? `<span class="meta-chip">${Math.round(volume)} kg 容量</span>` : ""}
            </div>
            ${w.notes ? `<div class="week-note" style="margin-top:9px;padding-top:8px">${escapeHtml(w.notes)}</div>` : ""}
          </div>`;
        })
        .join("")
    : `<div class="card" style="padding:22px;text-align:center;color:var(--muted);font-size:11.5px">今天还没有训练记录</div>`;

  const body = `<div class="body-grid">
    <button class="body-tile" data-action="body-log" data-date="${selectedDate}" data-focus="weight">
      <span class="tile-ico">${icon("scale")}</span><span class="tile-main"><span>体重</span><b>${day.weight ? `${Number(day.weight).toFixed(1)} <small>kg</small>` : "—"}</b></span>
    </button>
    <button class="body-tile" data-action="body-log" data-date="${selectedDate}" data-focus="steps">
      <span class="tile-ico">${icon("steps")}</span><span class="tile-main"><span>步数</span><b>${day.steps ? `${Number(day.steps).toLocaleString("zh-CN")} <small>步</small>` : "—"}</b></span>
    </button>
    <button class="body-tile" data-action="body-log" data-date="${selectedDate}" data-focus="sleep">
      <span class="tile-ico">${icon("moon")}</span><span class="tile-main"><span>睡眠</span><b>${day.sleep ? `${Number(day.sleep).toFixed(1)} <small>小时</small>` : "—"}</b></span>
    </button>
    <button class="body-tile" data-action="body-log" data-date="${selectedDate}" data-focus="water">
      <span class="tile-ico">${icon("water")}</span><span class="tile-main"><span>饮水</span><b>${day.water ? `${(Number(day.water) / 1000).toFixed(1)} <small>L</small>` : "—"}</b></span>
    </button>
  </div>`;

  $("#logContent").innerHTML = `<div class="log-summary">
    <div>
      <div class="log-kcal"><strong>${totals.kcal}</strong><span>/ ${t.calories} kcal</span></div>
      <div class="log-kcal-sub">${totals.kcal > t.calories ? `超出 ${totals.kcal - t.calories} kcal` : `还可摄入 ${t.calories - totals.kcal} kcal`}</div>
    </div>
    ${miniMacros(totals, t)}
  </div>

  <div class="section-block">
    <div class="section-block-head"><h2>饮食</h2><span class="muted">参考值 · 克数可调</span></div>
    ${mealsHtml}
  </div>

  <div class="section-block">
    <div class="section-block-head"><h2>训练</h2><button class="text-btn" data-action="add-workout">${icon("plus")}添加</button></div>
    ${workoutHtml}
  </div>

  <div class="section-block">
    <div class="section-block-head"><h2>身体数据</h2><span class="muted">来自手环的数据可手动填</span></div>
    ${body}
  </div>

  <div class="section-block">
    <div class="section-block-head"><h2>近 7 天</h2><span class="muted">${formatShortDate(addDaysKey(selectedDate, -6))} – ${formatShortDate(selectedDate)}</span></div>
    <div class="card week-card">
      <div class="week-grid">
        <div class="week-stat"><b>${summary.loggedDays}</b><span>记录天数</span></div>
        <div class="week-stat"><b>${summary.avgKcal ?? "—"}</b><span>平均摄入 kcal</span></div>
        <div class="week-stat"><b>${summary.strengthCount + summary.cardioCount}</b><span>训练次数</span></div>
      </div>
      <div class="week-note">${weeklyNote(summary)}${
        summary.weightChange != null
          ? `<br><span style="color:var(--ink-soft)">7 日均线变化：${summary.weightChange > 0 ? "+" : ""}${summary.weightChange.toFixed(1)} kg/周</span>`
          : ""
      }</div>
      <button class="text-btn" data-action="coach-review" style="margin-top:9px">${icon("sparkle")}让教练复盘这周 ${icon("arrow-right")}</button>
    </div>
  </div>`;
}

/* ---------------- Profile ---------------- */

function renderProfile() {
  if (!state.profile || !state.targets) return;
  const p = state.profile;
  const t = state.targets;
  const plan = ensurePlan();
  const ws = weightStats();
  const meta = estimateTdee();
  const apiReady = !!state.settings.apiKey;
  const theme = state.settings.theme === "skeuo" ? "skeuo" : "modern";
  const initials = firstName(p.name);

  const planRows = [1, 2, 3, 4, 5, 6, 0]
    .map((wd) => {
      const item = plan?.week?.[wd];
      const isToday = new Date().getDay() === wd;
      return `<div class="week-plan-row ${isToday ? "today" : ""}">
        <span class="week-plan-day">${WEEKDAY_FULL[wd]}</span>
        <span class="week-plan-bar ${item?.type === "strength" ? "strength" : "rest"}"></span>
        <div class="week-plan-info">
          <b>${escapeHtml(item?.type === "strength" ? item.title : "恢复 / 轻松活动")}</b>
          <span>${item?.type === "strength" ? `${item.exercises.length} 个动作 · 约 ${item.estimatedMin} 分钟` : "走一走、拉伸、早点睡"}</span>
        </div>
      </div>`;
    })
    .join("");

  $("#profileContent").innerHTML = `<div class="profile-hero">
    <div class="profile-main">
      <div class="profile-avatar">${escapeHtml(initials)}</div>
      <div class="profile-name">
        <h2>${escapeHtml(p.name || "我的计划")}</h2>
        <p>${p.sex === "male" ? "男性" : "女性"} · ${p.age} 岁 · ${p.height} cm · ${p.weight} kg</p>
      </div>
    </div>
    <div class="profile-stats">
      <div class="profile-stat"><b>${ws.latest ? ws.latest.weight.toFixed(1) : p.weight}</b><span>当前体重 kg</span></div>
      <div class="profile-stat"><b>${t.calories}</b><span>每日目标 kcal</span></div>
      <div class="profile-stat"><b>${plan?.daysPerWeek ?? p.trainingDays}</b><span>每周训练</span></div>
    </div>
  </div>

  <div class="section-head"><div><h2>热量目标</h2><p>公式估算 + 趋势校准</p></div><button class="section-link" data-action="edit-profile">调整 ${icon("chevron-right")}</button></div>
  <div class="card target-card">
    <div class="target-main"><strong>${t.calories}</strong><span>kcal / 天 · 缺口 ${t.deficit} kcal · 约 ${round((t.deficit * 7) / 7700, 2)} kg/周</span>${t.manual ? `<span class="manual-pill">手动</span>` : ""}</div>
    <div class="target-grid">
      <div class="target-cell"><span>基础代谢</span><b>${t.bmr} kcal</b></div>
      <div class="target-cell"><span>公式 TDEE</span><b>${t.tdee} kcal</b></div>
      <div class="target-cell"><span>蛋白质</span><b>${t.protein} g</b></div>
    </div>
    <div class="target-note">${
      t.manual
        ? `当前为手动目标${t.manualBelowFloor ? "（已按安全下限调整）" : t.manualAboveTdee ? "（不能高于估算 TDEE）" : ""}。${
            t.manualDeficitPct > 25
              ? `当前缺口约占 TDEE 的 ${t.manualDeficitPct}%，偏高，建议回到 20–25% 以内。`
              : "建议每次调整 100 kcal，观察 2 周再动。"
          }`
        : `${t.cappedByDeficit ? "已把你的缺口限制在 TDEE 的 20% 以内，避免掉秤过快。" : ""}${t.cappedByFloor ? "目标已触及安全下限，不再继续压低。" : ""} 先用 2–3 周体重均线判断，不根据单日波动改热量。`
    }</div>
    <div class="target-adjust">
      <span>微调目标</span>
      <button data-action="adjust-calories" data-delta="-100">−100</button>
      <button data-action="adjust-calories" data-delta="100">+100</button>
      ${t.manual ? `<button class="reset" data-action="reset-calories">恢复公式</button>` : ""}
    </div>
    ${meta ? `<div class="week-note" style="margin-top:11px;padding-top:10px;border-top:1px solid var(--line)">趋势校准：近 14 天有 ${meta.days} 天饮食记录，平均摄入 ${meta.avgIntake} kcal；估算维持热量约 <b style="color:var(--green);font-weight:750">${meta.tdee} kcal</b>，${
      meta.tdee >= t.calories
        ? `对应当前预算的缺口约 ${meta.tdee - t.calories} kcal/天`
        : `比当前预算低 ${t.calories - meta.tdee} kcal/天，先核对记录是否完整`
    }。如果连续 2 周体重均线不动，再把预算下调 100–150 kcal，并确保不低于基础代谢。</div>` : `<div class="week-note" style="margin-top:11px;padding-top:10px;border-top:1px solid var(--line)">趋势校准：积累 10 天以上相对完整的饮食记录 + 每周 2–3 次体重，就能用实际趋势反推你的维持热量，而不是只依赖公式。</div>`}
  </div>

  <div class="section-head"><div><h2>本周安排</h2><p>${EQUIPMENT_LABELS[plan?.equipment || p.equipment]} · ${EXPERIENCE_LABELS[p.experience] || "刚开始"}</p></div></div>
  <div class="card week-plan-list">${planRows}</div>

  <div class="section-head"><div><h2>外观</h2><p>随时切换，记录不受影响</p></div></div>
  <div class="card theme-card">
    <div class="theme-options">
      <button class="theme-option ${theme === "modern" ? "active" : ""}" data-action="set-theme" data-theme="modern">
        <span class="theme-thumb theme-thumb-modern"><i></i><i></i><i></i></span>
        <span class="theme-copy"><b>轻纸</b><small>现在的清爽界面</small></span>
        <span class="theme-check">${icon("check")}</span>
      </button>
      <button class="theme-option ${theme === "skeuo" ? "active" : ""}" data-action="set-theme" data-theme="skeuo">
        <span class="theme-thumb theme-thumb-skeuo"><i></i><i></i><i></i></span>
        <span class="theme-copy"><b>经典 2013</b><small>皮革、纸张与高光按钮</small></span>
        <span class="theme-check">${icon("check")}</span>
      </button>
    </div>
  </div>

  <div class="section-head"><div><h2>设置</h2><p>数据都留在这台设备上</p></div></div>
  <div class="card menu-card">
    <button class="menu-row" data-action="edit-profile">
      <span class="menu-ico">${icon("user")}</span>
      <span class="menu-main"><b>身体档案</b><span>性别、年龄、活动量、训练条件</span></span>
      ${icon("chevron-right")}
    </button>
    <button class="menu-row" data-action="api-settings">
      <span class="menu-ico">${icon("sparkle")}</span>
      <span class="menu-main"><b>DeepSeek 教练</b><span>${apiReady ? `已连接 · ${escapeHtml(state.settings.model)}` : "未配置 API Key"}</span></span>
      ${icon("chevron-right")}
    </button>
    <button class="menu-row" data-action="export-data">
      <span class="menu-ico">${icon("download")}</span>
      <span class="menu-main"><b>导出备份</b><span>下载 JSON，不含 API Key；换手机前先备份</span></span>
      ${icon("chevron-right")}
    </button>
    <button class="menu-row" data-action="import-data">
      <span class="menu-ico">${icon("upload")}</span>
      <span class="menu-main"><b>导入备份</b><span>恢复之前的记录和计划</span></span>
      ${icon("chevron-right")}
    </button>
  </div>

  <div class="section-head"><div><h2>数据</h2><p>仅你本人可见</p></div></div>
  <div class="card menu-card danger">
    <button class="menu-row" data-action="clear-data">
      <span class="menu-ico">${icon("trash")}</span>
      <span class="menu-main"><b>清空全部数据</b><span>包括档案、饮食、训练和聊天记录</span></span>
      ${icon("chevron-right")}
    </button>
  </div>

  <p class="disclaimer"><b>轻燃 v${APP_VERSION}</b> · 本地优先，不上传记录。<br>营养值为常见参考值，教练建议不替代医生或注册营养师。<br>如有伤病、孕产、慢性病或进食障碍史，请先咨询专业人士。</p>`;
}

/* ---------------- Coach ---------------- */

function buildCoachContext() {
  const p = state.profile || {};
  const t = state.targets || {};
  const day = getDay(todayKey());
  const totals = dayTotals(day);
  const ws = weightStats();
  const mealLines = MEALS.map((m) => {
    const items = day.meals?.[m.key] || [];
    if (!items.length) return `${m.label}：未记录`;
    return `${m.label}：${items.map((it) => `${it.name}${it.grams ? ` ${Math.round(it.grams)}g` : ""}（${Math.round(it.kcal)}kcal）`).join("、")}`;
  }).join("\n");
  const last7 = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDaysKey(todayKey(), -i);
    const d = state.logs[key];
    if (d?.weight) last7.push(`${formatShortDate(key)} ${d.weight}kg`);
  }
  const workouts7 = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDaysKey(todayKey(), -i);
    (state.logs[key]?.workouts || []).forEach((w) => {
      workouts7.push(`${formatShortDate(key)} ${w.type === "cardio" ? "有氧" : "力量"} ${w.title} ${formatDuration(w.durationSec)}${w.rpe ? ` RPE${w.rpe}` : ""}${w.avgHr ? ` 平均心率${w.avgHr}` : ""}`);
    });
  }
  const strengthDetails = [];
  const strengthKeys = Object.keys(state.logs).sort((a, b) => b.localeCompare(a));
  for (const key of strengthKeys) {
    if (strengthDetails.length >= 3) break;
    const day = state.logs[key];
    (day?.workouts || []).slice().reverse().forEach((w) => {
      if (strengthDetails.length >= 3 || w.type === "cardio") return;
      const parts = [];
      (w.exercises || []).forEach((ex) => {
        const done = (ex.sets || []).filter((s2) => s2.done);
        if (!done.length) return;
        const top = Math.max(...done.map((s2) => num(s2.weight)));
        const avgReps = Math.round(done.reduce((sum, s2) => sum + num(s2.reps), 0) / done.length);
        parts.push(`${ex.name} ${top > 0 ? `${top}kg` : "自重"}×${avgReps}（${done.length}组）`);
      });
      if (parts.length) {
        strengthDetails.push(`${formatShortDate(key)} ${w.title}：${parts.slice(0, 5).join("、")}${w.rpe ? `；RPE${w.rpe}` : ""}`);
      }
    });
  }
  const summary = weeklySummary();
  const meta = estimateTdee();
  const plan = planForToday();
  const weekPlan = [1, 2, 3, 4, 5, 6, 0]
    .map((wd) => {
      const item = state.plan?.week?.[wd];
      return `${WEEKDAY_FULL[wd]} ${item?.type === "strength" ? `${item.title}（${item.exercises.length}个动作）` : "恢复/轻松活动"}`;
    })
    .join("；");
  return `当前时间：${formatDateCN(todayKey())} ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
【用户档案】${p.name || "未提供称呼"}，${p.sex === "male" ? "男" : "女"}，${p.age} 岁，${p.height} cm，起始体重 ${p.weight} kg${p.waist ? `，腰围 ${p.waist} cm` : ""}；活动水平 ${ACTIVITY_LEVELS[p.activity]?.label || "-"}；每周可训练 ${p.trainingDays} 次；器械 ${EQUIPMENT_LABELS[p.equipment] || "-"}；经验 ${EXPERIENCE_LABELS[p.experience] || "-"}。
【目标】每周减重约 ${p.goal} kg；每日 ${t.calories} kcal${t.manual ? "（用户手动设置）" : ""}；蛋白质 ${t.protein} g；碳水 ${t.carbs} g；脂肪 ${t.fat} g；饮水约 ${t.water} ml。BMR ${t.bmr}，公式 TDEE ${t.tdee}。
【今天摄入】${totals.kcal} kcal，蛋白质 ${totals.p} g，碳水 ${totals.c} g，脂肪 ${totals.f} g。
【今日身体】步数 ${day.steps ?? "未记录"}；睡眠 ${day.sleep ?? "未记录"} 小时；饮水 ${day.water ? `${day.water} ml` : "未记录"}。
${mealLines}
【近 7 天】记录饮食 ${summary.loggedDays} 天，平均摄入 ${summary.avgKcal ?? "无数据"} kcal，平均蛋白 ${summary.avgProtein ?? "无数据"} g；训练 ${summary.strengthCount} 次力量 + ${summary.cardioCount} 次有氧。
【体重】最近体重 ${ws.latest ? `${ws.latest.weight} kg` : "无记录"}；7 日均线 ${ws.average7 ?? "不足"} kg；周变化 ${ws.change == null ? "不足" : `${ws.change} kg`}。近期记录：${last7.join("；") || "无"}。
【趋势估算】${meta ? `近 14 天平均摄入 ${meta.avgIntake} kcal，估算维持热量约 ${meta.tdee} kcal（记录 ${meta.days} 天）` : "样本不足，暂不能估算"}。
【最近训练】${workouts7.join("；") || "无"}。
【最近力量表现】${strengthDetails.join("；") || "无"}。
【本周计划】${weekPlan}。
【今日计划】${plan ? (plan.type === "strength" ? `${plan.title}：${plan.exercises.map((e) => `${e.name} ${e.sets}×${e.reps}${e.unit}`).join("、")}` : "恢复日，建议轻松走 20–30 分钟") : "无"}。`;
}

function formatMarkdown(raw) {
  const text = escapeHtml(raw || "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  let html = "";
  let listType = null;

  const closeList = () => {
    if (listType) {
      html += `</${listType}>`;
      listType = null;
    }
  };

  const inline = (s) =>
    s
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      return;
    }
    const heading = trimmed.match(/^#{2,4}\s+(.+)$/);
    if (heading) {
      closeList();
      html += `<h4>${inline(heading[1])}</h4>`;
      return;
    }
    const bullet = trimmed.match(/^[-*•·]\s+(.+)$/);
    if (bullet) {
      if (listType !== "ul") {
        closeList();
        html += "<ul>";
        listType = "ul";
      }
      html += `<li>${inline(bullet[1])}</li>`;
      return;
    }
    const numbered = trimmed.match(/^\d+[.、)]\s*(.+)$/);
    if (numbered) {
      if (listType !== "ol") {
        closeList();
        html += "<ol>";
        listType = "ol";
      }
      html += `<li>${inline(numbered[1])}</li>`;
      return;
    }
    closeList();
    html += `<p>${inline(trimmed)}</p>`;
  });
  closeList();
  return html || "<p></p>";
}

function chatIntro() {
  const t = state.targets;
  return `我是你的轻燃教练。今天的目标是 <b>${t?.calories ?? "—"} kcal</b>、蛋白质 <b>${t?.protein ?? "—"} g</b>。你可以直接告诉我吃了什么、练了什么，或者现在卡在哪里。`;
}

function renderCoach() {
  if (!state.profile) return;
  const apiReady = !!state.settings.apiKey;
  $("#coachStatusDot").className = `status-dot ${apiReady ? "on" : ""}`;
  $("#coachStatusText").textContent = apiReady
    ? `DeepSeek · ${state.settings.model}`
    : "DeepSeek 未连接";

  if (!apiReady) {
    $("#coachContent").innerHTML = `<div class="card coach-setup-card">
      <span class="setup-badge">${icon("sparkle")}DeepSeek 教练</span>
      <h2>把记录变成<br>能执行的建议</h2>
      <p>配置你自己的 DeepSeek API Key，教练会读取今天的饮食、体重趋势和训练计划，给出具体建议。记录功能不需要联网。</p>
      <button class="btn btn-primary btn-block" data-action="api-settings">${icon("key")}配置 API Key</button>
      <p style="margin-top:10px;font-size:9.5px">Key 只保存在当前浏览器的 localStorage，不会发给除 DeepSeek 之外的任何服务。</p>
    </div>
    <div class="card coach-note" style="margin-top:4px">
      <div class="coach-note-head"><div class="coach-orb">${icon("sparkle")}</div><div><h3>先给你一条建议</h3><span>根据今天的数据生成</span></div></div>
      <p>${getDailyInsight()}</p>
    </div>
    <div class="card" style="margin-top:12px;padding:16px">
      <div class="form-section-title"><h3>配置后可以这样问</h3><span>不用组织语言</span></div>
      <div class="exercise-chips" style="margin-top:10px">
        <span class="exercise-chip">今天练什么？只有 20 分钟</span>
        <span class="exercise-chip">外卖怎么点更稳？</span>
        <span class="exercise-chip">这周体重没动，先调什么？</span>
        <span class="exercise-chip">晚上想吃甜食怎么办？</span>
      </div>
    </div>`;
    $("#composerWrap").hidden = true;
    return;
  }

  const messages = state.chat || [];
  let messagesHtml = "";
  if (!messages.length) {
    messagesHtml += `<div class="msg assistant">
      <div class="msg-avatar">${icon("sparkle")}</div>
      <div><div class="bubble"><div class="bubble-content">${chatIntro()}</div></div></div>
    </div>`;
  }
  messages.forEach((m) => {
    if (m.streaming && !m.content) {
      messagesHtml += `<div class="msg assistant" data-msg-id="${m.id}">
        <div class="msg-avatar">${icon("sparkle")}</div>
        <div><div class="bubble"><div class="typing"><i></i><i></i><i></i></div></div></div>
      </div>`;
      return;
    }
    if (m.role === "user") {
      messagesHtml += `<div class="msg user" data-msg-id="${m.id}">
        <div><div class="bubble"><div class="bubble-content">${escapeHtml(m.content).replace(/\n/g, "<br>")}</div>${m.ts ? `<div class="msg-time">${formatTime(m.ts)}</div>` : ""}</div></div>
      </div>`;
    } else {
      messagesHtml += `<div class="msg assistant ${m.error ? "msg-error" : ""}" data-msg-id="${m.id}">
        <div class="msg-avatar">${icon("sparkle")}</div>
        <div><div class="bubble"><div class="bubble-content">${m.error ? formatMarkdown(m.content) : formatMarkdown(m.content)}</div>${m.ts ? `<div class="msg-time">${formatTime(m.ts)}</div>` : ""}</div></div>
      </div>`;
    }
  });

  $("#coachContent").innerHTML = `<div class="chat-list" id="chatList" aria-live="polite">${messagesHtml}</div>
    <div class="card" style="padding:13px 15px;margin-top:18px">
      <div class="form-section-title"><h3>教练会看到什么</h3><span>仅本次对话</span></div>
      <p style="margin-top:5px;color:var(--muted);font-size:9.5px;line-height:1.55">身体档案、今日饮食、体重、睡眠、步数与训练摘要。不会发送完整历史，也不会发送 API Key。</p>
    </div>
    <p class="disclaimer" style="margin-top:10px">${COACH_DISCLAIMER}</p>`;
  $("#composerWrap").hidden = !apiReady || currentView !== "coach";
  updateSendButton();
  requestAnimationFrame(() => scrollChatBottom(false));
}

function scrollChatBottom(smooth = true, force = false) {
  if (currentView !== "coach") return;
  const viewport = window.visualViewport?.height || window.innerHeight;
  if (!force && document.documentElement.scrollHeight - viewport < 160) return;
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: smooth ? "smooth" : "auto",
  });
}

function updateSendButton() {
  const btn = $("#chatSend");
  if (!btn) return;
  if (chatStreaming) {
    btn.classList.add("stop");
    btn.innerHTML = icon("stop");
    btn.setAttribute("aria-label", "停止生成");
    btn.disabled = false;
  } else {
    btn.classList.remove("stop");
    btn.innerHTML = icon("send");
    btn.setAttribute("aria-label", "发送");
    btn.disabled = false;
  }
}

/* ---------------- Views ---------------- */

function switchView(view) {
  if (!["today", "log", "coach", "profile"].includes(view)) return;
  currentView = view;
  $$(".view").forEach((el) => el.classList.remove("active"));
  const target = $(`#view-${view}`);
  if (target) target.classList.add("active");
  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.view === view));
  const composer = $("#composerWrap");
  if (composer) {
    composer.hidden = view !== "coach" || !state.settings.apiKey;
  }
  if (view === "today") renderToday();
  if (view === "log") renderLog();
  if (view === "coach") renderCoach();
  if (view === "profile") renderProfile();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function renderAll() {
  if (!state.profile) return;
  if (!state.targets) state.targets = computeTargets(state.profile);
  ensurePlan();
  setAvatar();
  renderToday();
  renderLog();
  renderProfile();
  renderCoach();
}

/* ---------------- Toast / sheet ---------------- */

function showToast(message, type = "") {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(toastTimer);
  requestAnimationFrame(() => el.classList.add("show"));
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2400);
}

function openSheet(content, options = {}) {
  const overlay = $("#overlay");
  const sheet = $("#sheet");
  const sheetContent = $("#sheetContent");
  if (!overlay || !sheet || !sheetContent) return;
  sheet.classList.toggle("tall", !!options.tall);
  sheetContent.innerHTML = content;
  overlay.hidden = false;
  syncBodyLock();
  if (typeof options.onMount === "function") {
    requestAnimationFrame(() => options.onMount());
  }
}

function closeSheet() {
  const overlay = $("#overlay");
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  $("#sheetContent").innerHTML = "";
  syncBodyLock();
}

function syncBodyLock() {
  const locked = !$("#overlay")?.hidden || !$("#sessionScreen")?.hidden || !$("#onboarding")?.hidden;
  document.body.style.overflow = locked ? "hidden" : "";
}

function sheetHeader(title, subtitle = "", options = {}) {
  const back = options.back
    ? `<button class="sheet-back" data-action="${options.backAction || "close-sheet"}" aria-label="返回">${icon("chevron-left")}</button>`
    : "";
  return `<div class="sheet-head">
    <div class="sheet-title-with-back">${back}<div class="sheet-title"><h2>${escapeHtml(title)}</h2>${subtitle ? `<p>${subtitle}</p>` : ""}</div></div>
    <button class="icon-btn plain" data-action="close-sheet" aria-label="关闭">${icon("x")}</button>
  </div>`;
}

function confirmAction(message) {
  return window.confirm(message);
}

/* ---------------- Export / import ---------------- */

function exportData() {
  try {
    const snapshot = JSON.parse(JSON.stringify(state));
    snapshot.settings = { ...snapshot.settings, apiKey: "" };
    const data = JSON.stringify(snapshot, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qingran-backup-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("备份已生成");
  } catch (err) {
    showToast("导出失败，请稍后再试", "error");
  }
}

function importData() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || !parsed.profile || !parsed.logs) {
          throw new Error("invalid");
        }
        pendingImport = parsed;
        openSheet(`${sheetHeader("导入备份", "会覆盖当前设备上的数据")}
          <div class="confirm-sheet">
            <p>备份包含 <b>${Object.keys(parsed.logs || {}).length} 天记录</b> 和 ${
              parsed.profile?.name ? `「${escapeHtml(parsed.profile.name)}」` : "一份身体档案"
            }。导入后，当前数据会被替换。</p>
            <div class="confirm-actions">
              <button class="btn btn-primary" data-action="confirm-import">确认导入</button>
              <button class="btn btn-light" data-action="close-sheet">取消</button>
            </div>
          </div>`);
      } catch (err) {
        showToast("不是有效的轻燃备份文件", "error");
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function clearData() {
  if (!confirmAction("确定清空全部数据吗？包括身体档案、饮食、训练和聊天记录。此操作无法撤销。")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = defaultState();
  applyTheme("modern");
  onboardingDraft = {
    sex: "female", age: "", height: "", weight: "", waist: "", name: "",
    activity: "moderate", goal: 0.5, trainingDays: 3, equipment: "bodyweight", experience: "beginner",
  };
  selectedDate = todayKey();
  currentView = "today";
  closeSheet();
  closeSessionScreen(true);
  showOnboarding();
  showToast("数据已清空");
}

/* ---------------- Onboarding ---------------- */

function applyTheme(theme) {
  const next = theme === "skeuo" ? "skeuo" : "modern";
  document.documentElement.dataset.theme = next;
  const meta = document.getElementById("themeColorMeta");
  if (meta) meta.setAttribute("content", next === "skeuo" ? "#c9c0ae" : "#f2efe7");
}

function setTheme(theme) {
  const next = theme === "skeuo" ? "skeuo" : "modern";
  if (state.settings.theme === next) return;
  state.settings.theme = next;
  applyTheme(next);
  saveState();
  renderProfile();
  showToast(next === "skeuo" ? "已切换到经典 2013" : "已切换到轻纸");
}

function showOnboarding() {
  selectedDate = todayKey();
  currentView = "today";
  $("#onboarding").hidden = false;
  $("#app").hidden = true;
  $("#tabbar").hidden = true;
  $("#composerWrap").hidden = true;
  onboardingStep = 1;
  if (!onboardingDraft.sex) onboardingDraft.sex = "female";
  if (!onboardingDraft.activity) onboardingDraft.activity = "moderate";
  if (!onboardingDraft.goal) onboardingDraft.goal = 0.5;
  if (!onboardingDraft.trainingDays) onboardingDraft.trainingDays = 3;
  if (!onboardingDraft.equipment) onboardingDraft.equipment = "bodyweight";
  if (!onboardingDraft.experience) onboardingDraft.experience = "beginner";
  renderOnbStep();
  syncBodyLock();
}

function hideOnboarding() {
  $("#onboarding").hidden = true;
  $("#app").hidden = false;
  $("#tabbar").hidden = false;
  syncBodyLock();
}

function renderOnbStep() {
  $$(".onb-step").forEach((el) => {
    el.hidden = Number(el.dataset.step) !== onboardingStep;
  });
  $("#onbStepCount").textContent = `0${onboardingStep} / 03`;
  $$(".onb-progress i").forEach((el, idx) => {
    el.classList.toggle("active", idx < onboardingStep);
  });
  $("#onbBack").hidden = onboardingStep === 1;
  $("#onbNext").textContent = onboardingStep === 3 ? "生成我的方案" : "继续";
  $("#onbError").textContent = "";

  $("#onbName").value = onboardingDraft.name || "";
  $("#onbAge").value = onboardingDraft.age || "";
  $("#onbHeight").value = onboardingDraft.height || "";
  $("#onbWeight").value = onboardingDraft.weight || "";
  $("#onbWaist").value = onboardingDraft.waist || "";

  $$("#onbSex button").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.sex === onboardingDraft.sex)
  );
  $$("#onbActivity .onb-choice").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.activity === onboardingDraft.activity)
  );
  $$("#onbGoal .onb-choice").forEach((btn) =>
    btn.classList.toggle("active", Number(btn.dataset.goal) === Number(onboardingDraft.goal))
  );
  $$("#onbEquip .onb-chip").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.equip === onboardingDraft.equipment)
  );
  $$("#onbExp .onb-chip").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.exp === onboardingDraft.experience)
  );
  $("#onbDays").textContent = onboardingDraft.trainingDays;
  updateOnbPreview();
  const onb = $("#onboarding");
  if (onb) onb.scrollTop = 0;
}

function syncOnbDraft() {
  onboardingDraft.name = $("#onbName").value.trim();
  onboardingDraft.age = $("#onbAge").value;
  onboardingDraft.height = $("#onbHeight").value;
  onboardingDraft.weight = $("#onbWeight").value;
  onboardingDraft.waist = $("#onbWaist").value;
}

function validateOnbStep(step) {
  syncOnbDraft();
  const error = $("#onbError");
  error.textContent = "";
  const fail = (message) => {
    error.textContent = message;
    requestAnimationFrame(() => error.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    return false;
  };
  if (step === 1) {
    const age = Number(onboardingDraft.age);
    const height = Number(onboardingDraft.height);
    const weight = Number(onboardingDraft.weight);
    if (!age || age < 14 || age > 90) {
      return fail("请填写 14–90 岁之间的年龄。");
    }
    if (!height || height < 120 || height > 220) {
      return fail("请填写 120–220 cm 之间的身高。");
    }
    if (!weight || weight < 30 || weight > 260) {
      return fail("请填写 30–260 kg 之间的体重。");
    }
    if (onboardingDraft.waist) {
      const waist = Number(onboardingDraft.waist);
      if (!waist || waist < 40 || waist > 200) {
        error.textContent = "腰围请填写 40–200 cm 之间的数值。";
        return false;
      }
    }
  }
  if (step === 2) {
    if (!ACTIVITY_LEVELS[onboardingDraft.activity]) {
      return fail("请选择日常活动水平。");
    }
  }
  if (step === 3) {
    if (!onboardingDraft.trainingDays || onboardingDraft.trainingDays < 1) {
      return fail("每周至少安排 1 次训练。");
    }
  }
  return true;
}

function updateOnbPreview() {
  clearTimeout(onboardingPreviewTimer);
  onboardingPreviewTimer = setTimeout(() => {
    const weight = Number(onboardingDraft.weight);
    const height = Number(onboardingDraft.height);
    const age = Number(onboardingDraft.age);
    const preview = $("#onbPreview .onb-preview-top b");
    const previewNote = $("#onbPreview p");
    if (preview && weight >= 30 && height >= 120 && age >= 14) {
      const t = computeTargets({
        sex: onboardingDraft.sex,
        age,
        height,
        weight,
        activity: onboardingDraft.activity,
        goal: Number(onboardingDraft.goal),
        trainingDays: onboardingDraft.trainingDays,
      });
      preview.innerHTML = `${t.calories} <small>kcal</small>`;
      const rate = round((t.deficit * 7) / 7700, 2);
      previewNote.textContent = `蛋白质约 ${t.protein} g · 碳水 ${t.carbs} g · 脂肪 ${t.fat} g。实际缺口 ${t.deficit} kcal（约 ${rate} kg/周，受 20% 上限约束）。`;
    } else if (preview) {
      preview.innerHTML = `— <small>kcal</small>`;
    }

    const days = clamp(Number(onboardingDraft.trainingDays) || 3, 1, 5);
    const planName = $("#onbPlanName");
    const planDesc = $("#onbPlanDesc");
    if (planName) planName.textContent = `${SESSION_DEFS[days]?.map((x) => x.title).join(" / ") || "全身训练"} · ${EQUIPMENT_LABELS[onboardingDraft.equipment] || "自重"}`;
    if (planDesc) {
      const total = SESSION_DEFS[days]?.length || 3;
      planDesc.textContent = `每周 ${days} 次${total >= 4 ? "分化" : "全身"}力量训练，每次约 25–40 分钟，动作会按器械自动匹配。`;
    }
  }, 120);
}

function finishOnboarding() {
  if (!validateOnbStep(3)) return;
  syncOnbDraft();
  const profile = {
    name: onboardingDraft.name || "",
    sex: onboardingDraft.sex,
    age: Number(onboardingDraft.age),
    height: Number(onboardingDraft.height),
    weight: Number(onboardingDraft.weight),
    waist: onboardingDraft.waist ? Number(onboardingDraft.waist) : null,
    activity: onboardingDraft.activity,
    goal: Number(onboardingDraft.goal),
    trainingDays: Number(onboardingDraft.trainingDays),
    equipment: onboardingDraft.equipment,
    experience: onboardingDraft.experience,
    createdAt: new Date().toISOString(),
  };
  state.profile = profile;
  state.targets = computeTargets(profile);
  state.plan = buildPlan(profile);
  state.createdAt = state.createdAt || new Date().toISOString();
  saveState();
  hideOnboarding();
  renderAll();
  switchView("today");
  const t = state.targets;
  showToast(`目标已生成：${t.calories} kcal / 天`);
}

/* ---------------- Body data ---------------- */

function openBodySheet(key = todayKey(), focus = "") {
  bodyContextDate = key;
  const day = getDay(key);
  const t = state.targets;
  const ws = weightStats();
  openSheet(`${sheetHeader("身体数据", `${formatDateCN(key)} · 手动记录`)}
    <form id="bodyForm" class="form-stack">
      <div class="field-row">
        <div class="field">
          <label for="bodyWeight">体重 <span class="muted">kg</span></label>
          <input class="input" id="bodyWeight" type="number" inputmode="decimal" step="0.1" min="20" max="300" placeholder="${ws.latest ? ws.latest.weight.toFixed(1) : "例如 60.0"}" value="${day.weight ?? ""}" />
        </div>
        <div class="field">
          <label for="bodyWaist">腰围 <span class="muted">cm</span></label>
          <input class="input" id="bodyWaist" type="number" inputmode="decimal" step="0.1" min="30" max="220" placeholder="选填" value="${day.waist ?? ""}" />
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="bodySteps">步数</label>
          <input class="input" id="bodySteps" type="number" inputmode="numeric" min="0" max="100000" placeholder="手环步数" value="${day.steps ?? ""}" />
        </div>
        <div class="field">
          <label for="bodySleep">睡眠 <span class="muted">小时</span></label>
          <input class="input" id="bodySleep" type="number" inputmode="decimal" step="0.1" min="0" max="24" placeholder="例如 7.5" value="${day.sleep ?? ""}" />
        </div>
      </div>
      <div class="field">
        <label for="bodyWater">饮水 <span class="muted">ml</span></label>
        <div class="input-suffix">
          <input class="input" id="bodyWater" type="number" inputmode="numeric" min="0" max="12000" step="50" placeholder="目标 ${t?.water || 2000} ml" value="${day.water || ""}" />
          <span>ml</span>
        </div>
        <div class="amount-presets">
          <button type="button" data-action="water-add" data-add="250">+250</button>
          <button type="button" data-action="water-add" data-add="500">+500</button>
          <button type="button" data-action="water-add" data-add="750">+750</button>
        </div>
      </div>
      <p class="field-hint">不需要每项都填。体重看周均线，步数看趋势，睡眠用来解释状态。</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-light" data-action="close-sheet">取消</button>
        <button type="submit" class="btn btn-primary">保存</button>
      </div>
    </form>`, {
    onMount: () => {
      const map = { weight: "bodyWeight", waist: "bodyWaist", steps: "bodySteps", sleep: "bodySleep", water: "bodyWater" };
      const el = document.getElementById(map[focus] || "bodyWeight");
      if (el) {
        setTimeout(() => el.focus({ preventScroll: true }), 260);
      }
    },
  });
}

function saveBodyForm() {
  const key = bodyContextDate || selectedDate;
  const day = ensureDay(key);
  day.weight = parsedNumOrNull($("#bodyWeight").value);
  day.waist = parsedNumOrNull($("#bodyWaist").value);
  day.steps = parsedNumOrNull($("#bodySteps").value);
  day.sleep = parsedNumOrNull($("#bodySleep").value);
  day.water = Math.max(0, num($("#bodyWater").value, 0));
  if (day.weight != null && (day.weight < 20 || day.weight > 300)) {
    showToast("体重数值看起来不太对", "error");
    return;
  }
  saveState();
  closeSheet();
  renderAll();
  showToast("身体数据已保存");
}

/* ---------------- Food ---------------- */

function allFoods() {
  return [...FOODS, ...(state.customFoods || [])];
}

function findFood(id) {
  return allFoods().find((f) => f.id === id) || recentFoods().find((f) => f.id === id) || null;
}

function currentMealKey() {
  const h = new Date().getHours();
  if (h < 10) return "breakfast";
  if (h < 15) return "lunch";
  if (h < 21) return "dinner";
  return "snack";
}

function recentFoods() {
  const found = new Map();
  const keys = Object.keys(state.logs).sort((a, b) => b.localeCompare(a));
  for (const key of keys) {
    const day = state.logs[key];
    if (!day) continue;
    for (const meal of MEALS) {
      for (const item of day.meals?.[meal.key] || []) {
        if (!found.has(item.name)) {
          found.set(item.name, {
            id: item.foodId || `recent_${item.name}`,
            name: item.name,
            cat: "recent",
            kcal: item.kcal100 ?? (item.grams ? (item.kcal / item.grams) * 100 : item.kcal),
            p: item.p100 ?? (item.grams ? (item.p / item.grams) * 100 : item.p),
            c: item.c100 ?? (item.grams ? (item.c / item.grams) * 100 : item.c),
            f: item.f100 ?? (item.grams ? (item.f / item.grams) * 100 : item.f),
            unit: item.unitLabel ? { label: item.unitLabel, grams: item.grams || 100 } : null,
          });
        }
        if (found.size >= 8) return Array.from(found.values());
      }
    }
  }
  return Array.from(found.values());
}

function foodRow(food) {
  const fav = state.favorites.includes(food.id);
  return `<div class="food-row" data-action="pick-food" data-id="${escapeHtml(food.id)}" role="button" tabindex="0">
    <div class="food-row-main">
      <b>${escapeHtml(food.name)}</b>
      <span>${food.cat === "mine" ? "我的食物 · " : ""}蛋白 ${round(food.p, 1)} g · 碳水 ${round(food.c, 1)} g · 脂肪 ${round(food.f, 1)} g / 100g</span>
    </div>
    <span class="food-row-kcal">${Math.round(food.kcal)} <small>kcal</small></span>
    <button class="food-star ${fav ? "on" : ""}" data-action="star-food" data-id="${escapeHtml(food.id)}" aria-label="${fav ? "取消收藏" : "收藏"}">${icon("star")}</button>
  </div>`;
}

function filteredFoods() {
  let list = [];
  if (foodPicker.cat === "mine") {
    list = state.customFoods || [];
  } else if (foodPicker.cat === "all") {
    list = allFoods();
  } else {
    list = allFoods().filter((f) => f.cat === foodPicker.cat);
  }
  const q = foodPicker.query.trim().toLowerCase();
  if (q) {
    list = list.filter((f) => f.name.toLowerCase().includes(q));
  }
  return list;
}

function renderFoodList() {
  const wrap = $("#foodList");
  if (!wrap) return;
  const q = foodPicker.query.trim();
  const list = filteredFoods();
  const favorites = allFoods().filter((f) => state.favorites.includes(f.id));
  const recent = recentFoods().filter((r) => !state.favorites.includes(r.id));
  let html = "";

  if (foodPicker.cat === "all" && !q) {
    if (favorites.length) {
      html += `<div class="sheet-subhead">${icon("star")}收藏</div><div class="food-list">${favorites.map(foodRow).join("")}</div>`;
    }
    if (recent.length) {
      html += `<div class="sheet-subhead">${icon("clock")}最近记录</div><div class="food-list">${recent
        .slice(0, 6)
        .map(foodRow)
        .join("")}</div>`;
    }
    html += `<div class="sheet-subhead">${icon("utensils")}全部食物</div>`;
  }

  if (!list.length) {
    html += `<div class="food-empty">${icon("search")}${q ? "没有找到，试试手动输入" : "这里还没有食物"}</div>`;
  } else {
    html += `<div class="food-list">${list.map(foodRow).join("")}</div>`;
  }
  wrap.innerHTML = html;
}

function openFoodPicker(meal = currentMealKey(), key = todayKey()) {
  foodPicker = { meal, date: key, cat: "all", query: "" };
  const mealLabel = MEALS.find((m) => m.key === meal)?.label || "饮食";
  openSheet(
    `${sheetHeader("记录饮食", `${formatDateCN(key, false)} · ${mealLabel}`)}
    <div class="food-search">${icon("search")}<input id="foodSearch" type="search" placeholder="搜索米饭、鸡胸、牛肉面…" autocomplete="off" /></div>
    <div class="food-cats" id="foodCats">${FOOD_CATS.map(
      (c) => `<button class="cat-chip ${c.key === "all" ? "active" : ""}" data-action="food-cat" data-cat="${c.key}">${c.label}</button>`
    ).join("")}</div>
    <div class="sheet-body" id="foodList"></div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" data-action="manual-food">${icon("edit")}手动输入热量</button>
    </div>`,
    { tall: true }
  );
  renderFoodList();
  const search = $("#foodSearch");
  if (search) {
    search.addEventListener("input", (e) => {
      foodPicker.query = e.target.value;
      renderFoodList();
    });
  }
}

function openAmountSheet(food, meal, key, itemId = null) {
  const day = getDay(key);
  let existing = null;
  if (itemId) {
    for (const m of MEALS) {
      const found = (day.meals?.[m.key] || []).find((it) => it.id === itemId);
      if (found) {
        existing = found;
        meal = m.key;
        break;
      }
    }
  }
  const gramsDefault = existing?.grams || food.unit?.grams || 100;
  amountContext = {
    food,
    meal,
    date: key,
    itemId: existing?.id || null,
    grams: gramsDefault,
  };
  const presetGrams = Array.from(
    new Set(
      [food.unit?.grams, 50, 100, 150, 200, 250].filter(
        (g) => Number.isFinite(Number(g)) && Number(g) > 0 && Number(g) <= 1000
      )
    )
  );
  openSheet(
    `${sheetHeader(food.name, existing ? "修改份量或餐次" : "按 100g 营养值计算，可调整份量", {
      back: !existing,
      backAction: "back-to-food-list",
    })}
    <form id="amountForm" class="form-stack">
      <div class="amount-food">
        <div class="amount-ico">${icon("utensils")}</div>
        <div><h3>${escapeHtml(food.name)}</h3><p>${Math.round(food.kcal)} kcal / 100g${
          food.unit ? ` · ${escapeHtml(food.unit.label)}约 ${food.unit.grams}g` : ""
        }</p></div>
        <div class="amount-kcal"><b id="amountKcal">${Math.round((food.kcal * gramsDefault) / 100)}</b><span>kcal</span></div>
      </div>
      <div class="field">
        <span class="field-label">份量</span>
        <div class="amount-big"><input id="amountGrams" type="number" inputmode="decimal" min="1" max="3000" step="1" value="${gramsDefault}" /><span>g</span></div>
        <div class="amount-presets">${presetGrams
          .map(
            (g) =>
              `<button type="button" data-action="amount-preset" data-grams="${g}">${
                food.unit && Number(food.unit.grams) === Number(g) ? escapeHtml(food.unit.label) : `${g} g`
              }</button>`
          )
          .join("")}</div>
      </div>
      <div class="amount-macros">
        <div class="amount-macro protein"><b id="amountP">${round((food.p * gramsDefault) / 100, 1)}</b><span>蛋白质 g</span></div>
        <div class="amount-macro carbs"><b id="amountC">${round((food.c * gramsDefault) / 100, 1)}</b><span>碳水 g</span></div>
        <div class="amount-macro fat"><b id="amountF">${round((food.f * gramsDefault) / 100, 1)}</b><span>脂肪 g</span></div>
      </div>
      <div>
        <div class="sheet-subhead">记到哪一餐</div>
        <div class="meal-select" id="amountMeals">
          ${MEALS.map(
            (m) => `<button type="button" class="${m.key === meal ? "active" : ""}" data-action="amount-meal" data-meal="${m.key}">${m.label}</button>`
          ).join("")}
        </div>
      </div>
      ${food.cat === "mine" ? `<button type="button" class="text-btn" style="color:var(--red);align-self:flex-start;margin-top:-2px" data-action="delete-custom-food" data-id="${escapeHtml(food.id)}">从「我的食物」中删除</button>` : ""}
      <div class="sheet-actions">
        ${existing ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-amount" style="flex:0 0 auto">删除</button>` : ""}
        <button type="button" class="btn btn-light" data-action="back-to-food-list">返回</button>
        <button type="submit" class="btn btn-primary">${existing ? "保存修改" : "加入记录"}</button>
      </div>
    </form>`,
    { tall: true }
  );
  updateAmountNumbers();
}

function updateAmountNumbers() {
  if (!amountContext) return;
  const grams = clamp(num($("#amountGrams")?.value, amountContext.grams || 100), 0, 5000);
  amountContext.grams = grams;
  const f = amountContext.food;
  $("#amountKcal").textContent = Math.round((f.kcal * grams) / 100);
  $("#amountP").textContent = round((f.p * grams) / 100, 1);
  $("#amountC").textContent = round((f.c * grams) / 100, 1);
  $("#amountF").textContent = round((f.f * grams) / 100, 1);
}

function saveAmountForm() {
  if (!amountContext) return;
  const { food, date, itemId } = amountContext;
  const grams = clamp(num($("#amountGrams").value, 100), 1, 3000);
  const meal = amountContext.meal;
  const day = ensureDay(date);

  if (itemId) {
    MEALS.forEach((m) => {
      day.meals[m.key] = (day.meals[m.key] || []).filter((it) => it.id !== itemId);
    });
  }

  const item = {
    id: itemId || uid("food"),
    foodId: food.id,
    name: food.name,
    grams,
    kcal100: food.kcal,
    p100: food.p,
    c100: food.c,
    f100: food.f,
    kcal: Math.round((food.kcal * grams) / 100),
    p: round((food.p * grams) / 100, 1),
    c: round((food.c * grams) / 100, 1),
    f: round((food.f * grams) / 100, 1),
    unitLabel: food.unit?.label || "",
    meal,
    createdAt: new Date().toISOString(),
  };
  day.meals[meal].push(item);
  saveState();
  closeSheet();
  renderAll();
  showToast(itemId ? "记录已更新" : "已记录 " + item.name);
}

function openManualFood(meal = currentMealKey(), key = todayKey()) {
  manualFoodContext = { meal, date: key };
  openSheet(
    `${sheetHeader("手动输入", `按一份食物填写 · ${MEALS.find((m) => m.key === meal)?.label || ""}`, {
      back: true,
      backAction: "back-to-food-list",
    })}
    <form id="manualFoodForm" class="form-stack">
      <div class="field">
        <label for="manualName">食物名称</label>
        <input class="input" id="manualName" placeholder="例如：公司食堂的鸡腿饭" maxlength="40" />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="manualGrams">这份重量 <span class="muted">g</span></label>
          <input class="input" id="manualGrams" type="number" inputmode="decimal" min="1" max="3000" value="100" />
        </div>
        <div class="field">
          <label for="manualKcal">热量 <span class="muted">kcal</span></label>
          <input class="input" id="manualKcal" type="number" inputmode="numeric" min="0" max="5000" placeholder="必填" />
        </div>
      </div>
      <div class="field-row-3">
        <div class="field"><label for="manualP">蛋白质 g</label><input class="input" id="manualP" type="number" inputmode="decimal" min="0" step="0.1" placeholder="选填" /></div>
        <div class="field"><label for="manualC">碳水 g</label><input class="input" id="manualC" type="number" inputmode="decimal" min="0" step="0.1" placeholder="选填" /></div>
        <div class="field"><label for="manualF">脂肪 g</label><input class="input" id="manualF" type="number" inputmode="decimal" min="0" step="0.1" placeholder="选填" /></div>
      </div>
      <div class="field-hint">只记热量也没关系。蛋白质尽量估一下，它比精确热量更影响减脂质量。</div>
      <label class="choice" style="padding:10px 12px;cursor:pointer">
        <input type="checkbox" id="manualSave" checked style="width:17px;height:17px;accent-color:var(--green)" />
        <span class="choice-main"><b>保存为我的常用食物</b><span>下次可以在“我的”分类里直接选择</span></span>
      </label>
      <div class="sheet-actions">
        <button type="button" class="btn btn-light" data-action="back-to-food-list">返回</button>
        <button type="submit" class="btn btn-primary">记录这一份</button>
      </div>
    </form>`,
    { tall: true }
  );
}

function saveManualFoodForm() {
  if (!manualFoodContext) return;
  const name = $("#manualName").value.trim();
  const serving = clamp(num($("#manualGrams").value, 100), 1, 3000);
  const totalKcal = parsedNumOrNull($("#manualKcal").value);
  if (!name) {
    showToast("给这个食物起个名字吧", "error");
    return;
  }
  if (totalKcal == null || totalKcal < 0) {
    showToast("请填写热量", "error");
    return;
  }
  const totalP = Math.max(0, num($("#manualP").value, 0));
  const totalC = Math.max(0, num($("#manualC").value, 0));
  const totalF = Math.max(0, num($("#manualF").value, 0));
  const per = (v) => round((v / serving) * 100, 1);
  const food = {
    id: uid("custom"),
    name,
    cat: "mine",
    kcal: per(totalKcal),
    p: per(totalP),
    c: per(totalC),
    f: per(totalF),
    unit: { label: `1 份（${round(serving, 0)}g）`, grams: serving },
  };
  if ($("#manualSave").checked) {
    state.customFoods.push(food);
  }
  const day = ensureDay(manualFoodContext.date);
  day.meals[manualFoodContext.meal].push({
    id: uid("food"),
    foodId: food.id,
    name: food.name,
    grams: serving,
    kcal100: food.kcal,
    p100: food.p,
    c100: food.c,
    f100: food.f,
    kcal: Math.round(totalKcal),
    p: round(totalP, 1),
    c: round(totalC, 1),
    f: round(totalF, 1),
    unitLabel: food.unit.label,
    meal: manualFoodContext.meal,
    createdAt: new Date().toISOString(),
  });
  saveState();
  closeSheet();
  renderAll();
  showToast("已记录 " + name);
}

function deleteFoodItem(meal, id) {
  const day = ensureDay(selectedDate);
  day.meals[meal] = (day.meals[meal] || []).filter((it) => it.id !== id);
  saveState();
  renderAll();
  showToast("已删除");
}

/* ---------------- Training session ---------------- */

function lastPerformance(name) {
  const keys = Object.keys(state.logs).sort((a, b) => b.localeCompare(a));
  for (const key of keys) {
    const day = state.logs[key];
    const workouts = day?.workouts || [];
    for (let wi = workouts.length - 1; wi >= 0; wi -= 1) {
      const w = workouts[wi];
      if (w.type === "cardio") continue;
      const exercises = w.exercises || [];
      for (let ei = exercises.length - 1; ei >= 0; ei -= 1) {
        const ex = exercises[ei];
        if (ex.name !== name) continue;
        const done = (ex.sets || []).filter((s) => s.done);
        const set = done[done.length - 1];
        if (set) return { weight: num(set.weight), reps: num(set.reps), date: w.date || key };
      }
    }
  }
  return null;
}

function createExerciseFromMove(move, custom = false) {
  const last = lastPerformance(move.name);
  const sets = Array.from({ length: move.sets || 3 }, () => ({
    weight: last ? last.weight : 0,
    reps: last && custom ? last.reps : move.reps || 10,
    done: false,
  }));
  return {
    name: move.name,
    unit: move.unit || "次",
    rest: move.rest || 75,
    load: move.load !== false,
    side: !!move.side,
    sets,
  };
}

function startSessionFromPlan(planDay, date = todayKey()) {
  if (state.activeSession) {
    openSessionScreen();
    showToast("已回到进行中的训练");
    return;
  }
  const exercises = (planDay?.exercises || []).map((ex) => createExerciseFromMove(ex));
  state.activeSession = {
    id: uid("session"),
    date,
    title: planDay?.title || "自由训练",
    startedAt: new Date().toISOString(),
    exercises,
  };
  saveState();
  openSessionScreen();
}

function startFreeSession(date = todayKey()) {
  if (state.activeSession) {
    openSessionScreen();
    showToast("已回到进行中的训练");
    return;
  }
  state.activeSession = {
    id: uid("session"),
    date,
    title: "自由训练",
    startedAt: new Date().toISOString(),
    exercises: [],
  };
  saveState();
  openSessionScreen();
}

function openSessionScreen() {
  if (!state.activeSession) return;
  $("#sessionScreen").hidden = false;
  document.body.classList.add("session-open");
  $("#sessionScreen").scrollTop = 0;
  syncBodyLock();
  renderSession();
  startSessionTicker();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function closeSessionScreen(force = false) {
  const screen = $("#sessionScreen");
  if (!screen) return;
  screen.hidden = true;
  document.body.classList.remove("session-open");
  stopSessionTicker();
  restTimer.remaining = 0;
  restTimer.total = 0;
  if (force) {
    $("#sessionScreen").innerHTML = "";
  }
  syncBodyLock();
}

function stopSessionTicker() {
  if (sessionTicker) {
    clearInterval(sessionTicker);
    sessionTicker = null;
  }
}

function startSessionTicker() {
  stopSessionTicker();
  sessionTicker = setInterval(() => {
    if (!state.activeSession) return;
    const elapsed = Math.max(0, (Date.now() - new Date(state.activeSession.startedAt).getTime()) / 1000);
    const el = $("#sessionElapsed");
    if (el) el.textContent = formatTimer(elapsed);

    if (restTimer.remaining > 0) {
      restTimer.remaining -= 1;
      const restEl = $("#restCountdown");
      if (restEl) restEl.textContent = formatTimer(restTimer.remaining);
      if (restTimer.remaining <= 0) {
        restTimer.remaining = 0;
        if (navigator.vibrate) navigator.vibrate([80, 50, 80]);
        showToast("休息结束，继续下一组");
        renderSession();
      }
    }
  }, 1000);
}

function sessionTotals(session = state.activeSession) {
  if (!session) return { doneSets: 0, totalSets: 0, volume: 0 };
  let doneSets = 0;
  let totalSets = 0;
  let volume = 0;
  session.exercises.forEach((ex) => {
    (ex.sets || []).forEach((s) => {
      totalSets += 1;
      if (s.done) {
        doneSets += 1;
        volume += num(s.weight) * num(s.reps);
      }
    });
  });
  return { doneSets, totalSets, volume: Math.round(volume) };
}

function renderSession() {
  const session = state.activeSession;
  const screen = $("#sessionScreen");
  if (!session || !screen) return;
  const totals = sessionTotals(session);
  const elapsed = Math.max(0, (Date.now() - new Date(session.startedAt).getTime()) / 1000);
  const savedScroll = screen.scrollTop;

  const exercisesHtml = session.exercises.length
    ? session.exercises
        .map((ex, exIdx) => {
          const last = lastPerformance(ex.name);
          const doneCount = (ex.sets || []).filter((s) => s.done).length;
          return `<div class="card exercise-card">
            <div class="exercise-head">
              <div>
                <h3>${escapeHtml(ex.name)}</h3>
                <p>目标 ${ex.sets.length} 组 × ${ex.sets[0]?.reps || 10} ${escapeHtml(ex.unit)}${ex.side ? "（每侧）" : ""}</p>
              </div>
              ${last ? `<span class="exercise-last">上次 ${last.weight > 0 ? `${last.weight}kg × ` : ""}${last.reps}</span>` : `<span class="exercise-last">第一次</span>`}
            </div>
            <div class="set-head"><span>组</span><span>${ex.load ? "重量 kg" : "负重 kg"}</span><span>${ex.unit.includes("秒") ? "秒" : "次数"}</span><span></span></div>
            ${(ex.sets || [])
              .map(
                (set, setIdx) => `<div class="set-row ${set.done ? "done" : ""}">
                  <span class="set-no">${setIdx + 1}</span>
                  <input class="set-input" type="number" inputmode="decimal" min="0" max="500" step="0.5" placeholder="${ex.load ? "kg" : "自重"}" value="${set.weight || ""}" data-ex="${exIdx}" data-set="${setIdx}" data-field="weight" aria-label="第 ${setIdx + 1} 组重量" />
                  <input class="set-input" type="number" inputmode="numeric" min="0" max="1000" placeholder="${ex.unit.includes("秒") ? "秒" : "次"}" value="${set.reps || ""}" data-ex="${exIdx}" data-set="${setIdx}" data-field="reps" aria-label="第 ${setIdx + 1} 组次数" />
                  <button class="set-check" data-action="toggle-set" data-ex="${exIdx}" data-set="${setIdx}" aria-label="${set.done ? "取消完成" : "完成这一组"}">${icon("check")}</button>
                </div>`
              )
              .join("")}
            <div class="exercise-foot">
              <span>${doneCount}/${ex.sets.length} 组完成 · 组间休息 ${ex.rest}s</span>
              <button class="remove-ex" data-action="remove-exercise" data-ex="${exIdx}">移除</button>
            </div>
          </div>`;
        })
        .join("")
    : `<div class="card" style="padding:24px;text-align:center;color:var(--muted);font-size:11.5px">还没有动作。点下面添加第一个。</div>`;

  screen.innerHTML = `<div class="session-shell">
    <div class="session-top">
      <button class="session-close" data-action="close-session" aria-label="暂存并退出">${icon("chevron-left")}</button>
      <div class="session-timer">${icon("clock")}<span id="sessionElapsed">${formatTimer(elapsed)}</span></div>
      <button class="text-btn" style="padding:8px 2px" data-action="discard-session">放弃</button>
    </div>
    <div class="session-kicker">Training in progress</div>
    <h1>${escapeHtml(session.title)}</h1>
    <p class="session-sub">${formatDateCN(session.date, false)} · 点击每组的 ✓ 完成记录，组间会自动计时。</p>
    <div class="session-body">
      ${exercisesHtml}
      <button class="add-exercise" data-action="add-exercise">${icon("plus")}添加动作</button>
    </div>
  </div>
  <div class="session-bottom">
    ${
      restTimer.remaining > 0
        ? `<div class="rest-bar">
            <div class="rest-ico">${icon("clock")}</div>
            <div class="rest-main"><b id="restCountdown">${formatTimer(restTimer.remaining)}</b><span>组间休息 · 调整呼吸</span></div>
            <button class="rest-skip" data-action="skip-rest">跳过</button>
          </div>`
        : ""
    }
    <div class="session-meta-line">
      <span><b>${totals.doneSets}</b> / ${totals.totalSets} 组${totals.volume > 0 ? ` · <b>${totals.volume}</b> kg 容量` : ""}</span>
      <span>${state.targets ? `目标 ${state.targets.calories} kcal` : ""}</span>
    </div>
    <button class="btn btn-primary btn-block" data-action="finish-session">${icon("check")}完成训练</button>
  </div>`;
  screen.scrollTop = savedScroll;
}

function startRest(seconds) {
  const value = Math.max(0, Math.round(seconds || 0));
  if (!value) return;
  restTimer.total = value;
  restTimer.remaining = value;
}

function toggleSet(exIdx, setIdx) {
  const session = state.activeSession;
  if (!session) return;
  const ex = session.exercises[exIdx];
  const set = ex?.sets?.[setIdx];
  if (!set) return;
  const nextDone = !set.done;
  set.done = nextDone;
  if (nextDone) {
    if (!num(set.reps) && ex.sets[0]?.reps) set.reps = ex.sets[0].reps;
    startRest(ex.rest);
  }
  saveState();
  renderSession();
}

function syncSetInput(exIdx, setIdx, field, value) {
  const session = state.activeSession;
  const set = session?.exercises?.[exIdx]?.sets?.[setIdx];
  if (!set) return;
  set[field] = field === "weight" ? Math.max(0, num(value, 0)) : Math.max(0, Math.round(num(value, 0)));
  scheduleSessionSave();
}

let sessionSaveTimer = null;
function scheduleSessionSave() {
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => saveState(), 350);
}

function openAddExerciseSheet() {
  const equip = state.plan?.equipment || state.profile?.equipment || "bodyweight";
  const moves = MOVES[equip] || MOVES.bodyweight;
  const seen = new Set();
  const list = Object.values(moves).filter((m) => {
    if (seen.has(m.name)) return false;
    seen.add(m.name);
    return true;
  });
  openSheet(
    `${sheetHeader("添加动作", "从你的器械库选择，或自定义")}
    <div class="sheet-body">
      <div class="food-list">
        ${list
          .map(
            (m) => `<div class="food-row" data-action="add-exercise-pick" data-name="${escapeHtml(m.name)}" data-sets="${m.sets}" data-reps="${m.reps}" data-unit="${escapeHtml(m.unit)}" data-rest="${m.rest}" data-load="${m.load ? "1" : "0"}" data-side="${m.side ? "1" : "0"}" role="button" tabindex="0">
              <div class="food-row-main"><b>${escapeHtml(m.name)}</b><span>${m.sets} 组 × ${m.reps} ${escapeHtml(m.unit)} · 休息 ${m.rest}s</span></div>
              <span class="food-row-kcal">${icon("plus", "icon-sm")}</span>
            </div>`
          )
          .join("")}
      </div>
      <div class="sheet-subhead">自定义动作</div>
      <form id="customExerciseForm" style="display:flex;gap:7px">
        <input class="input" id="customExerciseName" placeholder="动作名称" maxlength="30" style="flex:1" />
        <button class="btn btn-primary btn-sm" type="submit">添加</button>
      </form>
    </div>`,
    { tall: true }
  );
}

function addExerciseToSession(exercise) {
  if (!state.activeSession) return;
  state.activeSession.exercises.push(exercise);
  saveState();
  closeSheet();
  renderSession();
  showToast("动作已添加");
}

function removeExercise(exIdx) {
  if (!state.activeSession) return;
  const ex = state.activeSession.exercises[exIdx];
  if (!ex) return;
  if (!confirmAction(`移除「${ex.name}」？`)) return;
  state.activeSession.exercises.splice(exIdx, 1);
  saveState();
  renderSession();
}

function openFinishSheet() {
  const session = state.activeSession;
  if (!session) return;
  const totals = sessionTotals(session);
  if (!totals.doneSets) {
    showToast("至少完成一组再结束吧", "error");
    return;
  }
  openSheet(
    `${sheetHeader("完成训练", `${totals.doneSets} 组 · ${totals.volume > 0 ? `${totals.volume} kg 容量 · ` : ""}${formatDuration((Date.now() - new Date(session.startedAt).getTime()) / 1000)}`)}
    <div class="form-stack">
      <div>
        <span class="field-label">今天整体感觉如何？（RPE）</span>
        <div class="rpe-grid" id="finishRpeGrid">
          ${Array.from({ length: 10 }, (_, i) => `<button type="button" class="rpe-btn ${i + 1 === 7 ? "active" : ""}" data-action="finish-rpe" data-rpe="${i + 1}">${i + 1}</button>`).join("")}
        </div>
        <div class="rpe-label"><span>很轻松</span><span>极限</span></div>
      </div>
      <div class="field">
        <label for="finishNotes">备注（选填）</label>
        <textarea class="textarea" id="finishNotes" maxlength="300" placeholder="例如：睡眠一般，深蹲最后一组有点吃力"></textarea>
      </div>
      <p class="field-hint">记录 RPE 是为了下次判断加不加重量，不是用来计算热量。</p>
      <div class="sheet-actions">
        <button class="btn btn-light" data-action="close-sheet">继续训练</button>
        <button class="btn btn-primary" data-action="save-workout">保存训练</button>
      </div>
    </div>`
  );
  finishRpe = 7;
}

let finishRpe = 7;

function saveWorkout() {
  const session = state.activeSession;
  if (!session) return;
  const totals = sessionTotals(session);
  if (!totals.doneSets) {
    showToast("至少完成一组再保存", "error");
    return;
  }
  const day = ensureDay(session.date);
  const durationSec = Math.max(
    60,
    Math.round((Date.now() - new Date(session.startedAt).getTime()) / 1000)
  );
  const workout = {
    id: session.id,
    date: session.date,
    type: "strength",
    title: session.title,
    durationSec,
    rpe: finishRpe,
    notes: $("#finishNotes")?.value.trim() || "",
    exercises: session.exercises.map((ex) => ({
      name: ex.name,
      unit: ex.unit,
      rest: ex.rest,
      sets: ex.sets.map((s) => ({
        weight: num(s.weight),
        reps: num(s.reps),
        done: !!s.done,
      })),
    })),
    startedAt: session.startedAt,
    completedAt: new Date().toISOString(),
  };
  day.workouts.push(workout);
  state.activeSession = null;
  restTimer.remaining = 0;
  saveState();
  closeSheet();
  closeSessionScreen(true);
  renderAll();
  showToast("训练已保存，做得不错");
}

function discardSession() {
  if (!state.activeSession) return;
  if (!confirmAction("放弃这次训练？已完成的组不会保存。")) return;
  state.activeSession = null;
  restTimer.remaining = 0;
  saveState();
  closeSessionScreen(true);
  renderAll();
  showToast("已放弃本次训练");
}

/* ---------------- Cardio / quick training ---------------- */

function openTrainingChoice(date = todayKey()) {
  if (state.activeSession) {
    openSessionScreen();
    return;
  }
  const plan = planForDate(date);
  openSheet(`${sheetHeader("记录训练", formatDateCN(date, false))}
    <div class="choice-list">
      <button class="choice" data-action="start-free" data-date="${date}">
        <span class="choice-radio"></span>
        <span class="choice-main"><b>自由力量训练</b><span>从动作库添加动作，按组记录重量和次数</span></span>
        ${icon("dumbbell")}
      </button>
      <button class="choice" data-action="log-cardio" data-date="${date}">
        <span class="choice-radio"></span>
        <span class="choice-main"><b>记录有氧</b><span>快走、跑步、骑行、HIIT，只记时长和 RPE</span></span>
        ${icon("activity")}
      </button>
      ${
        plan?.type === "strength"
          ? `<button class="choice" data-action="start-today" data-date="${date}">
              <span class="choice-radio"></span>
              <span class="choice-main"><b>开始${date === todayKey() ? "今日" : "当天"}计划 · ${escapeHtml(plan.title)}</b><span>${plan.exercises.length} 个动作 · 约 ${plan.estimatedMin} 分钟</span></span>
              ${icon("play")}
            </button>`
          : ""
      }
    </div>`);
}

function openCardioSheet(date = todayKey()) {
  cardioContext = { date, type: "快走" };
  openSheet(`${sheetHeader("记录有氧", `${formatDateCN(date, false)} · 只记时长和强度`)}
    <form id="cardioForm" class="form-stack">
      <div>
        <span class="field-label">项目</span>
        <div class="chips" id="cardioTypes">
          ${CARDIO_TYPES.map((t) => `<button type="button" class="chip ${t === "快走" ? "active" : ""}" data-action="cardio-type" data-type="${t}">${t}</button>`).join("")}
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="cardioMinutes">时长 <span class="muted">分钟</span></label>
          <input class="input" id="cardioMinutes" type="number" inputmode="numeric" min="1" max="600" value="30" />
        </div>
        <div class="field">
          <label for="cardioRpe">RPE <span class="muted">1–10</span></label>
          <input class="input" id="cardioRpe" type="number" inputmode="numeric" min="1" max="10" value="5" />
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="cardioHr">平均心率 <span class="muted">选填</span></label>
          <input class="input" id="cardioHr" type="number" inputmode="numeric" min="40" max="220" placeholder="手环数据" />
        </div>
        <div class="field">
          <label for="cardioDistance">距离 <span class="muted">km 选填</span></label>
          <input class="input" id="cardioDistance" type="number" inputmode="decimal" min="0" step="0.1" placeholder="例如 3.5" />
        </div>
      </div>
      <div class="field">
        <label for="cardioNotes">备注（选填）</label>
        <textarea class="textarea" id="cardioNotes" maxlength="200" placeholder="今天的状态、路线或感受"></textarea>
      </div>
      <p class="field-hint">平均心率只用来对比同类训练，不用于计算热量。运动消耗不会加回饮食预算。</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-light" data-action="close-sheet">取消</button>
        <button type="submit" class="btn btn-primary">保存有氧</button>
      </div>
    </form>`);
}

let cardioContext = null;

function saveCardioForm() {
  if (!cardioContext) return;
  const minutes = clamp(num($("#cardioMinutes").value, 0), 1, 600);
  const rpe = clamp(num($("#cardioRpe").value, 5), 1, 10);
  const workout = {
    id: uid("cardio"),
    date: cardioContext.date,
    type: "cardio",
    title: cardioContext.type,
    durationSec: Math.round(minutes * 60),
    rpe,
    avgHr: parsedNumOrNull($("#cardioHr").value),
    distance: parsedNumOrNull($("#cardioDistance").value),
    notes: $("#cardioNotes").value.trim(),
    completedAt: new Date().toISOString(),
  };
  ensureDay(cardioContext.date).workouts.push(workout);
  saveState();
  closeSheet();
  renderAll();
  showToast("有氧已记录");
}

function deleteWorkout(id) {
  const day = ensureDay(selectedDate);
  const w = day.workouts.find((x) => x.id === id);
  if (!w) return;
  if (!confirmAction(`删除「${w.title}」这条训练记录？`)) return;
  day.workouts = day.workouts.filter((x) => x.id !== id);
  saveState();
  renderAll();
  showToast("已删除训练记录");
}

/* ---------------- Profile edit ---------------- */

function optionList(map, current) {
  return Object.entries(map)
    .map(([key, val]) => {
      const label = typeof val === "string" ? val : val.label;
      return `<option value="${escapeHtml(key)}" ${String(key) === String(current) ? "selected" : ""}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

function openProfileEditSheet() {
  if (!state.profile) return;
  const p = state.profile;
  const goalOptions = {
    0.25: "温和 · 0.25 kg/周",
    0.5: "标准 · 0.5 kg/周",
    0.75: "较快 · 0.75 kg/周",
  };
  openSheet(`${sheetHeader("身体档案", "修改后会重新计算热量目标和训练计划")}
    <form id="profileForm" class="form-stack">
      <div class="field">
        <label for="pfName">称呼</label>
        <input class="input" id="pfName" maxlength="12" placeholder="选填" value="${escapeHtml(p.name || "")}" />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="pfSex">生理性别</label>
          <select class="select" id="pfSex">
            <option value="female" ${p.sex === "female" ? "selected" : ""}>女性</option>
            <option value="male" ${p.sex === "male" ? "selected" : ""}>男性</option>
          </select>
        </div>
        <div class="field">
          <label for="pfAge">年龄</label>
          <input class="input" id="pfAge" type="number" inputmode="numeric" min="14" max="90" value="${p.age}" />
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="pfHeight">身高 <span class="muted">cm</span></label>
          <input class="input" id="pfHeight" type="number" inputmode="decimal" min="120" max="220" value="${p.height}" />
        </div>
        <div class="field">
          <label for="pfWeight">起始体重 <span class="muted">kg</span></label>
          <input class="input" id="pfWeight" type="number" inputmode="decimal" step="0.1" min="30" max="260" value="${p.weight}" />
        </div>
      </div>
      <div class="field">
        <label for="pfWaist">腰围 <span class="muted">cm · 选填</span></label>
        <input class="input" id="pfWaist" type="number" inputmode="decimal" step="0.1" min="40" max="200" value="${p.waist ?? ""}" />
      </div>
      <div class="field">
        <label for="pfActivity">日常活动水平</label>
        <select class="select" id="pfActivity">${optionList(ACTIVITY_LEVELS, p.activity)}</select>
        <span class="field-hint">包含训练在内的整周平均水平，不确定就选低一档。</span>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="pfGoal">减脂速度</label>
          <select class="select" id="pfGoal">${optionList(goalOptions, p.goal)}</select>
        </div>
        <div class="field">
          <label for="pfDays">每周训练</label>
          <select class="select" id="pfDays">
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${Number(p.trainingDays) === n ? "selected" : ""}>${n} 次</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="field">
        <label for="pfEquip">器械</label>
        <select class="select" id="pfEquip">${optionList(EQUIPMENT_LABELS, p.equipment)}</select>
      </div>
      <div class="field">
        <label for="pfExp">训练经验</label>
        <select class="select" id="pfExp">${optionList(EXPERIENCE_LABELS, p.experience)}</select>
      </div>
      <p class="field-hint">减脂速度会受 TDEE 20% 缺口上限和安全热量下限约束，不会无限压低。</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-light" data-action="close-sheet">取消</button>
        <button type="submit" class="btn btn-primary">保存并重算</button>
      </div>
    </form>`);
}

function saveProfileForm() {
  const p = state.profile;
  if (!p) return;
  const age = Number($("#pfAge").value);
  const height = Number($("#pfHeight").value);
  const weight = Number($("#pfWeight").value);
  if (!age || age < 14 || age > 90 || !height || height < 120 || height > 220 || !weight || weight < 30 || weight > 260) {
    showToast("请检查年龄、身高或体重", "error");
    return;
  }
  const updated = {
    ...p,
    name: $("#pfName").value.trim(),
    sex: $("#pfSex").value,
    age,
    height,
    weight,
    waist: parsedNumOrNull($("#pfWaist").value),
    activity: $("#pfActivity").value,
    goal: Number($("#pfGoal").value),
    trainingDays: Number($("#pfDays").value),
    equipment: $("#pfEquip").value,
    experience: $("#pfExp").value,
    calorieOverride: null,
    updatedAt: new Date().toISOString(),
  };
  state.profile = updated;
  state.targets = computeTargets(updated);
  state.plan = buildPlan(updated);
  saveState();
  closeSheet();
  renderAll();
  showToast("目标已重新计算");
}

/* ---------------- API settings ---------------- */

function openApiSettings() {
  if (chatStreaming) {
    showToast("先等当前回答结束或停止生成", "error");
    return;
  }
  const s = state.settings;
  openSheet(`${sheetHeader("DeepSeek 教练", "使用你自己的 API Key，按量计费")}
    <form id="apiForm" class="form-stack">
      <div class="field">
        <label for="apiKeyInput">API Key</label>
        <div style="display:flex;gap:7px">
          <input class="input" id="apiKeyInput" type="password" placeholder="sk-..." autocomplete="off" spellcheck="false" value="${escapeHtml(s.apiKey || "")}" style="flex:1" />
          <button type="button" class="btn btn-light btn-sm" data-action="toggle-key" style="flex:none">显示</button>
        </div>
        <span class="field-hint">在 <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer" style="color:var(--green-2);text-decoration:underline">DeepSeek 开放平台</a> 创建。Key 只保存在本机浏览器。</span>
      </div>
      <div class="field">
        <label for="apiModel">模型</label>
        <select class="select" id="apiModel">
          <option value="deepseek-chat" ${s.model === "deepseek-chat" ? "selected" : ""}>deepseek-chat · 快，适合日常教练</option>
          <option value="deepseek-reasoner" ${s.model === "deepseek-reasoner" ? "selected" : ""}>deepseek-reasoner · 更慢，适合复杂复盘</option>
        </select>
      </div>
      <div class="field">
        <label for="apiBase">接口地址</label>
        <input class="input" id="apiBase" value="${escapeHtml(s.baseUrl || "https://api.deepseek.com")}" spellcheck="false" />
        <span class="field-hint">一般不用改。如果你使用代理，填代理的根地址即可。</span>
      </div>
      <div id="apiTestStatus" class="field-hint"></div>
      <p class="field-hint">纯前端直连意味着 Key 会存在浏览器里。不要把这个页面部署成公开服务，也不要把带 Key 的设备借给别人。</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-light" data-action="test-api">测试连接</button>
        <button type="submit" class="btn btn-primary">保存</button>
      </div>
    </form>
    <div class="sheet-actions" style="padding-top:4px">
      <button class="btn btn-ghost btn-sm" data-action="clear-chat">${icon("trash")}清空教练对话</button>
    </div>`);
}

function apiEndpoint(path) {
  let base = String(state.settings.baseUrl || "https://api.deepseek.com").trim();
  base = base.replace(/\/+$/, "");
  if (base.endsWith("/chat/completions")) base = base.slice(0, -"/chat/completions".length);
  if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
  return `${base}${path}`;
}

function readApiForm() {
  return {
    apiKey: $("#apiKeyInput").value.trim(),
    model: $("#apiModel").value,
    baseUrl: $("#apiBase").value.trim() || "https://api.deepseek.com",
  };
}

function saveApiForm() {
  const values = readApiForm();
  if (values.apiKey && !values.apiKey.startsWith("sk-")) {
    showToast("DeepSeek Key 通常以 sk- 开头", "error");
    return;
  }
  state.settings = { ...state.settings, ...values };
  saveState();
  closeSheet();
  renderCoach();
  renderProfile();
  switchView(currentView);
  showToast(values.apiKey ? "教练已连接" : "已清除 API Key");
}

async function testApiConnection() {
  const values = readApiForm();
  const status = $("#apiTestStatus");
  if (!values.apiKey) {
    status.innerHTML = `<span style="color:var(--red)">先填写 API Key</span>`;
    return;
  }
  status.innerHTML = `<span class="loading-line" style="padding:0"><span class="spinner"></span>正在测试…</span>`;
  let endpoint = values.baseUrl.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(endpoint)) endpoint = `https://${endpoint}`;
  if (endpoint.endsWith("/chat/completions")) endpoint = endpoint.slice(0, -"/chat/completions".length);
  try {
    const res = await fetch(`${endpoint}/models`, {
      headers: { Authorization: `Bearer ${values.apiKey}` },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status} ${text.slice(0, 80)}`);
    }
    const data = await res.json();
    const models = (data.data || []).map((m) => m.id).slice(0, 4).join("、");
    status.innerHTML = `<span style="color:var(--green-2)">连接成功${models ? ` · ${escapeHtml(models)}` : ""}</span>`;
  } catch (err) {
    status.innerHTML = `<span style="color:var(--red)">连接失败：${escapeHtml(err.message || "网络错误")}</span>`;
  }
}

function toggleKeyVisibility() {
  const input = $("#apiKeyInput");
  if (!input) return;
  input.type = input.type === "password" ? "text" : "password";
  const btn = document.querySelector('[data-action="toggle-key"]');
  if (btn) btn.textContent = input.type === "password" ? "显示" : "隐藏";
}

function clearChat() {
  if (!state.chat.length) {
    showToast("还没有对话");
    return;
  }
  if (!confirmAction("清空教练对话？身体和训练记录不会受影响。")) return;
  state.chat = [];
  saveState();
  closeSheet();
  renderCoach();
  switchView("coach");
  showToast("对话已清空");
}

/* ---------------- DeepSeek chat ---------------- */

function apiErrorText(err) {
  if (!err) return "请求失败，请稍后重试。";
  if (err.name === "AbortError") return "已停止生成。";
  if (err.status === 401) return "API Key 无效或已过期，请到设置里检查。";
  if (err.status === 402) return "DeepSeek 账户余额不足，请充值后再试。";
  if (err.status === 429) return "请求太频繁，等几十秒再试。";
  if (err.status === 400) return `请求参数有问题：${err.message || "请检查模型或接口地址"}`;
  if (err.status >= 500) return "DeepSeek 服务暂时不稳定，稍后再试。";
  if (err instanceof TypeError) return "网络请求失败。请确认网络正常，接口地址可访问。";
  return err.message || "请求失败，请稍后再试。";
}

async function streamDeepSeek(messages, onDelta, signal) {
  const response = await fetch(apiEndpoint("/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${state.settings.apiKey}`,
    },
    body: JSON.stringify({
      model: state.settings.model,
      messages,
      stream: true,
      max_tokens: 900,
      ...(state.settings.model === "deepseek-reasoner" ? {} : { temperature: 0.55 }),
    }),
    signal,
  });

  if (!response.ok) {
    const raw = await response.text();
    let msg = raw;
    try {
      const json = JSON.parse(raw);
      msg = json.error?.message || json.message || raw;
    } catch (_) {
      /* ignore */
    }
    const err = new Error(msg);
    err.status = response.status;
    throw err;
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const json = await response.json();
    const content = json.choices?.[0]?.message?.content || "";
    if (content) onDelta(content);
    return;
  }

  if (!response.body || !response.body.getReader) {
    const text = await response.text();
    try {
      const json = JSON.parse(text);
      const content = json.choices?.[0]?.message?.content || "";
      if (content) onDelta(content);
      return;
    } catch (_) {
      if (text) onDelta(text);
      return;
    }
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      let line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      line = line.replace(/\r$/, "").trim();
      if (!line || !line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data);
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) onDelta(delta);
      } catch (_) {
        /* ignore malformed keep-alive */
      }
    }
  }
}

function buildChatMessages() {
  const system = `${COACH_SYSTEM_PROMPT}\n\n以下是用户当下的数据摘要，请结合它回答，但不要逐条复述：\n${buildCoachContext()}`;
  const history = state.chat
    .filter((m) => !m.error && !m.streaming && m.content && (m.role === "user" || m.role === "assistant"))
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));
  return [{ role: "system", content: system }, ...history];
}

function setChatBusy(busy) {
  chatStreaming = busy;
  const input = $("#chatInput");
  if (input) input.disabled = busy;
  const quick = $("#chatQuick");
  if (quick) {
    quick.style.opacity = busy ? "0.45" : "";
    quick.style.pointerEvents = busy ? "none" : "";
  }
  updateSendButton();
}

function updateStreamingBubble(id, content) {
  const msgEl = document.querySelector(`[data-msg-id="${id}"]`);
  if (!msgEl) return;
  const bubble = msgEl.querySelector(".bubble");
  if (!bubble) return;
  let contentEl = bubble.querySelector(".bubble-content");
  if (!contentEl) {
    bubble.innerHTML = `<div class="bubble-content"></div>`;
    contentEl = bubble.querySelector(".bubble-content");
  }
  contentEl.innerHTML = formatMarkdown(content);
}

async function sendChatMessage(textOverride = "") {
  if (!state.profile) return;
  if (!state.settings.apiKey) {
    openApiSettings();
    return;
  }
  if (chatStreaming) return;
  const input = $("#chatInput");
  const text = String(textOverride || input?.value || "").trim();
  if (!text) return;
  if (text.length > 1200) {
    showToast("一次最多 1200 字", "error");
    return;
  }
  if (input) {
    input.value = "";
    input.style.height = "auto";
  }

  const userMessage = { id: uid("msg"), role: "user", content: text, ts: Date.now() };
  state.chat.push(userMessage);
  const messages = buildChatMessages();
  const assistant = { id: uid("msg"), role: "assistant", content: "", ts: Date.now(), streaming: true };
  state.chat.push(assistant);
  saveState();

  setChatBusy(true);
  chatAbort = new AbortController();
  renderCoach();
  requestAnimationFrame(() => scrollChatBottom());

  try {
    await streamDeepSeek(
      messages,
      (delta) => {
        assistant.content += delta;
        updateStreamingBubble(assistant.id, assistant.content);
        scrollChatBottom(false);
      },
      chatAbort.signal
    );
    assistant.streaming = false;
    assistant.ts = Date.now();
    if (!assistant.content.trim()) {
      assistant.content = "我这会儿没有生成有效内容，再问我一次？";
      assistant.error = true;
    }
  } catch (err) {
    assistant.streaming = false;
    assistant.ts = Date.now();
    if (err.name === "AbortError") {
      if (assistant.content.trim()) {
        assistant.content += "\n\n（已停止）";
      } else {
        state.chat = state.chat.filter((m) => m.id !== assistant.id);
      }
    } else {
      assistant.content = apiErrorText(err);
      assistant.error = true;
    }
  } finally {
    chatStreaming = false;
    chatAbort = null;
    state.chat = state.chat.filter((m) => !(m.role === "assistant" && m.streaming && !m.content));
    if (state.chat.length > 80) state.chat = state.chat.slice(-80);
    saveState();
    setChatBusy(false);
    renderCoach();
    requestAnimationFrame(() => scrollChatBottom());
  }
}

function stopChatGeneration() {
  if (!chatStreaming || !chatAbort) return;
  chatAbort.abort();
}

/* ---------------- Actions ---------------- */

function changeSelectedDate(delta) {
  const next = addDaysKey(selectedDate, delta);
  if (next > todayKey()) return;
  selectedDate = next;
  renderLog();
}

function confirmImport() {
  if (!pendingImport) return;
  try {
    state = mergeState(pendingImport);
    state.version = APP_VERSION;
    if (state.profile && !state.targets) state.targets = computeTargets(state.profile);
    if (state.profile && !state.plan) state.plan = buildPlan(state.profile);
    pendingImport = null;
    applyTheme(state.settings.theme);
    saveState();
    closeSheet();
    hideOnboarding();
    renderAll();
    switchView("today");
    showToast("备份已导入");
  } catch (err) {
    showToast("导入失败，数据格式不兼容", "error");
  }
}

function handleAction(action, el) {
  switch (action) {
    case "profile":
      switchView("profile");
      break;
    case "switch-view":
      switchView(el.dataset.view || "today");
      break;
    case "date-prev":
      changeSelectedDate(-1);
      break;
    case "date-next":
      changeSelectedDate(1);
      break;
    case "quick-food":
      openFoodPicker(currentMealKey(), todayKey());
      break;
    case "quick-training": {
      if (state.activeSession) {
        openSessionScreen();
        break;
      }
      const plan = planForToday();
      if (plan?.type === "strength") startSessionFromPlan(plan, todayKey());
      else openTrainingChoice(todayKey());
      break;
    }
    case "body-log":
      openBodySheet(el.dataset.date || selectedDate, el.dataset.focus || "");
      break;
    case "add-food":
      openFoodPicker(el.dataset.meal || currentMealKey(), el.dataset.date || selectedDate);
      break;
    case "delete-food":
      deleteFoodItem(el.dataset.meal, el.dataset.id);
      break;
    case "edit-food": {
      const day = ensureDay(selectedDate);
      const item = (day.meals[el.dataset.meal] || []).find((it) => it.id === el.dataset.id);
      if (!item) break;
      const grams = num(item.grams, 100) || 100;
      const food = {
        id: item.foodId || item.id,
        name: item.name,
        cat: "recent",
        kcal: item.kcal100 ?? round((num(item.kcal) / grams) * 100, 1),
        p: item.p100 ?? round((num(item.p) / grams) * 100, 1),
        c: item.c100 ?? round((num(item.c) / grams) * 100, 1),
        f: item.f100 ?? round((num(item.f) / grams) * 100, 1),
        unit: item.unitLabel ? { label: item.unitLabel, grams } : null,
      };
      openAmountSheet(food, el.dataset.meal, selectedDate, item.id);
      break;
    }
    case "quick-water":
      break;
    case "water-add": {
      const input = $("#bodyWater");
      if (input) input.value = Math.max(0, num(input.value, 0) + num(el.dataset.add, 0));
      break;
    }
    case "start-today": {
      const date = el.dataset.date || todayKey();
      const plan = planForDate(date);
      closeSheet();
      if (plan?.type === "strength") startSessionFromPlan(plan, date);
      else startFreeSession(date);
      break;
    }
    case "start-free":
      closeSheet();
      startFreeSession(el.dataset.date || todayKey());
      break;
    case "resume-session":
      openSessionScreen();
      break;
    case "close-session":
      closeSessionScreen();
      renderToday();
      showToast("训练已暂存，可在今日页继续");
      break;
    case "discard-session":
      discardSession();
      break;
    case "add-exercise":
      openAddExerciseSheet();
      break;
    case "add-exercise-pick": {
      const move = {
        name: el.dataset.name,
        sets: num(el.dataset.sets, 3),
        reps: num(el.dataset.reps, 10),
        unit: el.dataset.unit || "次",
        rest: num(el.dataset.rest, 75),
        load: el.dataset.load === "1",
        side: el.dataset.side === "1",
      };
      addExerciseToSession(createExerciseFromMove(move));
      break;
    }
    case "remove-exercise":
      removeExercise(Number(el.dataset.ex));
      break;
    case "toggle-set":
      toggleSet(Number(el.dataset.ex), Number(el.dataset.set));
      break;
    case "skip-rest":
      restTimer.remaining = 0;
      renderSession();
      break;
    case "finish-session":
      openFinishSheet();
      break;
    case "finish-rpe":
      finishRpe = Number(el.dataset.rpe);
      $$("#finishRpeGrid .rpe-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.rpe) === finishRpe);
      });
      break;
    case "save-workout":
      saveWorkout();
      break;
    case "log-cardio":
      closeSheet();
      openCardioSheet(el.dataset.date || todayKey());
      break;
    case "cardio-type":
      if (cardioContext) cardioContext.type = el.dataset.type;
      $$("#cardioTypes .chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.type === el.dataset.type);
      });
      break;
    case "add-workout":
      openTrainingChoice(selectedDate);
      break;
    case "delete-workout":
      deleteWorkout(el.dataset.id);
      break;
    case "open-coach":
      switchView("coach");
      break;
    case "coach-review":
      switchView("coach");
      if (!state.settings.apiKey) {
        openApiSettings();
        break;
      }
      if (chatStreaming) {
        showToast("教练正在回复，稍等一下");
        break;
      }
      setTimeout(() => {
        sendChatMessage("帮我复盘这周的饮食和训练。结合我的体重趋势、蛋白质、训练完成度和睡眠，只给一个最重要的调整，并说明为什么。");
      }, 80);
      break;
    case "api-settings":
      openApiSettings();
      break;
    case "edit-profile":
      openProfileEditSheet();
      break;
    case "set-theme":
      setTheme(el.dataset.theme);
      break;
    case "adjust-calories": {
      const t = state.targets;
      if (!t || !state.profile) break;
      const current = state.profile.calorieOverride || t.calories;
      const next = Math.round((current + Number(el.dataset.delta || 0)) / 10) * 10;
      const bounded = clamp(next, t.floor, Math.round(t.tdee / 10) * 10);
      if (bounded === current) {
        showToast(bounded <= t.floor ? "已到安全下限" : "已到估算维持热量");
        break;
      }
      state.profile.calorieOverride = bounded;
      state.targets = computeTargets(state.profile);
      saveState();
      renderAll();
      showToast(`每日目标调整为 ${state.targets.calories} kcal`);
      break;
    }
    case "reset-calories":
      if (!state.profile) break;
      state.profile.calorieOverride = null;
      state.targets = computeTargets(state.profile);
      saveState();
      renderAll();
      showToast("已恢复公式计算的目标");
      break;
    case "export-data":
      exportData();
      break;
    case "import-data":
      importData();
      break;
    case "clear-data":
      clearData();
      break;
    case "confirm-import":
      confirmImport();
      break;
    case "close-sheet":
      closeSheet();
      break;
    case "back-to-food-list":
      openFoodPicker(foodPicker.meal, foodPicker.date);
      break;
    case "food-cat": {
      foodPicker.cat = el.dataset.cat;
      $$("#foodCats .cat-chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.cat === foodPicker.cat);
      });
      renderFoodList();
      break;
    }
    case "pick-food": {
      const food = findFood(el.dataset.id);
      if (food) openAmountSheet(food, foodPicker.meal, foodPicker.date);
      else showToast("这条食物来自旧记录，试试手动输入", "error");
      break;
    }
    case "star-food": {
      const id = el.dataset.id;
      if (state.favorites.includes(id)) state.favorites = state.favorites.filter((x) => x !== id);
      else state.favorites.push(id);
      saveState();
      renderFoodList();
      break;
    }
    case "manual-food":
      openManualFood(foodPicker.meal, foodPicker.date);
      break;
    case "amount-preset": {
      const input = $("#amountGrams");
      if (input) {
        input.value = el.dataset.grams;
        updateAmountNumbers();
      }
      break;
    }
    case "amount-meal":
      if (amountContext) amountContext.meal = el.dataset.meal;
      $$("#amountMeals button").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.meal === el.dataset.meal);
      });
      break;
    case "delete-custom-food": {
      if (!confirmAction("从常用食物中删除？已经记录的餐次不会受影响。")) break;
      state.customFoods = state.customFoods.filter((f) => f.id !== el.dataset.id);
      state.favorites = state.favorites.filter((id) => id !== el.dataset.id);
      saveState();
      closeSheet();
      renderAll();
      openFoodPicker(foodPicker.meal, foodPicker.date);
      showToast("已从我的食物中删除");
      break;
    }
    case "delete-amount": {
      if (!amountContext) break;
      const day = ensureDay(amountContext.date);
      MEALS.forEach((m) => {
        day.meals[m.key] = (day.meals[m.key] || []).filter((it) => it.id !== amountContext.itemId);
      });
      saveState();
      closeSheet();
      renderAll();
      showToast("已删除记录");
      break;
    }
    case "test-api":
      testApiConnection();
      break;
    case "toggle-key":
      toggleKeyVisibility();
      break;
    case "clear-chat":
      clearChat();
      break;
    case "send-chat":
      if (chatStreaming) stopChatGeneration();
      else sendChatMessage();
      break;
    default:
      break;
  }
}

function setupEvents() {
  document.addEventListener("click", (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (actionEl) {
      if (actionEl.tagName === "BUTTON" && actionEl.type !== "submit" && !actionEl.closest("form")) {
        e.preventDefault();
      }
      handleAction(actionEl.dataset.action, actionEl);
      return;
    }

    const quickEl = e.target.closest("[data-quick]");
    if (quickEl) {
      if (chatStreaming) return;
      switchView("coach");
      sendChatMessage(quickEl.dataset.quick);
      return;
    }

    const tabEl = e.target.closest(".tab[data-view]");
    if (tabEl) {
      switchView(tabEl.dataset.view);
      return;
    }

    const sexEl = e.target.closest("[data-sex]");
    if (sexEl) {
      onboardingDraft.sex = sexEl.dataset.sex;
      $$("#onbSex button").forEach((btn) => btn.classList.toggle("active", btn.dataset.sex === onboardingDraft.sex));
      updateOnbPreview();
      return;
    }

    const activityEl = e.target.closest("[data-activity]");
    if (activityEl) {
      onboardingDraft.activity = activityEl.dataset.activity;
      $$("#onbActivity .onb-choice").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.activity === onboardingDraft.activity)
      );
      updateOnbPreview();
      return;
    }

    const goalEl = e.target.closest("[data-goal]");
    if (goalEl) {
      onboardingDraft.goal = Number(goalEl.dataset.goal);
      $$("#onbGoal .onb-choice").forEach((btn) =>
        btn.classList.toggle("active", Number(btn.dataset.goal) === Number(onboardingDraft.goal))
      );
      updateOnbPreview();
      return;
    }

    const equipEl = e.target.closest("[data-equip]");
    if (equipEl) {
      onboardingDraft.equipment = equipEl.dataset.equip;
      $$("#onbEquip .onb-chip").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.equip === onboardingDraft.equipment)
      );
      updateOnbPreview();
      return;
    }

    const expEl = e.target.closest("[data-exp]");
    if (expEl) {
      onboardingDraft.experience = expEl.dataset.exp;
      $$("#onbExp .onb-chip").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.exp === onboardingDraft.experience)
      );
      return;
    }

    const daysEl = e.target.closest("[data-onb-days]");
    if (daysEl) {
      onboardingDraft.trainingDays = clamp(
        num(onboardingDraft.trainingDays, 3) + num(daysEl.dataset.onbDays, 0),
        1,
        5
      );
      $("#onbDays").textContent = onboardingDraft.trainingDays;
      updateOnbPreview();
      return;
    }

    if (e.target.closest("#onbBack")) {
      if (onboardingStep > 1) {
        onboardingStep -= 1;
        renderOnbStep();
      }
      return;
    }

    if (e.target.closest("#onbNext")) {
      if (onboardingStep < 3) {
        if (!validateOnbStep(onboardingStep)) return;
        onboardingStep += 1;
        renderOnbStep();
      } else {
        finishOnboarding();
      }
    }
  });

  document.addEventListener("submit", (e) => {
    const id = e.target.id;
    if (!id) return;
    const formIds = [
      "bodyForm",
      "amountForm",
      "manualFoodForm",
      "profileForm",
      "apiForm",
      "cardioForm",
      "customExerciseForm",
    ];
    if (!formIds.includes(id)) return;
    e.preventDefault();
    if (id === "bodyForm") saveBodyForm();
    if (id === "amountForm") saveAmountForm();
    if (id === "manualFoodForm") saveManualFoodForm();
    if (id === "profileForm") saveProfileForm();
    if (id === "apiForm") saveApiForm();
    if (id === "cardioForm") saveCardioForm();
    if (id === "customExerciseForm") {
      const input = $("#customExerciseName");
      const name = input?.value.trim();
      if (!name) {
        showToast("先填动作名称", "error");
        return;
      }
      addExerciseToSession(
        createExerciseFromMove({ name, sets: 3, reps: 10, unit: "次", rest: 75, load: true })
      );
    }
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "amountGrams") {
      updateAmountNumbers();
      return;
    }
    if (t.dataset && t.dataset.ex != null && t.dataset.set != null && t.dataset.field) {
      syncSetInput(Number(t.dataset.ex), Number(t.dataset.set), t.dataset.field, t.value);
      return;
    }
    if (t.id === "chatInput") {
      t.style.height = "auto";
      t.style.height = `${Math.min(104, t.scrollHeight)}px`;
      return;
    }
    if (t.closest("#onboarding")) {
      updateOnbPreview();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const overlay = $("#overlay");
      if (overlay && !overlay.hidden) {
        closeSheet();
        e.preventDefault();
        return;
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && currentView === "coach") {
      e.preventDefault();
      if (!chatStreaming) sendChatMessage();
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.('[role="button"][data-action]')) {
      e.preventDefault();
      handleAction(e.target.dataset.action, e.target);
    }
  });

  const overlay = $("#overlay");
  if (overlay) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeSheet();
    });
  }

  const chatInput = $("#chatInput");
  if (chatInput) {
    chatInput.addEventListener("focus", () => {
      setTimeout(adjustComposerForKeyboard, 80);
    });
    chatInput.addEventListener("blur", () => {
      document.body.classList.remove("kb-open");
      const wrap = $("#composerWrap");
      if (wrap) wrap.style.bottom = "";
    });
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", adjustComposerForKeyboard);
    window.visualViewport.addEventListener("scroll", adjustComposerForKeyboard);
  }
  window.addEventListener("resize", adjustComposerForKeyboard);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (state.activeSession) saveState();
    }
  });
}

function adjustComposerForKeyboard() {
  const wrap = $("#composerWrap");
  if (!wrap || currentView !== "coach") return;
  const vv = window.visualViewport;
  if (!vv) return;
  const keyboard = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  const open = keyboard > 110 && document.activeElement?.id === "chatInput";
  document.body.classList.toggle("kb-open", open);
  wrap.style.bottom = open ? `${keyboard + 10}px` : "";
  if (open) requestAnimationFrame(() => scrollChatBottom(false, true));
}

/* ---------------- Boot ---------------- */

function boot() {
  state = loadState();
  applyTheme(state.settings.theme);
  setupEvents();
  if (state.profile) {
    if (!state.targets) state.targets = computeTargets(state.profile);
    if (!state.plan) state.plan = buildPlan(state.profile);
    hideOnboarding();
    renderAll();
    switchView("today");
    if (state.activeSession) {
      setTimeout(() => showToast("有一节训练还没结束，可在今日页继续"), 700);
    }
  } else {
    showOnboarding();
  }
  syncBodyLock();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
