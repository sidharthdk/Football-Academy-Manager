import { Suspense, type ReactNode } from 'react';
import { Panel } from '@/components/ui/Layout';
import { SkeletonRows } from '@/components/ui/States';

export function RouteFallback() {
  return (
    <Panel>
      <SkeletonRows rows={6} label="Loading page" />
    </Panel>
  );
}

export function RouteSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}
