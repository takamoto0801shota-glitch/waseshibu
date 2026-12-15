import { ScheduleBlock } from "./types";

export function buildTimerEndsAt(remainingSeconds: number): number {
  return Date.now() + Math.max(0, remainingSeconds) * 1000;
}

/** 壁時計から残り秒を再計算（バックグラウンド・タブ復帰用） */
export function reconcileSessionTimer(state: {
  remainingSeconds: number;
  isRunning: boolean;
  timerEndsAt?: number | null;
  currentBlock: ScheduleBlock | null;
}): {
  remainingSeconds: number;
  isRunning: boolean;
  timerEndsAt: number | null;
} {
  const maxSeconds = state.currentBlock
    ? state.currentBlock.durationMinutes * 60
    : state.remainingSeconds;

  if (state.isRunning) {
    if (state.timerEndsAt) {
      const remaining = Math.max(
        0,
        Math.ceil((state.timerEndsAt - Date.now()) / 1000)
      );
      if (remaining <= 0) {
        return { remainingSeconds: 0, isRunning: false, timerEndsAt: null };
      }
      return {
        remainingSeconds: Math.min(remaining, maxSeconds),
        isRunning: true,
        timerEndsAt: state.timerEndsAt,
      };
    }

    // timerEndsAt 未保存の古いデータは残り時間を維持して一時停止
    const pausedRemaining = Math.min(
      Math.max(0, state.remainingSeconds),
      maxSeconds
    );
    return {
      remainingSeconds: pausedRemaining,
      isRunning: false,
      timerEndsAt: null,
    };
  }

  const remainingSeconds = state.currentBlock
    ? Math.min(Math.max(0, state.remainingSeconds), maxSeconds)
    : Math.max(0, state.remainingSeconds);

  // 一時停止中でも未来の endsAt は残す（Push 生存判定・壁時計配信用）
  if (
    state.timerEndsAt != null &&
    Number.isFinite(state.timerEndsAt) &&
    state.timerEndsAt > Date.now()
  ) {
    return {
      remainingSeconds,
      isRunning: false,
      timerEndsAt: state.timerEndsAt,
    };
  }

  return {
    remainingSeconds,
    isRunning: false,
    timerEndsAt: null,
  };
}
