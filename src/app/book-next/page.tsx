"use client";

import { BookNextStudySetup } from "@/components/BookNextStudySetup";

/**
 * Slice 1: 終了記録のあと、翌日への軽い再予約。
 * 予約ロジックはホームと同じ useStudyPickupBooking（Push 到達経路は触らない）。
 */
export default function BookNextPage() {
  return <BookNextStudySetup />;
}
