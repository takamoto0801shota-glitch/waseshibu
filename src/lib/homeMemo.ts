/**
 * ホームの自由メモ。予約・勉強内容・ゲストのアプリ永続化とは別。
 * 同じ端末の localStorage に残す。
 */

export const HOME_MEMO_STORAGE_KEY = "astrofocus_home_memo_v1";

export type HomeMemoDueBlock = {
  id: string;
  type: "due";
  title: string;
  dueAt: string;
  x: number;
  y: number;
};

export type HomeMemoBlock = HomeMemoDueBlock;

export type HomeMemo = {
  text: string;
  html: string;
  drawing: string | null;
  blocks: HomeMemoBlock[];
};

const EMPTY_MEMO: HomeMemo = { text: "", html: "", drawing: null, blocks: [] };
const MAX_BLOCKS = 20;
const MAX_LIST_ITEMS = 40;

type LegacyListBlock = {
  id: string;
  type: "list";
  items: string[];
};

function isDrawingDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toDueDate(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2})?$/.exec(value);
  return match ? match[1] : null;
}

function isDueAt(value: unknown): value is string {
  return typeof value === "string" && toDueDate(value) != null;
}

function clampPercent(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(96, Math.max(0, value));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function plainTextToMemoHtml(text: string): string {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

export function memoHtmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(div|p)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n+$/g, "");
}

function isBoldStyle(style: string): boolean {
  return /(?:^|;)\s*font-weight\s*:\s*(bold|[6-9]00)\s*(?:;|$)/i.test(style);
}

function unwrapElement(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
}

function sanitizeNode(node: Node, inline: boolean): void {
  const children = [...node.childNodes];
  for (const child of children) {
    if (child.nodeType === Node.TEXT_NODE) continue;
    if (child.nodeType !== Node.ELEMENT_NODE) {
      child.parentNode?.removeChild(child);
      continue;
    }
    const element = child as HTMLElement;
    const tag = element.tagName;
    if (tag === "SCRIPT" || tag === "STYLE") {
      element.remove();
      continue;
    }
    sanitizeNode(element, inline);
    if (tag === "B" || tag === "STRONG") {
      for (const attr of [...element.attributes]) element.removeAttribute(attr.name);
      continue;
    }
    if (!inline && (tag === "BR" || tag === "DIV" || tag === "P")) {
      for (const attr of [...element.attributes]) element.removeAttribute(attr.name);
      continue;
    }
    if (tag === "SPAN" && isBoldStyle(element.getAttribute("style") ?? "")) {
      const bold = element.ownerDocument.createElement("b");
      while (element.firstChild) bold.appendChild(element.firstChild);
      element.replaceWith(bold);
      continue;
    }
    unwrapElement(element);
  }
}

export function sanitizeMemoHtml(raw: string, inline = false): string {
  if (typeof DOMParser === "undefined") {
    return inline
      ? escapeHtml(memoHtmlToPlainText(raw).replace(/\n/g, ""))
      : plainTextToMemoHtml(memoHtmlToPlainText(raw));
  }
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const root = doc.body;
  sanitizeNode(root, inline);
  const html = root.innerHTML.replace(/^(<br\s*\/?>)+|(<br\s*\/?>)+$/gi, "");
  if (inline) return html.replace(/<br\s*\/?>/gi, "");
  return html;
}

function normalizeMemoBody(text: unknown, html: unknown): { text: string; html: string } {
  const plain = typeof text === "string" ? text : "";
  const source =
    typeof html === "string" && html.trim()
      ? html
      : plainTextToMemoHtml(plain);
  const clean = sanitizeMemoHtml(source);
  return {
    html: clean,
    text: memoHtmlToPlainText(clean) || plain,
  };
}

function newBlockId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `m${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeDueBlock(raw: unknown): HomeMemoDueBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" && row.id ? row.id : newBlockId();
  if (row.type === "due" && isDueAt(row.dueAt)) {
    return {
      id,
      type: "due",
      title: typeof row.title === "string" ? row.title : "",
      dueAt: toDueDate(row.dueAt) ?? row.dueAt,
      x: clampPercent(row.x, 58),
      y: clampPercent(row.y, 62),
    };
  }
  return null;
}

function normalizeLegacyList(raw: unknown): LegacyListBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.type !== "list") return null;
  const id = typeof row.id === "string" && row.id ? row.id : newBlockId();
  const items = Array.isArray(row.items)
    ? row.items
        .filter((item): item is string => typeof item === "string")
        .map((item) => sanitizeMemoHtml(item, true))
        .slice(0, MAX_LIST_ITEMS)
    : [];
  return { id, type: "list", items: items.length > 0 ? items : [""] };
}

function legacyListToHtml(block: LegacyListBlock): string {
  return block.items
    .map((item) => {
      const plain = memoHtmlToPlainText(item).replace(/\n/g, "");
      return plain ? `・${escapeHtml(plain)}` : "・";
    })
    .join("<br>");
}

/** Calendar-day difference. The due date itself is 0. Past dates stay 0. */
export function remainingDaysUntil(dueAt: string, now = new Date()): number {
  const due = parseLocalDate(dueAt);
  if (!due) return 0;
  const dueUtc = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((dueUtc - todayUtc) / 86_400_000));
}

export function defaultDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDate(value: string): Date | null {
  const dueDate = toDueDate(value);
  if (!dueDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function createHomeMemoDueBlock(
  dueAt = defaultDueDate(),
  position?: { x: number; y: number }
): HomeMemoDueBlock {
  return {
    id: newBlockId(),
    type: "due",
    title: "",
    dueAt,
    x: clampPercent(position?.x, 58),
    y: clampPercent(position?.y, 62),
  };
}

export function normalizeHomeMemo(raw: unknown): HomeMemo {
  if (!raw || typeof raw !== "object") return { ...EMPTY_MEMO, blocks: [] };
  const row = raw as Record<string, unknown>;
  const rawBlocks = Array.isArray(row.blocks) ? row.blocks : [];
  const dueBlocks: HomeMemoDueBlock[] = [];
  const listHtmlParts: string[] = [];
  for (const rawBlock of rawBlocks) {
    if (dueBlocks.length + listHtmlParts.length >= MAX_BLOCKS) break;
    const due = normalizeDueBlock(rawBlock);
    if (due) {
      dueBlocks.push(due);
      continue;
    }
    const list = normalizeLegacyList(rawBlock);
    if (list) listHtmlParts.push(legacyListToHtml(list));
  }
  const body = normalizeMemoBody(row.text, row.html);
  const mergedHtml = listHtmlParts.length
    ? sanitizeMemoHtml(
        [body.html, ...listHtmlParts].filter((part) => part.trim()).join("<br>")
      )
    : body.html;
  return {
    text: memoHtmlToPlainText(mergedHtml) || body.text,
    html: mergedHtml,
    drawing: isDrawingDataUrl(row.drawing) ? row.drawing : null,
    blocks: dueBlocks,
  };
}

export function loadHomeMemo(): HomeMemo {
  if (typeof window === "undefined") return { ...EMPTY_MEMO, blocks: [] };
  try {
    const raw = window.localStorage.getItem(HOME_MEMO_STORAGE_KEY);
    if (!raw) return { ...EMPTY_MEMO, blocks: [] };
    return normalizeHomeMemo(JSON.parse(raw) as unknown);
  } catch {
    return { ...EMPTY_MEMO, blocks: [] };
  }
}

export function saveHomeMemo(memo: HomeMemo): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      HOME_MEMO_STORAGE_KEY,
      JSON.stringify(normalizeHomeMemo(memo))
    );
  } catch {
    /* private mode / quota */
  }
}
