'use client';

import React, { useEffect, useState } from 'react';
import {
  Shield,
  CalendarDays,
  Route,
  BarChart2,
  GitCompareArrows,
  Download,
  Play,
  RotateCcw,
  Check,
  X,
  SlidersHorizontal,
  Clock,
  Navigation,
  Coffee,
  Users,
  ChevronRight,
  Sun,
  Moon,
  Search,
  Sparkles,
} from 'lucide-react';
import type { PlanResult } from '@/domain/types';
import ExcelJS from 'exceljs';

interface CaptchaStop {
  id: string;
  name: string;
  distFromOriginKm: number;
}

function formatMin(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatPeopleCount(count: number): string {
  return count === 1 ? '1 persona' : `${count} personas`;
}

export default function DashboardPage() {
  // Tema visual (Claro por defecto, con toggle a Oscuro)
  const [darkMode, setDarkMode] = useState(false);

  // Estado CAPTCHA y Auditoría
  const [challengeId, setChallengeId] = useState<string>('');
  const [captchaStops, setCaptchaStops] = useState<CaptchaStop[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<string[]>([]);
  const [challengeStartTime, setChallengeStartTime] = useState<number>(0);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [securityLog, setSecurityLog] = useState<{ status: number; message: string } | null>(null);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);

  // Estado Planes
  const [baselinePlan, setBaselinePlan] = useState<PlanResult | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PlanResult | null>(null);
  const [loading, setLoading] = useState(false);

  // Parámetros de simulación
  const [minDaySeparation, setMinDaySeparation] = useState(8);
  const [maxPeople, setMaxPeople] = useState<number>(3);
  const [durationMultiplier, setDurationMultiplier] = useState(1);
  const [frequencyDelta, setFrequencyDelta] = useState(0);
  const [shiftDeltaMinutes, setShiftDeltaMinutes] = useState(0);

  // Navegación y filtros
  const [activeTab, setActiveTab] = useState<'schedule' | 'routes' | 'kpis' | 'compare'>('schedule');
  const [selectedPersonFilter, setSelectedPersonFilter] = useState<string>('ALL');
  const [searchSiteFilter, setSearchSiteFilter] = useState<string>('');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('');

  const loadNewCaptcha = async () => {
    const res = await fetch('/api/captcha');
    const data = await res.json();
    setChallengeId(data.challengeId);
    setCaptchaStops(data.stops);
    setSelectedOrder([]);
    setCaptchaToken(null);
    setChallengeStartTime(Date.now());
  };

  useEffect(() => {
    loadNewCaptcha();
  }, []);

  const handleStopClick = async (stopId: string) => {
    if (captchaToken || selectedOrder.includes(stopId)) return;
    const nextOrder = [...selectedOrder, stopId];
    setSelectedOrder(nextOrder);

    if (nextOrder.length === captchaStops.length) {
      const solveTimeMs = Date.now() - challengeStartTime;
      const res = await fetch('/api/captcha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, order: nextOrder, solveTimeMs }),
      });
      const data = await res.json();
      if (res.ok) {
        setCaptchaToken(data.captchaToken);
        setSecurityLog({ status: 200, message: 'Reto verificado. Token de un solo uso emitido.' });
      } else {
        setSecurityLog({ status: res.status, message: data.error });
        setTimeout(loadNewCaptcha, 1000);
      }
    }
  };

  const executePlan = async (overrideToken?: string | null, isBaseline = false) => {
    setLoading(true);
    try {
      const tokenToSend = overrideToken !== undefined ? overrideToken : captchaToken;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-user-role': 'supervisor',
      };
      if (tokenToSend) headers['x-captcha-token'] = tokenToSend;

      const res = await fetch('/api/plan', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          minDaySeparation,
          maxPeople,
          durationMultiplier,
          frequencyDelta,
          shiftDeltaMinutes,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data?.dailyRoutes) {
        setSecurityLog({
          status: res.status,
          message: data?.error || 'Solicitud rechazada por el servidor',
        });
        if (res.status === 409 && overrideToken === undefined) {
          await loadNewCaptcha();
        }
        return;
      }

      setSecurityLog({ status: 200, message: 'Plan generado (200 OK). Token consumido.' });
      setCurrentPlan(data);
      if (isBaseline || !baselinePlan) {
        setBaselinePlan(data);
      }
      if (data.dailyRoutes?.length > 0 && !selectedDateFilter) {
        setSelectedDateFilter(data.dailyRoutes[0].date);
      }
      await loadNewCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const resetToBaseline = () => {
    setMinDaySeparation(8);
    setMaxPeople(3);
    setDurationMultiplier(1);
    setFrequencyDelta(0);
    setShiftDeltaMinutes(0);
    setBaselinePlan(null);
    setCurrentPlan(null);
    setSelectedPersonFilter('ALL');
    setSearchSiteFilter('');
    setSelectedDateFilter('');
    loadNewCaptcha();
  };

  const exportCsv = (type: 'schedule' | 'routes') => {
    if (!currentPlan) return;
    const BOM = '\uFEFF';
    const SEP = ';';
    const lines: string[] = [];

    const routesToExport =
      selectedPersonFilter === 'ALL'
        ? currentPlan.dailyRoutes
        : currentPlan.dailyRoutes.filter((r) => r.personId === selectedPersonFilter);

    if (type === 'schedule') {
      lines.push(
        ['Fecha', 'Sitio', 'Inicio_Atencion', 'Fin_Atencion', 'Duracion_Min', 'Tecnico_Asignado', 'Calculo_Vial'].join(
          SEP
        )
      );
      let visitCount = 0;
      let totalServiceMin = 0;

      routesToExport.forEach((r) => {
        r.stops
          .filter((s) => s.type === 'VISIT')
          .forEach((s) => {
            const duration = s.serviceEndMin - s.serviceStartMin;
            visitCount += 1;
            totalServiceMin += duration;
            lines.push(
              [
                r.date,
                `"${s.label}"`,
                formatMin(s.serviceStartMin),
                formatMin(s.serviceEndMin),
                duration,
                `"${r.personName}"`,
                s.isEstimatedRoute ? 'Estimado (Haversine)' : 'Red Vial Exacta',
              ].join(SEP)
            );
          });
      });

      lines.push(['TOTAL', `"${visitCount} visitas"`, '', '', totalServiceMin, '', ''].join(SEP));
    } else {
      lines.push(
        [
          'Fecha',
          'Tecnico',
          'Tipo_Evento',
          'Parada',
          'Salida_Anterior',
          'Llegada',
          'Espera_Min',
          'Inicio_Atencion',
          'Fin_Atencion',
          'Viaje_Min',
          'Distancia_Km',
          'Calculo_Vial',
        ].join(SEP)
      );
      const tipoLabel: Record<string, string> = {
        START: 'Inicio Jornada',
        VISIT: 'Visita Sitio',
        BREAK: 'Pausa / Almuerzo',
        END: 'Retorno Base',
      };

      let totalWait = 0;
      let totalTravel = 0;
      let totalKm = 0;

      routesToExport.forEach((r) => {
        r.stops.forEach((s) => {
          totalWait += s.waitMin;
          totalTravel += s.travelDurationMin;
          totalKm += s.travelDistanceKm;
          const routeOrigin =
            s.type === 'START' || s.type === 'BREAK'
              ? '-'
              : s.isEstimatedRoute
              ? 'Estimado (Haversine)'
              : 'Red Vial Exacta';

          lines.push(
            [
              r.date,
              `"${r.personName}"`,
              tipoLabel[s.type] ?? s.type,
              `"${s.label}"`,
              s.departureMin ? formatMin(s.departureMin) : '-',
              formatMin(s.arrivalMin),
              s.waitMin,
              formatMin(s.serviceStartMin),
              formatMin(s.serviceEndMin),
              s.travelDurationMin,
              String(s.travelDistanceKm).replace('.', ','),
              routeOrigin,
            ].join(SEP)
          );
        });
      });

      lines.push(
        [
          'TOTAL',
          '',
          '',
          '',
          '',
          '',
          totalWait,
          '',
          '',
          totalTravel,
          totalKm.toFixed(2).replace('.', ','),
          '',
        ].join(SEP)
      );
    }

    const suffix = selectedPersonFilter === 'ALL' ? '' : `_${selectedPersonFilter}`;
    const csvContent = BOM + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `plan_${type}_${currentPlan.config.year}_${currentPlan.config.month}${suffix}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Exportación Excel con estilos profesionales (Colores, bordes, negritas y auto-filtro)
  const exportExcel = async () => {
    if (!currentPlan) return;

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Planificador Mensual de Visitas';
    wb.created = new Date();

    const headerFill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF18181B' },
    };
    const headerFont: Partial<ExcelJS.Font> = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 11,
    };
    const thinBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FFE4E4E7' } },
      bottom: { style: 'thin', color: { argb: 'FFE4E4E7' } },
      left: { style: 'thin', color: { argb: 'FFE4E4E7' } },
      right: { style: 'thin', color: { argb: 'FFE4E4E7' } },
    };

    // --- HOJA 1: RESUMEN EJECUTIVO E INDICADORES ---
    const wsSummary = wb.addWorksheet('Resumen_KPIs', {
      views: [{ showGridLines: true }],
    });

    wsSummary.mergeCells('A1:F1');
    const titleCell = wsSummary.getCell('A1');
    titleCell.value = `PLANIFICADOR MENSUAL DE VISITAS — REPORTE OPERATIVO (${currentPlan.config.month}/${currentPlan.config.year})`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsSummary.getRow(1).height = 30;

    const kpiPairs: [string, string | number][] = [
      ['Dotación Mínima Viable', formatPeopleCount(currentPlan.selectedPeopleIds.length)],
      ['Cobertura de Visitas', `${currentPlan.metrics.coveragePct}%`],
      ['Visitas Planificadas / Requeridas', `${currentPlan.metrics.totalPlannedVisits} / ${currentPlan.metrics.totalRequiredVisits}`],
      ['Distancia Total Recorrida (km)', currentPlan.metrics.totalKm],
      ['Horas en Sitio (Atención)', currentPlan.metrics.totalServiceHours],
      ['Horas en Traslado', currentPlan.metrics.totalTravelHours],
      ['Utilización Promedio de Jornada', `${currentPlan.metrics.utilizationPct}%`],
    ];

    kpiPairs.forEach(([label, val], idx) => {
      const row = wsSummary.getRow(idx + 3);
      row.getCell(1).value = label;
      row.getCell(1).font = { bold: true, color: { argb: 'FF3F3F46' } };
      row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F4F5' } };
      row.getCell(2).value = val;
      row.getCell(2).font = { bold: true, color: { argb: 'FF09090B' } };
      row.getCell(1).border = thinBorder;
      row.getCell(2).border = thinBorder;
    });

    const teamHeaderRow = wsSummary.getRow(12);
    teamHeaderRow.values = ['Técnico Asignado', 'Visitas', 'Km Totales', 'Horas Atención', 'Horas Traslado', 'Utilización (%)'];
    teamHeaderRow.height = 24;
    teamHeaderRow.eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    currentPlan.metrics.byPerson.forEach((p, i) => {
      const r = wsSummary.getRow(13 + i);
      r.values = [p.personName, p.visits, p.km, p.serviceHours, p.travelHours, p.utilizationPct];
      r.eachCell((cell, colNumber) => {
        cell.border = thinBorder;
        if (colNumber > 1) cell.alignment = { horizontal: 'right' };
      });
    });

    wsSummary.columns = [
      { width: 34 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
    ];

    // --- HOJA 2: CRONOGRAMA MENSUAL ---
    const wsSchedule = wb.addWorksheet('Cronograma_Mensual');
    const schedHeaders = ['Fecha', 'Sitio', 'Inicio Atención', 'Fin Atención', 'Duración (min)', 'Técnico Asignado', 'Cálculo Vial'];
    const schedHeaderRow = wsSchedule.addRow(schedHeaders);
    schedHeaderRow.height = 24;
    schedHeaderRow.eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    currentPlan.dailyRoutes.forEach((r) => {
      r.stops
        .filter((s) => s.type === 'VISIT')
        .forEach((s) => {
          const row = wsSchedule.addRow([
            r.date,
            s.label,
            formatMin(s.serviceStartMin),
            formatMin(s.serviceEndMin),
            s.serviceEndMin - s.serviceStartMin,
            r.personName,
            s.isEstimatedRoute ? 'Estimado (Haversine)' : 'Red Vial Exacta',
          ]);

          row.eachCell((cell, colNumber) => {
            cell.border = thinBorder;
            if (colNumber === 1 || colNumber === 3 || colNumber === 4) {
              cell.alignment = { horizontal: 'center' };
            }
            if (colNumber === 7) {
              cell.alignment = { horizontal: 'center' };
              cell.font = {
                bold: true,
                size: 10,
                color: { argb: s.isEstimatedRoute ? 'FF92400E' : 'FF065F46' },
              };
              cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: s.isEstimatedRoute ? 'FFFEF3C7' : 'FFD1FAE5' },
              };
            }
          });
        });
    });

    wsSchedule.autoFilter = 'A1:G1';
    wsSchedule.columns = [
      { width: 14 },
      { width: 28 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 22 },
      { width: 24 },
    ];

    // --- HOJA 3: RUTAS DIARIAS DETALLADAS ---
    const wsRoutes = wb.addWorksheet('Rutas_Diarias');
    const routesHeaders = [
      'Fecha',
      'Técnico',
      'Tipo Evento',
      'Parada / Destino',
      'Salida Ant.',
      'Llegada',
      'Espera (min)',
      'Inicio At.',
      'Fin At.',
      'Viaje (min)',
      'Distancia (km)',
      'Cálculo Vial',
    ];
    const routesHeaderRow = wsRoutes.addRow(routesHeaders);
    routesHeaderRow.height = 24;
    routesHeaderRow.eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const tipoLabel: Record<string, string> = {
      START: 'Inicio Jornada',
      VISIT: 'Visita Sitio',
      BREAK: 'Pausa / Almuerzo',
      END: 'Retorno Base',
    };

    currentPlan.dailyRoutes.forEach((r) => {
      r.stops.forEach((s) => {
        const originText =
          s.type === 'START' || s.type === 'BREAK'
            ? '-'
            : s.isEstimatedRoute
            ? 'Estimado (Haversine)'
            : 'Red Vial Exacta';

        const row = wsRoutes.addRow([
          r.date,
          r.personName,
          tipoLabel[s.type] ?? s.type,
          s.label,
          s.departureMin ? formatMin(s.departureMin) : '-',
          formatMin(s.arrivalMin),
          s.waitMin,
          formatMin(s.serviceStartMin),
          formatMin(s.serviceEndMin),
          s.travelDurationMin,
          s.travelDistanceKm,
          originText,
        ]);

        row.eachCell((cell, colNumber) => {
          cell.border = thinBorder;
          if ([1, 5, 6, 8, 9].includes(colNumber)) {
            cell.alignment = { horizontal: 'center' };
          }
          if (s.type === 'BREAK') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
            if (colNumber === 3) cell.font = { bold: true, color: { argb: 'FFB45309' } };
          } else if (s.type === 'START' || s.type === 'END') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F4F5' } };
          } else if (colNumber === 12) {
            cell.alignment = { horizontal: 'center' };
            cell.font = {
              bold: true,
              size: 10,
              color: { argb: s.isEstimatedRoute ? 'FF92400E' : 'FF065F46' },
            };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: s.isEstimatedRoute ? 'FFFEF3C7' : 'FFD1FAE5' },
            };
          }
        });
      });
    });

    wsRoutes.autoFilter = 'A1:L1';
    wsRoutes.columns = [
      { width: 13 },
      { width: 20 },
      { width: 18 },
      { width: 28 },
      { width: 13 },
      { width: 11 },
      { width: 13 },
      { width: 12 },
      { width: 12 },
      { width: 12 },
      { width: 15 },
      { width: 23 },
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Planificador_Visitas_${currentPlan.config.year}_${currentPlan.config.month}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const allVisits =
  currentPlan?.dailyRoutes?.flatMap((r) =>
    r.stops
      .filter((s) => s.type === 'VISIT')
      .map((s) => ({
        date: r.date,
        personId: r.personId,
        personName: r.personName,
        siteName: s.label,
        start: formatMin(s.serviceStartMin),
        end: formatMin(s.serviceEndMin),
        estimated: s.isEstimatedRoute,
      }))
  ) ?? [];

  const filteredVisits = allVisits.filter((v) => {
    const matchPerson = selectedPersonFilter === 'ALL' || v.personId === selectedPersonFilter;
    const matchSite =
      !searchSiteFilter.trim() ||
      v.siteName.toLowerCase().includes(searchSiteFilter.trim().toLowerCase());
    return matchPerson && matchSite;
  });

  const uniqueDates = Array.from(new Set(currentPlan?.dailyRoutes?.map((r) => r.date) ?? []));

  // Clases dinámicas según tema claro / oscuro
  const bgPage = darkMode ? 'bg-zinc-950 text-zinc-100' : 'bg-[#FAFAFA] text-zinc-900';
  const bgNav = darkMode
    ? 'bg-zinc-900/90 border-zinc-800'
    : 'bg-white/90 border-zinc-200';
  const bgCard = darkMode
    ? 'bg-zinc-900 border-zinc-800 shadow-none'
    : 'bg-white border-zinc-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.03)]';
  const bgSubCard = darkMode
    ? 'bg-zinc-950/60 border-zinc-800'
    : 'bg-zinc-50 border-zinc-200';
  const textMuted = darkMode ? 'text-zinc-400' : 'text-zinc-500';
  const textPrimary = darkMode ? 'text-zinc-100' : 'text-zinc-900';
  const borderSubtle = darkMode ? 'border-zinc-800' : 'border-zinc-200';
  const inputStyle = darkMode
    ? 'bg-zinc-950 border-zinc-700 text-zinc-100 focus:border-zinc-400'
    : 'bg-white border-zinc-300 text-zinc-900 focus:border-zinc-900';

  return (
    <div className={`min-h-screen antialiased transition-colors duration-200 ${bgPage}`}>
      {/* Top Navigation Bar */}
      <nav className={`sticky top-0 z-30 backdrop-blur border-b ${bgNav}`}>
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center font-semibold text-sm ${
                darkMode ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-900 text-white'
              }`}
            >
              PV
            </div>
            <div>
              <span className={`font-semibold tracking-tight text-sm block leading-none ${textPrimary}`}>
                Planificador de Visitas
              </span>
              <span className={`text-[11px] ${textMuted}`}>
                Operaciones de Campo · Diciembre 2026
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {currentPlan && (
              <div
                className={`hidden md:flex items-center gap-4 px-3.5 py-1.5 rounded-full border text-xs ${
                  darkMode
                    ? 'bg-zinc-800/80 border-zinc-700 text-zinc-300'
                    : 'bg-zinc-100 border-zinc-200 text-zinc-600'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 opacity-70" />
                  Dotación mínima:{' '}
                  <strong className={textPrimary}>
                    {formatPeopleCount(currentPlan.selectedPeopleIds.length)}
                  </strong>
                </span>
                <span className="opacity-30">|</span>
                <span>
                  Cobertura:{' '}
                  <strong className={darkMode ? 'text-emerald-400' : 'text-emerald-700'}>
                    {currentPlan.metrics.coveragePct}%
                  </strong>
                </span>
              </div>
            )}

            <button
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className={`p-2 rounded-lg border text-xs transition ${
                darkMode
                  ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                  : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={() => setShowAuditDrawer(!showAuditDrawer)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                showAuditDrawer
                  ? darkMode
                    ? 'bg-zinc-100 text-zinc-900 border-zinc-100'
                    : 'bg-zinc-900 text-white border-zinc-900'
                  : darkMode
                  ? 'bg-zinc-800 text-zinc-200 border-zinc-700 hover:bg-zinc-700'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Auditoría Seguridad
            </button>
          </div>
        </div>
      </nav>

      {/* Drawer de Auditoría de Seguridad */}
      {showAuditDrawer && (
        <div className="bg-zinc-900 text-zinc-100 border-b border-zinc-800">
          <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Consola de Verificación de Endpoints y Anti-Replay
              </div>
              <p className="text-xs text-zinc-400">
                Validación de control de rol (<code className="text-zinc-200">x-user-role: supervisor</code>) y ciclo de vida del token CAPTCHA (<code className="text-zinc-200">PENDING → VERIFIED → CONSUMED</code>).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => executePlan(null)}
                className="px-3 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-rose-300 transition"
              >
                Simular Sin Resolver (403)
              </button>
              <button
                onClick={() => executePlan('token-ya-consumido-demo')}
                className="px-3 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-amber-300 transition"
              >
                Simular Token Reutilizado (409)
              </button>
            </div>
          </div>
          {securityLog && (
            <div className="max-w-7xl mx-auto px-6 pb-4">
              <div className="inline-flex items-center gap-2.5 text-xs font-mono text-zinc-300 bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 rounded-md">
                <span
                  className={`w-2 h-2 rounded-full ${
                    securityLog.status === 200 ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                <span className="font-semibold text-white">HTTP {securityLog.status}</span>
                <span className="text-zinc-600">·</span>
                <span>{securityLog.message}</span>
              </div>
            </div>
          )}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Workspace de Configuración + Verificación Humana */}
        <section className={`border rounded-xl overflow-hidden ${bgCard}`}>
          <div className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-2 ${borderSubtle}`}>
            <div className={`flex items-center gap-2 text-sm font-semibold ${textPrimary}`}>
              <SlidersHorizontal className={`w-4 h-4 ${textMuted}`} />
              Parámetros de Planificación y Escenarios
            </div>
            {baselinePlan && (
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${
                    darkMode ? 'bg-zinc-800 text-zinc-300' : 'bg-zinc-100 text-zinc-600'
                  }`}
                >
                  Plan Base ({baselinePlan.metrics.totalPlannedVisits} visitas ·{' '}
                  {formatPeopleCount(baselinePlan.selectedPeopleIds.length)})
                </span>
                <button
                  onClick={resetToBaseline}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition ${
                    darkMode
                      ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                      : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                  }`}
                >
                  Reiniciar Base
                </button>
              </div>
            )}
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Controles de Escenario (5 parámetros: separación, personal, duración, frecuencia y jornada) */}
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <label className={`block text-xs font-medium mb-1.5 ${textMuted}`}>
                  Separación mín.
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={2}
                    max={15}
                    value={minDaySeparation}
                    onChange={(e) => setMinDaySeparation(Number(e.target.value))}
                    className={`w-full border rounded-lg px-3 py-2 text-sm tabular-nums outline-none transition ${inputStyle}`}
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-zinc-400">días</span>
                </div>
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1.5 ${textMuted}`}>
                  Tope personal
                </label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  value={maxPeople}
                  onChange={(e) => setMaxPeople(Number(e.target.value))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm tabular-nums outline-none transition ${inputStyle}`}
                />
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1.5 ${textMuted}`}>
                  Jornada laboral
                </label>
                <select
                  value={shiftDeltaMinutes}
                  onChange={(e) => setShiftDeltaMinutes(Number(e.target.value))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition ${inputStyle}`}
                >
                  <option value={-60}>-1 hora (Reducida)</option>
                  <option value={0}>Estándar (100%)</option>
                  <option value={60}>+1 hora (Extendida)</option>
                </select>
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1.5 ${textMuted}`}>
                  Duración atención
                </label>
                <select
                  value={durationMultiplier}
                  onChange={(e) => setDurationMultiplier(Number(e.target.value))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition ${inputStyle}`}
                >
                  <option value={0.8}>0.8× (-20%)</option>
                  <option value={1}>1.0× (Estándar)</option>
                  <option value={1.3}>1.3× (+30%)</option>
                  <option value={1.5}>1.5× (+50%)</option>
                </select>
              </div>

              <div className="col-span-2 sm:col-span-2">
                <label className={`block text-xs font-medium mb-1.5 ${textMuted}`}>
                  Frecuencia mensual
                </label>
                <select
                  value={frequencyDelta}
                  onChange={(e) => setFrequencyDelta(Number(e.target.value))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition ${inputStyle}`}
                >
                  <option value={-1}>-1 visita/mes</option>
                  <option value={0}>0 (Estándar)</option>
                  <option value={1}>+1 visita/mes</option>
                  <option value={2}>+2 visitas/mes</option>
                </select>
              </div>
            </div>

            {/* Verificación Humana Compacta + Botón Acción */}
            <div className={`lg:col-span-5 border rounded-xl p-4 space-y-3 ${bgSubCard}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-semibold ${textPrimary}`}>
                  {captchaToken ? 'Identidad verificada' : 'Ordená de menor a mayor distancia'}
                </span>
                <button
                  onClick={loadNewCaptcha}
                  title="Generar nuevo reto"
                  className={`text-xs flex items-center gap-1 transition ${textMuted} hover:opacity-100`}
                >
                  <RotateCcw className="w-3 h-3" /> Reiniciar
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {captchaStops.map((stop) => {
                  const idx = selectedOrder.indexOf(stop.id);
                  const isSelected = idx !== -1;
                  return (
                    <button
                      key={stop.id}
                      onClick={() => handleStopClick(stop.id)}
                      disabled={isSelected || !!captchaToken}
                      className={`px-2.5 py-2 rounded-lg border text-left transition ${
                        isSelected
                          ? darkMode
                            ? 'bg-zinc-100 border-zinc-100 text-zinc-900'
                            : 'bg-zinc-900 border-zinc-900 text-white'
                          : darkMode
                          ? 'bg-zinc-900 border-zinc-700 hover:border-zinc-500 text-zinc-200'
                          : 'bg-white border-zinc-200 hover:border-zinc-400 text-zinc-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-medium">
                        <span className="opacity-60">
                          {isSelected ? `Paso ${idx + 1}` : `Punto ${stop.id}`}
                        </span>
                        {isSelected && <Check className="w-3 h-3 text-emerald-500" />}
                      </div>
                      <div className="text-xs font-medium mt-0.5 truncate">
                        {stop.name.replace('Parada ', '')}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                disabled={!captchaToken || loading}
                onClick={() => executePlan(captchaToken, !baselinePlan)}
                className={`w-full flex items-center justify-center gap-2 font-medium text-sm py-2.5 px-4 rounded-lg transition cursor-pointer disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-zinc-100 hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-600 text-zinc-900'
                    : 'bg-zinc-900 hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-400 text-white'
                }`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {!baselinePlan ? 'Calcular Plan Base' : 'Simular Escenario'}
              </button>
            </div>
          </div>
        </section>

        {/* Estado vacío guiado antes de generar el primer plan */}
        {!currentPlan && (
          <div className={`border border-dashed rounded-xl p-10 text-center space-y-2 ${bgCard}`}>
            <Sparkles className={`w-6 h-6 mx-auto ${textMuted}`} />
            <h2 className={`text-sm font-semibold ${textPrimary}`}>
              Listo para optimizar la planificación mensual
            </h2>
            <p className={`text-xs max-w-md mx-auto ${textMuted}`}>
              Completá el orden de paradas en el panel superior para validar el token de seguridad y calcular la dotación mínima viable, cronograma y rutas diarias.
            </p>
          </div>
        )}

        {/* Notificaciones Operativas (Estilo editorial con borde lateral de acento) */}
        {currentPlan && (currentPlan.warnings.length > 0 || currentPlan.pendingVisits.length > 0) && (
          <div className="space-y-3">
            {currentPlan.warnings.length > 0 && (
              <details
                className={`group border-l-2 border-amber-500 rounded-r-lg px-4 py-2.5 text-xs transition ${
                  darkMode
                    ? 'bg-zinc-900/90 text-zinc-300 border-y border-r border-zinc-800'
                    : 'bg-white text-zinc-700 border-y border-r border-zinc-200/90'
                }`}
              >
                <summary className="font-medium cursor-pointer flex items-center justify-between list-none">
                  <span className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>
                      <strong className={textPrimary}>{currentPlan.warnings.length} tramos</strong> calculados con estimación vial (Fallback Haversine × 1.35)
                    </span>
                  </span>
                  <span className={`text-[11px] flex items-center gap-1 ${textMuted}`}>
                    Ver detalle <ChevronRight className="w-3.5 h-3.5 group-open:rotate-90 transition-transform" />
                  </span>
                </summary>
                <ul className={`mt-2.5 pt-2.5 border-t space-y-1 text-[11px] ${borderSubtle} ${textMuted}`}>
                  {currentPlan.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </details>
            )}

            {currentPlan.pendingVisits.length > 0 && (
              <div
                className={`border-l-2 border-rose-500 rounded-r-lg px-4 py-3 text-xs space-y-1.5 ${
                  darkMode
                    ? 'bg-zinc-900/90 text-zinc-300 border-y border-r border-zinc-800'
                    : 'bg-white text-zinc-700 border-y border-r border-zinc-200/90'
                }`}
              >
                <div className="font-semibold flex items-center gap-2 text-rose-500">
                  <X className="w-3.5 h-3.5" />
                  Visitas pendientes sin asignar ({currentPlan.pendingVisits.reduce((acc, p) => acc + p.missingCount, 0)})
                </div>
                {currentPlan.pendingVisits.map((p) => (
                  <p key={p.siteId} className="text-[11px]">
                    <strong className={textPrimary}>{p.siteName}</strong> ({p.missingCount} pend.): {p.detail}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Área Principal de Resultados */}
        {currentPlan && (
          <section className={`border rounded-xl overflow-hidden ${bgCard}`}>
            <div className={`px-6 pt-4 border-b flex flex-wrap items-center justify-between gap-4 ${borderSubtle}`}>
              <div className="flex gap-6">
                {[
                  { id: 'schedule', label: 'Cronograma Mensual', icon: CalendarDays },
                  { id: 'routes', label: 'Rutas Diarias', icon: Route },
                  { id: 'kpis', label: 'Indicadores', icon: BarChart2 },
                  { id: 'compare', label: 'Comparador', icon: GitCompareArrows },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={`flex items-center gap-2 pb-3.5 text-sm font-medium border-b-2 transition ${
                        active
                          ? darkMode
                            ? 'border-zinc-100 text-zinc-100'
                            : 'border-zinc-900 text-zinc-900'
                          : `border-transparent ${textMuted} hover:opacity-80`
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={exportExcel}
                className="mb-2 flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-medium px-3.5 py-1.5 rounded-lg text-xs transition"
              >
                <Download className="w-3.5 h-3.5" /> Descargar Excel (.xlsx)
              </button>
            </div>

            <div className="p-6">
              {/* TAB 1: CRONOGRAMA MENSUAL */}
              {activeTab === 'schedule' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={selectedPersonFilter}
                        onChange={(e) => setSelectedPersonFilter(e.target.value)}
                        className={`border rounded-lg px-3 py-1.5 text-xs font-medium outline-none ${inputStyle}`}
                      >
                        <option value="ALL">Todo el equipo ({allVisits.length} visitas)</option>
                        {currentPlan.metrics.byPerson.map((p) => (
                          <option key={p.personId} value={p.personId}>
                            {p.personName} ({p.visits} visitas)
                          </option>
                        ))}
                      </select>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
                        <input
                          type="text"
                          placeholder="Filtrar por sitio..."
                          value={searchSiteFilter}
                          onChange={(e) => setSearchSiteFilter(e.target.value)}
                          className={`border rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none ${inputStyle}`}
                        />
                      </div>
                    </div>

                    <button
                      onClick={() => exportCsv('schedule')}
                      className={`flex items-center gap-1.5 border font-medium px-3 py-1.5 rounded-lg text-xs transition ${
                        darkMode
                          ? 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
                          : 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-700'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" /> Exportar CSV
                    </button>
                  </div>

                  <div className={`border rounded-lg overflow-hidden ${borderSubtle}`}>
                    <table className="w-full text-left text-sm">
                      <thead
                        className={`border-b text-xs font-medium ${
                          darkMode
                            ? 'bg-zinc-950/60 border-zinc-800 text-zinc-400'
                            : 'bg-zinc-50 border-zinc-200 text-zinc-500'
                        }`}
                      >
                        <tr>
                          <th className="px-4 py-3">Fecha</th>
                          <th className="px-4 py-3">Sitio</th>
                          <th className="px-4 py-3">Ventana de Atención</th>
                          <th className="px-4 py-3">Responsable</th>
                          <th className="px-4 py-3">Cálculo Vial</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${darkMode ? 'divide-zinc-800/70' : 'divide-zinc-100'}`}>
                        {filteredVisits.map((v, idx) => (
                          <tr
                            key={idx}
                            className={darkMode ? 'hover:bg-zinc-800/40 transition' : 'hover:bg-zinc-50/80 transition'}
                          >
                            <td className={`px-4 py-3 font-mono text-xs tabular-nums ${textMuted}`}>
                              {v.date}
                            </td>
                            <td className={`px-4 py-3 font-medium ${textPrimary}`}>{v.siteName}</td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              {v.start} – {v.end}
                            </td>
                            <td className="px-4 py-3">{v.personName}</td>
                            <td className="px-4 py-3">
                              {v.estimated ? (
                                <span className={`inline-flex items-center gap-1.5 text-xs ${textMuted}`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                  Estimado (Haversine)
                                </span>
                              ) : (
                                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${textPrimary}`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Red Vial Exacta
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: RUTAS DIARIAS */}
              {activeTab === 'routes' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className={`text-xs font-medium ${textMuted}`}>Jornada:</span>
                      <select
                        value={selectedDateFilter}
                        onChange={(e) => setSelectedDateFilter(e.target.value)}
                        className={`border rounded-lg px-3 py-1.5 text-xs font-mono font-medium outline-none ${inputStyle}`}
                      >
                        {uniqueDates.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => exportCsv('routes')}
                      className={`flex items-center gap-1.5 border font-medium px-3 py-1.5 rounded-lg text-xs transition ${
                        darkMode
                          ? 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
                          : 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-700'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" /> Exportar Hoja de Ruta CSV
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {currentPlan.dailyRoutes
                      .filter((r) => r.date === selectedDateFilter)
                      .map((route) => (
                        <div
                          key={`${route.personId}_${route.date}`}
                          className={`border rounded-xl p-5 space-y-4 ${bgSubCard}`}
                        >
                          <div className={`flex items-center justify-between border-b pb-3 ${borderSubtle}`}>
                            <div>
                              <h3 className={`font-semibold text-sm ${textPrimary}`}>{route.personName}</h3>
                              <p className={`text-xs mt-0.5 ${textMuted}`}>
                                Recorrido total: <strong className={textPrimary}>{route.totalKm} km</strong> ·{' '}
                                Atención: <strong className={textPrimary}>{route.serviceMin} min</strong> ·{' '}
                                Viaje: <strong className={textPrimary}>{route.travelMin} min</strong>
                              </p>
                            </div>
                          </div>

                          <ol className={`relative border-l-2 ml-3 space-y-4 py-1 ${borderSubtle}`}>
                            {route.stops.map((s, idx) => {
                              const isBreak = s.type === 'BREAK';
                              const isEnd = s.type === 'START' || s.type === 'END';
                              return (
                                <li key={idx} className="ml-5 relative">
                                  <span
                                    className={`absolute -left-[27px] top-1 w-3.5 h-3.5 rounded-full border-2 ${
                                      darkMode ? 'border-zinc-900' : 'border-white'
                                    } ${
                                      isBreak
                                        ? 'bg-amber-500'
                                        : isEnd
                                        ? 'bg-zinc-400'
                                        : darkMode
                                        ? 'bg-zinc-100'
                                        : 'bg-zinc-900'
                                    }`}
                                  />
                                  <div className={`border rounded-lg p-3 ${bgCard}`}>
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        {isBreak && <Coffee className="w-3.5 h-3.5 text-amber-500" />}
                                        {!isBreak && !isEnd && (
                                          <Navigation className={`w-3.5 h-3.5 ${textPrimary}`} />
                                        )}
                                        <span className={`font-medium text-xs ${textPrimary}`}>{s.label}</span>
                                      </div>
                                      <span className="font-mono text-xs font-medium tabular-nums">
                                        {formatMin(s.serviceStartMin)} – {formatMin(s.serviceEndMin)}
                                      </span>
                                    </div>
                                    <div className={`mt-1.5 flex flex-wrap items-center gap-3 text-[11px] ${textMuted}`}>
                                      {s.travelDurationMin > 0 && (
                                        <span>
                                          Traslado: {s.travelDurationMin} min ({s.travelDistanceKm} km)
                                        </span>
                                      )}
                                      {s.waitMin > 0 && (
                                        <span className="text-amber-500 font-medium">
                                          Espera apertura: {s.waitMin} min
                                        </span>
                                      )}
                                      {s.type === 'START' && <span>Salida de base</span>}
                                      {s.type === 'END' && <span>Cierre de jornada</span>}
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* TAB 3: INDICADORES */}
              {activeTab === 'kpis' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className={`border rounded-xl p-4 ${bgCard}`}>
                      <span className={`text-xs font-medium ${textMuted}`}>Distancia Recorrida</span>
                      <div className={`text-2xl font-semibold mt-1 tabular-nums ${textPrimary}`}>
                        {currentPlan.metrics.totalKm} <span className="text-sm font-normal opacity-50">km</span>
                      </div>
                    </div>
                    <div className={`border rounded-xl p-4 ${bgCard}`}>
                      <span className={`text-xs font-medium ${textMuted}`}>Tiempo en Sitio</span>
                      <div className={`text-2xl font-semibold mt-1 tabular-nums ${textPrimary}`}>
                        {currentPlan.metrics.totalServiceHours}{' '}
                        <span className="text-sm font-normal opacity-50">hrs</span>
                      </div>
                    </div>
                    <div className={`border rounded-xl p-4 ${bgCard}`}>
                      <span className={`text-xs font-medium ${textMuted}`}>Tiempo en Traslado</span>
                      <div className={`text-2xl font-semibold mt-1 tabular-nums ${textPrimary}`}>
                        {currentPlan.metrics.totalTravelHours}{' '}
                        <span className="text-sm font-normal opacity-50">hrs</span>
                      </div>
                    </div>
                    <div className={`border rounded-xl p-4 ${bgCard}`}>
                      <span className={`text-xs font-medium ${textMuted}`}>Utilización Operativa</span>
                      <div
                        className={`text-2xl font-semibold mt-1 tabular-nums ${
                          darkMode ? 'text-emerald-400' : 'text-emerald-700'
                        }`}
                      >
                        {currentPlan.metrics.utilizationPct}%
                      </div>
                    </div>
                  </div>

                  <div className={`flex items-center gap-2 text-xs border rounded-lg px-4 py-2.5 ${bgSubCard} ${textMuted}`}>
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      <strong className={textPrimary}>Cálculo de utilización:</strong> (Horas de Atención + Horas de
                      Traslado) / Horas Netas Disponibles de Jornada (excluyendo pausas y feriados) × 100.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className={`border rounded-lg overflow-hidden ${borderSubtle}`}>
                      <div className={`px-4 py-2.5 border-b text-xs font-semibold ${bgSubCard} ${textPrimary}`}>
                        Rendimiento por Persona
                      </div>
                      <table className="w-full text-xs text-left">
                        <thead className={`border-b ${borderSubtle} ${textMuted}`}>
                          <tr>
                            <th className="px-4 py-2.5">Técnico</th>
                            <th className="px-4 py-2.5">Visitas</th>
                            <th className="px-4 py-2.5">Km</th>
                            <th className="px-4 py-2.5">Atención</th>
                            <th className="px-4 py-2.5">Traslado</th>
                            <th className="px-4 py-2.5">Utilización</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y tabular-nums ${darkMode ? 'divide-zinc-800' : 'divide-zinc-100'}`}>
                          {currentPlan.metrics.byPerson.map((p) => (
                            <tr key={p.personId}>
                              <td className={`px-4 py-2.5 font-medium ${textPrimary}`}>{p.personName}</td>
                              <td className="px-4 py-2.5">{p.visits}</td>
                              <td className="px-4 py-2.5">{p.km}</td>
                              <td className="px-4 py-2.5">{p.serviceHours}h</td>
                              <td className="px-4 py-2.5">{p.travelHours}h</td>
                              <td className={`px-4 py-2.5 font-semibold ${textPrimary}`}>{p.utilizationPct}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className={`border rounded-lg overflow-hidden ${borderSubtle}`}>
                      <div className={`px-4 py-2.5 border-b text-xs font-semibold ${bgSubCard} ${textPrimary}`}>
                        Regularidad de Intervalos entre Visitas (CV = σ / μ)
                      </div>
                      <table className="w-full text-xs text-left">
                        <thead className={`border-b ${borderSubtle} ${textMuted}`}>
                          <tr>
                            <th className="px-4 py-2.5">Sitio</th>
                            <th className="px-4 py-2.5">Intervalo Medio</th>
                            <th className="px-4 py-2.5">Coef. Variación (CV)</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y tabular-nums ${darkMode ? 'divide-zinc-800' : 'divide-zinc-100'}`}>
                          {currentPlan.regularityBySite.map((r) => (
                            <tr key={r.siteId}>
                              <td className="px-4 py-2.5">{r.siteName}</td>
                              <td className={`px-4 py-2.5 ${textMuted}`}>{r.avgIntervalDays} días</td>
                              <td className={`px-4 py-2.5 font-mono font-medium ${textPrimary}`}>{r.cv}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: COMPARADOR DE ESCENARIOS */}
              {activeTab === 'compare' && baselinePlan && (
                <div className="space-y-4">
                  <p className={`text-xs ${textMuted}`}>
                    Comparativa entre el <strong className={textPrimary}>Plan Base</strong> (primer escenario calculado) y la{' '}
                    <strong className={textPrimary}>Simulación Actual</strong>.
                  </p>
                  <div className={`border rounded-lg overflow-hidden ${borderSubtle}`}>
                    <table className="w-full text-sm text-left">
                      <thead className={`border-b text-xs font-medium ${bgSubCard} ${textMuted}`}>
                        <tr>
                          <th className="px-4 py-3">Indicador</th>
                          <th className="px-4 py-3">Plan Base</th>
                          <th className="px-4 py-3">Escenario Actual</th>
                          <th className="px-4 py-3">Variación</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y tabular-nums ${darkMode ? 'divide-zinc-800' : 'divide-zinc-100'}`}>
                        <tr>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>Dotación Necesaria</td>
                          <td className={`px-4 py-3 ${textMuted}`}>
                            {formatPeopleCount(baselinePlan.selectedPeopleIds.length)}
                          </td>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>
                            {formatPeopleCount(currentPlan.selectedPeopleIds.length)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {currentPlan.selectedPeopleIds.length - baselinePlan.selectedPeopleIds.length > 0
                              ? `+${currentPlan.selectedPeopleIds.length - baselinePlan.selectedPeopleIds.length}`
                              : currentPlan.selectedPeopleIds.length - baselinePlan.selectedPeopleIds.length}
                          </td>
                        </tr>
                        <tr>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>Visitas Cubiertas</td>
                          <td className={`px-4 py-3 ${textMuted}`}>
                            {baselinePlan.metrics.totalPlannedVisits} / {baselinePlan.metrics.totalRequiredVisits}
                          </td>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>
                            {currentPlan.metrics.totalPlannedVisits} / {currentPlan.metrics.totalRequiredVisits}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {currentPlan.metrics.totalPlannedVisits - baselinePlan.metrics.totalPlannedVisits > 0
                              ? `+${currentPlan.metrics.totalPlannedVisits - baselinePlan.metrics.totalPlannedVisits}`
                              : currentPlan.metrics.totalPlannedVisits - baselinePlan.metrics.totalPlannedVisits}
                          </td>
                        </tr>
                        <tr>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>Distancia Total</td>
                          <td className={`px-4 py-3 ${textMuted}`}>{baselinePlan.metrics.totalKm} km</td>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>
                            {currentPlan.metrics.totalKm} km
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {(currentPlan.metrics.totalKm - baselinePlan.metrics.totalKm).toFixed(2)} km
                          </td>
                        </tr>
                        <tr>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>
                            Carga Horaria (Atención + Viaje)
                          </td>
                          <td className={`px-4 py-3 ${textMuted}`}>
                            {(
                              baselinePlan.metrics.totalServiceHours + baselinePlan.metrics.totalTravelHours
                            ).toFixed(2)}{' '}
                            h
                          </td>
                          <td className={`px-4 py-3 font-medium ${textPrimary}`}>
                            {(
                              currentPlan.metrics.totalServiceHours + currentPlan.metrics.totalTravelHours
                            ).toFixed(2)}{' '}
                            h
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {(
                              currentPlan.metrics.totalServiceHours +
                              currentPlan.metrics.totalTravelHours -
                              (baselinePlan.metrics.totalServiceHours + baselinePlan.metrics.totalTravelHours)
                            ).toFixed(2)}{' '}
                            h
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}