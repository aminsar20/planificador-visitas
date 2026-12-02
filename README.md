# Planificador Mensual de Visitas

Aplicación web desarrollada con **Next.js (App Router), TypeScript y Tailwind CSS** para optimizar la asignación mensual de visitas técnicas en campo, calcular la dotación mínima viable y generar hojas de ruta diarias auditables.

---

## 1. Instalación y Ejecución

### Requisitos previos
- Node.js 20 o superior
- npm 10 o superior

### Pasos
1. Instalar dependencias: `npm install`
2. Ejecutar suite de pruebas automatizadas: `npm test`
3. Iniciar servidor de desarrollo: `npm run dev`

Abrir `http://localhost:3000` en el navegador. El sistema incluye un conjunto de datos de ejemplo precargado (`src/domain/seed.ts`) correspondiente a diciembre de 2026 con 8 sitios distribuidos en el área metropolitana de Asunción y un equipo de 3 técnicos con distintas bases de inicio y retorno.

---

## 2. Supuestos y Modelado del Dominio

1. **Discretización temporal:** El tiempo diario se modela en minutos enteros desde las `00:00` para evitar errores de punto flotante en comparaciones de ventanas horarias y pausas.
2. **Jornada completa y pausas:** Cada técnico inicia su día en su punto de origen (`startLocation`), realiza sus visitas respetando las ventanas de atención de cada sitio (`[startMin, endMin]`), cumple su pausa obligatoria dentro de la franja permitida y retorna a su punto de finalización (`endLocation`), que puede diferir del punto de salida.
3. **Calendario y separación mínima:** Se excluyen domingos y días no laborables configurados (`2026-12-08`, `2026-12-25`), respetando además los días disponibles de cada persona. Entre dos visitas consecutivas al mismo sitio debe transcurrir al menos `minDaySeparation` días calendario (mínimo 2 días para evitar visitas consecutivas).
4. **Cálculo vial y fallback:** Se consulta primero una matriz precalculada de distancias y tiempos reales entre nodos (`src/lib/routing.ts`). Cuando un par origen-destino no existe en la matriz, el sistema aplica automáticamente una estimación geodésica mediante la fórmula de **Haversine × 1.35** (factor de tortuosidad urbana) asumiendo una velocidad media de 32 km/h, y registra una advertencia explícita visible para el supervisor.

---

## 3. Método de Planificación, Regularidad y Limitaciones

### Heurística de construcción y búsqueda de dotación mínima
1. **Búsqueda incremental de dotación ($k = 1 \dots N$):** El motor evalúa combinaciones crecientes de personal ($k = 1, 2, \dots, N$). Para cada subconjunto, ejecuta una asignación constructiva guiada por urgencia (sitios con menos días permitidos y mayor frecuencia pendiente) e inserción de menor costo marginal (mínimo incremento de minutos de traslado y espera).
2. **Desempate:** Entre planes con igual dotación y cobertura, se prioriza aquel con menor suma total de traslados y esperas acumuladas.
3. **¿Es demostrable que el resultado es el mínimo global?** No en sentido matemático estricto. El problema general corresponde a una variante del *Periodic Vehicle Routing Problem with Time Windows (PVRPTW)*, el cual es **NP-hard**. La heurística utilizada encuentra una cota superior mínima viable en milisegundos, pero no garantiza optimalidad global en instancias arbitrariamente grandes donde una permutación no voraz podría ahorrar un recurso.
4. **Cuándo el método no puede determinar si existe solución:** Cuando quedan visitas sin asignar tras evaluar los días hábiles o el tope de personal, el motor reporta la causa directa si es determinística (días permitidos incompatibles con el equipo o imposibilidad aritmética de cumplir la frecuencia dada la separación mínima en el mes). En cambio, cuando las visitas pendientes se deben a fragmentación de ventanas horarias y tiempos de viaje entre múltiples sitios concurrentes, la heurística no puede demostrar matemáticamente si existe una combinación exacta factible sin recorrer el espacio combinatorio completo.

### Indicadores clave
- **Regularidad de intervalos:** Se mide por sitio mediante el **Coeficiente de Variación** $CV = \sigma / \mu$, donde $\mu$ es el promedio de días calendario entre visitas consecutivas y $\sigma$ su desviación estándar (valores cercanos a `0` indican distribución uniforme).
- **Porcentaje de utilización:**
  $$\text{Utilización (\%)} = \frac{\text{Horas de Atención} + \text{Horas de Traslado}}{\text{Horas Netas Disponibles de Jornada}} \times 100$$
  Las horas netas descuentan pausas obligatorias y días no laborables.

---

## 4. Seguridad y CAPTCHA de Desarrollo Propio

### Riesgos priorizados y controles aplicados
1. **Exposición de ubicaciones y rutinas del personal:** El endpoint `POST /api/plan` exige autorización explícita mediante cabecera de rol (`x-user-role: supervisor`), bloqueando solicitudes no autorizadas (`HTTP 403`).
2. **Automatización y abuso de cómputo (DoS lógico):** Cada ejecución de planificación requiere resolver un reto CAPTCHA propio previo (`GET /api/captcha` → `POST /api/captcha`) consistente en ordenar paradas de menor a mayor distancia respecto a la base.
3. **Ataques de repetición (Replay Attacks):** Los tokens emitidos siguen una máquina de estados en servidor (`PENDING → VERIFIED → CONSUMED`). Una vez utilizado un token, cualquier reintento con el mismo identificador es rechazado con `HTTP 409 Conflict`.
4. **Validación de velocidad humana:** Se descartan resoluciones automatizadas inhumanas (`solveTimeMs < 400 ms`).

### Verificación en la aplicación
Desde el panel superior **Auditoría Seguridad** en la interfaz web se pueden disparar en vivo los tres escenarios sobre `/api/plan`:
- **Reto válido:** Emite token de un solo uso y responde `HTTP 200 OK`.
- **Sin resolver / sin token:** Rechaza la operación con `HTTP 403 Forbidden`.
- **Token reutilizado:** Rechaza el segundo intento con `HTTP 409 Conflict`.

---

## 5. Pruebas Automatizadas

El proyecto incluye pruebas unitarias con **Vitest** (`src/tests/planner.test.ts`) que validan las restricciones críticas del motor:
1. Rechazo de asignaciones cuya atención finaliza fuera de la franja horaria permitida del sitio (`simulateDailyRoute` devuelve `null`).
2. Detección y reporte de visitas pendientes (`SEPARATION_CONFLICT`) cuando la frecuencia solicitada viola la separación mínima de días calendario del mes.

---

## 6. Documentación de Uso de Inteligencia Artificial

Durante el desarrollo se utilizó asistencia de IA (Gemini) como herramienta de apoyo bajo supervisión y validación técnica:

### Decisión 1: Arquitectura del motor de planificación y manejo de ventanas horarias
- **Qué se le pidió:** Diseñar un algoritmo en TypeScript capaz de distribuir visitas mensuales respetando separación mínima en días calendario, ventanas horarias por sitio, pausas obligatorias y puntos de inicio/fin distintos por técnico.
- **Respuesta recibida:** Propuso una estructura en dos fases: selección de días candidatos respetando separación mínima y simulación secuencial de la jornada minuto a minuto insertando la pausa de almuerzo dinámicamente antes o después de cada visita.
- **Qué se aceptó y qué se corrigió:** Se aceptó la representación entera en minutos y la inserción dinámica de pausas. Se corrigió el cálculo de utilización inicial propuesto por la IA porque dividía sobre la jornada bruta sin descontar la duración de la pausa obligatoria, lo que subestimaba la ocupación real del técnico.
- **Cómo se comprobó:** Se escribieron pruebas unitarias en `src/tests/planner.test.ts` verificando casos borde de cierre de ventana horaria y se auditaron manualmente los horarios de salida, espera, atención, pausa y retorno en la pestaña *Rutas Diarias*.

### Decisión 2: Diseño del CAPTCHA propio con protección anti-replay y exportación de reportes
- **Qué se le pidió:** Implementar un mecanismo de verificación humana sin dependencias externas de terceros que permitiera demostrar respuestas `200`, `403` y `409`, junto con exportación de cronogramas y rutas.
- **Respuesta recibida:** Generó un reto de ordenamiento espacial de paradas por distancia con almacenamiento en memoria y exportación CSV separada por comas en UTF-8 simple.
- **Qué se aceptó y qué se corrigió:** Se aceptó la máquina de estados del token (`PENDING → VERIFIED → CONSUMED`) persistida en `globalThis` para sobrevivir recargas en desarrollo. Se corrigió la exportación CSV agregando BOM UTF-8 (`\uFEFF`) y separador punto y coma (`;`) para evitar corrupción de tildes en Excel en español, y se incorporó exportación nativa `.xlsx` estilizada mediante `exceljs`.
- **Cómo se comprobó:** Se probaron los tres estados HTTP desde la consola de auditoría de la interfaz y se abrieron los archivos `.csv` y `.xlsx` generados directamente en Microsoft Excel verificando codificación, columnas y totales.