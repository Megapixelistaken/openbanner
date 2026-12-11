/** Undo/redo as a pure reducer. `key` merges rapid edits (typing, sliders) into one step. */
export interface History<T> { past: T[]; present: T; future: T[]; key?: string; at: number }

export type HistoryAction<T> =
  | { type: 'set'; value: T; key?: string; now: number }
  | { type: 'preview'; value: T }
  | { type: 'commit'; before: T }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; value: T };

const LIMIT = 100;
export const initHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], at: 0 });

export function historyReducer<T>(state: History<T>, action: HistoryAction<T>): History<T> {
  switch (action.type) {
    case 'set': {
      const merge = action.key !== undefined && action.key === state.key && action.now - state.at < 800;
      const past = merge ? state.past : [...state.past, state.present].slice(-LIMIT);
      return { past, present: action.value, future: [], key: action.key, at: action.now };
    }
    case 'preview':
      return { ...state, present: action.value };
    case 'commit':
      if (action.before === state.present) return state;
      return { past: [...state.past, action.before].slice(-LIMIT), present: state.present, future: [], at: 0 };
    case 'undo': {
      const previous = state.past.at(-1);
      if (previous === undefined) return state;
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], at: 0 };
    }
    case 'redo': {
      const [next, ...rest] = state.future;
      if (next === undefined) return state;
      return { past: [...state.past, state.present], present: next, future: rest, at: 0 };
    }
    case 'reset':
      return initHistory(action.value);
  }
}
