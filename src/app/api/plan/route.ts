import { NextResponse } from 'next/server';
import { consumeCaptchaToken } from '@/lib/captcha';
import { generateMonthlyPlan } from '@/lib/planner';

export async function POST(req: Request) {
  const role = req.headers.get('x-user-role');
  if (role !== 'supervisor') {
    return NextResponse.json(
      { error: 'Acceso denegado: se requiere rol supervisor.' },
      { status: 403 }
    );
  }

  const captchaToken = req.headers.get('x-captcha-token');
  const tokenCheck = consumeCaptchaToken(captchaToken);

  if (!tokenCheck.valid) {
    return NextResponse.json(
      { error: tokenCheck.message },
      { status: tokenCheck.status }
    );
  }

  const body = await req.json().catch(() => ({}));
  const plan = generateMonthlyPlan({
    minDaySeparation: Number(body.minDaySeparation ?? 8),
    maxPeople: body.maxPeople ? Number(body.maxPeople) : undefined,
    durationMultiplier: Number(body.durationMultiplier ?? 1),
    frequencyDelta: Number(body.frequencyDelta ?? 0),
    shiftDeltaMinutes: Number(body.shiftDeltaMinutes ?? 0),
  });

  return NextResponse.json(plan);
}