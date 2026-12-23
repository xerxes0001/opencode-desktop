import { EmptyState, Screen } from '../../shared/ui';

/*
 * Phase 2 baseline exports for Group C. The Group C sub-agent replaces the
 * placeholders; app-level hosts are mounted once at the app root and render
 * nothing until an approval sheet/form or request card is opened.
 */

export function RequestsScreen() {
  return (
    <Screen width="reading">
      <EmptyState icon="shield" title="Requests" body="This screen is being built in Phase 2." />
    </Screen>
  );
}

export function ReviewScreen() {
  return (
    <Screen width="review">
      <EmptyState icon="fileDiff" title="Changes" body="This screen is being built in Phase 2." />
    </Screen>
  );
}

export function PermissionCard(_props: Record<string, unknown>) {
  return null;
}

export function FormRequestCard(_props: Record<string, unknown>) {
  return null;
}

export function PermissionSheetHost() {
  return null;
}

export function FormRendererHost() {
  return null;
}
