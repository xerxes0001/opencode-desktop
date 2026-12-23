import { useEffect, useState } from 'react';
import { Button, Dialog, Field, Icon, ListRow, Sheet } from '../../../shared/ui';
import { toAppError } from '../../../shared/api/errors';
import styles from './conversation.module.css';

export interface ConversationActionsSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  onRename: () => void;
  onChanges: () => void;
  onDelete: () => void;
}

export function ConversationActionsSheet({
  open,
  title,
  onClose,
  onRename,
  onChanges,
  onDelete,
}: ConversationActionsSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      data-testid="chat-actions-sheet"
      footer={
        <div className={styles.actionsSheetFooter}>
          <Button
            variant="ghost"
            size="md"
            fullWidth
            onClick={onClose}
            data-testid="chat-actions-close"
          >
            Close
          </Button>
        </div>
      }
    >
      <div className={styles.actionsSheetList}>
        <ListRow
          leading={<Icon name="edit" size="sm" />}
          title="Rename"
          onClick={onRename}
          chevron
          data-testid="chat-action-rename"
        />
        <ListRow
          leading={<Icon name="fileDiff" size="sm" />}
          title="Changes"
          onClick={onChanges}
          chevron
          data-testid="chat-action-changes"
        />
        <ListRow
          leading={<Icon name="trash" size="sm" />}
          title="Delete conversation"
          onClick={onDelete}
          attention
          chevron
          data-testid="chat-action-delete"
        />
      </div>
    </Sheet>
  );
}

export interface RenameConversationDialogProps {
  open: boolean;
  initialTitle: string;
  onClose: () => void;
  onRename: (title: string) => Promise<void>;
}

export function RenameConversationDialog({
  open,
  initialTitle,
  onClose,
  onRename,
}: RenameConversationDialogProps) {
  const [value, setValue] = useState(initialTitle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initialTitle);
    setError(null);
    setSaving(false);
  }, [open, initialTitle]);

  const handleSave = async () => {
    if (saving) return;
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Enter a title.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onRename(trimmed);
      onClose();
    } catch (cause) {
      setError(toAppError(cause).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      dismissible={!saving}
      showClose={!saving}
      title="Rename conversation"
      data-testid="chat-rename-dialog"
      footer={
        <>
          <Button
            variant="ghost"
            size="md"
            onClick={onClose}
            disabled={saving}
            data-testid="chat-rename-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={saving}
            onClick={() => void handleSave()}
            data-testid="chat-rename-save"
          >
            Save
          </Button>
        </>
      }
    >
      <Field
        label="Title"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            void handleSave();
          }
        }}
        error={error ?? undefined}
        placeholder="Conversation title"
        maxLength={200}
        autoFocus
        disabled={saving}
        containerClassName={styles.dialogField}
        data-testid="chat-rename-input"
      />
    </Dialog>
  );
}

export interface DeleteConversationDialogProps {
  open: boolean;
  onClose: () => void;
  onDelete: () => Promise<void>;
}

export function DeleteConversationDialog({
  open,
  onClose,
  onDelete,
}: DeleteConversationDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDeleting(false);
    setError(null);
  }, [open]);

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
      onClose();
    } catch (cause) {
      setError(toAppError(cause).message);
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!deleting) onClose();
      }}
      dismissible={!deleting}
      showClose={!deleting}
      title="Delete this conversation?"
      description="This deletes the conversation and its messages from the server. It can’t be undone."
      data-testid="chat-delete-dialog"
      footer={
        <>
          <Button
            variant="ghost"
            size="md"
            onClick={onClose}
            disabled={deleting}
            data-testid="chat-delete-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="attention"
            size="md"
            leadingIcon="trash"
            loading={deleting}
            onClick={() => void handleDelete()}
            data-testid="chat-delete-confirm"
          >
            Delete
          </Button>
        </>
      }
    >
      {error && (
        <p className={styles.dialogError} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
