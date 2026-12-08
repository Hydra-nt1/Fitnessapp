import { queryClient } from '../lib/api'
import { uid } from '../lib/db'
import { exerciseHistory } from '../lib/training'
import { nextTarget, prescriptionFor } from '../lib/progression'
import { programFromCache } from '../lib/useProgram'
import { type QuickLog, type Routine, type RoutineExercise, type Workout, type WorkoutSet } from '../lib/types'
import { activeStore, newSet, type ActiveExercise, type ActiveWorkout } from './workout'

const get = <T,>(k: string) => (queryClient.getQueryData<T[]>([k]) ?? []) as T[]

export function historyFor(name: string) {
  return exerciseHistory(name, get<Workout>('workouts'), get<WorkoutSet>('workout_sets'), get<QuickLog>('quick_logs'))
}

export function buildExercise(name: string, re?: RoutineExercise | null): ActiveExercise {
  const hist = historyFor(name)
  const { program, block } = programFromCache()
  const rx = prescriptionFor(name, program)
  // Ohne Plan-Vorgabe gilt der Bereich aus dem Ziel-Programm
  const target = re ? { repsMin: re.reps_min, repsMax: re.reps_max, weight: +re.weight } : { repsMin: rx.repsMin, repsMax: rx.repsMax, weight: 0 }
  const last = hist[0]
  const sugg = nextTarget(name, re ?? (last ? { reps_min: rx.repsMin, reps_max: rx.repsMax, weight: 0, sets: Math.max(rx.sets, last.sets.length) } : null), hist, program, block.deload)
  const n = sugg.sets
  const sets = Array.from({ length: n }, (_, i) => {
    const prev = last?.sets[i]
    // Ziel gilt für alle Arbeitssätze; bei neuen Übungen Startgewicht bzw. letzter Wert
    const weight = sugg.trend === 'new' ? prev?.weight ?? sugg.weight : sugg.weight
    const reps = sugg.trend === 'new' ? prev?.reps ?? sugg.reps : sugg.reps
    return newSet({ weight, reps })
  })
  return {
    key: uid(),
    name,
    routineExerciseId: re?.id ?? null,
    note: re?.note ?? '',
    supersetGroup: re?.superset_group ?? null,
    restSeconds: re?.rest_seconds ?? (program.configured ? rx.rest : null),
    target,
    sets,
  }
}

export function startRoutineWorkout(routineId: string | null, kind: 'full' | 'attendance' = 'full') {
  if (activeStore.get()) return false
  const routine = routineId ? get<Routine>('routines').find((r) => r.id === routineId) : null
  const exs = routineId
    ? get<RoutineExercise>('routine_exercises')
        .filter((e) => e.routine_id === routineId)
        .sort((a, b) => a.position - b.position)
    : []
  const w: ActiveWorkout = {
    id: uid(),
    routineId: routine?.id ?? null,
    name: routine?.name ?? (kind === 'attendance' ? 'Training' : 'Freies Workout'),
    kind,
    startedAt: Date.now(),
    exercises: kind === 'full' ? exs.map((e) => buildExercise(e.exercise_name, e)) : [],
  }
  activeStore.set(w)
  return true
}

/** Wiederholt ein früheres Workout mit denselben Übungen */
export function repeatWorkout(workoutId: string) {
  if (activeStore.get()) return false
  const w = get<Workout>('workouts').find((x) => x.id === workoutId)
  if (!w) return false
  const names: string[] = []
  for (const s of get<WorkoutSet>('workout_sets')
    .filter((s) => s.workout_id === workoutId)
    .sort((a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number))
    if (!names.includes(s.exercise_name)) names.push(s.exercise_name)
  const res = get<RoutineExercise>('routine_exercises').filter((e) => e.routine_id === w.routine_id)
  activeStore.set({
    id: uid(),
    routineId: w.routine_id,
    name: w.name,
    kind: 'full',
    startedAt: Date.now(),
    exercises: names.map((n) => buildExercise(n, res.find((r) => r.exercise_name === n))),
  })
  return true
}
