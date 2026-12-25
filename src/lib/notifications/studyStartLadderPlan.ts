/**
 * 勉強開始前ラダーの単一真実源。
 * 自由時間・お迎えはこの定義だけを見て予約する（時刻の食い違いを構造的に禁止）。
 *
 * 通常: 5@T−5:00+backup → 3@T−3:30+soft → 1:00 → T+soft
 * 短休憩(<7分): 5@T−3:30+backup → 3@T−2:00+soft → 1:00 → T+soft
 * お迎え lead も短判定あり（初回 lead 固定）
 * （旧 1分半枠 T−1:30+soft は廃止）
 *
 * 時刻表:
 * - 未来の段は intendedAt をずらさない（定時）
 * - 遅れた段: 救済窓内でも **最新の1段だけ** キャッチアップ（古い段は捨てる＝一気出し防止）
 * - 未来の定時段はずらさない
 * - キャッチアップが次の定時本命に食い込む通は落とす
 * - soft は次定時を超えて付けない（本命後に 30s/T を押し出さない）
 */
import {
  LADDER_3MIN_OFFSET_MS,
  LADDER_5MIN_OFFSET_MS,
  LADDER_30S_OFFSET_MS,
  LADDER_CATCH_UP_JOIN_MS,
  LADDER_SHORT_3MIN_OFFSET_MS,
  LADDER_SHORT_5MIN_OFFSET_MS,
  LADDER_STEP_BACKUP_OFFSET_MS,
  NOTIFICATION_MIN_GAP_MS,
  resolveLadderStepFires,
  spaceAbsoluteFireAts,
  type LadderStepFires,
} from "./leadWarningTiming";

export type StudyStartLadderSlot =
  | "5min"
  | "3min"
  | "30s"
  | "start";

export type StudyStartLadderStepDef = {
  slot: StudyStartLadderSlot;
  /** T からの本命オフセット（通常・お迎え） */
  offsetMs: number;
  /**
   * 短休憩時のオフセット。
   * null = その段を出さない / undefined = offsetMs を使う
   */
  shortOffsetMs?: number | null;
  withBackup: boolean;
  withSoft: boolean;
  withSoftBackup?: boolean;
  required: boolean;
};

export const STUDY_START_LADDER_STEPS: readonly StudyStartLadderStepDef[] = [
  {
    slot: "5min",
    offsetMs: LADDER_5MIN_OFFSET_MS,
    shortOffsetMs: LADDER_SHORT_5MIN_OFFSET_MS,
    withBackup: true,
    withSoft: false,
    required: true,
  },
  {
    slot: "3min",
    offsetMs: LADDER_3MIN_OFFSET_MS,
    shortOffsetMs: LADDER_SHORT_3MIN_OFFSET_MS,
    withBackup: false,
    withSoft: true,
    required: true,
  },
  {
    slot: "30s",
    offsetMs: LADDER_30S_OFFSET_MS,
    withBackup: false,
    withSoft: false,
    required: true,
  },
  {
    slot: "start",
    offsetMs: 0,
    withBackup: false,
    withSoft: true,
    // soft_backup(+14s) は出さない（本命 + soft+7s のみ）
    withSoftBackup: false,
    required: true,
  },
] as const;

export type StudyStartLadderFire = {
  slot: StudyStartLadderSlot;
  def: StudyStartLadderStepDef;
  intendedAt: number;
  fires: LadderStepFires;
};

type LadderCandidate = {
  def: StudyStartLadderStepDef;
  intendedAt: number;
};

/** 短休憩の有無を踏まえた段オフセット。出さない段は null。 */
export function resolveStudyStartLadderOffsetMs(
  def: StudyStartLadderStepDef,
  shortFreeTime: boolean
): number | null {
  if (shortFreeTime) {
    if (def.shortOffsetMs === null) return null;
    if (def.shortOffsetMs != null) return def.shortOffsetMs;
  }
  return def.offsetMs;
}

/**
 * まだ救済可能な必須本命スロット（plan 欠落でも「必要」と判定するため）。
 * 未来、または catch-up 窓内の遅れ段を含む。窓外の古すぎる段は含めない。
 */
export function listJoinableRequiredStudyStartLadderSlots(
  eventAt: number,
  options?: { shortFreeTime?: boolean; now?: number }
): StudyStartLadderSlot[] {
  const short = options?.shortFreeTime === true;
  const now = options?.now ?? Date.now();
  const slots: StudyStartLadderSlot[] = [];
  for (const def of STUDY_START_LADDER_STEPS) {
    if (!def.required) continue;
    const offset = resolveStudyStartLadderOffsetMs(def, short);
    if (offset == null) continue;
    const intendedAt = eventAt - offset;
    if (intendedAt <= now && now - intendedAt > LADDER_CATCH_UP_JOIN_MS) {
      continue;
    }
    slots.push(def.slot);
  }
  return slots;
}

/**
 * 予約成功判定用の必須スロット。
 * - まだ未来の定時本命 → 常に必要
 * - catch-up 段 → 実際に plan へ載せられたものだけ
 *   （定時を壊してまで古い段を必須にしない＝30秒以降の欠報防止）
 */
export function listRequiredCoverageStudyStartLadderSlots(
  eventAt: number,
  plannedSlots: ReadonlySet<StudyStartLadderSlot>,
  options?: { shortFreeTime?: boolean; now?: number }
): StudyStartLadderSlot[] {
  const short = options?.shortFreeTime === true;
  const now = options?.now ?? Date.now();
  const out: StudyStartLadderSlot[] = [];
  for (const slot of listJoinableRequiredStudyStartLadderSlots(eventAt, {
    shortFreeTime: short,
    now,
  })) {
    const def = STUDY_START_LADDER_STEPS.find((d) => d.slot === slot);
    if (!def) continue;
    const offset = resolveStudyStartLadderOffsetMs(def, short);
    if (offset == null) continue;
    const intendedAt = eventAt - offset;
    if (intendedAt > now || plannedSlots.has(slot)) {
      out.push(slot);
    }
  }
  return out;
}

/**
 * eventAt(=T) に対する予約可能な全段を返す。
 * 未来は定時。遅れは救済窓内の **最新1段だけ** 追いつく（ロック画面への一気出し防止）。
 *
 * catchUpAt: catch-up 段の resolve に使う時刻。省略時は now。
 * preparing 再試行で now が進んでも同じ catchUpAt を渡せば fire_at が滑らない。
 * 段の採用／却下（遅れ判定）は常に now 基準（late-join 窓を壊さない）。
 */
export function listSchedulableLadderFiresByOffsetResolver(
  eventAt: number,
  resolveOffset: (def: StudyStartLadderStepDef) => number | null,
  options?: { now?: number; catchUpAt?: number }
): StudyStartLadderFire[] {
  const now = options?.now ?? Date.now();
  const catchUpAt =
    options?.catchUpAt != null && Number.isFinite(options.catchUpAt)
      ? options.catchUpAt
      : now;
  const candidates: LadderCandidate[] = [];

  for (const def of STUDY_START_LADDER_STEPS) {
    const offset = resolveOffset(def);
    if (offset == null) continue;
    candidates.push({ def, intendedAt: eventAt - offset });
  }

  const catchUp: StudyStartLadderFire[] = [];
  const onTime: StudyStartLadderFire[] = [];

  for (const { def, intendedAt } of candidates) {
    if (intendedAt > now) {
      const fires = resolveLadderStepFires(intendedAt, now, {
        backupOffsetMs: LADDER_STEP_BACKUP_OFFSET_MS,
        withSoft: def.withSoft,
        softOffsetMs: LADDER_STEP_BACKUP_OFFSET_MS,
      });
      if (fires == null) continue;
      onTime.push({
        slot: def.slot,
        def,
        intendedAt,
        fires:
          def.withSoftBackup === true
            ? fires
            : { ...fires, softBackup: null },
      });
      continue;
    }
    // 乗り遅れ: 救済窓内のみ候補。古すぎる段はスキップ（判定は実時刻 now）
    if (now - intendedAt > LADDER_CATCH_UP_JOIN_MS) continue;
    const fires = resolveLadderStepFires(intendedAt, catchUpAt, {
      backupOffsetMs: LADDER_STEP_BACKUP_OFFSET_MS,
      withSoft: def.withSoft,
      softOffsetMs: LADDER_STEP_BACKUP_OFFSET_MS,
      lateJoinMs: LADDER_CATCH_UP_JOIN_MS,
    });
    if (fires == null) continue;
    catchUp.push({ slot: def.slot, def, intendedAt, fires });
  }

  // 遅れ段が複数あっても最新（T に最も近い）1段だけ残す。
  // 例: 30秒・ちょうどが全部遅れ → ちょうど＋soft のみ（一気出しを防ぐ）
  const latestCatchUp =
    catchUp.length <= 1
      ? catchUp
      : [catchUp.reduce((best, row) =>
          row.intendedAt >= best.intendedAt ? row : best
        )];

  const spacedCatchUp = spaceCatchUpFiresWithoutMovingOnTime(
    latestCatchUp,
    onTime[0]?.fires.primary ?? null
  );
  return [...spacedCatchUp, ...onTime];
}

export function listSchedulableStudyStartLadderFires(
  eventAt: number,
  options?: { shortFreeTime?: boolean; now?: number; catchUpAt?: number }
): StudyStartLadderFire[] {
  const short = options?.shortFreeTime === true;
  return listSchedulableLadderFiresByOffsetResolver(
    eventAt,
    (def) => resolveStudyStartLadderOffsetMs(def, short),
    options
  );
}

/**
 * キャッチアップ通だけを最低間隔でずらす。
 * 次の定時本命は動かさない。定時に食い込む catch-up は古い段から落とす
 * （古い段を無理に残して 30秒・ちょうどを壊さない）。
 */
function spaceCatchUpFiresWithoutMovingOnTime(
  rows: StudyStartLadderFire[],
  nextOnTimePrimary: number | null
): StudyStartLadderFire[] {
  if (rows.length === 0) return rows;

  // 本命は次定時より前なら残す（-6s だと直前 catch-up の 30s まで消える）。
  // 通同士の 6s は dispatch がずらす。
  const primaryDeadline =
    nextOnTimePrimary == null
      ? Number.POSITIVE_INFINITY
      : nextOnTimePrimary - 1;
  // soft/backup は次定時−6s を超えない（後段本命を押し出さない）
  const softDeadline =
    nextOnTimePrimary == null
      ? Number.POSITIVE_INFINITY
      : nextOnTimePrimary - NOTIFICATION_MIN_GAP_MS;

  // 残す行インデックス（古い順）。定時に収まらなければ先頭（最古）から落とす。
  let keep = rows.map((_, i) => i);
  let primaryByRow = new Map<number, number>();

  while (keep.length > 0) {
    const ats = keep.map((i) => rows[i]!.fires.primary);
    const spaced = spaceAbsoluteFireAts(ats, NOTIFICATION_MIN_GAP_MS);
    const next = new Map<number, number>();
    let overflow = false;
    for (let j = 0; j < keep.length; j += 1) {
      const at = spaced[j]!;
      if (at > primaryDeadline) {
        overflow = true;
        break;
      }
      next.set(keep[j]!, at);
    }
    if (!overflow) {
      primaryByRow = next;
      break;
    }
    // 最古の catch-up を捨てて、より後段（30s 等）を定時前に残す
    keep = keep.slice(1);
    primaryByRow = new Map();
  }

  const out: StudyStartLadderFire[] = [];
  for (const rowIndex of keep) {
    const row = rows[rowIndex]!;
    const primary = primaryByRow.get(rowIndex);
    if (primary == null) continue;

    let backup: number | null = null;
    let scheduleBackup = false;
    if (row.def.withBackup) {
      const candidate = primary + LADDER_STEP_BACKUP_OFFSET_MS;
      if (candidate <= softDeadline) {
        backup = candidate;
        scheduleBackup = true;
      }
    }

    // soft は本命相対 +7/+14。次定時−6s を超えるなら付けない
    let soft: number | null = null;
    let softBackup: number | null = null;
    if (row.def.withSoft) {
      const softAt = primary + LADDER_STEP_BACKUP_OFFSET_MS;
      if (softAt <= softDeadline) {
        soft = softAt;
        if (row.def.withSoftBackup) {
          const softBackupAt = softAt + LADDER_STEP_BACKUP_OFFSET_MS;
          if (softBackupAt <= softDeadline) softBackup = softBackupAt;
        }
      }
    }

    out.push({
      ...row,
      def: {
        ...row.def,
        withBackup: scheduleBackup,
        withSoft: soft != null,
        withSoftBackup: softBackup != null,
      },
      fires: {
        primary,
        backup: backup ?? primary + LADDER_STEP_BACKUP_OFFSET_MS,
        soft,
        softBackup,
      },
    });
  }
  return out;
}

/** テスト／監査用: 短休憩なしで T が十分先のとき期待する primary 相対オフセット */
export function expectedPrimaryOffsetsMs(shortFreeTime: boolean): number[] {
  const offsets: number[] = [];
  for (const def of STUDY_START_LADDER_STEPS) {
    if (shortFreeTime) {
      if (def.shortOffsetMs === null) continue;
      offsets.push(
        def.shortOffsetMs != null ? def.shortOffsetMs : def.offsetMs
      );
    } else {
      offsets.push(def.offsetMs);
    }
  }
  return offsets;
}
