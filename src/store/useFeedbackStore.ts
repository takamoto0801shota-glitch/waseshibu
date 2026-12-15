import { create } from "zustand";

interface FeedbackState {
  ritualFlash: boolean;
  setRitualFlash: (active: boolean) => void;
}

export const useFeedbackStore = create<FeedbackState>((set) => ({
  ritualFlash: false,

  setRitualFlash: (active) => {
    set({ ritualFlash: active });
    if (active) {
      window.setTimeout(() => {
        set({ ritualFlash: false });
      }, 600);
    }
  },
}));
