import { describe, expect, it } from 'vitest';
import { simulateDailyRoute, buildOptimalPlan } from '../lib/planner';
import { DEFAULT_CONFIG, SEED_PEOPLE, SEED_SITES } from '../domain/seed';

describe('Validación de reglas del planificador', () => {
  it('rechaza una asignación cuya atención termina fuera de la franja horaria del sitio', () => {
    const person = SEED_PEOPLE[0]; // Jornada 08:00 a 17:00
    const strictSite = {
      ...SEED_SITES[0],
      serviceDurationMin: 60,
      timeWindow: { startMin: 480, endMin: 510 }, // Solo permite 30 min (08:00 a 08:30)
    };

    const result = simulateDailyRoute('2026-12-01', person, [strictSite]);
    expect(result).toBeNull();
  });

  it('marca visitas como pendientes cuando la frecuencia viola la separación mínima del mes', () => {
    const impossibleSite = {
      ...SEED_SITES[0],
      monthlyVisits: 12, // 12 visitas con separación de 5 días requiere > 55 días
    };

    const plan = buildOptimalPlan({ ...DEFAULT_CONFIG, minDaySeparation: 5 }, [impossibleSite], SEED_PEOPLE);
    expect(plan.pendingVisits.length).toBeGreaterThan(0);
    expect(plan.pendingVisits[0].reason).toBe('SEPARATION_CONFLICT');
  });
});