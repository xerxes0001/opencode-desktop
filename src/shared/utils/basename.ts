export function basename(path: string | undefined | null): string {
  if (!path) return '';
  const cleaned = path.replace(/[\\/]+$/, '');
  if (!cleaned) return path.startsWith('/') ? '/' : '';
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || cleaned;
}

export function projectDisplayName(project: { canonical?: string; name?: string } | null | undefined): string {
  if (!project) return 'Project';
  const named = project.name?.trim();
  if (named) return named;
  const fromPath = basename(project.canonical);
  return fromPath || 'Project';
}

export function sessionDisplayTitle(title: string | undefined | null, fallback = 'Untitled conversation'): string {
  const trimmed = title?.trim();
  return trimmed || fallback;
}
