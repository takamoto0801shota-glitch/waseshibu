import {
  emptyAfterTaskRows,
  normalizeAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";
import { isGuestModeActive, loadGuestTestDate } from "@/lib/guestMode";
import { mergeStudyStartsById, normalizeStudyStarts } from "@/lib/studyStarts";
import {
  type StudyPickupReservation,
} from "@/lib/studyPickup";
import { withStableProfile } from "@/lib/onboardingGate";
import { useAppStore } from "@/store/useAppStore";

const GUEST_LOCAL_STATE_KEY = "astrofocus_guest_local_v1";

export type GuestLocalSnapshot = {
  v: 1;
  testDate: string;
  studyPickup: StudyPickupReservation | null;
  studyPickupAwaitingContinue: boolean;
  studyStarts: ReturnType<typeof normalizeStudyStarts>;
  studyPickupTasks: AfterTaskRow[];
};

function normalizeReservation(raw: unknown): StudyPickupReservation | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const targetDate =
    typeof row.targetDate === "string" ? row.targetDate.trim() : "";
  const hour = typeof row.hour === "number" ? row.hour : Number(row.hour);
  const minute = typeof row.minute === "number" ? row.minute : Number(row.minute);
  if (!targetDate || !Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }
  const ladder =
    row.ladderLeadAtScheduleMs == null
      ? null
      : Number(row.ladderLeadAtScheduleMs);
  return {
    targetDate,
    hour: Math.min(23, Math.max(0, Math.floor(hour))),
    minute: Math.min(59, Math.max(0, Math.floor(minute))),
    ...(Number.isFinite(ladder) ? { ladderLeadAtScheduleMs: ladder } : {}),
  };
}

export function normalizeGuestLocalSnapshot(raw: unknown): GuestLocalSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.v !== 1) return null;
  const testDate = typeof row.testDate === "string" ? row.testDate.trim() : "";
  const studyPickup = normalizeReservation(row.studyPickup);
  const studyPickupAwaitingContinue = row.studyPickupAwaitingContinue === true;
  const studyStarts = normalizeStudyStarts(row.studyStarts);
  const studyPickupTasks = normalizeAfterTaskRows(row.studyPickupTasks);
  return {
    v: 1,
    testDate,
    studyPickup,
    studyPickupAwaitingContinue,
    studyStarts,
    studyPickupTasks,
  };
}

export function loadGuestLocalSnapshot(): GuestLocalSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(GUEST_LOCAL_STATE_KEY);
    if (!raw) return null;
    return normalizeGuestLocalSnapshot(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function saveGuestLocalSnapshot(snapshot: GuestLocalSnapshot): void {
  if (typeof window === "undefined" || !isGuestModeActive()) return;
  try {
    localStorage.setItem(GUEST_LOCAL_STATE_KEY, JSON.stringify(snapshot));
  } catch {
    /* private mode */
  }
}

export function pickGuestLocalSnapshotFromStore(): GuestLocalSnapshot {
  const s = useAppStore.getState();
  return {
    v: 1,
    testDate: s.profile.testDate ?? "",
    studyPickup: s.studyPickup,
    studyPickupAwaitingContinue: s.studyPickupAwaitingContinue,
    studyStarts: s.studyStarts,
    studyPickupTasks: s.studyPickupTasks ?? emptyAfterTaskRows(),
  };
}

/** ゲスト再読み込み・再入場時にストアへ復元 */
export function applyGuestLocalSnapshot(snapshot: GuestLocalSnapshot): void {
  const s = useAppStore.getState();
  useAppStore.setState({
    profile: withStableProfile(s.profile, {
      testDate: snapshot.testDate,
    }),
    studyPickup: snapshot.studyPickup,
    studyPickupAwaitingContinue: snapshot.studyPickupAwaitingContinue,
    studyStarts: mergeStudyStartsById(s.studyStarts, snapshot.studyStarts),
    studyPickupTasks: normalizeAfterTaskRows(snapshot.studyPickupTasks),
  });
}

export function restoreGuestLocalState(): void {
  const snap = loadGuestLocalSnapshot();
  if (snap) {
    applyGuestLocalSnapshot(snap);
    return;
  }
  const legacyTestDate = loadGuestTestDate();
  if (!legacyTestDate) return;
  applyGuestLocalSnapshot({
    v: 1,
    testDate: legacyTestDate,
    studyPickup: null,
    studyPickupAwaitingContinue: false,
    studyStarts: [],
    studyPickupTasks: emptyAfterTaskRows(),
  });
}