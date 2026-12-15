/**
 * お迎え Push を force cancel してよいか。
 *
 * 不変条件: 未来予約がある限り、勉強開始・予約破棄など明示 reason 以外では消さない。
 * （force フラグだけでは欠報を許さない）
 */

const FORCE_OK_WITH_FUTURE_BOOKING = new Set([
  "force-cancel",
  "start-studying",
  "start-studying-from-pickup",
  "sync-actively-studying",
  "user-cancel-booking",
  "pickup-complete-clear",
  "clear-booking",
  "clear-study-pickup",
  "user-clear-pickup",
  "booking-cleared",
  "book-replaced",
]);

function normalizeReason(reason: string): string {
  return reason.endsWith("-sweep") ? reason.slice(0, -"-sweep".length) : reason;
}

/**
 * @returns true = 未来予約を守る（cancel 拒否）
 */
export function shouldProtectFutureStudyPickup(
  hasFutureBooking: boolean,
  options?: { force?: boolean; reason?: string }
): boolean {
  if (!hasFutureBooking) return false;
  if (!options?.force) return true;
  const reason = normalizeReason(options.reason ?? "");
  if (FORCE_OK_WITH_FUTURE_BOOKING.has(reason)) return false;
  // intentional-home-no-booking 等: 未来予約があるのに来たら守る
  return true;
}
