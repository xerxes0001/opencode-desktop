import { EmptyState, Screen } from '../../shared/ui';

/* Phase 2 baseline placeholder for Group B. Replaced by the Conversation screen. */

export function ConversationScreen() {
  return (
    <Screen width="reading" scroll={false} data-testid="conversation-screen">
      <EmptyState
        icon="messages"
        title="Conversation"
        body="This screen is being built in Phase 2."
      />
    </Screen>
  );
}
