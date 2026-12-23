export function newId(prefix = ''): string {
  let value: string;
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      value = crypto.randomUUID();
    } else {
      value = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    }
  } catch {
    value = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
  return prefix ? `${prefix}_${value}` : value;
}
