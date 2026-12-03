import { NextResponse } from "next/server";

import { readAppLanguage } from "../../../../lib/app-settings";
import { setLanguage, t } from "../../../../lib/i18n";
import { importProjectPackage } from "../../../../lib/project-package";

export const runtime = "nodejs";

const maxPackageBytes = 2 * 1024 * 1024 * 1024;

// Opens a .rwproje file and adds it as a new project. The file is sent as the request body.
export async function POST(request: Request): Promise<NextResponse> {
  setLanguage(await readAppLanguage());
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxPackageBytes) return NextResponse.json({ error: t("Proje dosyası çok büyük.") }, { status: 400 });
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength === 0) return NextResponse.json({ error: t("Proje dosyası boş.") }, { status: 400 });
    return NextResponse.json(await importProjectPackage(bytes), { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : t("Proje dosyası açılamadı.") }, { status: 400 });
  }
}
