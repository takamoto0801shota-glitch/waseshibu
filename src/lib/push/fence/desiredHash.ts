export type CrisisExtendDesired = {
  fireAtMs: number;
  returnUrl: string;
};

/** サーバ desired の正本表現（null = 取消済み） */
export type CrisisExtendDesiredState = CrisisExtendDesired | null;

/**
 * desired の観測用 canonical JSON。
 * fire_at_ms は十進文字列（JS Number 経由の丸めを避ける契約）。
 */
export function canonicalDesiredJson(desired: CrisisExtendDesiredState): string {
  if (desired == null) {
    return '{"desired":null}';
  }
  const fireAt = String(Math.trunc(desired.fireAtMs));
  return `{"desired":{"fire_at_ms":"${fireAt}","return_url":${JSON.stringify(desired.returnUrl)}}}`;
}

/**
 * sha256('{"desired":null}') — クライアントが初回 observed に使う固定値。
 * Node crypto に依存しない（ブラウザバンドル可）。
 */
export const EMPTY_DESIRED_HASH =
  "58071a1da120c3dd9007950bbfb6ace7493a7d6c4ac198c3ed1ec824e46a7444";
