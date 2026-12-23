import { EmptyState, Screen } from '../../shared/ui';

/*
 * Phase 2 baseline placeholder exports for Group A.
 * The Group A sub-agent replaces these with the Welcome, Servers, Home,
 * All conversations and New conversation screens specified in docs/phase-1-spec.md.
 */

function Placeholder({ name }: { name: string }) {
  return (
    <Screen width="reading">
      <EmptyState icon="laptop" title={name} body="This screen is being built in Phase 2." />
    </Screen>
  );
}

export function WelcomeScreen() {
  return <Placeholder name="Welcome / first run" />;
}

export function ServersScreen() {
  return <Placeholder name="Servers" />;
}

export function AddServerScreen() {
  return <Placeholder name="Add server" />;
}

export function EditServerScreen() {
  return <Placeholder name="Edit server" />;
}

export function HomeScreen() {
  return <Placeholder name="Conversations" />;
}

export function AllConversationsScreen() {
  return <Placeholder name="All conversations" />;
}

export function NewConversationScreen() {
  return <Placeholder name="New conversation" />;
}
