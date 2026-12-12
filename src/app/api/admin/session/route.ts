import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/admin';

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { authenticated: false },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        email: session.email,
        name: session.name,
        picture: session.picture ?? null,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
