import { StudioClient } from '@/components/studio/StudioClient';
import { getStudioOverview } from '@/db/repository';
import { isStudioAuthenticated } from '@/lib/auth/studio';

export const dynamic = 'force-dynamic';

export default async function StudioPage() {
  const authenticated = await isStudioAuthenticated();
  if (!authenticated) {
    return <StudioClient initial={{ authenticated: false }} />;
  }

  const overview = await getStudioOverview();
  return <StudioClient initial={{ authenticated: true, ...overview }} />;
}
