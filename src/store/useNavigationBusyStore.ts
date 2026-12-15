import { create } from "zustand";

type BusyReason = "nav" | "home-back";

interface NavigationBusyState {
  reasons: Partial<Record<BusyReason, number>>;
  begin: (reason?: BusyReason) => void;
  end: (reason?: BusyReason) => void;
  /** 理由をカウンタごと消す（到着時の多重 begin 対策） */
  clear: (reason?: BusyReason) => void;
  endAll: () => void;
  isBusy: () => boolean;
}

export const useNavigationBusyStore = create<NavigationBusyState>(
  (set, get) => ({
    reasons: {},
    begin: (reason = "nav") => {
      set((s) => ({
        reasons: {
          ...s.reasons,
          [reason]: (s.reasons[reason] ?? 0) + 1,
        },
      }));
    },
    end: (reason = "nav") => {
      set((s) => {
        const next = { ...s.reasons };
        const n = (next[reason] ?? 0) - 1;
        if (n <= 0) delete next[reason];
        else next[reason] = n;
        return { reasons: next };
      });
    },
    clear: (reason = "nav") => {
      set((s) => {
        if (!(reason in s.reasons)) return s;
        const next = { ...s.reasons };
        delete next[reason];
        return { reasons: next };
      });
    },
    endAll: () => set({ reasons: {} }),
    isBusy: () => Object.keys(get().reasons).length > 0,
  })
);

export function selectNavigationBusy(
  s: NavigationBusyState
): boolean {
  return Object.keys(s.reasons).length > 0;
}
