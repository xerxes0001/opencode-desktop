import type { PermissionRequest } from '../../../shared/api/types';
import { Button, Dialog } from '../../../shared/ui';
import { truncateResource } from '../lib/permissionTitle';
import styles from '../styles/approvals.module.css';

export interface AlwaysAllowDialogProps {
  open: boolean;
  request: PermissionRequest;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Two-step confirmation for "always": lists the exact patterns that will be
 * remembered for this project before anything is sent to the server.
 */
export function AlwaysAllowDialog({
  open,
  request,
  busy,
  onCancel,
  onConfirm,
}: AlwaysAllowDialogProps) {
  const patterns = (request.save?.length ? request.save : request.resources ?? []).filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  const label = patterns.length
    ? patterns.map((pattern) => `\`${truncateResource(pattern, 40)}\``).join(', ')
    : 'this tool';

  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onCancel}
      dismissible={!busy}
      showClose={false}
      title={`Always allow ${label}?`}
      data-testid="permission-always-confirm"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
            data-testid="permission-always-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={onConfirm}
            loading={busy}
            data-testid="permission-always-confirm-button"
          >
            Always allow
          </Button>
        </>
      }
    >
      <p className={styles.dialogBody}>
        OpenCode will remember this choice for this project. You can remove saved grants from
        the server later.
      </p>
      {patterns.length > 0 && (
        <ul className={styles.patternList}>
          {patterns.map((pattern) => (
            <li key={pattern} className={styles.patternItem}>
              {pattern}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
