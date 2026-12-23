import { createStore } from './createStore';

export type ModelPickerMode = 'session' | 'default' | 'switch';

export interface ModelPickerOpenOptions {
  mode: ModelPickerMode;
  sessionId?: string;
  onApplied?: () => void;
}

interface ModelPickerState {
  isOpen: boolean;
  mode: ModelPickerMode;
  sessionId?: string;
  onApplied?: () => void;
}

const store = createStore<ModelPickerState>({
  isOpen: false,
  mode: 'session',
});

export function openModelPicker(options: ModelPickerOpenOptions): void {
  store.setState({
    isOpen: true,
    mode: options.mode,
    sessionId: options.sessionId,
    onApplied: options.onApplied,
  });
}

export function closeModelPicker(): void {
  store.setState((state) => ({
    isOpen: false,
    onApplied: undefined,
    sessionId: state.sessionId,
  }));
}

export function useModelPicker() {
  const state = store.useStore();
  return {
    ...state,
    open: openModelPicker,
    close: closeModelPicker,
  };
}

export function getModelPickerSnapshot(): ModelPickerState {
  return store.getState();
}
