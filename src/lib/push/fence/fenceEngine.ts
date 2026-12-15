/**
 * M4 fencing の決定的 in-memory エンジン。
 * PostgreSQL RPC と同じ状態遷移・拒否条件を再現する（実 DB ロックの代替ではない）。
 */
import { CRISIS_EXTEND_FENCE_GROUP, type FenceOperationType } from "./constants";
import {
  EMPTY_DESIRED_HASH,
  type CrisisExtendDesiredState,
} from "./desiredHash";
import {
  canonicalizeScheduleItems,
  computeRequestHash,
  hashCrisisExtendDesired,
} from "./hashNode";

export type FenceScheduleItem = {
  kind: string;
  groupKey: string;
  dedupeKey: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
};

export type FenceApplyInput = {
  userId: string;
  groupKey: string;
  opId: string;
  intentId: string;
  operationType: FenceOperationType;
  expectedRevision: string;
  observedContentSeq: string;
  observedDesiredHash: string;
  /** set/extend/replace 時の新 desired */
  nextDesired?: { fireAtMs: number; returnUrl: string } | null;
  items?: FenceScheduleItem[];
  /** clear 時: pending を DELETE */
  purge?: boolean;
  /** clear 時フィルタ（省略時は group 全 pending） */
  dedupeKeys?: string[] | null;
  kinds?: string[] | null;
  /** cancel_all 連携: クライアントが知っている user cancel epoch */
  expectedCancelEpoch?: string;
};

export type FenceApplyResult =
  | {
      ok: true;
      idempotent?: boolean;
      revision: string;
      contentSeq: string;
      desiredHash: string;
      desired: CrisisExtendDesiredState;
      cancelEpoch: string;
      updatedCount: number;
      skipped?: string;
    }
  | {
      ok: false;
      code:
        | "revision_mismatch"
        | "observed_hash_mismatch"
        | "observed_seq_mismatch"
        | "op_payload_conflict"
        | "intent_reuse"
        | "intent_already_applied"
        | "op_precondition"
        | "cancel_epoch_mismatch"
        | "group_not_fenced"
        | "invalid";
      revision: string;
      contentSeq: string;
      desiredHash: string;
      desired: CrisisExtendDesiredState;
      cancelEpoch: string;
      intentStatus?: "rejected_stale" | "applied";
    };

type OpRow = {
  requestHash: string;
  status: "applied" | "rejected";
  result: FenceApplyResult;
};

type IntentRow = {
  status: "applied" | "rejected_stale";
  appliedOpId: string | null;
};

type PushRow = {
  dedupeKey: string;
  kind: string;
  groupKey: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
  status: "pending" | "cancelled" | "sending" | "sent";
};

type UserFence = { cancelEpoch: bigint };
type GroupFence = {
  revision: bigint;
  contentSeq: bigint;
  desired: CrisisExtendDesiredState;
  desiredHash: string;
};

function big(s: string | number | bigint): bigint {
  return BigInt(typeof s === "bigint" ? s.toString() : String(s));
}

function str(n: bigint): string {
  return n.toString(10);
}

export function createFenceEngine() {
  const users = new Map<string, UserFence>();
  const groups = new Map<string, GroupFence>();
  const ops = new Map<string, OpRow>();
  const intents = new Map<string, IntentRow>();
  const pushes = new Map<string, PushRow>(); // key: userId\0dedupeKey

  function userKey(userId: string) {
    return userId;
  }
  function groupKeyOf(userId: string, groupKey: string) {
    return `${userId}\0${groupKey}`;
  }
  function opKey(userId: string, opId: string) {
    return `${userId}\0${opId}`;
  }
  function intentKey(userId: string, intentId: string) {
    return `${userId}\0${intentId}`;
  }
  function pushKey(userId: string, dedupeKey: string) {
    return `${userId}\0${dedupeKey}`;
  }

  function ensureUser(userId: string): UserFence {
    let u = users.get(userKey(userId));
    if (!u) {
      u = { cancelEpoch: BigInt(0) };
      users.set(userKey(userId), u);
    }
    return u;
  }

  function ensureGroup(userId: string, groupKey: string): GroupFence {
    const k = groupKeyOf(userId, groupKey);
    let g = groups.get(k);
    if (!g) {
      g = {
        revision: BigInt(0),
        contentSeq: BigInt(0),
        desired: null,
        desiredHash: EMPTY_DESIRED_HASH,
      };
      groups.set(k, g);
    }
    return g;
  }

  function snapshot(userId: string, groupKey: string) {
    const u = ensureUser(userId);
    const g = ensureGroup(userId, groupKey);
    return {
      revision: str(g.revision),
      contentSeq: str(g.contentSeq),
      desiredHash: g.desiredHash,
      desired: g.desired,
      cancelEpoch: str(u.cancelEpoch),
    };
  }

  function buildRequestHash(input: FenceApplyInput): string {
    const payload =
      input.operationType === "clear" ||
      input.operationType === "cancel_all_group"
        ? {
            dedupe_keys: input.dedupeKeys ?? null,
            kinds: input.kinds ?? null,
            purge: input.purge === true,
          }
        : {
            desired:
              input.nextDesired == null
                ? null
                : {
                    fire_at_ms: String(Math.trunc(input.nextDesired.fireAtMs)),
                    return_url: input.nextDesired.returnUrl,
                  },
            items: canonicalizeScheduleItems(input.items ?? []),
          };
    return computeRequestHash({
      groupKey: input.groupKey,
      operationType: input.operationType,
      expectedRevision: input.expectedRevision,
      payload,
    });
  }

  function rejectStale(
    input: FenceApplyInput,
    code: Extract<FenceApplyResult, { ok: false }>["code"],
    markIntent: boolean
  ): FenceApplyResult {
    const snap = snapshot(input.userId, input.groupKey);
    if (markIntent) {
      intents.set(intentKey(input.userId, input.intentId), {
        status: "rejected_stale",
        appliedOpId: null,
      });
    }
    const result: FenceApplyResult = {
      ok: false,
      code,
      ...snap,
      intentStatus: markIntent ? "rejected_stale" : undefined,
    };
    return result;
  }

  function applyCancelRows(
    userId: string,
    groupKey: string,
    opts: {
      purge: boolean;
      dedupeKeys?: string[] | null;
      kinds?: string[] | null;
    }
  ): number {
    let n = 0;
    for (const [k, row] of pushes) {
      if (!k.startsWith(`${userId}\0`)) continue;
      if (row.groupKey !== groupKey) continue;
      if (row.status !== "pending" && !(opts.purge && row.status === "cancelled")) {
        continue;
      }
      if (opts.dedupeKeys && !opts.dedupeKeys.includes(row.dedupeKey)) continue;
      if (opts.kinds && !opts.kinds.includes(row.kind)) continue;
      if (opts.purge) {
        pushes.delete(k);
      } else if (row.status === "pending") {
        row.status = "cancelled";
      }
      n += 1;
    }
    return n;
  }

  function upsertItems(userId: string, items: FenceScheduleItem[]): number {
    let n = 0;
    for (const item of items) {
      const k = pushKey(userId, item.dedupeKey);
      pushes.set(k, {
        dedupeKey: item.dedupeKey,
        kind: item.kind,
        groupKey: item.groupKey,
        fireAt: item.fireAt,
        title: item.title,
        body: item.body,
        url: item.url,
        status: "pending",
      });
      n += 1;
    }
    return n;
  }

  function checkOpPreconditions(input: FenceApplyInput, g: GroupFence): string | null {
    if (
      input.operationType === "set" ||
      input.operationType === "extend" ||
      input.operationType === "replace"
    ) {
      if (!input.nextDesired) return "missing_next_desired";
      if (!input.items || input.items.length === 0) return "missing_items";
      for (const it of input.items) {
        if (it.groupKey !== input.groupKey) return "item_group_mismatch";
      }
    }

    if (input.operationType === "set") {
      if (g.desired != null) return "desired_already_set";
    }
    if (input.operationType === "extend") {
      if (g.desired == null) return "desired_missing";
      if (!input.nextDesired) return "missing_next_desired";
      if (!(input.nextDesired.fireAtMs > g.desired.fireAtMs)) {
        return "extend_requires_later_fire_at";
      }
    }
    if (input.operationType === "replace") {
      // observed hash/seq 一致が前提（呼び出し元で検証済み）
      if (!input.nextDesired) return "missing_next_desired";
    }
    if (
      input.operationType === "clear" ||
      input.operationType === "cancel_all_group"
    ) {
      // clear は desired 有無どちらでも可（観測一致が必要）
    }
    return null;
  }

  function apply(input: FenceApplyInput): FenceApplyResult {
    if (input.groupKey !== CRISIS_EXTEND_FENCE_GROUP) {
      return {
        ok: false,
        code: "group_not_fenced",
        revision: "0",
        contentSeq: "0",
        desiredHash: EMPTY_DESIRED_HASH,
        desired: null,
        cancelEpoch: "0",
      };
    }

    // 1–2. lock order simulated by single-threaded engine
    const user = ensureUser(input.userId);
    const g = ensureGroup(input.userId, input.groupKey);
    const requestHash = buildRequestHash(input);

    // 3. op history
    const existingOp = ops.get(opKey(input.userId, input.opId));
    if (existingOp) {
      if (existingOp.requestHash !== requestHash) {
        return {
          ok: false,
          code: "op_payload_conflict",
          ...snapshot(input.userId, input.groupKey),
        };
      }
      return existingOp.result.ok
        ? { ...existingOp.result, idempotent: true }
        : existingOp.result;
    }

    // 4. intent
    const existingIntent = intents.get(intentKey(input.userId, input.intentId));
    if (existingIntent) {
      if (existingIntent.status === "rejected_stale") {
        const r: FenceApplyResult = {
          ok: false,
          code: "intent_reuse",
          ...snapshot(input.userId, input.groupKey),
          intentStatus: "rejected_stale",
        };
        ops.set(opKey(input.userId, input.opId), {
          requestHash,
          status: "rejected",
          result: r,
        });
        return r;
      }
      if (existingIntent.status === "applied") {
        if (existingIntent.appliedOpId !== input.opId) {
          const r: FenceApplyResult = {
            ok: false,
            code: "intent_already_applied",
            ...snapshot(input.userId, input.groupKey),
            intentStatus: "applied",
          };
          ops.set(opKey(input.userId, input.opId), {
            requestHash,
            status: "rejected",
            result: r,
          });
          return r;
        }
      }
    }

    // revision CAS（cancel_epoch は CAS 成功後にのみ進める）
    if (big(input.expectedRevision) !== g.revision) {
      const r = rejectStale(input, "revision_mismatch", true);
      ops.set(opKey(input.userId, input.opId), {
        requestHash,
        status: "rejected",
        result: r,
      });
      return r;
    }

    // observed content_seq + desired hash（P1）
    if (big(input.observedContentSeq) !== g.contentSeq) {
      const r = rejectStale(input, "observed_seq_mismatch", true);
      ops.set(opKey(input.userId, input.opId), {
        requestHash,
        status: "rejected",
        result: r,
      });
      return r;
    }
    if (input.observedDesiredHash !== g.desiredHash) {
      const r = rejectStale(input, "observed_hash_mismatch", true);
      ops.set(opKey(input.userId, input.opId), {
        requestHash,
        status: "rejected",
        result: r,
      });
      return r;
    }

    const pre = checkOpPreconditions(input, g);
    if (pre) {
      const r: FenceApplyResult = {
        ok: false,
        code: "op_precondition",
        ...snapshot(input.userId, input.groupKey),
      };
      // precondition 失敗は intent を rejected_stale にしない（再利用可）が
      // 仕様「409 intent 終端」は revision/hash 系。precondition は 400 相当。
      ops.set(opKey(input.userId, input.opId), {
        requestHash,
        status: "rejected",
        result: r,
      });
      return r;
    }

    // 5. mutate desired + pushes
    let updatedCount = 0;
    if (
      input.operationType === "set" ||
      input.operationType === "extend" ||
      input.operationType === "replace"
    ) {
      const next = input.nextDesired!;
      // 同一 group の他 pending を落としてから upsert（orphan 防止）
      updatedCount += applyCancelRows(input.userId, input.groupKey, {
        purge: false,
        dedupeKeys: null,
        kinds: null,
      });
      updatedCount += upsertItems(input.userId, input.items ?? []);
      g.desired = { fireAtMs: next.fireAtMs, returnUrl: next.returnUrl };
      g.desiredHash = hashCrisisExtendDesired(g.desired);
      g.contentSeq = g.contentSeq + BigInt(1);
      g.revision = g.revision + BigInt(1);
    } else {
      // clear / cancel_all_group（CAS 成功後）
      if (input.operationType === "cancel_all_group") {
        user.cancelEpoch = user.cancelEpoch + BigInt(1);
      }
      updatedCount += applyCancelRows(input.userId, input.groupKey, {
        purge: input.purge === true,
        dedupeKeys: input.dedupeKeys ?? null,
        kinds: input.kinds ?? null,
      });
      // フィルタ付き clear で desired を落とすのは「group 全体 clear」のときのみ
      const fullClear =
        (input.dedupeKeys == null || input.dedupeKeys.length === 0) &&
        (input.kinds == null || input.kinds.length === 0);
      if (fullClear) {
        g.desired = null;
        g.desiredHash = EMPTY_DESIRED_HASH;
        g.contentSeq = g.contentSeq + BigInt(1);
      }
      g.revision = g.revision + BigInt(1);
    }

    intents.set(intentKey(input.userId, input.intentId), {
      status: "applied",
      appliedOpId: input.opId,
    });

    const okResult: FenceApplyResult = {
      ok: true,
      ...snapshot(input.userId, input.groupKey),
      updatedCount,
    };
    ops.set(opKey(input.userId, input.opId), {
      requestHash,
      status: "applied",
      result: okResult,
    });
    return okResult;
  }

  /** cancel_all: CAS 成功時のみ epoch++（apply 内）と group clear を同一「TX」で */
  function cancelAllWithFencedGroup(
    userId: string,
    opId: string,
    intentId: string,
    expectedRevision: string,
    observedContentSeq: string,
    observedDesiredHash: string
  ): FenceApplyResult {
    return apply({
      userId,
      groupKey: CRISIS_EXTEND_FENCE_GROUP,
      opId,
      intentId,
      operationType: "cancel_all_group",
      expectedRevision,
      observedContentSeq,
      observedDesiredHash,
      purge: false,
    });
  }

  function getPush(userId: string, dedupeKey: string) {
    return pushes.get(pushKey(userId, dedupeKey)) ?? null;
  }

  function listPending(userId: string, groupKey: string) {
    const out: PushRow[] = [];
    for (const [k, row] of pushes) {
      if (!k.startsWith(`${userId}\0`)) continue;
      if (row.groupKey === groupKey && row.status === "pending") out.push(row);
    }
    return out;
  }

  function debugState(userId: string, groupKey: string) {
    return {
      ...snapshot(userId, groupKey),
      pending: listPending(userId, groupKey),
    };
  }

  /** 旧 API 相当の直接 upsert（fencing 無し）— テストで「遮断すべき」経路 */
  function legacyUpsert(
    userId: string,
    item: FenceScheduleItem
  ): { ok: true } {
    upsertItems(userId, [item]);
    return { ok: true };
  }

  return {
    apply,
    cancelAllWithFencedGroup,
    getPush,
    listPending,
    debugState,
    legacyUpsert,
    ensureUser,
    ensureGroup,
    snapshot: (userId: string, groupKey: string) =>
      snapshot(userId, groupKey),
    bumpCancelEpoch(userId: string) {
      const u = ensureUser(userId);
      u.cancelEpoch = u.cancelEpoch + BigInt(1);
      return str(u.cancelEpoch);
    },
  };
}

export type FenceEngine = ReturnType<typeof createFenceEngine>;
