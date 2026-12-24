import { useEffect, type ReactNode } from 'react';
import {
  HashRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import {
  AddServerScreen,
  AllConversationsScreen,
  EditServerScreen,
  HomeScreen,
  NewConversationScreen,
  ServersScreen,
  WelcomeScreen,
} from '../features/group-a';
import { ConversationScreen } from '../features/group-b';
import {
  FormRendererHost,
  PermissionSheetHost,
  RequestsScreen,
  ReviewScreen,
} from '../features/group-c';
import {
  AboutScreen,
  AgentSettingsScreen,
  AppearanceScreen,
  ConversationSettingsScreen,
  ModelPickerHost,
  NotificationsScreen,
  SettingsHubScreen,
  ThisAppScreen,
  VoiceScreen,
} from '../features/group-d';
import { initConnection, useConnection } from '../shared/state/connection';
import { TerminalScreen } from '../features/terminal';
import { ToastHost } from '../shared/ui';
import { AppErrorBoundary } from './AppErrorBoundary';
import { AppShell } from './AppShell';
import { AppShortcuts } from './AppShortcuts';
import { NotFoundScreen } from './NotFoundScreen';
import { NotificationHost } from './NotificationHost';

function BootstrapRedirect() {
  const { profiles, activeProfileId } = useConnection();
  const hasProfile = profiles.length > 0 && Boolean(activeProfileId);
  return <Navigate to={hasProfile ? '/home' : '/welcome'} replace />;
}

/** Redirects to Welcome when no server profile exists, preserving the intended hash in `next`. */
function RequireProfile({ children }: { children: ReactNode }) {
  const { profiles, activeProfileId } = useConnection();
  const location = useLocation();
  if (profiles.length === 0 || !activeProfileId) {
    const intended = `${location.pathname}${location.search}`;
    const next = intended && intended !== '/' ? `?next=${encodeURIComponent(intended)}` : '';
    return <Navigate to={`/welcome${next}`} replace />;
  }
  return <>{children}</>;
}

function Protected() {
  return (
    <RequireProfile>
      <Outlet />
    </RequireProfile>
  );
}

function guarded(element: ReactNode) {
  return <RequireProfile>{element}</RequireProfile>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<BootstrapRedirect />} />
        <Route path="welcome" element={<WelcomeScreen />} />
        <Route path="servers" element={<ServersScreen />} />
        <Route path="servers/new" element={<AddServerScreen />} />
        <Route path="servers/:id" element={guarded(<EditServerScreen />)} />

        <Route path="home" element={guarded(<HomeScreen />)} />
        <Route path="conversations" element={guarded(<AllConversationsScreen />)} />
        <Route path="new" element={guarded(<NewConversationScreen />)} />
        <Route path="session/:id" element={guarded(<ConversationScreen />)} />
        <Route path="session/:id/changes" element={guarded(<ReviewScreen />)} />
        <Route path="requests" element={guarded(<RequestsScreen />)} />
        <Route path="terminal" element={guarded(<TerminalScreen />)} />

        <Route element={<Protected />}>
          <Route path="settings" element={<SettingsHubScreen />} />
          <Route path="settings/agent" element={<AgentSettingsScreen />} />
          <Route path="settings/conversations" element={<ConversationSettingsScreen />} />
          <Route path="settings/app" element={<ThisAppScreen />} />
          <Route path="settings/appearance" element={<AppearanceScreen />} />
          <Route path="settings/notifications" element={<NotificationsScreen />} />
          <Route path="settings/voice" element={<VoiceScreen />} />
          <Route path="settings/about" element={<AboutScreen />} />
        </Route>

        <Route path="*" element={<NotFoundScreen />} />
      </Route>
    </Routes>
  );
}

export function App() {
  useEffect(() => {
    initConnection();
  }, []);

  return (
    <AppErrorBoundary>
      <HashRouter>
        <AppRoutes />
        <AppShortcuts />
        <PermissionSheetHost />
        <FormRendererHost />
        <ModelPickerHost />
        <ToastHost />
        <NotificationHost />
      </HashRouter>
    </AppErrorBoundary>
  );
}
