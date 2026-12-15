import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * 実機 dockProbe の計測結果を受け取り、ワークスペースに保存する。
 * レイアウトには影響しない。
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const dir = path.join(process.cwd(), "tmp");
  const filePath = path.join(dir, "dock-layout-probe-latest.json");
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(filePath, JSON.stringify(body, null, 2), "utf8");
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "write failed" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    path: "tmp/dock-layout-probe-latest.json",
    capturedAt:
      body &&
      typeof body === "object" &&
      "capturedAt" in body &&
      typeof (body as { capturedAt?: unknown }).capturedAt === "string"
        ? (body as { capturedAt: string }).capturedAt
        : null,
  });
}

export async function GET() {
  try {
    const { readFile } = await import("node:fs/promises");
    const filePath = path.join(
      process.cwd(),
      "tmp",
      "dock-layout-probe-latest.json"
    );
    const raw = await readFile(filePath, "utf8");
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json(
      { error: "no probe yet — open /home?dockProbe=1 on device" },
      { status: 404 }
    );
  }
}
