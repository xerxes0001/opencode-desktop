import { useLocation, useNavigate } from 'react-router-dom';
import { useConnection } from '../shared/state/connection';
import { Button, EmptyState, Screen } from '../shared/ui';

export function NotFoundScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profiles, activeProfileId } = useConnection();
  const hasProfile = profiles.length > 0 && Boolean(activeProfileId);
  const target = hasProfile ? '/home' : '/welcome';

  return (
    <Screen width="reading" data-testid="not-found-screen">
      <EmptyState
        icon="search"
        title="This page isn’t here."
        body={
          <>
            Nothing is routed at <span className="text-mono">{location.pathname || '#'}</span>. Go back
            to {hasProfile ? 'your conversations' : 'the welcome screen'}.
          </>
        }
        action={
          <Button variant="primary" size="md" onClick={() => navigate(target, { replace: true })}>
            {hasProfile ? 'Go to Home' : 'Back to welcome'}
          </Button>
        }
      />
    </Screen>
  );
}
