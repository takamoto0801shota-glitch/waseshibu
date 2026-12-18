import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import {
  STUDY_SPLIT_DEFAULT_BREAK_MINUTES,
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "./constants";
import type { StudySplitKind, StudySplitRow } from "./types";

export function createStudySplitId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `split-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clampStudySplitMinutes(value: number): number {
  if (!Number.isFinite(value)) return STUDY_SPLIT_DEFAULT_MINUTES;
  return Math.max(
    STUDY_SPLIT_MIN_MINUTES,
    Math.min(STUDY_SPLIT_MAX_MINUTES, Math.round(value))
  );
}

/** 編集中の未入力（追加直後など）。保存データには残さない。 */
export function isStudySplitMinutesUnset(value: number): boolean {
  return !Number.isFinite(value) || value <= 0;
}

/** 表示時計・累積用。未入力は 0 分として扱う（デフォルト 40/10 を足さない）。 */
export function effectiveStudySplitMinutes(value: number): number {
  if (isStudySplitMinutesUnset(value)) return 0;
  return clampStudySplitMinutes(value);
}

/** @deprecated 空き調整廃止。常に 0。旧ストレージ互換用。 */
export function clampStudySplitGapMinutes(_value: unknown): number {
  return 0;
}

export function normalizeStudySplitKind(
  value: unknown
): StudySplitKind {
  return value === "break" ? "break" : "study";
}

export function defaultDurationForKind(kind: StudySplitKind): number {
  return kind === "break"
    ? STUDY_SPLIT_DEFAULT_BREAK_MINUTES
    : STUDY_SPLIT_DEFAULT_MINUTES;
}

/**
 * 行順を保ったまま、開始時刻からの累積で fireAtMs を付ける。
 * 行 i の開始 = sessionStartedAt + sum(duration[0..i-1])
 * （旧 gapBeforeMinutes は無視して常に 0）
 * 未入力（0）は長さ 0 のまま残し、時計にデフォルト分数を足さない。
 */
export function applyCumulativeFireAts(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  let cursor = sessionStartedAt;
  return rows.map((row) => {
    const durationMinutes = isStudySplitMinutesUnset(row.durationMinutes)
      ? 0
      : clampStudySplitMinutes(row.durationMinutes);
    const fireAtMs = cursor;
    cursor = fireAtMs + durationMinutes * 60_000;
    return {
      ...row,
      durationMinutes,
      gapBeforeMinutes: 0,
      fireAtMs,
    };
  });
}

export function createDefaultStudySplitRow(
  durationMinutes: number = 0,
  kind: StudySplitKind = "study",
  sessionStartedAt: number = Date.now()
): StudySplitRow {
  const minutes = isStudySplitMinutesUnset(durationMinutes)
    ? 0
    : clampStudySplitMinutes(durationMinutes);
  const isBreak = kind === "break";
  return {
    id: createStudySplitId(),
    durationMinutes: minutes,
    gapBeforeMinutes: 0,
    fireAtMs: sessionStartedAt,
    kind: isBreak ? "break" : "study",
    subjectId: null,
    customSubject: "",
  };
}

/**
 * 「勉強内容を決める」で選んだ教科を、空オープン時のデフォルト勉強バーへ先入れする。
 * 分数は触らない（未入力ピンクのまま）。先頭の subjectId がある行だけ使う。
 */
export function prefillStudySplitSubjectFromPickupTasks(
  row: StudySplitRow,
  tasks: ReadonlyArray<{ subjectId: string | null }>
): StudySplitRow {
  if (normalizeStudySplitKind(row.kind) === "break") return row;
  const picked = tasks.find(
    (task) => typeof task.subjectId === "string" && task.subjectId.trim()
  );
  const subjectId = picked?.subjectId?.trim() || null;
  if (!subjectId) return row;
  return {
    ...row,
    subjectId,
    customSubject: "",
  };
}

/** 予定表を空で開いたときの初期1本（分数未入力。選択済み教科があれば先入れ） */
export function createEmptyOpenStudySplitSeed(
  sessionStartedAt: number,
  pickupTasks: ReadonlyArray<{ subjectId: string | null }> = []
): StudySplitRow {
  return prefillStudySplitSubjectFromPickupTasks(
    createDefaultStudySplitRow(0, "study", sessionStartedAt),
    pickupTasks
  );
}

/** 表示用: kind/duration を正規化し、累積 fireAt を付け直す（順序は維持） */
export function refreshStudySplitRowsForDisplay(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  const normalized = rows.map((row) => {
    const kind = normalizeStudySplitKind(row.kind);
    const isBreak = kind === "break";
    return {
      ...row,
      id: row.id || createStudySplitId(),
      kind,
      durationMinutes: isStudySplitMinutesUnset(row.durationMinutes)
        ? 0
        : clampStudySplitMinutes(row.durationMinutes),
      subjectId: isBreak ? null : (row.subjectId ?? null),
      customSubject: isBreak ? "" : (row.customSubject ?? ""),
      fireAtMs: row.fireAtMs,
    };
  });
  return applyCumulativeFireAts(normalized, sessionStartedAt);
}

/** 保存直前: 未入力行は落とす → duration 確定 → 累積 fireAt。順序はユーザー並びのまま */
export function sanitizeStudySplitRows(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  const cleaned = rows
    .slice(0, STUDY_SPLIT_MAX_ROWS)
    .filter((row) => !isStudySplitMinutesUnset(row.durationMinutes))
    .map((row) => {
      const kind = normalizeStudySplitKind(row.kind);
      const isBreak = kind === "break";
      return {
        ...row,
        id: row.id || createStudySplitId(),
        durationMinutes: clampStudySplitMinutes(row.durationMinutes),
        kind,
        subjectId: isBreak
          ? null
          : row.subjectId?.trim()
            ? row.subjectId.trim()
            : null,
        customSubject: isBreak
          ? ""
          : (row.customSubject ?? "").trim().slice(0, 40),
        fireAtMs: 0,
      };
    });
  return applyCumulativeFireAts(cleaned, sessionStartedAt);
}

export function reorderStudySplitRows(
  rows: StudySplitRow[],
  fromIndex: number,
  toIndex: number
): StudySplitRow[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= rows.length ||
    toIndex >= rows.length
  ) {
    return rows;
  }
  const next = [...rows];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return rows;
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * 予定表UI用の表示開始時刻（ms）。先頭 = baseMs、以降は並び順で前のバーの長さを足す。
 * fireAtMs と同じく duration のみ積む。
 */
export function studySplitNominalStartMs(
  rows: StudySplitRow[],
  baseMs: number
): number[] {
  let cursor = baseMs;
  return rows.map((row) => {
    const start = cursor;
    cursor += effectiveStudySplitMinutes(row.durationMinutes) * 60_000;
    return start;
  });
}

/** 表示用の合計分数（未入力は 0）。 */
export function studySplitTotalDurationMinutes(rows: StudySplitRow[]): number {
  return rows.reduce(
    (sum, row) => sum + effectiveStudySplitMinutes(row.durationMinutes),
    0
  );
}

/** 表示用の終わり時刻 = start + 合計分数。 */
export function studySplitDerivedEndMs(
  rows: StudySplitRow[],
  startMs: number
): number {
  return startMs + studySplitTotalDurationMinutes(rows) * 60_000;
}

/**
 * 終わり時刻を満たすよう、末尾バーから分数を増減する。
 * - 終了 < 開始にならない（最低 = 行数 × MIN）
 * - 1行あたり MAX を超えない
 * - 0行なら空配列のまま（呼び出し側で空スパンを保持）
 */
export function applyStudySplitEndToRows(
  rows: StudySplitRow[],
  startMs: number,
  endMs: number
): StudySplitRow[] {
  if (rows.length === 0) return rows;

  const next = rows.map((row) => ({
    ...row,
    durationMinutes: isStudySplitMinutesUnset(row.durationMinutes)
      ? 0
      : clampStudySplitMinutes(row.durationMinutes),
  }));

  const setCount = next.filter(
    (row) => !isStudySplitMinutesUnset(row.durationMinutes)
  ).length;
  // 未入力は 0 のまま。確定済み行だけ MIN を保証。
  const minTotal = setCount * STUDY_SPLIT_MIN_MINUTES;
  const maxTotal = rows.length * STUDY_SPLIT_MAX_MINUTES;
  let desired = Math.round((endMs - startMs) / 60_000);
  if (!Number.isFinite(desired)) {
    desired = studySplitTotalDurationMinutes(next);
  }
  desired = Math.max(minTotal, Math.min(maxTotal, desired));

  const current = studySplitTotalDurationMinutes(next);
  let delta = desired - current;
  if (delta === 0) return next;

  if (delta > 0) {
    // 伸ばす: まず未入力を末尾から埋める → 既存行に加算
    for (let i = next.length - 1; i >= 0 && delta > 0; i -= 1) {
      const row = next[i]!;
      if (!isStudySplitMinutesUnset(row.durationMinutes)) continue;
      const add = Math.min(STUDY_SPLIT_MAX_MINUTES, delta);
      next[i] = { ...row, durationMinutes: add };
      delta -= add;
    }
    for (let i = next.length - 1; i >= 0 && delta > 0; i -= 1) {
      const row = next[i]!;
      if (isStudySplitMinutesUnset(row.durationMinutes)) continue;
      const room = STUDY_SPLIT_MAX_MINUTES - row.durationMinutes;
      if (room <= 0) continue;
      const add = Math.min(room, delta);
      next[i] = { ...row, durationMinutes: row.durationMinutes + add };
      delta -= add;
    }
    return next;
  }

  let remain = -delta;
  for (let i = next.length - 1; i >= 0 && remain > 0; i -= 1) {
    const row = next[i]!;
    if (isStudySplitMinutesUnset(row.durationMinutes)) continue;
    const reducible = row.durationMinutes - STUDY_SPLIT_MIN_MINUTES;
    if (reducible <= 0) continue;
    const cut = Math.min(reducible, remain);
    next[i] = { ...row, durationMinutes: row.durationMinutes - cut };
    remain -= cut;
  }
  return next;
}

/** タイムライン上の相対位置 0..1（累積時間ベース。単一行は上部寄り） */
export function studySplitTimelinePositions(
  rows: StudySplitRow[]
): number[] {
  if (rows.length === 0) return [];
  if (rows.length === 1) return [0.12];

  const ends: number[] = [];
  let acc = 0;
  for (const row of rows) {
    acc += Math.max(1, effectiveStudySplitMinutes(row.durationMinutes));
    ends.push(acc);
  }
  const max = ends[ends.length - 1] ?? 1;
  const span = Math.max(1, max);

  return ends.map((end, index) => {
    const raw = end / span;
    const base = 0.04 + raw * 0.92;
    return Math.min(0.96, base + index * 0.0001);
  });
}

export function resolveStudySplitSubjectLabel(
  row: StudySplitRow,
  subjects: { id: string; name: string }[],
  translateName: (name: string) => string,
  fallback: string,
  /** 「その他」ラベル（勉強内容シートと同じ id のとき） */
  otherLabel?: string
): string {
  if (normalizeStudySplitKind(row.kind) === "break") {
    return fallback;
  }
  const custom = row.customSubject.trim();
  if (custom) return custom;
  if (row.subjectId) {
    if (isAfterTaskOtherSubjectId(row.subjectId) && otherLabel) {
      return otherLabel;
    }
    const found = subjects.find((s) => s.id === row.subjectId);
    if (found) return translateName(found.name);
  }
  return fallback;
}

/** ライブ予定表のフェーズ（Local Notify の fireAtMs と同じ境界） */
export type StudySplitLivePhase = "upcoming" | "active" | "done";

export type StudySplitLiveRow = {
  row: StudySplitRow;
  phase: StudySplitLivePhase;
  /**
   * 通知／ブロック開始までの分（ceil）。
   * fireAtMs と Local Notifications の発火境界を共有。active/done は 0。
   */
  minutesUntilStart: number;
  /**
   * そのブロックを「あと何分やるか」（ceil(end - now)）。
   * upcoming では duration 全量。done は 0。
   */
  minutesRemainingToDo: number;
};

/**
 * セッション中の予定表ライブ状態。
 * fireAtMs は sanitize / refresh / syncStudySplitLocalNotifications と同じ累積。
 */
export function studySplitLiveRows(
  rows: StudySplitRow[],
  nowMs: number
): StudySplitLiveRow[] {
  return rows.map((row) => {
    const durationMinutes = clampStudySplitMinutes(row.durationMinutes);
    const start = row.fireAtMs;
    const end = start + durationMinutes * 60_000;

    if (nowMs >= end) {
      return {
        row,
        phase: "done" as const,
        minutesUntilStart: 0,
        minutesRemainingToDo: 0,
      };
    }

    if (nowMs >= start) {
      return {
        row,
        phase: "active" as const,
        minutesUntilStart: 0,
        minutesRemainingToDo: Math.max(
          0,
          Math.ceil((end - nowMs) / 60_000)
        ),
      };
    }

    return {
      row,
      phase: "upcoming" as const,
      minutesUntilStart: Math.max(1, Math.ceil((start - nowMs) / 60_000)),
      minutesRemainingToDo: durationMinutes,
    };
  });
}
