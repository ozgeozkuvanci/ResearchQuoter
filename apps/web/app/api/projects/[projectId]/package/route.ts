import { NextResponse } from "next/server";

import { readAppLanguage } from "../../../../../lib/app-settings";
import { setLanguage, t } from "../../../../../lib/i18n";
import { projectFileName } from "../../../../../lib/project-file-name";
import { exportProjectPackage } from "../../../../../lib/project-package";

export const runtime = "nodejs";

// Saves the whole project (writing, PDFs, quotes, notes, pictures) as one .rwproje file.
export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }): Promise<NextResponse> {
  const { projectId } = await context.params;
  setLanguage(await readAppLanguage());
  try {
    const { name, bytes } = await exportProjectPackage(projectId);
    const fileName = projectFileName(name);
    const asciiName = fileName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_");
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "content-type": "application/zip",
        "content-length": String(bytes.byteLength),
        "content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
      }
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : t("Proje dosyası oluşturulamadı.") }, { status: 500 });
  }
}
