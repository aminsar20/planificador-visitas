import crypto from 'crypto';

interface ChallengeRecord {
  id: string;
  stops: { id: string; name: string; distFromOriginKm: number }[];
  expectedOrder: string[];
  status: 'PENDING' | 'VERIFIED' | 'CONSUMED';
  createdAt: number;
}

// Persistencia en globalThis para sobrevivir recargas en desarrollo de Next.js
const globalStore = globalThis as unknown as { __captchaStore?: Map<string, ChallengeRecord> };
const store = globalStore.__captchaStore ?? new Map<string, ChallengeRecord>();
globalStore.__captchaStore = store;
store.set('token-ya-consumido-demo', {
  id: 'token-ya-consumido-demo',
  stops: [],
  expectedOrder: [],
  status: 'CONSUMED',
  createdAt: Date.now(),
});

export function createCaptchaChallenge() {
  const id = crypto.randomUUID();
  const candidates = [
    { id: 'A', name: 'Parada Cercana (2 km)', distFromOriginKm: 2 },
    { id: 'B', name: 'Parada Media (6 km)', distFromOriginKm: 6 },
    { id: 'C', name: 'Parada Lejana (14 km)', distFromOriginKm: 14 },
  ];
  // Mezclar orden visual
  const shuffled = [...candidates].sort(() => Math.random() - 0.5);
  const expectedOrder = [...candidates]
    .sort((a, b) => a.distFromOriginKm - b.distFromOriginKm)
    .map((s) => s.id);

  store.set(id, {
    id,
    stops: shuffled,
    expectedOrder,
    status: 'PENDING',
    createdAt: Date.now(),
  });

  return { challengeId: id, stops: shuffled };
}

export function verifyCaptchaChallenge(challengeId: string, userOrder: string[], solveTimeMs: number) {
  const record = store.get(challengeId);
  if (!record) return { ok: false, code: 404, error: 'Reto inexistente o expirado.' };
  if (record.status !== 'PENDING') return { ok: false, code: 409, error: 'El reto ya fue utilizado o verificado.' };
  if (solveTimeMs < 500) return { ok: false, code: 400, error: 'Resolución demasiado rápida (posible bot).' };

  const isCorrect =
    userOrder.length === record.expectedOrder.length &&
    userOrder.every((val, idx) => val === record.expectedOrder[idx]);

  if (!isCorrect) return { ok: false, code: 400, error: 'Secuencia incorrecta. Ordená de menor a mayor distancia.' };

  record.status = 'VERIFIED';
  return { ok: true, code: 200, captchaToken: challengeId };
}

export function consumeCaptchaToken(token?: string | null): { valid: boolean; status: number; message: string } {
  if (!token) {
    return { valid: false, status: 403, message: 'CAPTCHA no resuelto o token ausente.' };
  }
  const record = store.get(token);
  if (!record) {
    return { valid: false, status: 403, message: 'Token de CAPTCHA inválido.' };
  }
  if (record.status === 'PENDING') {
    return { valid: false, status: 403, message: 'CAPTCHA pendiente de resolución.' };
  }
  if (record.status === 'CONSUMED') {
    return { valid: false, status: 409, message: 'CAPTCHA ya utilizado (replay bloqueado).' };
  }

  record.status = 'CONSUMED';
  return { valid: true, status: 200, message: 'OK' };
}