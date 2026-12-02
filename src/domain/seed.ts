import { MonthConfig, Person, Site } from './types';

export const DEFAULT_CONFIG: MonthConfig = {
  year: 2026,
  month: 12,
  nonWorkingDates: ['2026-12-08', '2026-12-25'],
  minDaySeparation: 8,
};

export const SEED_SITES: Site[] = [
  { id: 'S1', name: 'Sucursal Villa Morra', location: { lat: -25.2945, lng: -57.5812, label: 'Villa Morra' }, monthlyVisits: 4, serviceDurationMin: 45, timeWindow: { startMin: 480, endMin: 1020 } },
  { id: 'S2', name: 'Centro Histórico Palma', location: { lat: -25.2822, lng: -57.6351, label: 'Microcentro' }, monthlyVisits: 4, serviceDurationMin: 60, allowedDays: [1, 2, 3, 4, 5], timeWindow: { startMin: 510, endMin: 960 } },
  { id: 'S3', name: 'Nodo Carmelitas', location: { lat: -25.2768, lng: -57.5734, label: 'Carmelitas' }, monthlyVisits: 3, serviceDurationMin: 40, timeWindow: { startMin: 540, endMin: 1020 } },
  { id: 'S4', name: 'Base San Lorenzo Centro', location: { lat: -25.3425, lng: -57.5091, label: 'San Lorenzo' }, monthlyVisits: 3, serviceDurationMin: 50, allowedDays: [1, 3, 5], timeWindow: { startMin: 480, endMin: 960 } },
  { id: 'S5', name: 'Parque Industrial Luque', location: { lat: -25.2667, lng: -57.4922, label: 'Luque' }, monthlyVisits: 2, serviceDurationMin: 60, timeWindow: { startMin: 480, endMin: 930 } },
  { id: 'S6', name: 'Shopping Mariano', location: { lat: -25.2415, lng: -57.5432, label: 'Mariano R. Alonso' }, monthlyVisits: 3, serviceDurationMin: 45, timeWindow: { startMin: 540, endMin: 1050 } },
  { id: 'S7', name: 'Terminal Lambaré', location: { lat: -25.3456, lng: -57.6064, label: 'Lambaré' }, monthlyVisits: 2, serviceDurationMin: 40, allowedDays: [2, 4], timeWindow: { startMin: 510, endMin: 990 } },
  // S8 queda intencionalmente fuera de la matriz precalculada para probar el fallback de ruta faltante
  { id: 'S8', name: 'Planta Ñemby Sur', location: { lat: -25.3948, lng: -57.5439, label: 'Ñemby' }, monthlyVisits: 2, serviceDurationMin: 50, timeWindow: { startMin: 480, endMin: 960 } },
];

export const SEED_PEOPLE: Person[] = [
  {
    id: 'P1',
    name: 'Carlos Benítez',
    availableDays: [1, 2, 3, 4, 5],
    shift: { startMin: 480, endMin: 1020 }, // 08:00 - 17:00
    breakRule: { window: { startMin: 720, endMin: 840 }, durationMin: 45 },
    startLocation: { lat: -25.2968, lng: -57.5850, label: 'Base Central Mcal. López' },
    endLocation: { lat: -25.3010, lng: -57.5900, label: 'Depósito Recoleta' },
  },
  {
    id: 'P2',
    name: 'Sofía Martínez',
    availableDays: [1, 2, 3, 4, 5],
    shift: { startMin: 480, endMin: 1020 },
    breakRule: { window: { startMin: 720, endMin: 840 }, durationMin: 45 },
    startLocation: { lat: -25.2630, lng: -57.5580, label: 'Base Artigas' },
    endLocation: { lat: -25.2630, lng: -57.5580, label: 'Base Artigas' },
  },
  {
    id: 'P3',
    name: 'Diego Villalba',
    availableDays: [1, 3, 5],
    shift: { startMin: 510, endMin: 1050 }, // 08:30 - 17:30
    breakRule: { window: { startMin: 750, endMin: 870 }, durationMin: 45 },
    startLocation: { lat: -25.3250, lng: -57.5400, label: 'Base Fernando de la Mora' },
    endLocation: { lat: -25.3100, lng: -57.5600, label: 'Hub Eusebio Ayala' },
  },
];

// Matriz precalculada (ej. extraída de OSRM/red vial) para tramos conocidos
export const PRECOMPUTED_MATRIX: Record<string, { distanceKm: number; durationMin: number }> = {
  'Base Central Mcal. López->Villa Morra': { distanceKm: 1.4, durationMin: 6 },
  'Villa Morra->Carmelitas': { distanceKm: 2.8, durationMin: 10 },
  'Carmelitas->Microcentro': { distanceKm: 7.9, durationMin: 22 },
  'Villa Morra->San Lorenzo': { distanceKm: 9.8, durationMin: 26 },
  'San Lorenzo->Luque': { distanceKm: 10.5, durationMin: 25 },
  'Base Artigas->Mariano R. Alonso': { distanceKm: 6.4, durationMin: 16 },
  'Mariano R. Alonso->Luque': { distanceKm: 8.2, durationMin: 19 },
  'Villa Morra->Lambaré': { distanceKm: 7.5, durationMin: 21 },
};