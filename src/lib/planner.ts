import {
  DailyRoute,
  MonthConfig,
  PendingReason,
  PendingVisit,
  Person,
  PlanResult,
  RouteStop,
  Site,
} from '@/domain/types';
import { DEFAULT_CONFIG, SEED_PEOPLE, SEED_SITES } from '@/domain/seed';
import { getRoadLeg } from './routing';

interface WorkingDay {
  dateStr: string;
  dayOfWeek: number; // 1=Lun ... 6=Sáb
  dayIndex: number;  // Día calendario en el mes (1..31)
}

export interface ScenarioOptions {
  minDaySeparation?: number;
  maxPeople?: number;
  durationMultiplier?: number;
  frequencyDelta?: number;
  shiftDeltaMinutes?: number;
}

export function getWorkingDays(config: MonthConfig): WorkingDay[] {
  const days: WorkingDay[] = [];
  const daysInMonth = new Date(config.year, config.month, 0).getDate();
  const holidaySet = new Set(config.nonWorkingDates);

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(config.year, config.month - 1, d);
    const jsDay = dateObj.getDay(); // 0=Dom
    if (jsDay === 0) continue; // Domingo no laborable por defecto
    const dateStr = `${config.year}-${String(config.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (holidaySet.has(dateStr)) continue;
    days.push({ dateStr, dayOfWeek: jsDay, dayIndex: d });
  }
  return days;
}

/**
 * Simula la jornada completa de una persona con una secuencia ordenada de sitios.
 * Devuelve null si alguna restricción (ventana horaria, pausa o fin de jornada) se viola.
 */
export function simulateDailyRoute(
  dateStr: string,
  person: Person,
  sites: Site[]
): DailyRoute | null {
  const stops: RouteStop[] = [];
  let currentTime = person.shift.startMin;
  let currentLoc = person.startLocation;
  let breakTaken = false;
  let totalKm = 0;
  let serviceMin = 0;
  let travelMin = 0;
  let waitMin = 0;
  let breakMin = 0;

  stops.push({
    type: 'START',
    label: person.startLocation.label,
    arrivalMin: currentTime,
    waitMin: 0,
    serviceStartMin: currentTime,
    serviceEndMin: currentTime,
    travelDistanceKm: 0,
    travelDurationMin: 0,
    isEstimatedRoute: false,
  });

  for (const site of sites) {
    // 1. Verificar si corresponde insertar pausa antes del próximo traslado/atención
    if (
      !breakTaken &&
      currentTime >= person.breakRule.window.startMin &&
      currentTime + person.breakRule.durationMin <= person.breakRule.window.endMin
    ) {
      stops.push({
        type: 'BREAK',
        label: 'Pausa / Almuerzo',
        arrivalMin: currentTime,
        waitMin: 0,
        serviceStartMin: currentTime,
        serviceEndMin: currentTime + person.breakRule.durationMin,
        travelDistanceKm: 0,
        travelDurationMin: 0,
        isEstimatedRoute: false,
      });
      currentTime += person.breakRule.durationMin;
      breakMin += person.breakRule.durationMin;
      breakTaken = true;
    }

    // 2. Traslado hacia el sitio
    const leg = getRoadLeg(currentLoc, site.location);
    const departureMin = currentTime;
    const arrivalMin = departureMin + leg.durationMin;

    // 3. Espera si llega antes de que abra el sitio
    const windowStart = site.timeWindow?.startMin ?? person.shift.startMin;
    const windowEnd = site.timeWindow?.endMin ?? person.shift.endMin;
    const wait = Math.max(0, windowStart - arrivalMin);
    const serviceStartMin = arrivalMin + wait;
    const serviceEndMin = serviceStartMin + site.serviceDurationMin;

    // Validar que inicio y fin de atención estén dentro de la franja permitida
    if (serviceStartMin < windowStart || serviceEndMin > windowEnd) {
      return null;
    }

    stops.push({
      type: 'VISIT',
      siteId: site.id,
      label: site.name,
      departureMin,
      arrivalMin,
      waitMin: wait,
      serviceStartMin,
      serviceEndMin,
      travelDistanceKm: leg.distanceKm,
      travelDurationMin: leg.durationMin,
      isEstimatedRoute: leg.isEstimated,
    });

    totalKm += leg.distanceKm;
    travelMin += leg.durationMin;
    waitMin += wait;
    serviceMin += site.serviceDurationMin;
    currentTime = serviceEndMin;
    currentLoc = site.location;
  }

  // Si aún no tomó la pausa (ej. jornada corta o visitas temprano), insertarla si entra en ventana
  if (!breakTaken && sites.length > 0) {
    const breakStart = Math.max(currentTime, person.breakRule.window.startMin);
    const breakEnd = breakStart + person.breakRule.durationMin;
    if (breakEnd <= person.breakRule.window.endMin) {
      const waitBeforeBreak = breakStart - currentTime;
      stops.push({
        type: 'BREAK',
        label: 'Pausa / Almuerzo',
        arrivalMin: currentTime,
        waitMin: waitBeforeBreak,
        serviceStartMin: breakStart,
        serviceEndMin: breakEnd,
        travelDistanceKm: 0,
        travelDurationMin: 0,
        isEstimatedRoute: false,
      });
      waitMin += waitBeforeBreak;
      breakMin += person.breakRule.durationMin;
      currentTime = breakEnd;
      breakTaken = true;
    } else if (currentTime > person.breakRule.window.endMin) {
      return null; // Se pasó la franja sin poder tomar pausa
    }
  }

  // 4. Traslado final al punto de cierre de jornada
  const endLeg = getRoadLeg(currentLoc, person.endLocation);
  const endArrival = currentTime + endLeg.durationMin;
  if (endArrival > person.shift.endMin) {
    return null; // Excede la jornada laboral
  }

  stops.push({
    type: 'END',
    label: person.endLocation.label,
    departureMin: currentTime,
    arrivalMin: endArrival,
    waitMin: 0,
    serviceStartMin: endArrival,
    serviceEndMin: endArrival,
    travelDistanceKm: endLeg.distanceKm,
    travelDurationMin: endLeg.durationMin,
    isEstimatedRoute: endLeg.isEstimated,
  });

  totalKm += endLeg.distanceKm;
  travelMin += endLeg.durationMin;

  return {
    date: dateStr,
    personId: person.id,
    personName: person.name,
    stops,
    totalKm: Number(totalKm.toFixed(2)),
    serviceMin,
    travelMin,
    waitMin,
    breakMin,
  };
}

function runWithTeam(
  config: MonthConfig,
  sites: Site[],
  team: Person[]
): PlanResult {
  const workingDays = getWorkingDays(config);
  const effectiveSep = Math.max(2, config.minDaySeparation); // Nunca visitas consecutivas (min 2 días calendario)

  // Mapa: `${personId}_${dateStr}` -> Site[]
  const scheduleMap = new Map<string, Site[]>();
  const siteAssignedDays = new Map<string, number[]>();
  const pendingVisits: PendingVisit[] = [];
  const warningsSet = new Set<string>();

  // Ordenar sitios más restrictivos primero (menos días permitidos o más visitas)
  const sortedSites = [...sites].sort((a, b) => {
    const aDays = a.allowedDays?.length ?? 6;
    const bDays = b.allowedDays?.length ?? 6;
    return aDays - bDays || b.monthlyVisits - a.monthlyVisits;
  });

  for (const site of sortedSites) {
    const assignedDays: number[] = [];
    const idealStep = Math.floor(workingDays.length / Math.max(1, site.monthlyVisits));
    let lastFailureReason: PendingReason = 'CAPACITY_OR_HEURISTIC_LIMIT';

    for (let v = 0; v < site.monthlyVisits; v++) {
      const targetDayIndex = 1 + v * Math.max(effectiveSep, idealStep);

      // Ordenar días candidatos por cercanía al día objetivo para maximizar regularidad
      const candidateDays = [...workingDays].sort(
        (a, b) => Math.abs(a.dayIndex - targetDayIndex) - Math.abs(b.dayIndex - targetDayIndex)
      );

      let placed = false;

      for (const wd of candidateDays) {
        if (site.allowedDays && !site.allowedDays.includes(wd.dayOfWeek)) {
          lastFailureReason = 'NO_COMPATIBLE_DAY';
          continue;
        }

        // Verificar separación mínima calendario y no consecutividad
        const violatesSeparation = assignedDays.some(
          (prevDay) => Math.abs(wd.dayIndex - prevDay) < effectiveSep
        );
        if (violatesSeparation) {
          lastFailureReason = 'SEPARATION_CONFLICT';
          continue;
        }

        // Buscar la persona con menor costo marginal de traslado + espera
        let bestCandidate: { key: string; newSites: Site[]; cost: number; route: DailyRoute } | null = null;

        for (const person of team) {
          if (!person.availableDays.includes(wd.dayOfWeek)) continue;

          const key = `${person.id}_${wd.dateStr}`;
          const existingSites = scheduleMap.get(key) ?? [];
          const prevRoute = existingSites.length > 0 ? simulateDailyRoute(wd.dateStr, person, existingSites) : null;
          const prevCost = prevRoute ? prevRoute.travelMin + prevRoute.waitMin * 0.5 : 0;

          // Probar todas las posiciones de inserción en la ruta del día
          for (let pos = 0; pos <= existingSites.length; pos++) {
            const trialSites = [
              ...existingSites.slice(0, pos),
              site,
              ...existingSites.slice(pos),
            ];
            const trialRoute = simulateDailyRoute(wd.dateStr, person, trialSites);
            if (!trialRoute) {
              lastFailureReason = 'TIME_WINDOW_EXCEEDED';
              continue;
            }

            const newCost = trialRoute.travelMin + trialRoute.waitMin * 0.5;
            const marginalCost = newCost - prevCost;

            if (!bestCandidate || marginalCost < bestCandidate.cost) {
              bestCandidate = { key, newSites: trialSites, cost: marginalCost, route: trialRoute };
            }
          }
        }

        if (bestCandidate) {
          scheduleMap.set(bestCandidate.key, bestCandidate.newSites);
          assignedDays.push(wd.dayIndex);
          if (bestCandidate.route.stops.some((s) => s.isEstimatedRoute)) {
            warningsSet.add(`Trayecto faltante en matriz vial para "${site.name}": se aplicó estimación Haversine × 1.35.`);
          }
          placed = true;
          break;
        }
      }

      if (!placed) {
        const existingPending = pendingVisits.find((p) => p.siteId === site.id);
        if (existingPending) {
          existingPending.missingCount += 1;
        } else {
          pendingVisits.push({
            siteId: site.id,
            siteName: site.name,
            missingCount: 1,
            reason: lastFailureReason,
            detail:
              lastFailureReason === 'SEPARATION_CONFLICT'
                ? `No hay suficientes días hábiles respetando separación mínima de ${effectiveSep} días.`
                : lastFailureReason === 'NO_COMPATIBLE_DAY'
                ? 'Los días permitidos del sitio no coinciden con la disponibilidad del equipo.'
                : lastFailureReason === 'TIME_WINDOW_EXCEEDED'
                ? 'El tiempo de traslado + atención excede la franja horaria o jornada.'
                : 'Capacidad de jornada saturada (heurística golosa no encontró hueco factible).',
          });
        }
      }
    }

    siteAssignedDays.set(site.id, assignedDays.sort((a, b) => a - b));
  }

  // Construir rutas diarias finales
  const dailyRoutes: DailyRoute[] = [];
  for (const [key, daySites] of scheduleMap.entries()) {
    const [personId, dateStr] = key.split('_');
    const person = team.find((p) => p.id === personId)!;
    const route = simulateDailyRoute(dateStr, person, daySites);
    if (route) dailyRoutes.push(route);
  }
  dailyRoutes.sort((a, b) => a.date.localeCompare(b.date) || a.personName.localeCompare(b.personName));

  // Regularidad de intervalos (Coeficiente de Variación CV = stdDev / mean)
  const regularityBySite = sites.map((s) => {
    const dList = siteAssignedDays.get(s.id) ?? [];
    if (dList.length < 2) return { siteId: s.id, siteName: s.name, avgIntervalDays: 0, cv: 0 };
    const intervals: number[] = [];
    for (let i = 1; i < dList.length; i++) intervals.push(dList[i] - dList[i - 1]);
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const variance = intervals.reduce((acc, val) => acc + (val - mean) ** 2, 0) / intervals.length;
    const cv = mean > 0 ? Number((Math.sqrt(variance) / mean).toFixed(2)) : 0;
    return { siteId: s.id, siteName: s.name, avgIntervalDays: Number(mean.toFixed(1)), cv };
  });

  // Indicadores globales y por persona
  // Fórmula de Utilización: (Tiempo Atención + Tiempo Traslado) / Tiempo Neto Disponible de Jornada * 100
  const totalRequiredVisits = sites.reduce((acc, s) => acc + s.monthlyVisits, 0);
  const totalMissing = pendingVisits.reduce((acc, p) => acc + p.missingCount, 0);
  const totalPlannedVisits = totalRequiredVisits - totalMissing;

  const byPerson = team.map((person) => {
    const pRoutes = dailyRoutes.filter((r) => r.personId === person.id);
    const availableDaysCount = workingDays.filter((wd) => person.availableDays.includes(wd.dayOfWeek)).length;
    const netShiftMinPerDay = person.shift.endMin - person.shift.startMin - person.breakRule.durationMin;
    const totalAvailableMin = Math.max(1, availableDaysCount * netShiftMinPerDay);

    const activeMin = pRoutes.reduce((acc, r) => acc + r.serviceMin + r.travelMin, 0);
    const serviceHours = Number((pRoutes.reduce((acc, r) => acc + r.serviceMin, 0) / 60).toFixed(2));
    const travelHours = Number((pRoutes.reduce((acc, r) => acc + r.travelMin, 0) / 60).toFixed(2));
    const km = Number(pRoutes.reduce((acc, r) => acc + r.totalKm, 0).toFixed(2));
    const visits = pRoutes.reduce((acc, r) => acc + r.stops.filter((s) => s.type === 'VISIT').length, 0);

    return {
      personId: person.id,
      personName: person.name,
      visits,
      km,
      serviceHours,
      travelHours,
      utilizationPct: Number(((activeMin / totalAvailableMin) * 100).toFixed(1)),
    };
  });

  const totalKm = Number(byPerson.reduce((acc, p) => acc + p.km, 0).toFixed(2));
  const totalServiceHours = Number(byPerson.reduce((acc, p) => acc + p.serviceHours, 0).toFixed(2));
  const totalTravelHours = Number(byPerson.reduce((acc, p) => acc + p.travelHours, 0).toFixed(2));
  const avgUtil =
    byPerson.length > 0
      ? Number((byPerson.reduce((acc, p) => acc + p.utilizationPct, 0) / byPerson.length).toFixed(1))
      : 0;

  return {
    config,
    selectedPeopleIds: team.map((p) => p.id),
    dailyRoutes,
    pendingVisits,
    warnings: Array.from(warningsSet),
    regularityBySite,
    metrics: {
      totalPlannedVisits,
      totalRequiredVisits,
      coveragePct: Number(((totalPlannedVisits / Math.max(1, totalRequiredVisits)) * 100).toFixed(1)),
      totalKm,
      totalServiceHours,
      totalTravelHours,
      utilizationPct: avgUtil,
      byPerson,
    },
  };
}

/**
 * Determina la dotación mínima viable evaluando subconjuntos de tamaño k = 1..N.
 * Entre planes con igual dotación y cobertura, elige el de menor suma de traslados y esperas.
 */
export function buildOptimalPlan(
  config: MonthConfig,
  sites: Site[],
  allPeople: Person[],
  maxPeopleLimit?: number
): PlanResult {
  const limit = Math.min(allPeople.length, maxPeopleLimit ?? allPeople.length);
  let bestOverall: PlanResult | null = null;

  for (let k = 1; k <= limit; k++) {
    const subsets = getCombinations(allPeople, k);
    let bestForK: PlanResult | null = null;

    for (const subset of subsets) {
      const candidate = runWithTeam(config, sites, subset);
      if (!bestForK || isBetterPlan(candidate, bestForK)) {
        bestForK = candidate;
      }
    }

    if (bestForK) {
      bestOverall = bestForK;
      // Si con k personas se cubrieron todas las visitas, k es la dotación mínima viable
      if (bestForK.pendingVisits.length === 0) {
        return bestForK;
      }
    }
  }

  return bestOverall ?? runWithTeam(config, sites, []);
}

/**
 * Punto de entrada para escenarios interactivos desde la API (/api/plan).
 */
export function generateMonthlyPlan(options: ScenarioOptions = {}): PlanResult {
  const config: MonthConfig = {
    ...DEFAULT_CONFIG,
    minDaySeparation: Math.max(2, options.minDaySeparation ?? DEFAULT_CONFIG.minDaySeparation),
  };

  const durationMultiplier = options.durationMultiplier ?? 1;
  const frequencyDelta = options.frequencyDelta ?? 0;
  const shiftDelta = options.shiftDeltaMinutes ?? 0;

  const adjustedSites: Site[] = SEED_SITES.map((s) => ({
    ...s,
    serviceDurationMin: Math.max(10, Math.round(s.serviceDurationMin * durationMultiplier)),
    monthlyVisits: Math.max(1, s.monthlyVisits + frequencyDelta),
  }));

  const adjustedPeople: Person[] = SEED_PEOPLE.map((p) => ({
    ...p,
    shift: {
      ...p.shift,
      endMin: Math.max(p.shift.startMin + 240, p.shift.endMin + shiftDelta),
    },
  }));

  return buildOptimalPlan(config, adjustedSites, adjustedPeople, options.maxPeople);
}

function isBetterPlan(a: PlanResult, b: PlanResult): boolean {
  if (a.metrics.totalPlannedVisits !== b.metrics.totalPlannedVisits) {
    return a.metrics.totalPlannedVisits > b.metrics.totalPlannedVisits;
  }
  const aPenalty = a.dailyRoutes.reduce((acc, r) => acc + r.travelMin + r.waitMin, 0);
  const bPenalty = b.dailyRoutes.reduce((acc, r) => acc + r.travelMin + r.waitMin, 0);
  return aPenalty < bPenalty;
}

function getCombinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  const withFirst = getCombinations(rest, k - 1).map((c) => [first, ...c]);
  const withoutFirst = getCombinations(rest, k);
  return [...withFirst, ...withoutFirst];
}