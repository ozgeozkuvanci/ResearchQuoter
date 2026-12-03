"use client";

import { useEffect, useRef, useState } from "react";

import { t } from "../lib/i18n";
import { projectFileName } from "../lib/project-file-name";

// "Dosya" menu: saves the open project as one .rwproje file (writing, PDFs, quotes, notes and
// pictures together) and opens such a file as a new project, for example on another computer.

export async function openProjectFile(file: File): Promise<{ projectId: string; name: string }> {
  const response = await fetch("/api/projects/import", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || typeof payload !== "object" || payload === null || !("projectId" in payload) || typeof payload.projectId !== "string") {
    const error = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string" ? payload.error : t("Proje dosyası açılamadı.");
    throw new Error(error);
  }
  return { projectId: payload.projectId, name: "name" in payload && typeof payload.name === "string" ? payload.name : "" };
}

export function OpenProjectFileButton({ className = "ghost-button", label, onOpened, onError }: {
  className?: string;
  label?: string;
  onOpened: (project: { projectId: string; name: string }) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined): Promise<void> {
    if (file === undefined) return;
    setBusy(true);
    try {
      await onOpened(await openProjectFile(file));
    } catch (error) {
      onError(error instanceof Error ? error.message : t("Proje dosyası açılamadı."));
    } finally {
      setBusy(false);
      if (input.current !== null) input.current.value = "";
    }
  }

  return (
    <>
      <button className={className} type="button" disabled={busy} title={t("Başka bilgisayarda kaydedilmiş bir proje dosyasını (.rwproje) yeni proje olarak açar")} onClick={() => input.current?.click()}>
        {busy ? t("Açılıyor…") : label ?? t("📂 Proje dosyası aç…")}
      </button>
      <input ref={input} type="file" accept=".rwproje" hidden onChange={(event) => void choose(event.target.files?.[0])} />
    </>
  );
}

export function ProjectFileMenu({ projectId, projectName, beforeSave, onOpened, notify }: {
  projectId: string;
  projectName: string;
  beforeSave: () => Promise<void>;
  onOpened: (project: { projectId: string; name: string }) => void | Promise<void>;
  notify: (kind: "success" | "error", text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function save(): Promise<void> {
    setSaving(true);
    try {
      // The last typed words are saved first so the file has them.
      await beforeSave();
      const link = document.createElement("a");
      link.href = `/api/projects/${projectId}/package`;
      link.download = projectFileName(projectName);
      document.body.append(link);
      link.click();
      link.remove();
      setOpen(false);
      notify("success", t("\"{name}\" projesi için kaydetme penceresi açılıyor. Dosyayı istediğiniz yere (ör. USB belleğe) kaydedin.", { name: projectName }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="file-menu" ref={wrapper}>
      <button className="ghost-button" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{t("📁 Dosya")}</button>
      {open && (
        <div className="file-menu-panel" role="menu" aria-label={t("Dosya")}>
          <button className="ghost-button" type="button" role="menuitem" disabled={saving || projectId.length === 0} onClick={() => void save()}>
            {t("💾 Projeyi dosyaya kaydet…")}
          </button>
          <OpenProjectFileButton
            onOpened={async (project) => { setOpen(false); await onOpened(project); }}
            onError={(text) => notify("error", text)}
          />
          <p className="file-menu-hint">
            {t("Proje dosyası yazınızı, PDF'leri, alıntıları, notları ve resimleri birlikte saklar. Başka bilgisayarda “Proje dosyası aç” ile açabilirsiniz.")}
          </p>
        </div>
      )}
    </div>
  );
}
