'use client';

import Link, { type LinkProps } from 'next/link';
import { useRouter } from 'next/navigation';
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { runWithViewTransition } from './useViewTransition';

interface TransitionLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>,
    LinkProps {
  children: ReactNode;
  focusTargetId?: string;
}

export function TransitionLink({
  href,
  children,
  onClick,
  focusTargetId,
  ...rest
}: TransitionLinkProps) {
  const router = useRouter();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }

    const targetUrl = typeof href === 'string' ? href : href.pathname ?? '/';
    if (targetUrl.startsWith('#') || targetUrl.startsWith('http')) {
      return;
    }

    event.preventDefault();
    runWithViewTransition(() => {
      router.push(targetUrl);
    }, focusTargetId);
  };

  return (
    <Link href={href} onClick={handleClick} {...rest}>
      {children}
    </Link>
  );
}
