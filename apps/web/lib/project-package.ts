import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { createDatabaseClient, type Prisma } from "@research/db";
import { LocalPdfStorage } from "@research/storage";
import JSZip from "jszip";

import { getDevelopmentProjectContext } from "./development-context";
import { isImageFileName, readImage, storeImage } from "./document-images";
import { t } from "./i18n";
import { projectFileExtension } from "./project-file-name";

// A project file (.rwproje) is a ZIP holding everything one project needs on another computer:
// "proje.json" with the writing, sources, quotes, notes and references, the PDFs under "pdf/"
// and the document's pictures under "images/". Opening one adds the project as a new project.

const packageFormat = "research-workspace-project";
const packageVersion = 1;
const maxPdfBytes = 100 * 1024 * 1024;

type Row = Record<string, unknown>;

interface CitationStyleData {
  styleKey: string;
  checksum: string;
  cslXml: string;
}

export interface ProjectPackageData {
  workspaceId: string;
  project: Row;
  mainDocument: Row | null;
  bibliographyConfiguration: Row | null;
  citationStyle: CitationStyleData | null;
  sections: Row[];
  documentBlocks: Row[];
  references: Row[];
  contributors: Row[];
  pdfAssets: Row[];
  sourceDocuments: Row[];
  sourceDocumentVersions: Row[];
  annotations: Row[];
  annotationAnchors: Row[];
  researchNotes: Row[];
  citationUsages: Row[];
  provenanceLinks: Row[];
}

interface PackageManifest {
  format: typeof packageFormat;
  version: number;
  exportedAt: string;
  data: ProjectPackageData;
}

function databaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString === undefined) throw new Error("DATABASE_URL is required.");
  return connectionString;
}

function assetRoot(): string {
  return resolve(process.env.LOCAL_ASSET_ROOT ?? join(/* turbopackIgnore: true */ process.cwd(), "../../.local-assets"));
}

// JSON cannot hold BigInt; the two BigInt columns travel as text.
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, item: unknown) => typeof item === "bigint" ? item.toString() : item)) as T;
}

const unique = (values: ReadonlyArray<unknown>): string[] => [...new Set(values.filter((value): value is string => typeof value === "string"))];

export async function exportProjectPackage(projectId: string): Promise<{ name: string; bytes: Uint8Array }> {
  const context = await getDevelopmentProjectContext();
  const database = createDatabaseClient(databaseUrl());
  try {
    const db = database.prisma;
    const project = await db.academicProject.findFirst({ where: { id: projectId, workspaceId: context.workspaceId, deletedAt: null } });
    if (project === null) throw new Error(t("Proje bulunamadı."));
    const mainDocument = await db.mainDocument.findUnique({ where: { academicProjectId: projectId } });
    const bibliographyConfiguration = await db.bibliographyConfiguration.findUnique({ where: { academicProjectId: projectId }, include: { citationStyle: true } });
    const sections = mainDocument === null ? [] : await db.section.findMany({ where: { mainDocumentId: mainDocument.id } });
    const documentBlocks = await db.documentBlock.findMany({ where: { academicProjectId: projectId } });
    const sourceDocuments = await db.sourceDocument.findMany({ where: { academicProjectId: projectId } });
    const sourceDocumentVersions = await db.sourceDocumentVersion.findMany({ where: { sourceDocumentId: { in: sourceDocuments.map((source) => source.id) } } });
    const annotations = await db.annotation.findMany({ where: { academicProjectId: projectId } });
    const annotationAnchors = await db.annotationAnchor.findMany({ where: { annotationId: { in: annotations.map((annotation) => annotation.id) } } });
    const researchNotes = await db.researchNote.findMany({ where: { annotationId: { in: annotations.map((annotation) => annotation.id) } } });
    const citationUsages = mainDocument === null ? [] : await db.citationUsage.findMany({ where: { mainDocumentId: mainDocument.id } });
    const provenanceLinks = await db.provenanceLink.findMany({ where: { academicProjectId: projectId } });
    const pdfAssetIds = unique([...sourceDocumentVersions, ...annotations, ...annotationAnchors, ...provenanceLinks].map((row) => row.pdfAssetId));
    const pdfAssets = await db.pdfAsset.findMany({ where: { id: { in: pdfAssetIds } } });
    const referenceIds = unique([...sourceDocuments, ...citationUsages, ...provenanceLinks].map((row) => row.referenceId));
    const references = await db.reference.findMany({ where: { id: { in: referenceIds } } });
    const contributors = await db.contributor.findMany({ where: { referenceId: { in: referenceIds } } });

    const { citationStyle, ...configuration } = bibliographyConfiguration ?? { citationStyle: null };
    const data: ProjectPackageData = plain({
      workspaceId: context.workspaceId,
      project,
      mainDocument,
      bibliographyConfiguration: bibliographyConfiguration === null ? null : configuration as Row,
      citationStyle: citationStyle === null ? null : { styleKey: citationStyle.styleKey, checksum: citationStyle.checksum, cslXml: citationStyle.cslXml },
      sections,
      documentBlocks,
      references,
      contributors,
      pdfAssets,
      sourceDocuments,
      sourceDocumentVersions,
      annotations,
      annotationAnchors,
      researchNotes,
      citationUsages,
      provenanceLinks
    });

    const zip = new JSZip();
    const manifest: PackageManifest = { format: packageFormat, version: packageVersion, exportedAt: new Date().toISOString(), data };
    zip.file("proje.json", JSON.stringify(manifest));
    for (const asset of pdfAssets) {
      const bytes = await readFile(resolve(assetRoot(), asset.objectKey)).catch(() => null);
      if (bytes !== null) zip.file(`pdf/${asset.checksum}.pdf`, bytes);
    }
    for (const file of documentImages(mainDocument?.content)) {
      const bytes = await readImage(file);
      if (bytes !== null) zip.file(`images/${file}`, bytes);
    }
    // PDFs are already compressed; storing them keeps saving fast.
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
    return { name: project.name, bytes };
  } finally {
    await database.close();
  }
}

// Picture file names used anywhere in the document content.
function documentImages(content: unknown): string[] {
  const found = new Set<string>();
  JSON.stringify(content ?? null, (_key, value: unknown) => {
    if (typeof value === "string" && isImageFileName(value)) found.add(value);
    return value;
  });
  return [...found];
}

export async function importProjectPackage(bytes: Uint8Array): Promise<{ projectId: string; name: string }> {
  const zip = await JSZip.loadAsync(bytes).catch(() => null);
  const manifestFile = zip?.file("proje.json");
  if (zip === null || zip === undefined || manifestFile === null || manifestFile === undefined) {
    throw new Error(t("Bu dosya bir Research Workspace proje dosyası değil."));
  }
  const manifest = JSON.parse(await manifestFile.async("string")) as Partial<PackageManifest>;
  if (manifest.format !== packageFormat || typeof manifest.version !== "number" || manifest.data === undefined) {
    throw new Error(t("Bu dosya bir Research Workspace proje dosyası değil."));
  }
  if (manifest.version > packageVersion) {
    throw new Error(t("Bu proje dosyası programın daha yeni bir sürümüyle kaydedilmiş. Önce programı güncelleyin."));
  }
  const source = manifest.data;
  const context = await getDevelopmentProjectContext();

  // Pictures and PDFs are written to disk first; both are stored by content, so writing one that is
  // already there changes nothing.
  for (const entry of Object.values(zip.files)) {
    const file = entry.name.slice("images/".length);
    if (!entry.dir && entry.name.startsWith("images/") && isImageFileName(file)) {
      await storeImage(await entry.async("uint8array"));
    }
  }
  const storage = new LocalPdfStorage(assetRoot());
  const storedPdfs = new Map<string, { objectKey: string; byteSize: bigint }>();
  for (const asset of source.pdfAssets) {
    const entry = zip.file(`pdf/${String(asset.checksum)}.pdf`);
    if (entry === null) throw new Error(t("Proje dosyasında bir PDF eksik: {name}", { name: String(asset.originalFilename) }));
    const stored = await storage.putImmutablePdf({ bytes: await entry.async("uint8array"), maxBytes: maxPdfBytes });
    if (stored.checksum !== asset.checksum) throw new Error(t("Proje dosyasındaki bir PDF bozuk: {name}", { name: String(asset.originalFilename) }));
    storedPdfs.set(stored.checksum, stored);
  }

  const database = createDatabaseClient(databaseUrl());
  try {
    return await database.prisma.$transaction(async (transaction) => {
      // Every row gets a new id, so the same file can be opened twice (or on the computer it came
      // from) without touching the project that is already there.
      const ids = new Map<string, string>([[source.workspaceId, context.workspaceId]]);
      const rows = [source.project, source.mainDocument, source.bibliographyConfiguration, ...source.sections, ...source.documentBlocks, ...source.references,
        ...source.contributors, ...source.sourceDocuments, ...source.sourceDocumentVersions, ...source.annotations, ...source.annotationAnchors,
        ...source.researchNotes, ...source.citationUsages, ...source.provenanceLinks];
      for (const row of rows) {
        if (row !== null && typeof row.id === "string") ids.set(row.id, randomUUID());
      }
      // A PDF that this computer already has is shared instead of stored twice.
      for (const asset of source.pdfAssets) {
        const existing = await transaction.pdfAsset.findUnique({ where: { workspaceId_checksum: { workspaceId: context.workspaceId, checksum: String(asset.checksum) } }, select: { id: true } });
        ids.set(String(asset.id), existing?.id ?? randomUUID());
      }
      if (source.citationStyle !== null) {
        const style = await transaction.citationStyle.upsert({
          where: { styleKey_checksum: { styleKey: source.citationStyle.styleKey, checksum: source.citationStyle.checksum } },
          update: {},
          create: source.citationStyle,
          select: { id: true }
        });
        if (typeof source.bibliographyConfiguration?.citationStyleId === "string") ids.set(source.bibliographyConfiguration.citationStyleId, style.id);
      }
      const remap = <T>(value: T): T => JSON.parse(JSON.stringify(value).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => ids.get(id) ?? id)) as T;
      const data = remap(source);

      const names = new Set((await transaction.academicProject.findMany({ where: { workspaceId: context.workspaceId, deletedAt: null }, select: { name: true } })).map((project) => project.name));
      const baseName = String(source.project.name ?? t("Proje"));
      let name = baseName;
      for (let copy = 2; names.has(name); copy += 1) name = `${baseName} (${copy})`;

      await transaction.reference.createMany({ data: data.references as Prisma.ReferenceCreateManyInput[] });
      await transaction.contributor.createMany({ data: data.contributors as Prisma.ContributorCreateManyInput[] });
      for (const asset of data.pdfAssets) {
        if (await transaction.pdfAsset.findUnique({ where: { id: String(asset.id) }, select: { id: true } }) !== null) continue;
        const stored = storedPdfs.get(String(asset.checksum));
        if (stored === undefined) throw new Error(t("Proje dosyasındaki bir PDF okunamadı."));
        await transaction.pdfAsset.create({ data: { ...asset, objectKey: stored.objectKey, byteSize: stored.byteSize, status: "AVAILABLE", deletedAt: null } as Prisma.PdfAssetUncheckedCreateInput });
      }
      await transaction.academicProject.create({ data: { ...data.project, name, serverRevision: BigInt(String(data.project.serverRevision ?? 0)), deletedAt: null } as Prisma.AcademicProjectUncheckedCreateInput });
      if (data.mainDocument !== null) await transaction.mainDocument.create({ data: data.mainDocument as Prisma.MainDocumentUncheckedCreateInput });
      if (data.bibliographyConfiguration !== null && source.citationStyle !== null) {
        await transaction.bibliographyConfiguration.create({ data: data.bibliographyConfiguration as Prisma.BibliographyConfigurationUncheckedCreateInput });
      }
      // Parent sections first: a section can only point at one that is already there.
      const pendingSections = [...data.sections];
      const placed = new Set<string>();
      while (pendingSections.length > 0) {
        const ready = pendingSections.filter((section) => section.parentSectionId === null || placed.has(String(section.parentSectionId)));
        if (ready.length === 0) throw new Error(t("Proje dosyasındaki bölümler okunamadı."));
        await transaction.section.createMany({ data: ready as Prisma.SectionCreateManyInput[] });
        for (const section of ready) {
          placed.add(String(section.id));
          pendingSections.splice(pendingSections.indexOf(section), 1);
        }
      }
      await transaction.documentBlock.createMany({ data: data.documentBlocks as Prisma.DocumentBlockCreateManyInput[] });
      await transaction.sourceDocument.createMany({ data: data.sourceDocuments as Prisma.SourceDocumentCreateManyInput[] });
      await transaction.sourceDocumentVersion.createMany({ data: data.sourceDocumentVersions as Prisma.SourceDocumentVersionCreateManyInput[] });
      await transaction.annotation.createMany({ data: data.annotations as Prisma.AnnotationCreateManyInput[] });
      await transaction.annotationAnchor.createMany({ data: data.annotationAnchors as Prisma.AnnotationAnchorCreateManyInput[] });
      await transaction.researchNote.createMany({ data: data.researchNotes as Prisma.ResearchNoteCreateManyInput[] });
      await transaction.citationUsage.createMany({ data: data.citationUsages as Prisma.CitationUsageCreateManyInput[] });
      await transaction.provenanceLink.createMany({ data: data.provenanceLinks as Prisma.ProvenanceLinkCreateManyInput[] });
      const projectId = String(data.project.id);
      await transaction.auditEvent.create({ data: { workspaceId: context.workspaceId, academicProjectId: projectId, actorId: context.actorId, eventType: "PROJECT_CREATED", targetType: "AcademicProject", targetId: projectId, metadata: { importedFrom: projectFileExtension } } });
      return { projectId, name };
    }, { timeout: 120_000, maxWait: 10_000 });
  } finally {
    await database.close();
  }
}
