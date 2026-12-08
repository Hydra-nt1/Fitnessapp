import { useMemo } from 'react'
import { queryClient, useRows, useSettings } from './api'
import { blockWeek, buildProgram, latestBodyweight } from './progression'
import { DEFAULT_SETTINGS, type AppSettings, type BodyMetric, type Workout } from './types'

/** Programm aus Profil + aktuellem Körpergewicht, inkl. Deload-Status */
export function useProgram() {
  const s = useSettings()
  const metrics = useRows('body_metrics')
  const workouts = useRows('workouts')
  return useMemo(() => {
    const program = buildProgram(s, latestBodyweight(metrics))
    return { program, block: blockWeek(workouts, program.deloadEvery) }
  }, [s.goal, s.level, s.sex, s.weight_increment, metrics, workouts])
}

/** Dasselbe ohne React (für Aktionen außerhalb von Komponenten) */
export function programFromCache() {
  const get = <T,>(k: string) => (queryClient.getQueryData<T[]>([k]) ?? []) as T[]
  const s: AppSettings = { ...DEFAULT_SETTINGS, ...(get<AppSettings>('app_settings')[0] ?? {}) }
  const program = buildProgram(s, latestBodyweight(get<BodyMetric>('body_metrics')))
  return { program, block: blockWeek(get<Workout>('workouts'), program.deloadEvery) }
}
