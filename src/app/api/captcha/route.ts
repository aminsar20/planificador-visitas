import { NextResponse } from 'next/server';
import { createCaptchaChallenge, verifyCaptchaChallenge } from '@/lib/captcha';

export async function GET() {
  return NextResponse.json(createCaptchaChallenge());
}

export async function POST(req: Request) {
  const body = await req.json();
  const result = verifyCaptchaChallenge(body.challengeId, body.order ?? [], body.solveTimeMs ?? 0);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.code });
  }
  return NextResponse.json({ captchaToken: result.captchaToken });
}