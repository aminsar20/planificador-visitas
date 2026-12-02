export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
}

export interface TimeWindow {
  startMin: number; // Minutos desde 00:00 (ej: 08:00 = 480)
  endMin: number;   // Ej: 17:00 = 1020
}

export interface Site {
  id: string;
  name: string;
  location: GeoPoint;
  monthlyVisits: number;
  serviceDurationMin: number;
  allowedDays?: number[];  // 1=Lun ... 6=Sáb
  timeWindow?: TimeWindow; // Atención debe iniciar y terminar dentro de esta franja
}

export interface BreakRule {
  window: TimeWindow;      // Franja donde debe tomarse la pausa
  durationMin: number;
}

export interface Person {
  id: string;
  name: string;
  availableDays: number[]; // 1=Lun ... 6=Sáb
  shift: TimeWindow;
  breakRule: BreakRule;
  startLocation: GeoPoint;
  endLocation: GeoPoint;   // Puede ser distinto al punto de inicio
}

export interface MonthConfig {
  year: number;
  month: number;           // 1..12 (ej: 12 = Diciembre)
  nonWorkingDates: string[]; // 'YYYY-MM-DD'
  minDaySeparation: number;  // Separación mínima en días calendario
}

export interface RouteStop {
  type: 'START' | 'VISIT' | 'BREAK' | 'END';
  siteId?: string;
  label: string;
  departureMin?: number;
  arrivalMin: number;
  waitMin: number;
  serviceStartMin: number;
  serviceEndMin: number;
  travelDistanceKm: number;
  travelDurationMin: number;
  isEstimatedRoute: boolean;
}

export interface DailyRoute {
  date: string;
  personId: string;
  personName: string;
  stops: RouteStop[];
  totalKm: number;
  serviceMin: number;
  travelMin: number;
  waitMin: number;
  breakMin: number;
}

export type PendingReason =
  | 'SEPARATION_CONFLICT'
  | 'NO_COMPATIBLE_DAY'
  | 'TIME_WINDOW_EXCEEDED'
  | 'CAPACITY_OR_HEURISTIC_LIMIT';

export interface PendingVisit {
  siteId: string;
  siteName: string;
  missingCount: number;
  reason: PendingReason;
  detail: string;
}

export interface PlanResult {
  config: MonthConfig;
  selectedPeopleIds: string[];
  dailyRoutes: DailyRoute[];
  pendingVisits: PendingVisit[];
  warnings: string[];
  regularityBySite: { siteId: string; siteName: string; avgIntervalDays: number; cv: number }[];
  metrics: {
    totalPlannedVisits: number;
    totalRequiredVisits: number;
    coveragePct: number;
    totalKm: number;
    totalServiceHours: number;
    totalTravelHours: number;
    utilizationPct: number;
    byPerson: {
      personId: string;
      personName: string;
      visits: number;
      km: number;
      serviceHours: number;
      travelHours: number;
      utilizationPct: number;
    }[];
  };
}