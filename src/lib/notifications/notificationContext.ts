/** 自由時間タイマー実行中に留まる想定ルート */
export function isFreeTimeTimerPath(pathname: string): boolean {
  return pathname.startsWith("/break") || pathname.startsWith("/session");
}

/** 予約完了待ち（延長終了後含む） */
export function isStudyPickupAwaitingPath(pathname: string): boolean {
  return pathname.startsWith("/pickup-complete");
}

/** 自然終了後、完了画面に留まっている間だけ end 通知の猶予を取る */
export function shouldAllowFreeTimeEndGrace(
  pathname: string,
  freeTimeAwaitingContinue: boolean,
  studyPickupAwaitingContinue = false
): boolean {
  if (freeTimeAwaitingContinue && isFreeTimeTimerPath(pathname)) return true;
  // 予約フローの延長終了後は /pickup-complete で完了待ち（危機は残す）
  if (studyPickupAwaitingContinue && isStudyPickupAwaitingPath(pathname)) {
    return true;
  }
  return false;
}

/**
 * 「戻らない」危機を維持するか。
 *
 * 方針転換: 完了待ちで「勉強へ進む」を押すまで危機を
 * 送り続ける仕組みは廃止（延長推奨も廃止）。常に false（維持しない）。
 */
export function shouldPreserveCrisisNoReturn(
  _pathname: string,
  _freeTimeAwaitingContinue: boolean,
  _studyPickupAwaitingContinue: boolean,
  _liveFreeTimeTimer = false
): boolean {
  return false;
}

/** 勉強終了通知を維持する想定ルート */
export function isStudyEndNotificationPath(pathname: string): boolean {
  return pathname.startsWith("/session");
}
