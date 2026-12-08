// ── Zielbasierte Progression ──────────────────────────────────────────
// Leitet aus Profil (Ziel, Erfahrung, Geschlecht) und Körpergewicht ein
// Trainingsprogramm ab: Wiederholungsbereiche, Sätze, Pausen, Steigerungsregeln,
// Deload-Rhythmus und Startgewichte. Alles reine Funktionen (testbar).
import { exerciseInfo } from '../data/exercises'
import { isoDate, startOfWeek } from './date'
import { fmtKg, round, type ExerciseSession, type Suggestion } from './training'
import type { AppSettings, BodyMetric, RoutineExercise, Workout } from './types'

export type GoalKey = 'hypertrophy' | 'strength' | 'fatloss' | 'endurance' | 'health'
export type LevelKey = 'beginner' | 'intermediate' | 'advanced'

interface GoalSpec {
  label: string
  compound: { reps: [number, number]; rest: number }
  isolation: { reps: [number, number]; rest: number }
  sets: Record<LevelKey, number>
  rir: string
  maxRpe: number
  startFactor: number
  focus: string
}

const GOALS: Record<GoalKey, GoalSpec> = {
  hypertrophy: {
    label: 'Muskelaufbau',
    compound: { reps: [6, 10], rest: 120 },
    isolation: { reps: [10, 15], rest: 75 },
    sets: { beginner: 3, intermediate: 4, advanced: 4 },
    rir: '1–2',
    maxRpe: 9,
    startFactor: 1,
    focus: 'Mehr Wiederholungen, dann mehr Gewicht – nah ans Muskelversagen (1–2 Wdh. Reserve).',
  },
  strength: {
    label: 'Kraft',
    compound: { reps: [3, 6], rest: 180 },
    isolation: { reps: [8, 12], rest: 90 },
    sets: { beginner: 3, intermediate: 4, advanced: 5 },
    rir: '2',
    maxRpe: 9,
    startFactor: 1.1,
    focus: 'Schwere Grundübungen mit wenigen Wiederholungen und langen Pausen, Technik vor Gewicht.',
  },
  fatloss: {
    label: 'Abnehmen',
    compound: { reps: [6, 10], rest: 90 },
    isolation: { reps: [10, 15], rest: 60 },
    sets: { beginner: 3, intermediate: 3, advanced: 4 },
    rir: '2',
    maxRpe: 8.5,
    startFactor: 0.9,
    focus: 'Kraft im Kaloriendefizit halten – Gewicht nur steigern, wenn es sich gut anfühlt.',
  },
  endurance: {
    label: 'Ausdauer',
    compound: { reps: [12, 15], rest: 60 },
    isolation: { reps: [15, 20], rest: 45 },
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    rir: '2–3',
    maxRpe: 8,
    startFactor: 0.75,
    focus: 'Viele Wiederholungen mit kurzen Pausen – erst Wiederholungen, dann Gewicht.',
  },
  health: {
    label: 'Fitness & Gesundheit',
    compound: { reps: [8, 12], rest: 90 },
    isolation: { reps: [12, 15], rest: 60 },
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    rir: '2–3',
    maxRpe: 8,
    startFactor: 0.9,
    focus: 'Saubere Technik und stetige, moderate Steigerung ohne Ausbelastung.',
  },
}

const LEVELS: Record<LevelKey, { label: string; advanceAt: 'mid' | 'top'; deloadEvery: number | null; startFactor: number; rule: string }> = {
  beginner: { label: 'Anfänger', advanceAt: 'mid', deloadEvery: null, startFactor: 1, rule: 'Schnelle Steigerung: Gewicht hoch, sobald alle Sätze die Mitte des Bereichs schaffen.' },
  intermediate: { label: 'Fortgeschritten', advanceAt: 'top', deloadEvery: 6, startFactor: 1.35, rule: 'Doppelte Progression: erst bis zum oberen Ende des Bereichs, dann Gewicht hoch.' },
  advanced: { label: 'Profi', advanceAt: 'top', deloadEvery: 5, startFactor: 1.7, rule: 'Doppelte Progression mit RPE-Kontrolle und kleinen Gewichtssprüngen.' },
}

export interface Program {
  goal: GoalKey
  level: LevelKey
  goalLabel: string
  levelLabel: string
  configured: boolean
  compound: { reps: [number, number]; rest: number }
  isolation: { reps: [number, number]; rest: number }
  sets: number
  rir: string
  maxRpe: number
  advanceAt: 'mid' | 'top'
  deloadEvery: number | null
  increment: number
  bodyweight: number | null
  sex: 'm' | 'w' | null
  startFactor: number
  focus: string
  rule: string
}

const goalKey = (g: string | null): GoalKey =>
  g === 'Kraft' ? 'strength' : g === 'Abnehmen' ? 'fatloss' : g === 'Ausdauer' ? 'endurance' : g === 'Fitness & Gesundheit' ? 'health' : 'hypertrophy'
const levelKey = (l: string | null): LevelKey => (l === 'Fortgeschritten' ? 'intermediate' : l === 'Profi' ? 'advanced' : 'beginner')

export function latestBodyweight(metrics: BodyMetric[]): number | null {
  const w = metrics.filter((m) => m.weight != null && +m.weight > 0).sort((a, b) => b.measured_at.localeCompare(a.measured_at))[0]
  return w ? +w.weight! : null
}

export function buildProgram(s: Pick<AppSettings, 'goal' | 'level' | 'sex' | 'weight_increment'>, bodyweight: number | null): Program {
  const goal = goalKey(s.goal)
  const level = levelKey(s.level)
  const G = GOALS[goal]
  const L = LEVELS[level]
  return {
    goal,
    level,
    goalLabel: G.label,
    levelLabel: L.label,
    configured: !!s.goal && !!s.level,
    compound: G.compound,
    isolation: G.isolation,
    sets: G.sets[level],
    rir: G.rir,
    maxRpe: level === 'advanced' ? Math.min(G.maxRpe, 8.5) : G.maxRpe,
    advanceAt: L.advanceAt,
    deloadEvery: goal === 'endurance' || goal === 'health' ? (L.deloadEvery ? L.deloadEvery + 2 : null) : L.deloadEvery,
    increment: +s.weight_increment || 2.5,
    bodyweight,
    sex: s.sex === 'm' || s.sex === 'w' ? s.sex : null,
    startFactor: G.startFactor * L.startFactor * (s.sex === 'w' ? 0.65 : 1),
    focus: G.focus,
    rule: L.rule,
  }
}

const DUMBBELL = /kurzhantel|dumbbell|\bkh\b/i
const isLower = (name: string) => {
  const i = exerciseInfo(name)
  return i.compound && i.primary.some((m) => m === 'quads' || m === 'hamstrings' || m === 'glutes')
}

/** Empfohlener Bereich, Sätze und Pause einer Übung für dieses Programm */
export function prescriptionFor(name: string, p: Program) {
  const c = exerciseInfo(name).compound
  const spec = c ? p.compound : p.isolation
  return { sets: c ? p.sets : Math.max(2, p.sets - 1), repsMin: spec.reps[0], repsMax: spec.reps[1], rest: spec.rest, compound: c }
}

/** Gewichtssprung je Übung: Beine/Hüfte größer, Kurzhanteln 2 kg, Profis kleiner */
export function stepFor(name: string, p: Program) {
  if (DUMBBELL.test(name)) return 2
  const base = p.level === 'beginner' ? Math.max(2.5, p.increment) : p.increment
  const lower = isLower(name)
  let step = lower && p.level !== 'advanced' ? base * 2 : base
  if (p.goal === 'fatloss' || p.goal === 'health') step = Math.max(p.increment, step / 2)
  return step
}

// Arbeitsgewicht (≈ 8–10 Wdh., Anfänger, Mann) relativ zum Körpergewicht
const START_RATIOS: [RegExp, number][] = [
  [/rumän|romanian|rdl|gestreckt/i, 0.5],
  [/kreuzheb|deadlift/i, 0.7],
  [/kniebeug|squat/i, 0.6],
  [/beinpresse|leg press/i, 1.0],
  [/hip thrust|glute bridge/i, 0.6],
  [/bankdr|bench/i, 0.5],
  [/schulterdr|military|overhead|nackendr/i, 0.3],
  [/rudern|row/i, 0.4],
  [/latzug|pulldown|lat pull/i, 0.45],
  [/beinstreck|leg ext|beinbeug|leg curl/i, 0.25],
  [/seitheb|lateral|frontheb/i, 0.05],
  [/fliegend|butterfly|fly|crossover/i, 0.2],
  [/curl/i, 0.15],
  [/trizeps|pushdown|skull|french|dips am/i, 0.18],
  [/wade|calf/i, 0.5],
]
const BODYWEIGHT = /klimmz|pull.?up|chin.?up|liegestütz|push.?up|^dips|plank|crunch|sit.?up|burpee|hängend|beinheben|muscle.?up/i

/** Geschätztes Startgewicht aus Körpergewicht (0 = Körpergewichtsübung / unbekannt) */
export function startWeight(name: string, p: Program): number {
  if (!p.bodyweight || BODYWEIGHT.test(name)) return 0
  const info = exerciseInfo(name)
  let ratio = START_RATIOS.find(([re]) => re.test(name))?.[1] ?? (info.compound ? 0.3 : 0.12)
  const db = DUMBBELL.test(name)
  if (db && ratio >= 0.3) ratio *= 0.4 // pro Hand
  const kg = p.bodyweight * ratio * p.startFactor
  const step = db ? 2 : 2.5
  return Math.max(step, round(kg, step))
}

// ── Deload-Rhythmus ──────────────────────────────────────────────────
/** Aktuelle Woche im Trainingsblock (1…n). Eine Pause ≥ 2 Wochen startet den Block neu. */
export function blockWeek(workouts: Pick<Workout, 'started_at'>[], every: number | null, now = new Date()) {
  if (!every) return { week: 0, of: 0, deload: false }
  const weeks = new Set(workouts.map((w) => isoDate(startOfWeek(new Date(w.started_at)))))
  let streak = 0
  let gap = 0
  for (let i = 1; i < 104; i++) {
    if (weeks.has(isoDate(startOfWeek(now, -i)))) {
      streak++
      gap = 0
    } else if (++gap >= 2) break
  }
  const week = (streak % every) + 1
  return { week, of: every, deload: week === every }
}

// ── Nächstes Ziel ────────────────────────────────────────────────────
export interface Target extends Suggestion {
  sets: number
  repsMin: number
  repsMax: number
  rir: string
}

export function nextTarget(
  name: string,
  target: Pick<RoutineExercise, 'reps_min' | 'reps_max' | 'weight' | 'sets'> | null,
  hist: ExerciseSession[],
  p: Program,
  deload = false,
): Target {
  const rx = prescriptionFor(name, p)
  const repsMin = target?.reps_min ?? rx.repsMin
  const repsMax = Math.max(repsMin, target?.reps_max ?? rx.repsMax)
  const sets = target?.sets ?? rx.sets
  const step = stepFor(name, p)
  const base = { sets, repsMin, repsMax, rir: p.rir }
  const real = hist.filter((h) => h.sets.length)
  const last = real[0]

  if (!last) {
    const w = +(target?.weight ?? 0) || startWeight(name, p)
    const fromBw = !(+(target?.weight ?? 0)) && w > 0
    return { ...base, weight: w, reps: repsMin, trend: 'new', reason: fromBw ? `Startgewicht aus ${fmtKg(p.bodyweight!)} kg Körpergewicht – Technik zuerst` : 'Erste Einheit – starte konservativ' }
  }

  const work = last.sets
  const top = Math.max(...work.map((s) => s.weight))
  const atTop = work.filter((s) => s.weight === top)
  const minReps = Math.min(...atTop.map((s) => s.reps))
  const maxReps = Math.max(...work.map((s) => s.reps))
  const rpes = atTop.map((s) => s.rpe).filter((x): x is number => x != null)
  const maxRpe = rpes.length ? Math.max(...rpes) : null

  if (deload) {
    return { ...base, sets: Math.max(2, sets - 1), weight: top ? round(top * 0.9, step === 2 ? 2 : 2.5) : 0, reps: repsMin, trend: 'down', reason: 'Deload-Woche: ~10 % leichter, 1 Satz weniger – Erholung für den nächsten Block' }
  }

  if (top === 0) {
    if (maxReps >= repsMax + 3 && (p.goal === 'hypertrophy' || p.goal === 'strength')) {
      return { ...base, weight: 2.5, reps: repsMin, trend: 'up', reason: `${maxReps} Wdh. geschafft → mit 2,5 kg Zusatzgewicht weiter` }
    }
    return { ...base, weight: 0, reps: maxReps + 1, trend: 'up', reason: 'Körpergewicht – 1 Wdh. mehr' }
  }

  const threshold = p.advanceAt === 'mid' ? Math.ceil((repsMin + repsMax) / 2) : repsMax
  const allSets = work.length >= Math.min(sets, 2)
  if (minReps >= threshold && allSets && (maxRpe == null || maxRpe <= p.maxRpe)) {
    return { ...base, weight: top + step, reps: repsMin, trend: 'up', reason: `Alle Sätze ${threshold}+ Wdh. → +${fmtKg(step)} kg` }
  }
  if (minReps < Math.max(1, repsMin - 2) || (maxRpe != null && maxRpe >= 10 && minReps < repsMin)) {
    return { ...base, weight: round(top * 0.9, 2.5), reps: repsMin, trend: 'down', reason: 'Zu schwer letztes Mal → Gewicht 10 % runter' }
  }
  // Plateau: 3 Einheiten gleiches Gewicht ohne Wiederholungsgewinn
  const same = real.slice(0, 3)
  if (same.length === 3 && same.every((h) => h.topWeight === top)) {
    const total = (h: ExerciseSession) => h.sets.filter((s) => s.weight === top).reduce((a, s) => a + s.reps, 0)
    if (total(same[0]) <= total(same[2])) {
      return { ...base, weight: round(top * 0.9, 2.5), reps: repsMax, trend: 'down', reason: 'Plateau seit 3 Einheiten → 10 % runter, mit mehr Wdh. neu aufbauen' }
    }
  }
  const r = Math.min(threshold, minReps + 1)
  return { ...base, weight: top, reps: r, trend: 'same', reason: `Gewicht halten, Ziel ${r} Wdh.` }
}

/** Fahrplan: so sieht die Steigerung aus, wenn jede Einheit gelingt */
export function projectPlan(name: string, first: Target, p: Program, sessions = 6) {
  const step = stepFor(name, p)
  const threshold = p.advanceAt === 'mid' ? Math.ceil((first.repsMin + first.repsMax) / 2) : first.repsMax
  const out: { weight: number; reps: number; up: boolean }[] = [{ weight: first.weight, reps: first.reps, up: first.trend === 'up' }]
  let { weight, reps } = first
  for (let i = 1; i < sessions; i++) {
    if (weight === 0) reps += 1
    else if (reps >= threshold) {
      weight = weight + step
      reps = first.repsMin
    } else reps = Math.min(threshold, reps + 1)
    out.push({ weight, reps, up: reps === first.repsMin && weight > 0 })
  }
  return out
}

// ── Kraftniveau (e1RM relativ zum Körpergewicht) ─────────────────────
const STANDARDS: [RegExp, [number, number, number, number]][] = [
  [/kreuzheb|deadlift/i, [1.25, 1.5, 2.0, 2.5]],
  [/kniebeug|squat/i, [1.0, 1.25, 1.5, 2.0]],
  [/bankdr|bench/i, [0.75, 1.0, 1.25, 1.5]],
  [/schulterdr|military|overhead/i, [0.5, 0.65, 0.8, 1.0]],
  [/langhantel.*rudern|barbell row/i, [0.6, 0.8, 1.0, 1.25]],
]
const LEVEL_NAMES = ['Einsteiger', 'Fortgeschritten', 'Stark', 'Sehr stark', 'Elite']

export function strengthLevel(name: string, e1rmKg: number, p: Program) {
  if (!p.bodyweight || !e1rmKg || DUMBBELL.test(name)) return null
  const std = STANDARDS.find(([re]) => re.test(name))?.[1]
  if (!std) return null
  const f = p.sex === 'w' ? 0.65 : 1
  const ratio = e1rmKg / p.bodyweight
  const idx = std.filter((t) => ratio >= t * f).length
  const next = idx < std.length ? { label: LEVEL_NAMES[idx + 1], kg: Math.ceil((std[idx] * f * p.bodyweight) / 2.5) * 2.5 } : null
  return { ratio, label: LEVEL_NAMES[idx], index: idx, next }
}
