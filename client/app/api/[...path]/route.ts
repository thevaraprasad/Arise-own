import type { NextRequest } from 'next/server';
import { handleApi } from '../../../src/server/api';

export const runtime = 'nodejs';

export function GET(request: NextRequest) {
  return handleApi(request);
}

export function POST(request: NextRequest) {
  return handleApi(request);
}
