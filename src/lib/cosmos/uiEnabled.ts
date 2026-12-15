/**
 * 勉強中・勉強スタート・/complete ClosingFlow・/cosmos など既存宇宙 UI。
 * false の間はそれらの画面を空白／非表示にし、進捗データは残す。
 * 復活するときは true に戻すだけ。
 */
export const COSMOS_UI_ENABLED = false;

/**
 * 記録タブの宇宙ボード／太陽系マップ。
 * 勉強終了後の /records/voyage は COSMOS_UI_ENABLED=false 時の逃がし先。
 * （UI オン時は /complete の ClosingFlow が本線）
 * 復活するときは true に戻すだけ。
 */
export const RECORDS_COSMOS_ENABLED = false;
