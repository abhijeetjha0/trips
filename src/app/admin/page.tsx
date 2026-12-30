import { AdminClient } from '@/components/admin/AdminClient';
import { getAdminOverview } from '@/db/repository';
import {
  getAdminSession,
  isAccessKeyConfigured,
} from '@/lib/auth/admin';
import { isGoogleOAuthConfigured } from '@/lib/auth/google';

export const dynamic = 'force-dynamic';

export default async function AdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const resolvedParams = searchParams ? await searchParams : undefined;
  const session = await getAdminSession();
  const googleEnabled = isGoogleOAuthConfigured();
  const accessKeyEnabled = isAccessKeyConfigured();

  if (!session) {
    return (
      <AdminClient
        initial={{
          authenticated: false,
          googleEnabled,
          accessKeyEnabled,
          oauthError: resolvedParams?.error ?? null,
        }}
      />
    );
  }

  const overview = await getAdminOverview();
  return (
    <AdminClient
      initial={{
        authenticated: true,
        user: { email: session.email, name: session.name, picture: session.picture ?? null },
        googleEnabled,
        accessKeyEnabled,
        ...overview,
      }}
    />
  );
}
