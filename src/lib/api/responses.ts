import { NextResponse } from 'next/server';
import { PUBLIC_API_CACHE_HEADERS } from '@/lib/cache';

export function jsonOk<T>(data: T, cached = false, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: cached ? PUBLIC_API_CACHE_HEADERS : undefined,
  });
}

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}
