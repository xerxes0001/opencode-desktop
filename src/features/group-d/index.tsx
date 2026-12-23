import { EmptyState, Screen } from '../../shared/ui';

/*
 * Phase 2 baseline exports for Group D. The Group D sub-agent replaces the
 * placeholders; ModelPickerHost is mounted once at the app root and renders the
 * session/default/switch-model picker overlay.
 */

function Placeholder({ name }: { name: string }) {
  return (
    <Screen width="settings">
      <EmptyState icon="settings" title={name} body="This screen is being built in Phase 2." />
    </Screen>
  );
}

export function SettingsHubScreen() {
  return <Placeholder name="Settings" />;
}

export function AgentSettingsScreen() {
  return <Placeholder name="Default agent" />;
}

export function ConversationSettingsScreen() {
  return <Placeholder name="Conversation defaults" />;
}

export function ThisAppScreen() {
  return <Placeholder name="This app" />;
}

export function AppearanceScreen() {
  return <Placeholder name="Appearance" />;
}

export function NotificationsScreen() {
  return <Placeholder name="Notifications" />;
}

export function VoiceScreen() {
  return <Placeholder name="Voice typing" />;
}

export function AboutScreen() {
  return <Placeholder name="Help & About" />;
}

export function ModelPickerHost() {
  return null;
}
