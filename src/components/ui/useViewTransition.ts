'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

export function runWithViewTransition(update: () => void, focusTargetId?: string): void {
  const focusTarget = () => {
    if (!focusTargetId) return;
    requestAnimationFrame(() => {
      document.getElementById(focusTargetId)?.focus();
    });
  };

  if (typeof document === 'undefined' || !('startViewTransition' in document)) {
    update();
    focusTarget();
    return;
  }

  const startVT = document.startViewTransition.bind(document);
  const transition = startVT(() => {
    update();
  });

  transition.finished.finally(() => {
    focusTarget();
  });
}

export function useViewTransitionNavigation() {
  const router = useRouter();

  return useCallback(
    (href: string, focusTargetId?: string) => {
      runWithViewTransition(() => {
        router.push(href);
      }, focusTargetId);
    },
    [router],
  );
}
