import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import {
  STUDY_SPLIT_DEFAULT_BREAK_MINUTES,
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_GAP_DEAD_ZONE_PX,
  STUDY_SPLIT_GAP_PX_PER_MINUTE,
  STUDY_SPLIT_MAX_GAP_MINUTES,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_TOTAL_GAP_MINUTES,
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

export function clampStudySplitGapMinutes(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(
    0,
    Math.min(STUDY_SPLIT_MAX_GAP_MINUTES, Math.round(value))
  );
}

export function studySplitGapOf(row: StudySplitRow): number {
  return clampStudySplitGapMinutes(row.gapBeforeMinutes);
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
 * 行 i の開始 = sessionStartedAt + sum(gap[0..i] + duration[0..i-1])
 * （gap = gapBeforeMinutes。未指定は 0）
 */
export function applyCumulativeFireAts(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  let cursor = sessionStartedAt;
  return rows.map((row) => {
    const durationMinutes = clampStudySplitMinutes(row.durationMinutes);
    const gapBeforeMinutes = studySplitGapOf(row);
    const fireAtMs = cursor + gapBeforeMinutes * 60_000;
    cursor = fireAtMs + durationMinutes * 60_000;
    return {
      ...row,
      durationMinutes,
      gapBeforeMinutes,
      fireAtMs,
    };
  });
}

export function createDefaultStudySplitRow(
  durationMinutes: number = STUDY_SPLIT_DEFAULT_MINUTES,
  kind: StudySplitKind = "study",
  sessionStartedAt: number = Date.now()
): StudySplitRow {
  const minutes = clampStudySplitMinutes(durationMinutes);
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
      durationMinutes: clampStudySplitMinutes(row.durationMinutes),
      subjectId: isBreak ? null : (row.subjectId ?? null),
      customSubject: isBreak ? "" : (row.customSubject ?? ""),
      fireAtMs: row.fireAtMs,
    };
  });
  return applyCumulativeFireAts(normalized, sessionStartedAt);
}

/** 保存直前: duration 確定 → 累積 fireAt。順序はユーザー並びのまま */
export function sanitizeStudySplitRows(
  rows: StudySplitRow[],
  sessionStartedAt: number
): StudySplitRow[] {
  const cleaned = rows.slice(0, STUDY_SPLIT_MAX_ROWS).map((row) => {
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
  // 空き時間は「位置」に紐づける（入れ替えても時間軸上の隙間は動かさない）
  return next.map((row, index) => ({
    ...row,
    gapBeforeMinutes: studySplitGapOf(rows[index]!),
  }));
}

/**
 * ドラッグ中のバーの縦ずれ（px・下が正）を、空き時間の増減（分）へ換算する。
 * 不感帯の内側は 0。外側は連続（不感帯ぶん差し引いて 1px 単位で追従）。
 */
export function studySplitGapDeltaFromDragPx(px: number): number {
  if (!Number.isFinite(px)) return 0;
  const magnitude = Math.abs(px) - STUDY_SPLIT_GAP_DEAD_ZONE_PX;
  if (magnitude <= 0) return 0;
  return Math.sign(px) * Math.round(magnitude / STUDY_SPLIT_GAP_PX_PER_MINUTE);
}

/**
 * 予定表UI用の表示開始時刻（ms）。先頭 = baseMs、以降は並び順で前のバーの長さを足す。
 * 位置調整の空き（gapBeforeMinutes）は表示上は無視する（仕様）。実際の発火時刻は fireAtMs。
 */
export function studySplitNominalStartMs(
  rows: StudySplitRow[],
  baseMs: number
): number[] {
  let cursor = baseMs;
  return rows.map((row) => {
    const start = cursor;
    cursor += clampStudySplitMinutes(row.durationMinutes) * 60_000;
    return start;
  });
}

/** 表示用の合計分数（gap は含めない。nominal 時計と同じ軸）。 */
export function studySplitTotalDurationMinutes(rows: StudySplitRow[]): number {
  return rows.reduce(
    (sum, row) => sum + clampStudySplitMinutes(row.durationMinutes),
    0
  );
}

/** 表示用の終わり時刻 = start + 合計分数（gap 無視）。 */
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

  const minTotal = rows.length * STUDY_SPLIT_MIN_MINUTES;
  const maxTotal = rows.length * STUDY_SPLIT_MAX_MINUTES;
  let desired = Math.round((endMs - startMs) / 60_000);
  if (!Number.isFinite(desired)) {
    desired = studySplitTotalDurationMinutes(rows);
  }
  desired = Math.max(minTotal, Math.min(maxTotal, desired));

  const current = studySplitTotalDurationMinutes(rows);
  let delta = desired - current;
  if (delta === 0) return rows;

  const next = rows.map((row) => ({
    ...row,
    durationMinutes: clampStudySplitMinutes(row.durationMinutes),
  }));

  if (delta > 0) {
    for (let i = next.length - 1; i >= 0 && delta > 0; i -= 1) {
      const row = next[i]!;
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
    const reducible = row.durationMinutes - STUDY_SPLIT_MIN_MINUTES;
    if (reducible <= 0) continue;
    const cut = Math.min(reducible, remain);
    next[i] = { ...row, durationMinutes: row.durationMinutes - cut };
    remain -= cut;
  }
  return next;
}

/** 予定表全体の空き時間合計（分） */
export function studySplitTotalGapMinutes(rows: StudySplitRow[]): number {
  return rows.reduce((sum, row) => sum + studySplitGapOf(row), 0);
}

/**
 * index 行の「前の空き」を delta 分だけ増減する（時間軸上でバーを前後へ微調整）。
 * 行ごとの上限・全体合計の上限・0 未満をクランプ。後続のバーは累積で連動して動く。
 */
export function shiftStudySplitGap(
  rows: StudySplitRow[],
  index: number,
  deltaMinutes: number
): StudySplitRow[] {
  const target = rows[index];
  if (!target || !Number.isFinite(deltaMinutes)) return rows;
  const delta = Math.round(deltaMinutes);
  if (delta === 0) return rows;
  const current = studySplitGapOf(target);
  const othersTotal = studySplitTotalGapMinutes(rows) - current;
  const budget = Math.max(0, STUDY_SPLIT_MAX_TOTAL_GAP_MINUTES - othersTotal);
  const next = Math.max(
    0,
    Math.min(STUDY_SPLIT_MAX_GAP_MINUTES, budget, current + delta)
  );
  if (next === current) return rows;
  return rows.map((row, i) =>
    i === index ? { ...row, gapBeforeMinutes: next } : row
  );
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
    acc += clampStudySplitMinutes(row.durationMinutes);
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
