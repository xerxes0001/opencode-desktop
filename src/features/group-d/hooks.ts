import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Back navigation: history back when there is somewhere to go back to,
 * otherwise the given fallback route (covers direct landing / deep links).
 */
export function useBack(fallback: string): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallback);
    }
  }, [navigate, fallback]);
}
