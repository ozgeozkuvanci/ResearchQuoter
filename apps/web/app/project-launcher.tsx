"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { addHighlight, type Highlight, type HighlightColor, highlightColors, type HighlightShape, highlightShapes, type HighlightSummary, isHighlightColor, isHighlightShape, listHighlights, paragraphSegments } from "../lib/document-highlights";
import { type PdfDetails, readPdfDetails } from "./pdf-metadata";
import { readStorage, writeStorage } from "./browser-storage";
import { PdfReader, type SelectionAction } from "./pdf-reader";
import { type ReadingNote, ReadingView } from "./reading-view";
import { OpenProjectFileButton, ProjectFileMenu } from "./project-file-menu";
import { ThemeButton } from "./theme";
import { currentLanguage, locale, t } from "../lib/i18n";

interface Capture {
  annotationId: string;
  anchorId: string;
  pageNumber: number;
  selectedText: string;
  color: string | null;
  note: string;
}

interface Source {
  id: string;
  title: string;
  referenceTitle: string;
  author: string | null;
  filename: string | null;
  byteSize: string | null;
  pdfUrl: string;
  captures: Capture[];
  notes: ReadingNote[];
}

interface EvidenceLink {
  id: string;
  targetNodeId: string;
  sourceDocumentId: string;
  sourceTitle: string;
  pageNumber: number;
  selectedText: string;
  status: string;
  note: string;
}

interface DocumentBlock {
  nodeId: string;
  text: string;
  links?: Array<{ linkId: string; offset: number }>;
  highlights?: Highlight[];
  // A picture block: the stored picture's file name; the text is its caption.
  image?: string;
}

// A paragraph as read back from the writing area; nodeId is missing for paragraphs typed there.
interface EditorParagraph {
  nodeId?: string;
  text: string;
  links: Array<{ linkId: string; offset: number }>;
  highlights?: Highlight[];
  image?: string;
}

interface DocumentSection {
  id: string;
  title: string;
  blocks: DocumentBlock[];
}

interface PendingSelection {
  action: Exclude<SelectionAction, "note">;
  text: string;
  pageNumber: number;
  sourceId: string;
}

interface Alternative {
  style: string;
  text: string;
}

const activeProjectKey = "research-workspace.active-project";
const readerWidthKey = "research-workspace.reader-width";
const editorZoomKey = "research-workspace.editor-zoom";
const editorZoomSteps = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2];
const viewKey = "research-workspace.view";
const highlightMotionKey = "research-workspace.highlight-motion";
const highlightShapeKey = "research-workspace.highlight-shape";
const highlightColorKey = "research-workspace.highlight-color";

// The right-click menu of the writing area: what was selected (read into paragraphs and positions
// when the menu opened) and the highlight under the pointer.
interface EditorMenu {
  x: number;
  y: number;
  highlightId: string | null;
  selection: { paragraphs: EditorParagraph[]; start: TextPosition; end: TextPosition } | null;
}
// The section and PDF last open in each project, so the app reopens where work stopped.
const sectionKey = (projectId: string) => `research-workspace.section.${projectId}`;
const sourceKey = (projectId: string) => `research-workspace.source.${projectId}`;

async function fetchBibliography(projectId: string): Promise<string[]> {
  const response = await fetch(`/api/projects/${projectId}/bibliography`);
  const payload = response.ok ? await response.json() as { entries?: string[] } : {};
  return payload.entries ?? [];
}

export function ProjectLauncher() {
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [sections, setSections] = useState<DocumentSection[]>([]);
  const [documentRevision, setDocumentRevision] = useState(0);
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [evidence, setEvidence] = useState<EvidenceLink[]>([]);
  const [bibliography, setBibliography] = useState<string[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [jumpToPage, setJumpToPage] = useState<{ page: number; token: number } | null>(null);
  const [openedEvidence, setOpenedEvidence] = useState<EvidenceLink | null>(null);
  const [showSourceForm, setShowSourceForm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [reading, setReading] = useState(false);
  const [editorZoom, setEditorZoom] = useState(1);
  const editorColumnRef = useRef<HTMLElement>(null);
  const [readerWidth, setReaderWidth] = useState(0);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [figureLabel, setFigureLabel] = useState(currentLanguage() === "tr" ? "Şekil" : "Figure");
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved">("saved");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  // The open section as last typed, until it is saved, so the highlight list follows the typing.
  const [liveSection, setLiveSection] = useState<{ id: string; blocks: EditorParagraph[] } | null>(null);
  const [editorMenu, setEditorMenu] = useState<EditorMenu | null>(null);
  // Where the highlight list opens (it floats over the page so the narrow column cannot cut it).
  const [highlightsAt, setHighlightsAt] = useState<{ left: number; top: number } | null>(null);
  const showHighlights = highlightsAt !== null;
  const setShowHighlights = (show: boolean | ((current: boolean) => boolean)) => setHighlightsAt((current) => (typeof show === "function" ? show(current !== null) : show) ? current : null);
  const [highlightMotion, setHighlightMotion] = useState(true);
  // The shape new highlights get, and the colour last used (shown in the shape previews).
  const [highlightShape, setHighlightShape] = useState<HighlightShape>("firca");
  const [lastHighlightColor, setLastHighlightColor] = useState<HighlightColor>("kiyi");
  const focusHighlightRef = useRef<string | null>(null);
  // The reference (quote/paraphrase) list: a separate list from the optional colour highlights.
  const [referencesAt, setReferencesAt] = useState<{ left: number; top: number } | null>(null);
  const focusMarkerRef = useRef<string | null>(null);
  const editorParagraphsRef = useRef<EditorParagraph[]>([]);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Which project the loaded sections and sources belong to, so a selection is only remembered for
  // its own project while another one is still loading.
  const sectionsProjectRef = useRef("");
  const sourcesProjectRef = useRef("");
  const savingRef = useRef<Promise<boolean> | null>(null);
  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imageAnchorRef = useRef<Node | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => undefined);

  const selectedSection = sections.find((section) => section.id === selectedSectionId) ?? sections[0];
  const selectedSource = sources.find((source) => source.id === selectedSourceId);
  const highlightList = listHighlights(sections.map((section) => liveSection?.id === section.id ? liveSection : section));
  // Every quote and paraphrase in the document, numbered in the order its marker appears.
  const referenceList = sections.flatMap((section) => (liveSection?.id === section.id ? liveSection : section).blocks.flatMap((block) => (block.links ?? []).map((marker) => ({ sectionId: section.id, link: evidence.find((link) => link.id === marker.linkId) }))))
    .filter((item): item is { sectionId: string; link: EvidenceLink } => item.link !== undefined)
    .map((item, index) => ({ ...item, number: index + 1 }));

  const loadProjects = useCallback(async (preferredId?: string) => {
    const response = await fetch("/api/projects");
    const items: Array<{ id: string; name: string }> = response.ok ? await response.json() : [];
    setProjects(items);
    setProjectsLoaded(true);
    setSelectedProjectId((current) => {
      const remembered = readStorage(activeProjectKey);
      for (const candidate of [preferredId, current, remembered]) {
        if (candidate && items.some((project) => project.id === candidate)) return candidate;
      }
      return items[0]?.id ?? "";
    });
  }, []);

  const loadDocument = useCallback(async (projectId: string) => {
    const response = await fetch(`/api/projects/${projectId}/document`);
    if (!response.ok) return;
    const payload = await response.json() as { sections?: DocumentSection[]; evidence?: EvidenceLink[]; revision?: number };
    sectionsProjectRef.current = projectId;
    setSections(payload.sections ?? []);
    setLiveSection(null);
    setEvidence(payload.evidence ?? []);
    setDocumentRevision(payload.revision ?? 0);
    setSelectedSectionId((current) => {
      for (const candidate of [current, readStorage(sectionKey(projectId))]) {
        if (candidate && payload.sections?.some((section) => section.id === candidate)) return candidate;
      }
      return payload.sections?.[0]?.id ?? "";
    });
    setBibliography(await fetchBibliography(projectId));
  }, []);

  const loadSources = useCallback(async (projectId: string, preferredId?: string) => {
    const response = await fetch(`/api/projects/${projectId}/sources`);
    const items: Source[] = response.ok ? await response.json() : [];
    sourcesProjectRef.current = projectId;
    setSources(items);
    setSelectedSourceId((current) => {
      for (const candidate of [preferredId, current, readStorage(sourceKey(projectId))]) {
        if (candidate && items.some((source) => source.id === candidate)) return candidate;
      }
      return items[0]?.id ?? "";
    });
  }, []);

  useEffect(() => {
    setReaderWidth(Number(readStorage(readerWidthKey)) || 0);
    const storedZoom = Number(readStorage(editorZoomKey));
    if (editorZoomSteps.includes(storedZoom)) setEditorZoom(storedZoom);
    setHighlightMotion(readStorage(highlightMotionKey) !== "off");
    const storedShape = readStorage(highlightShapeKey);
    if (isHighlightShape(storedShape)) setHighlightShape(storedShape);
    const storedColor = readStorage(highlightColorKey);
    if (isHighlightColor(storedColor)) setLastHighlightColor(storedColor);
    setReading(readStorage(viewKey) === "reading");
    void loadProjects();
    void fetch("/api/settings").then(async (response) => response.ok ? response.json() : { hasApiKey: false }).then((payload: { hasApiKey: boolean; figureLabel?: string }) => {
      setHasApiKey(payload.hasApiKey);
      if (payload.figureLabel !== undefined) setFigureLabel(payload.figureLabel);
    });
  }, [loadProjects]);

  useEffect(() => {
    if (!selectedProjectId) {
      setSections([]);
      setEvidence([]);
      setSources([]);
      setBibliography([]);
      return;
    }
    writeStorage(activeProjectKey, selectedProjectId);
    setOpenedEvidence(null);
    void loadDocument(selectedProjectId);
    void loadSources(selectedProjectId);
  }, [selectedProjectId, loadDocument, loadSources]);

  useEffect(() => {
    if (selectedProjectId && sectionsProjectRef.current === selectedProjectId && selectedSection !== undefined) writeStorage(sectionKey(selectedProjectId), selectedSection.id);
  }, [selectedProjectId, selectedSection?.id]);

  useEffect(() => {
    if (selectedProjectId && sourcesProjectRef.current === selectedProjectId && selectedSourceId) writeStorage(sourceKey(selectedProjectId), selectedSourceId);
  }, [selectedProjectId, selectedSourceId]);

  // direction 0 goes back to 100%.
  function changeEditorZoom(direction: 1 | -1 | 0): void {
    setEditorZoom((current) => {
      const index = editorZoomSteps.indexOf(current);
      const next = direction === 0 ? 1 : editorZoomSteps[Math.min(editorZoomSteps.length - 1, Math.max(0, index + direction))] ?? 1;
      writeStorage(editorZoomKey, String(next));
      return next;
    });
  }

  // On the writing screen Ctrl + / Ctrl − / Ctrl 0, Ctrl + mouse wheel and a touchpad pinch over the text change the
  // text size only, instead of the whole window's.
  useEffect(() => {
    if (reading) return;
    const keyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const direction = event.key === "+" || event.key === "=" ? 1 : event.key === "-" ? -1 : event.key === "0" ? 0 : null;
      if (direction === null) return;
      event.preventDefault();
      changeEditorZoom(direction);
    };
    const column = editorColumnRef.current;
    let pending = 0;
    let lastWheel = 0;
    // A two-finger pinch on a touchpad arrives as Ctrl + wheel with many small steps (spreading the
    // fingers to double the size adds up to about −70); a mouse notch is about 100 at once.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (event.timeStamp - lastWheel > 400 || Math.sign(event.deltaY) !== Math.sign(pending)) pending = 0;
      lastWheel = event.timeStamp;
      pending += event.deltaY;
      if (Math.abs(pending) < 15) return;
      changeEditorZoom(pending < 0 ? 1 : -1);
      pending = 0;
    };
    window.addEventListener("keydown", keyDown);
    column?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", keyDown);
      column?.removeEventListener("wheel", wheel);
    };
  }, [reading, selectedProjectId]);

  // Runs after every render: typing can split or join highlight pieces.
  useEffect(() => decorateHighlights());

  // The right-click menu and the highlight list close on a click elsewhere, Escape or scrolling.
  useEffect(() => {
    if (editorMenu === null && !showHighlights && referencesAt === null) return;
    const close = () => { setEditorMenu(null); setShowHighlights(false); setReferencesAt(null); };
    const mouseDown = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(".editor-menu, .highlights-control, .references-control") !== null) return;
      close();
    };
    const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const scroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".highlights-panel") !== null) return;
      close();
    };
    window.addEventListener("mousedown", mouseDown);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("scroll", scroll, true);
    return () => {
      window.removeEventListener("mousedown", mouseDown);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [editorMenu, showHighlights, referencesAt]);

  function notify(kind: "success" | "error", text: string): void {
    setMessage({ kind, text });
    if (kind === "success") setTimeout(() => setMessage((current) => current?.text === text ? null : current), 4000);
  }

  function saveSection(update: { title?: string; paragraphs?: EditorParagraph[] }, sectionId = selectedSection?.id): Promise<boolean> {
    const saving = sendSection(update, sectionId).finally(() => {
      if (savingRef.current === saving) savingRef.current = null;
    });
    savingRef.current = saving;
    return saving;
  }

  async function sendSection(update: { title?: string; paragraphs?: EditorParagraph[] }, sectionId: string | undefined): Promise<boolean> {
    if (!selectedProjectId || sectionId === undefined) return false;
    setSaveState("saving");
    const response = await fetch(`/api/projects/${selectedProjectId}/document`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sectionId, ...update })
    });
    if (!response.ok) {
      setSaveState("unsaved");
      notify("error", getErrorMessage(await response.json().catch(() => null)));
      return false;
    }
    const payload = await response.json() as { section: DocumentSection; removedLinkIds?: string[] };
    setSections((current) => current.map((section) => section.id === payload.section.id ? payload.section : section));
    if (saveTimerRef.current === undefined) setLiveSection((current) => current?.id === payload.section.id ? null : current);
    setSaveState("saved");
    const removed = payload.removedLinkIds ?? [];
    if (removed.length > 0) {
      setEvidence((current) => current.filter((link) => !removed.includes(link.id)));
      setOpenedEvidence((current) => current !== null && removed.includes(current.id) ? null : current);
      notify("success", removed.length === 1 ? t("Alıntı işareti silindi, PDF bağlantısı da kaldırıldı.") : t("{n} alıntı işareti silindi, PDF bağlantıları da kaldırıldı.", { n: removed.length }));
      void loadSources(selectedProjectId);
      void fetchBibliography(selectedProjectId).then(setBibliography);
    }
    return true;
  }

  async function flushPendingSave(): Promise<void> {
    if (saveTimerRef.current === undefined) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = undefined;
    await saveSection({ paragraphs: editorParagraphsRef.current });
  }
  flushRef.current = async () => {
    await flushPendingSave();
    await savingRef.current;
  };

  // Closing the window while a change is still waiting to be saved first saves it, then closes.
  useEffect(() => {
    let closing = false;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (closing) return;
      // Leaving a field saves it (the section title saves on blur).
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (saveTimerRef.current === undefined && savingRef.current === null) return;
      event.preventDefault();
      event.returnValue = "";
      void flushRef.current().finally(() => {
        closing = true;
        window.close();
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);

  function handleEditorInput(paragraphs: EditorParagraph[]): void {
    editorParagraphsRef.current = paragraphs;
    if (selectedSection !== undefined) setLiveSection({ id: selectedSection.id, blocks: paragraphs });
    setSaveState("unsaved");
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = undefined;
      void saveSection({ paragraphs: editorParagraphsRef.current });
    }, 800);
  }

  // Pictures go in after the paragraph holding the caret (or where they were dropped), or at the end.
  async function insertImages(files: File[], anchor: Node | null): Promise<void> {
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (pictures.length === 0 || selectedSection === undefined) return;
    const stored: string[] = [];
    for (const picture of pictures) {
      const form = new FormData();
      form.append("file", picture);
      const response = await fetch("/api/images", { method: "POST", body: form });
      const payload: unknown = await response.json().catch(() => null);
      if (response.ok && typeof payload === "object" && payload !== null && "file" in payload && typeof payload.file === "string") stored.push(payload.file);
      else notify("error", t("\"{name}\" eklenemedi. PNG, JPEG, GIF ya da WebP biçiminde ve 20 MB'tan küçük olmalı.", { name: picture.name }));
    }
    const root = editorRootRef.current;
    if (stored.length === 0 || root === null) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = undefined;
    const { paragraphs, insertAt } = readEditorBlocks(root, anchor);
    const figures = stored.map((file) => ({ text: "", links: [], image: file }));
    if (await saveSection({ paragraphs: [...paragraphs.slice(0, insertAt), ...figures, ...paragraphs.slice(insertAt)] })) {
      setDocumentRevision((revision) => revision + 1);
    }
  }

  async function openSection(sectionId: string): Promise<void> {
    await flushPendingSave();
    setLiveSection(null);
    setSelectedSectionId(sectionId);
  }

  // Saves a section's paragraphs as changed outside of typing (highlights) and redraws the
  // writing area when it is the open one.
  async function replaceParagraphs(paragraphs: EditorParagraph[], sectionId: string): Promise<boolean> {
    await flushPendingSave();
    await savingRef.current;
    if (!(await saveSection({ paragraphs }, sectionId))) return false;
    if (sectionId === selectedSection?.id) {
      setLiveSection(null);
      setDocumentRevision((revision) => revision + 1);
    }
    return true;
  }

  function openEditorMenu(event: React.MouseEvent<HTMLDivElement>): void {
    const root = editorRootRef.current;
    if (root === null) return;
    const onHighlight = event.target instanceof Element ? event.target.closest("mark[data-highlight-id]") : null;
    const selection = window.getSelection();
    const range = selection !== null && selection.rangeCount > 0 && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    let picked: EditorMenu["selection"] = null;
    if (range !== null && root.contains(range.commonAncestorContainer)) {
      const { paragraphs, positions: [start, end] } = readEditorBlocks(root, null, [
        { node: range.startContainer, offset: range.startOffset },
        { node: range.endContainer, offset: range.endOffset }
      ]);
      if (start && end) picked = { paragraphs, start, end };
    }
    const highlightId = onHighlight?.getAttribute("data-highlight-id") ?? null;
    if (picked === null && highlightId === null) return;
    event.preventDefault();
    setShowHighlights(false);
    setEditorMenu({ x: event.clientX, y: event.clientY, highlightId, selection: picked });
  }

  async function highlightSelection(color: HighlightColor): Promise<void> {
    const picked = editorMenu?.selection;
    setEditorMenu(null);
    if (picked == null || selectedSection === undefined) return;
    const { paragraphs, start, end } = picked;
    setLastHighlightColor(color);
    writeStorage(highlightColorKey, color);
    const shape = highlightShape === "duz" ? {} : { shape: highlightShape };
    const id = crypto.randomUUID();
    let added = false;
    const next = paragraphs.map((paragraph, index) => {
      if (index < start.paragraph || index > end.paragraph || paragraph.image !== undefined) return paragraph;
      let from = index === start.paragraph ? start.offset : 0;
      let to = index === end.paragraph ? end.offset : paragraph.text.length;
      while (from < to && /\s/.test(paragraph.text[from] ?? "")) from += 1;
      while (to > from && /\s/.test(paragraph.text[to - 1] ?? "")) to -= 1;
      if (to <= from) return paragraph;
      added = true;
      return { ...paragraph, highlights: addHighlight(paragraph.highlights ?? [], { id, color, ...shape, start: from, end: to }, paragraph.text.length) };
    });
    if (!added) return;
    focusHighlightRef.current = id;
    await replaceParagraphs(next, selectedSection.id);
  }

  // Recolours or reshapes a highlight, or removes it when the change is null, wherever it is in the
  // document.
  async function changeHighlight(id: string, change: { color?: HighlightColor; shape?: HighlightShape } | null): Promise<void> {
    setEditorMenu(null);
    const root = editorRootRef.current;
    for (const section of sections) {
      const blocks: EditorParagraph[] = section.id === selectedSection?.id && root !== null
        ? readEditorParagraphs(root)
        : section.blocks.map((block) => ({ ...block, links: block.links ?? [] }));
      if (!blocks.some((block) => block.highlights?.some((highlight) => highlight.id === id))) continue;
      await replaceParagraphs(blocks.map((block) => block.highlights === undefined ? block : {
        ...block,
        highlights: change === null ? block.highlights.filter((highlight) => highlight.id !== id) : block.highlights.map((highlight) => highlight.id === id ? { ...highlight, ...change } : highlight)
      }), section.id);
    }
  }

  // Shows a reference's marker in the writing area and its passage in the PDF.
  async function showReference(sectionId: string, link: EvidenceLink, openInPdf = true): Promise<void> {
    setReferencesAt(null);
    focusMarkerRef.current = link.id;
    if (openInPdf) openEvidence(link);
    if (sectionId !== selectedSection?.id) await openSection(sectionId);
    else decorateHighlights();
  }

  // Clicking a quoted passage in the PDF brings its marker in the writing into view.
  async function showReferenceFromPdf(linkId: string): Promise<void> {
    const link = evidence.find((candidate) => candidate.id === linkId);
    const section = sections.find((candidate) => (liveSection?.id === candidate.id ? liveSection : candidate).blocks.some((block) => (block.links ?? []).some((marker) => marker.linkId === linkId)));
    if (link === undefined || section === undefined) return;
    if (reading) await switchView(false);
    await showReference(section.id, link, false);
  }

  async function showHighlight(item: HighlightSummary): Promise<void> {
    setShowHighlights(false);
    focusHighlightRef.current = item.id;
    if (item.sectionId !== selectedSection?.id) await openSection(item.sectionId);
    else decorateHighlights();
  }

  // Puts each highlight's number on its first piece in the writing area, and brings a highlight
  // just made or picked from the list into view.
  function decorateHighlights(): void {
    const root = editorRootRef.current;
    if (root === null) return;
    const numbers = new Map(highlightList.map((item) => [item.id, String(item.number)]));
    const numbered = new Set<string>();
    root.querySelectorAll<HTMLElement>("mark[data-highlight-id]").forEach((element) => {
      const id = element.dataset.highlightId ?? "";
      const number = numbers.get(id);
      if (number !== undefined && !numbered.has(id)) {
        numbered.add(id);
        if (element.dataset.number !== number) element.dataset.number = number;
      } else if (element.dataset.number !== undefined) {
        delete element.dataset.number;
      }
    });
    const marker = focusMarkerRef.current === null ? null : root.querySelector<HTMLElement>(`.evidence-marker[data-link-id="${CSS.escape(focusMarkerRef.current)}"]`);
    if (marker !== null) {
      focusMarkerRef.current = null;
      marker.scrollIntoView({ block: "center", behavior: "smooth" });
      marker.classList.remove("marker-flash");
      void marker.offsetWidth;
      marker.classList.add("marker-flash");
    }
    const focus = focusHighlightRef.current;
    const target = focus === null ? null : root.querySelector<HTMLElement>(`mark[data-highlight-id="${CSS.escape(focus)}"]`);
    if (target === null) return;
    focusHighlightRef.current = null;
    target.scrollIntoView({ block: "nearest", behavior: "smooth" });
    root.querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(focus as string)}"]`).forEach((element) => {
      element.classList.remove("just-highlighted");
      void element.offsetWidth;
      element.classList.add("just-highlighted");
    });
  }

  async function addSection(): Promise<void> {
    if (!selectedProjectId) return;
    await flushPendingSave();
    const response = await fetch(`/api/projects/${selectedProjectId}/document`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: t("Bölüm {n}", { n: sections.length + 1 }), paragraphs: [] })
    });
    if (!response.ok) {
      notify("error", getErrorMessage(await response.json().catch(() => null)));
      return;
    }
    const payload = await response.json() as { section: DocumentSection };
    setSections((current) => [...current, payload.section]);
    setSelectedSectionId(payload.section.id);
  }

  async function deleteSection(section: DocumentSection): Promise<void> {
    if (!selectedProjectId || !window.confirm(t("\"{title}\" silinsin mi? İçindeki yazılar da silinir.", { title: section.title || t("Başlıksız bölüm") }))) return;
    const response = await fetch(`/api/projects/${selectedProjectId}/document?sectionId=${encodeURIComponent(section.id)}`, { method: "DELETE" });
    if (!response.ok) {
      notify("error", getErrorMessage(await response.json().catch(() => null)));
      return;
    }
    await loadDocument(selectedProjectId);
  }

  async function createProject(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const response = await fetch("/api/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: newProjectName }) });
    const payload: unknown = await response.json();
    if (!response.ok || typeof payload !== "object" || payload === null || !("projectId" in payload) || typeof payload.projectId !== "string") {
      notify("error", getErrorMessage(payload));
      return;
    }
    setNewProjectName("");
    await loadProjects(payload.projectId);
  }

  async function openedProject(project: { projectId: string; name: string }): Promise<void> {
    await flushRef.current();
    await loadProjects(project.projectId);
    notify("success", t("\"{name}\" projesi açıldı.", { name: project.name }));
  }

  async function saveSource(form: FormData): Promise<boolean> {
    const response = await fetch(`/api/projects/${selectedProjectId}/sources`, { method: "POST", body: form });
    const payload: unknown = await response.json();
    if (!response.ok || typeof payload !== "object" || payload === null || !("sourceDocumentId" in payload) || typeof payload.sourceDocumentId !== "string") {
      notify("error", getErrorMessage(payload));
      return false;
    }
    setShowSourceForm(false);
    await loadSources(selectedProjectId, payload.sourceDocumentId);
    notify("success", t("PDF eklendi. Metni seçip sağ tıklayarak paraphrase yapabilirsiniz."));
    return true;
  }

  function openEvidence(link: EvidenceLink): void {
    setSelectedSourceId(link.sourceDocumentId);
    setOpenedEvidence(link);
    setJumpToPage({ page: link.pageNumber, token: Date.now() });
  }

  async function switchView(toReading: boolean): Promise<void> {
    if (toReading) await flushPendingSave();
    setReading(toReading);
    writeStorage(viewKey, toReading ? "reading" : "writing");
  }

  function handleSelection(action: SelectionAction, text: string, pageNumber: number): void {
    if (!selectedSourceId || action === "note") return;
    setPending({ action, text, pageNumber, sourceId: selectedSourceId });
  }

  async function insertSelection(selection: PendingSelection, note: string, sectionId: string, paraphrase?: string): Promise<boolean> {
    await flushPendingSave();
    const captureResponse = await fetch(`/api/projects/${selectedProjectId}/sources/${selection.sourceId}/annotations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ selectedText: selection.text, pageNumber: selection.pageNumber, note, color: "yellow" })
    });
    const capture: unknown = await captureResponse.json();
    if (!captureResponse.ok || typeof capture !== "object" || capture === null || !("annotationId" in capture) || typeof capture.annotationId !== "string") {
      notify("error", getErrorMessage(capture));
      return false;
    }
    const insertResponse = await fetch(`/api/projects/${selectedProjectId}/sources/${selection.sourceId}/annotations/${capture.annotationId}/insert`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(paraphrase === undefined ? { sectionId } : { sectionId, paraphrase })
    });
    if (!insertResponse.ok) {
      notify("error", getErrorMessage(await insertResponse.json().catch(() => null)));
      return false;
    }
    setSelectedSectionId(sectionId);
    await Promise.all([loadDocument(selectedProjectId), loadSources(selectedProjectId)]);
    notify("success", t("Metin, sayfa numaralı referansıyla bölüme eklendi."));
    return true;
  }

  if (projectsLoaded && projects.length === 0) {
    return (
      <section className="welcome">
        <h1>Research Workspace</h1>
        <p>{t("Başlamak için bir proje oluşturun. Her projenin kendi bölümleri, PDF kaynakları ve kaynakçası olur.")}</p>
        <form className="inline-form" onSubmit={createProject}>
          <input aria-label={t("Proje adı")} placeholder={t("Proje adı (ör. Tez)")} value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} maxLength={160} required />
          <button type="submit">{t("Proje oluştur")}</button>
        </form>
        <p className="welcome-open">
          {t("Başka bilgisayardan bir proje dosyası mı getirdiniz?")}{" "}
          <OpenProjectFileButton className="secondary-button" onOpened={(project) => openedProject(project)} onError={(text) => notify("error", text)} />
        </p>
        {message === null ? null : <p className={message.kind} role="status">{message.text}</p>}
      </section>
    );
  }

  const highlights = evidence
    .filter((link) => link.sourceDocumentId === selectedSourceId)
    .map((link) => ({ id: link.id, pageNumber: link.pageNumber, text: link.selectedText, kind: link.status === "PARAPHRASE" ? "paraphrase" as const : "quote" as const }));

  // Paraphrasing and quoting work the same from the writing screen and the reading screen.
  const dialogs = <>
    {pending === null || selectedSection === undefined ? null : (
      <ParaphraseDialog
        key={`${pending.sourceId}-${pending.pageNumber}-${pending.text}`}
        selection={pending}
        sourceTitle={sources.find((source) => source.id === pending.sourceId)?.title ?? ""}
        sections={sections}
        defaultSectionId={selectedSection.id}
        hasApiKey={hasApiKey}
        onOpenSettings={() => setShowSettings(true)}
        onClose={() => setPending(null)}
        onInsert={async (note, sectionId, paraphrase) => {
          if (await insertSelection(pending, note, sectionId, paraphrase)) setPending(null);
        }}
      />
    )}

    {showSettings ? <SettingsDialog hasApiKey={hasApiKey} figureLabel={figureLabel} onFigureLabel={setFigureLabel} onClose={() => setShowSettings(false)} onSaved={(value) => { setHasApiKey(value); setShowSettings(false); }} /> : null}
  </>;

  if (reading && selectedProjectId) {
    return (
      <>
        <ReadingView
          projectId={selectedProjectId}
          sources={sources}
          sourceId={selectedSourceId}
          quoteHighlights={highlights}
          onSourceChange={setSelectedSourceId}
          onPassage={handleSelection}
          onClose={() => void switchView(false)}
          onNotesChanged={() => loadSources(selectedProjectId)}
          onQuoteClick={(linkId) => void showReferenceFromPdf(linkId)}
          notify={notify}
        />
        {message === null ? null : <p className={`toast ${message.kind}`} role="status" onClick={() => setMessage(null)}>{message.text}</p>}
        {dialogs}
      </>
    );
  }

  const sectionLinkIds = new Set(selectedSection?.blocks.flatMap((block) => (block.links ?? []).map((link) => link.linkId)) ?? []);
  const sectionEvidence = evidence.filter((link) => sectionLinkIds.has(link.id));

  return (
    <div className="workspace" style={readerWidth > 0 ? { "--reader-width": `${readerWidth}px` } as React.CSSProperties : undefined}>
      <header className="topbar">
        <strong className="brand"><img className="brand-mark" src="/logo.svg" alt="" aria-hidden="true" />Research Workspace</strong>
        <ProjectFileMenu
          projectId={selectedProjectId}
          projectName={projects.find((project) => project.id === selectedProjectId)?.name ?? ""}
          beforeSave={async () => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
            await flushRef.current();
          }}
          onOpened={(project) => openedProject(project)}
          notify={notify}
        />
        <select aria-label={t("Aktif proje")} value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        {showProjectForm ? (
          <form className="inline-form" onSubmit={(event) => { void createProject(event).then(() => setShowProjectForm(false)); }}>
            <input aria-label={t("Yeni proje adı")} placeholder={t("Proje adı")} value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} maxLength={160} required autoFocus />
            <button type="submit">{t("Oluştur")}</button>
            <button className="ghost-button" type="button" onClick={() => setShowProjectForm(false)}>{t("Vazgeç")}</button>
          </form>
        ) : <button className="ghost-button" type="button" onClick={() => setShowProjectForm(true)}>{t("+ Yeni proje")}</button>}
        <span className="spacer" />
        {sources.length === 0 ? null : <button className="ghost-button" type="button" title={t("PDF'i tam ekran okuyup yanına not alın")} onClick={() => void switchView(true)}>{t("📖 Okuma ve notlar")}</button>}
        {selectedProjectId ? <span className="export-links"><span className="muted">{t("Dışa aktar")}</span><a className="pill-link" href={`/api/projects/${selectedProjectId}/export?format=docx`}>Word</a><a className="pill-link" href={`/api/projects/${selectedProjectId}/export?format=latex`}>LaTeX</a></span> : null}
        <ThemeButton />
        <button className="ghost-button" type="button" onClick={() => setShowSettings(true)}>{t("⚙ Ayarlar")}</button>
      </header>

      {message === null ? null : <p className={`toast ${message.kind}`} role="status" onClick={() => setMessage(null)}>{message.text}</p>}

      <aside className="app-sidebar">
        <div className="sidebar-heading">
          <h2>{t("Bölümler")}</h2>
          <button className="icon-button" type="button" title={t("Yeni bölüm")} onClick={() => void addSection()}>+</button>
        </div>
        <ul className="section-list">
          {sections.map((section) => (
            <li key={section.id} className={section.id === selectedSection?.id ? "active" : ""}>
              <button type="button" onClick={() => void openSection(section.id)}>{section.title || t("Başlıksız bölüm")}</button>
              {sections.length > 1 ? <button className="delete-button" type="button" title={t("Bölümü sil")} onClick={() => void deleteSection(section)}>×</button> : null}
            </li>
          ))}
        </ul>

        <div className="sidebar-heading">
          <h2>{t("Kaynaklar")}</h2>
          <button className="icon-button" type="button" title={t("PDF ekle")} onClick={() => setShowSourceForm((current) => !current)}>+</button>
        </div>
        {showSourceForm ? (
          <SourceForm onSubmit={saveSource} />
        ) : null}
        <ul className="source-list">
          {sources.length === 0 ? <li className="muted">{t("Henüz PDF yok. + ile ekleyin.")}</li> : sources.map((source) => (
            <li key={source.id} className={source.id === selectedSourceId ? "active" : ""}>
              <button type="button" onClick={() => { setSelectedSourceId(source.id); setOpenedEvidence(null); }}>
                {source.title}
                <span className="muted">{[source.author, source.captures.length > 0 ? t(source.captures.length === 1 ? "1 alıntı" : "{n} alıntı", { n: source.captures.length }) : undefined, source.notes.length > 0 ? t(source.notes.length === 1 ? "1 not" : "{n} not", { n: source.notes.length }) : undefined].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="editor-column" ref={editorColumnRef}>
        {selectedSection === undefined ? null : <div className={`editor-page${highlightMotion ? " highlight-motion-on" : ""}`} style={{ "--editor-zoom": editorZoom } as React.CSSProperties}>
          <input
            key={`title-${selectedSection.id}`}
            className="section-title"
            aria-label={t("Bölüm başlığı")}
            defaultValue={selectedSection.title}
            placeholder={t("Bölüm başlığı")}
            maxLength={300}
            onBlur={(event) => { if (event.target.value !== selectedSection.title) void saveSection({ title: event.target.value }); }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          />
          <div className="editor-meta">
            <p className="save-state muted">{saveState === "saved" ? t("Kaydedildi") : saveState === "saving" ? t("Kaydediliyor…") : t("Değişiklikler kaydedilecek…")}</p>
            <span className="spacer" />
            <span className="zoom-control" aria-label={t("Yazı boyutu")}>
              <button className="ghost-button" type="button" title={t("Yazıyı küçült (Ctrl −)")} disabled={editorZoom === editorZoomSteps[0]} onClick={() => changeEditorZoom(-1)}>−</button>
              <button className="ghost-button zoom-value" type="button" title={t("Normal boyuta dön (Ctrl 0)")} onClick={() => changeEditorZoom(0)}>{currentLanguage() === "tr" ? `%${Math.round(editorZoom * 100)}` : `${Math.round(editorZoom * 100)}%`}</button>
              <button className="ghost-button" type="button" title={t("Yazıyı büyüt (Ctrl +)")} disabled={editorZoom === editorZoomSteps.at(-1)} onClick={() => changeEditorZoom(1)}>+</button>
            </span>
            <span className="references-control">
              <button className="ghost-button" type="button" title={t("PDF'lerden alınan alıntı ve paraphrase'lerin listesi (vurgulardan ayrı)")} aria-expanded={referencesAt !== null} onClick={(event) => {
                setEditorMenu(null);
                setShowHighlights(false);
                const rect = event.currentTarget.getBoundingClientRect();
                setReferencesAt((current) => current !== null ? null : { left: Math.max(8, Math.min(rect.right - 380, window.innerWidth - 388)), top: rect.bottom + 6 });
              }}>
                {t("❞ Referanslar")}{referenceList.length > 0 ? ` (${referenceList.length})` : ""}
              </button>
              {referencesAt === null ? null : (
                <div className="highlights-panel references-panel" role="dialog" aria-label={t("Referanslar")} style={referencesAt}>
                  {referenceList.length === 0
                    ? <p className="muted">{t("Henüz referans yok. PDF'te bir yeri seçip sağ tıklayın, \"Paraphrase\" ya da \"Alıntı olarak ekle\"yi seçin.")}</p>
                    : <ol>
                      {referenceList.map(({ sectionId, link, number }) => (
                        <li key={link.id}>
                          <button className="highlight-item" type="button" title={t("Yazıda ve PDF'te göster")} onClick={() => void showReference(sectionId, link)}>
                            <span className={`reference-number ${link.status === "PARAPHRASE" ? "paraphrase" : "quote"}`}>{number}</span>
                            <span className="reference-body">
                              <span className="highlight-text">{link.selectedText}</span>
                              <span className="muted reference-meta">{link.status === "PARAPHRASE" ? t("Paraphrase") : t("Alıntı")} · {link.sourceTitle}, {t("s.")} {link.pageNumber}{sections.length > 1 ? ` · ${sections.find((section) => section.id === sectionId)?.title || t("Başlıksız bölüm")}` : ""}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>}
                </div>
              )}
            </span>
            <span className="highlights-control">
              <button className="ghost-button" type="button" title={t("Vurgular listesi. Yazıda bir yeri seçip sağ tıklayarak vurgulayabilirsiniz.")} aria-expanded={showHighlights} onClick={(event) => {
                setEditorMenu(null);
                setReferencesAt(null);
                const rect = event.currentTarget.getBoundingClientRect();
                setHighlightsAt((current) => current !== null ? null : { left: Math.max(8, Math.min(rect.right - 380, window.innerWidth - 388)), top: rect.bottom + 6 });
              }}>
                {t("🖍 Vurgular")}{highlightList.length > 0 ? ` (${highlightList.length})` : ""}
              </button>
              {showHighlights ? (
                <div className="highlights-panel" role="dialog" aria-label={t("Vurgular")} style={highlightsAt ?? undefined}>
                  {highlightList.length === 0
                    ? <p className="muted">{t("Henüz vurgu yok. Yazıda bir yeri seçip sağ tıklayın ve bir renk seçin.")}</p>
                    : <ol>
                      {highlightList.map((item) => (
                        <li key={item.id}>
                          <button className="highlight-item" type="button" title={t("Yazıda göster")} onClick={() => void showHighlight(item)}>
                            <span className="highlight-number" data-color={item.color}>{item.number}</span>
                            <span className="highlight-text">{item.text}</span>
                            {sections.length > 1 ? <span className="muted highlight-section">{sections.find((section) => section.id === item.sectionId)?.title || t("Başlıksız bölüm")}</span> : null}
                          </button>
                          <button className="delete-button" type="button" title={t("Vurguyu kaldır")} onClick={() => void changeHighlight(item.id, null)}>×</button>
                        </li>
                      ))}
                    </ol>}
                  <label className="highlight-motion">
                    <input type="checkbox" checked={highlightMotion} onChange={(event) => { setHighlightMotion(event.target.checked); writeStorage(highlightMotionKey, event.target.checked ? "on" : "off"); }} />
                    {t("Renkler hafifçe aksın")}
                  </label>
                </div>
              ) : null}
            </span>
            <button
              className="ghost-button"
              type="button"
              title={t("Resim ekle (resmi yazının içine sürükleyip bırakabilir ya da yapıştırabilirsiniz)")}
              onMouseDown={() => {
                const anchor = window.getSelection()?.anchorNode ?? null;
                imageAnchorRef.current = anchor !== null && editorRootRef.current?.contains(anchor) ? anchor : null;
              }}
              onClick={() => imageInputRef.current?.click()}
            >{t("🖼 Resim ekle")}</button>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              hidden
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                void insertImages(files, imageAnchorRef.current);
              }}
            />
          </div>
          <EditorArea
            key={`${selectedSection.id}-${documentRevision}`}
            rootRef={editorRootRef}
            figurePrefix={`${figureLabel} ${sections.indexOf(selectedSection) + 1}.`}
            blocks={selectedSection.blocks}
            evidence={evidence}
            onInput={handleEditorInput}
            onBlur={() => void flushPendingSave()}
            onOpenEvidence={openEvidence}
            onInsertImages={(files, anchor) => void insertImages(files, anchor)}
            onContextMenu={openEditorMenu}
          />
          {sectionEvidence.length === 0 ? null : <div className="evidence-links">
            <h3>{t("Bu bölümdeki referanslar")}</h3>
            {sectionEvidence.map((link) => <button className="link-button" type="button" key={link.id} onClick={() => openEvidence(link)}>{link.sourceTitle}, {t("s.")} {link.pageNumber}{link.note ? ` — ${link.note}` : ""}</button>)}
          </div>}
          {bibliography.length === 0 ? null : <details className="bibliography">
            <summary>{t("Kaynakça (APA 7)")}</summary>
            {bibliography.map((entry, index) => <p key={`${entry}-${index}`}>{entry}</p>)}
          </details>}
        </div>}
      </main>

      {editorMenu === null ? null : (
        <div
          className="editor-menu"
          role="menu"
          style={{ left: Math.min(editorMenu.x, window.innerWidth - 300), top: Math.min(editorMenu.y, window.innerHeight - (editorMenu.selection !== null && editorMenu.highlightId !== null ? 420 : 250)) }}
          onMouseDown={(event) => event.preventDefault()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {editorMenu.selection === null ? null : <>
            <p className="menu-label">{t("Vurgula: önce şekil, sonra renk")}</p>
            <div className="highlight-shapes">
              {highlightShapes.map((shape) => (
                <button key={shape.id} className="shape-option" type="button" aria-pressed={highlightShape === shape.id} title={t(shape.name)} onClick={() => { setHighlightShape(shape.id); writeStorage(highlightShapeKey, shape.id); }}>
                  <mark className="doc-highlight" data-color={lastHighlightColor} data-shape={shape.id}>Abc</mark>
                  <span>{t(shape.name)}</span>
                </button>
              ))}
            </div>
            <div className="highlight-swatches">
              {highlightColors.map((color) => <button key={color.id} className="highlight-swatch" type="button" role="menuitem" data-color={color.id} title={t(color.name)} aria-label={t("{color} ile vurgula", { color: t(color.name) })} onClick={() => void highlightSelection(color.id)} />)}
            </div>
          </>}
          {editorMenu.highlightId === null ? null : <>
            <p className="menu-label">{t("Vurgu {n}: şeklini ya da rengini değiştir", { n: highlightList.find((item) => item.id === editorMenu.highlightId)?.number ?? "" })}</p>
            <div className="highlight-shapes">
              {highlightShapes.map((shape) => (
                <button key={shape.id} className="shape-option" type="button" role="menuitem" title={t(shape.name)} onClick={() => void changeHighlight(editorMenu.highlightId as string, { shape: shape.id })}>
                  <mark className="doc-highlight" data-color={highlightList.find((item) => item.id === editorMenu.highlightId)?.color ?? lastHighlightColor} data-shape={shape.id}>Abc</mark>
                  <span>{t(shape.name)}</span>
                </button>
              ))}
            </div>
            <div className="highlight-swatches">
              {highlightColors.map((color) => <button key={color.id} className="highlight-swatch" type="button" role="menuitem" data-color={color.id} title={t(color.name)} aria-label={t("Rengi {color} yap", { color: t(color.name) })} onClick={() => void changeHighlight(editorMenu.highlightId as string, { color: color.id })} />)}
            </div>
            <button className="menu-item" type="button" role="menuitem" onClick={() => void changeHighlight(editorMenu.highlightId as string, null)}>{t("Vurguyu kaldır")}</button>
          </>}
          {editorMenu.selection === null ? null : (
            <button className="menu-item" type="button" role="menuitem" onClick={() => { document.execCommand("copy"); setEditorMenu(null); }}>{t("Kopyala")}</button>
          )}
        </div>
      )}

      <PaneSplitter onResize={(width) => { setReaderWidth(width); writeStorage(readerWidthKey, String(Math.round(width))); }} />

      <section className="reader-column" aria-label={t("PDF okuyucu")}>
        {openedEvidence === null ? null : (
          <div className="evidence-card">
            <button className="delete-button" type="button" title={t("Kapat")} onClick={() => setOpenedEvidence(null)}>×</button>
            <p className="muted">{t("{title}, sayfa {page}", { title: openedEvidence.sourceTitle, page: openedEvidence.pageNumber })}</p>
            <blockquote>{openedEvidence.selectedText}</blockquote>
            {openedEvidence.note ? <p><strong>{t("Neden aldım:")}</strong> {openedEvidence.note}</p> : null}
          </div>
        )}
        {selectedSource === undefined
          ? <p className="muted reader-empty">{t("Bir PDF seçin ya da soldan + ile ekleyin.")}</p>
          : <PdfReader url={selectedSource.pdfUrl} jumpToPage={jumpToPage} highlights={highlights} onSelection={handleSelection} resumeKey={selectedSource.id} onHighlightClick={(linkId) => void showReferenceFromPdf(linkId)} />}
      </section>

      {dialogs}
    </div>
  );
}

// Dragging the bar between the writing area and the PDF changes how wide the PDF is.
function PaneSplitter({ onResize }: { onResize: (readerWidth: number) => void }) {
  function startDrag(event: React.PointerEvent<HTMLDivElement>): void {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    // Leaves room for the sidebar (15.5rem) and the writing area's minimum width (24rem).
    const move = (moveEvent: PointerEvent) => onResize(Math.min(window.innerWidth - 660, Math.max(320, window.innerWidth - moveEvent.clientX)));
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
  }
  return <div className="pane-splitter" role="separator" aria-orientation="vertical" title={t("Sürükleyerek PDF alanını genişletin")} onPointerDown={startDrag} />;
}

// Choosing a PDF fills in its title, authors and year from the file (and Crossref, when it has a DOI);
// the fields stay editable because the guesses can be wrong.
function SourceForm({ onSubmit }: { onSubmit: (form: FormData) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null);
  const [details, setDetails] = useState<PdfDetails>({ title: "", authors: "", year: "", doi: "" });
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function chooseFile(chosen: File | null): Promise<void> {
    setFile(chosen);
    if (chosen === null) return;
    setReading(true);
    try {
      const found = await readPdfDetails(chosen);
      setDetails((current) => ({
        title: found.title || current.title || chosen.name.replace(/\.pdf$/i, ""),
        authors: found.authors || current.authors,
        year: found.year || current.year,
        doi: found.doi
      }));
    } catch {
      setDetails((current) => ({ ...current, title: current.title || chosen.name.replace(/\.pdf$/i, "") }));
    } finally {
      setReading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (file === null) return;
    const form = new FormData();
    form.set("file", file);
    form.set("title", details.title);
    form.set("author", details.authors);
    form.set("year", details.year);
    if (details.doi) form.set("doi", details.doi);
    setSaving(true);
    await onSubmit(form);
    setSaving(false);
  }

  const update = (key: keyof PdfDetails) => (event: React.ChangeEvent<HTMLInputElement>) => setDetails((current) => ({ ...current, [key]: event.target.value }));

  return (
    <form className="source-form" onSubmit={submit}>
      <input type="file" accept="application/pdf,.pdf" required aria-label={t("PDF dosyası")} onChange={(event) => void chooseFile(event.target.files?.[0] ?? null)} />
      {reading ? <p className="muted">{t("PDF'teki bilgiler okunuyor…")}</p> : null}
      <input aria-label={t("Kaynak başlığı")} placeholder={t("Kaynak başlığı")} required maxLength={500} value={details.title} onChange={update("title")} />
      <input aria-label={t("Yazarlar")} placeholder={t("Yazar: Soyad, Ad; Soyad, Ad")} maxLength={300} value={details.authors} onChange={update("authors")} />
      <input aria-label={t("Yıl")} placeholder={t("Yıl")} inputMode="numeric" pattern="[0-9]{4}" value={details.year} onChange={update("year")} />
      {details.doi ? <p className="muted">DOI: {details.doi}</p> : null}
      {file !== null && !reading ? <p className="muted">{t("Bilgiler PDF'ten alındı, kontrol edip düzeltebilirsiniz.")}</p> : null}
      <button type="submit" disabled={reading || saving}>{saving ? t("Kaydediliyor…") : t("PDF'i kaydet")}</button>
    </form>
  );
}

// The writing area keeps the paragraphs it was mounted with: autosaves must not re-render the text
// under the cursor. It remounts (via its key) when another section opens or a citation is inserted.
// Every quote ends in a marker that cannot be typed into: the text around it stays editable, and
// deleting the marker deletes the quote's link to the PDF.
function EditorArea({ rootRef, figurePrefix, blocks, evidence, onInput, onBlur, onOpenEvidence, onInsertImages, onContextMenu }: {
  rootRef: React.RefObject<HTMLDivElement | null>;
  // "Şekil 3." for the third section; each picture's own number is added by a CSS counter, so it
  // stays right when pictures are removed or moved.
  figurePrefix: string;
  blocks: DocumentBlock[];
  evidence: EvidenceLink[];
  onInput: (paragraphs: EditorParagraph[]) => void;
  onBlur: () => void;
  onOpenEvidence: (link: EvidenceLink) => void;
  onInsertImages: (files: File[], anchor: Node | null) => void;
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
}) {
  const [initial] = useState(() => ({ blocks, evidence }));
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;

  function openMarker(target: EventTarget): boolean {
    const marker = target instanceof Element ? target.closest("[data-link-id]") : null;
    const link = evidenceRef.current.find((candidate) => candidate.id === marker?.getAttribute("data-link-id"));
    if (link !== undefined) onOpenEvidence(link);
    return marker !== null;
  }

  function pictureFiles(transfer: DataTransfer): File[] {
    return [...transfer.files].filter((file) => file.type.startsWith("image/"));
  }

  return (
    <div
      ref={rootRef}
      className="document-writing-area"
      aria-label={t("Bölüm metni")}
      aria-multiline="true"
      contentEditable
      role="textbox"
      suppressContentEditableWarning
      data-placeholder={t("Yazmaya başlayın. PDF'te bir metni seçip sağ tıklayarak paraphrase'ini buraya ekleyebilirsiniz.")}
      onInput={(event) => onInput(readEditorParagraphs(event.currentTarget))}
      onMouseDown={(event) => { if (openMarker(event.target)) event.preventDefault(); }}
      onClick={(event) => {
        const remove = event.target instanceof Element ? event.target.closest("[data-remove-figure]") : null;
        if (remove === null) return;
        remove.closest("figure")?.remove();
        onInput(readEditorParagraphs(event.currentTarget));
      }}
      onKeyDown={(event) => {
        // A caption is one line.
        if (event.key === "Enter" && event.target instanceof Element && event.target.closest("figcaption") !== null) event.preventDefault();
      }}
      onPaste={(event) => {
        const files = pictureFiles(event.clipboardData);
        if (files.length === 0) return;
        event.preventDefault();
        onInsertImages(files, window.getSelection()?.anchorNode ?? null);
      }}
      onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
      onDrop={(event) => {
        const files = pictureFiles(event.dataTransfer);
        if (files.length === 0) return;
        event.preventDefault();
        onInsertImages(files, document.caretRangeFromPoint?.(event.clientX, event.clientY)?.startContainer ?? (event.target instanceof Node ? event.target : null));
      }}
      onBlur={onBlur}
      onContextMenu={onContextMenu}
    >
      {initial.blocks.map((block) => block.image !== undefined ? (
        <figure key={block.nodeId} className="doc-figure" data-node-id={block.nodeId} data-image={block.image} contentEditable={false}>
          <img src={`/api/images/${block.image}`} alt={block.text || t("Resim")} draggable={false} />
          <div className="figure-caption-row">
            <span className="figure-number" data-prefix={figurePrefix} aria-hidden="true" />
            <figcaption contentEditable suppressContentEditableWarning data-placeholder={t("Resim açıklaması yazın")}>{block.text}</figcaption>
          </div>
          <button className="figure-remove" type="button" title={t("Resmi kaldır")} data-remove-figure>×</button>
        </figure>
      ) : (
        <p key={block.nodeId} data-node-id={block.nodeId}>
          {paragraphSegments(block.text, block.links ?? [], block.highlights ?? []).map((part, index) => part.kind === "marker"
            ? <EvidenceMarkerChip key={`${part.linkId}-${index}`} linkId={part.linkId} link={initial.evidence.find((link) => link.id === part.linkId)} />
            : part.highlight === undefined
              ? part.text
              : <mark key={`${part.highlight.id}-${index}`} className="doc-highlight" data-highlight-id={part.highlight.id} data-color={part.highlight.color} data-shape={part.highlight.shape ?? "duz"}>{part.text}</mark>)}
        </p>
      ))}
    </div>
  );
}

function EvidenceMarkerChip({ linkId, link }: { linkId: string; link: EvidenceLink | undefined }) {
  const kind = link?.status === "PARAPHRASE" ? "paraphrase" : "quote";
  return (
    <span
      className={`evidence-marker ${kind}`}
      contentEditable={false}
      data-link-id={linkId}
      title={link === undefined ? t("Alıntı") : t("{kind}: {title}, s. {page}. Tıklayınca PDF'te gösterir; silerseniz bağlantı da silinir.", { kind: kind === "quote" ? t("Alıntı") : t("Paraphrase"), title: link.sourceTitle, page: link.pageNumber })}
    >
      ❞{link === undefined ? "" : ` ${t("s.{page}", { page: link.pageNumber })}`}
    </span>
  );
}

// Reads the writing area back into paragraphs, recording where each marker sits in the text.
function readEditorParagraphs(root: HTMLElement): EditorParagraph[] {
  return readEditorBlocks(root, null).paragraphs;
}

// A place in the writing area (as a selection gives it) turned into a paragraph of the returned
// list and a character position in its text.
interface TextPosition {
  paragraph: number;
  offset: number;
}

const cleanText = (text: string) => text.replace(/\u00a0/g, " ").replace(/\u200b/g, "");

// Also reports where something inserted just after the anchor node's paragraph would go in the
// returned list (the end when there is no anchor), and where the given DOM points fall in the text.
function readEditorBlocks(root: HTMLElement, anchor: Node | null, points: ReadonlyArray<{ node: Node; offset: number }> = []): { paragraphs: EditorParagraph[]; insertAt: number; positions: Array<TextPosition | null> } {
  const blocks: Array<{ paragraph: EditorParagraph; node: Node }> = [];
  const found = new Map<number, { paragraph: EditorParagraph; offset: number }>();
  const mark = (node: Node, childIndex: number, paragraph: EditorParagraph, offset: number): void => {
    points.forEach((point, index) => {
      if (point.node === node && point.offset === childIndex && !found.has(index)) found.set(index, { paragraph, offset });
    });
  };
  let loose: EditorParagraph | null = null;
  const collect = (node: Node, paragraph: EditorParagraph): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = node.textContent ?? "";
      points.forEach((point, index) => {
        if (point.node === node && !found.has(index)) found.set(index, { paragraph, offset: paragraph.text.length + cleanText(raw.slice(0, point.offset)).length });
      });
      paragraph.text += cleanText(raw);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const linkId = node.getAttribute("data-link-id");
    if (linkId !== null) {
      paragraph.links.push({ linkId, offset: paragraph.text.length });
      return;
    }
    if (node.tagName === "BR" || node.tagName === "FIGURE") return;
    const highlightId = node.getAttribute("data-highlight-id");
    const start = paragraph.text.length;
    node.childNodes.forEach((child, index) => {
      mark(node, index, paragraph, paragraph.text.length);
      collect(child, paragraph);
    });
    mark(node, node.childNodes.length, paragraph, paragraph.text.length);
    const color = node.getAttribute("data-color");
    const shape = node.getAttribute("data-shape");
    if (highlightId !== null && isHighlightColor(color) && paragraph.text.length > start) {
      paragraph.highlights = [...(paragraph.highlights ?? []), { id: highlightId, color, ...(isHighlightShape(shape) ? { shape } : {}), start, end: paragraph.text.length }];
    }
  };
  root.childNodes.forEach((node) => {
    if (node instanceof HTMLElement && node.tagName === "FIGURE") {
      loose = null;
      const image = node.getAttribute("data-image");
      const nodeId = node.getAttribute("data-node-id");
      if (image === null) return;
      const caption = (node.querySelector("figcaption")?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
      blocks.push({ paragraph: { ...(nodeId === null ? {} : { nodeId }), text: caption, links: [], image }, node });
      return;
    }
    const isBlock = node instanceof HTMLElement && ["P", "DIV"].includes(node.tagName);
    if (!isBlock) {
      if (loose === null) {
        loose = { text: "", links: [] };
        blocks.push({ paragraph: loose, node });
      }
      collect(node, loose);
      return;
    }
    loose = null;
    const nodeId = node.getAttribute("data-node-id");
    const paragraph: EditorParagraph = { ...(nodeId === null ? {} : { nodeId }), text: "", links: [] };
    collect(node, paragraph);
    blocks.push({ paragraph, node });
  });
  // A point between the area's own children (a whole-paragraph selection) is the start of the next
  // paragraph, or the end of the last one.
  points.forEach((point, index) => {
    if (point.node !== root || found.has(index)) return;
    const next = blocks.find((block) => block.node === root.childNodes[point.offset]);
    const last = blocks.at(-1);
    if (next !== undefined) found.set(index, { paragraph: next.paragraph, offset: 0 });
    else if (last !== undefined) found.set(index, { paragraph: last.paragraph, offset: last.paragraph.text.length });
  });
  const anchorBlock = anchor === null ? -1 : blocks.findIndex((block) => block.node === anchor || block.node.contains(anchor));
  const kept = blocks.filter((block) => block.paragraph.image !== undefined || block.paragraph.text.trim().length > 0 || block.paragraph.links.length > 0);
  const insertAt = anchorBlock < 0 ? kept.length : kept.filter((block) => blocks.indexOf(block) <= anchorBlock).length;
  const paragraphs = kept.map((block) => block.paragraph);
  const positions = points.map((_point, index) => {
    const place = found.get(index);
    const paragraph = place === undefined ? -1 : paragraphs.indexOf(place.paragraph);
    return place === undefined || paragraph < 0 ? null : { paragraph, offset: place.offset };
  });
  return { paragraphs, insertAt, positions };
}

function ParaphraseDialog({ selection, sourceTitle, sections, defaultSectionId, hasApiKey, onOpenSettings, onClose, onInsert }: {
  selection: PendingSelection;
  sourceTitle: string;
  sections: DocumentSection[];
  defaultSectionId: string;
  hasApiKey: boolean;
  onOpenSettings: () => void;
  onClose: () => void;
  onInsert: (note: string, sectionId: string, paraphrase?: string) => Promise<void>;
}) {
  const isParaphrase = selection.action === "paraphrase";
  const [note, setNote] = useState("");
  const [sectionId, setSectionId] = useState(defaultSectionId);
  const [language, setLanguage] = useState(readStorage("research-workspace.paraphrase-language") ?? currentLanguage());
  const [alternatives, setAlternatives] = useState<Alternative[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paraphrase, setParaphrase] = useState("");
  const [inserting, setInserting] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyRequest(): Promise<void> {
    writeStorage("research-workspace.paraphrase-language", language);
    await copyText(buildParaphraseRequest(selection.text, note, language));
    setCopied(true);
  }

  async function loadAlternatives(): Promise<void> {
    setLoading(true);
    setError(null);
    writeStorage("research-workspace.paraphrase-language", language);
    try {
      const response = await fetch("/api/paraphrase", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: selection.text, note, language }) });
      const payload: unknown = await response.json();
      if (!response.ok || typeof payload !== "object" || payload === null || !("alternatives" in payload) || !Array.isArray(payload.alternatives)) {
        setError(getErrorMessage(payload));
        return;
      }
      setAlternatives(payload.alternatives as Alternative[]);
    } catch {
      setError(t("Öneriler alınamadı."));
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setInserting(true);
    await onInsert(note.trim(), sectionId, isParaphrase ? paraphrase.trim() : undefined);
    setInserting(false);
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="app-dialog" role="dialog" aria-modal="true" aria-labelledby="paraphrase-heading" onSubmit={submit}>
        <div className="dialog-header">
          <h2 id="paraphrase-heading">{isParaphrase ? t("Paraphrase") : t("Alıntı ekle")}</h2>
          <button className="delete-button" type="button" title={t("Kapat")} onClick={onClose}>×</button>
        </div>
        <p className="muted">{t("{title}, sayfa {page}", { title: sourceTitle, page: selection.pageNumber })}</p>
        <blockquote>{selection.text}</blockquote>

        <label htmlFor="paraphrase-note">{t("Neden bu alıntıyı alıyorum? (sonradan hatırlamak için)")}</label>
        <textarea id="paraphrase-note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("Ör. Giriş bölümünde yöntem seçimini desteklemek için")} />

        {isParaphrase ? <>
          <div className="suggestion-controls">
            <select aria-label={t("Paraphrase dili")} value={language} onChange={(event) => setLanguage(event.target.value)}>
              <option value="tr">{t("Türkçe")}</option>
              <option value="en">{t("İngilizce")}</option>
              <option value="source">{t("Kaynağın dilinde")}</option>
            </select>
            <button className="secondary-button" type="button" onClick={() => void copyRequest()}>{copied ? t("Kopyalandı") : t("İsteği kopyala")}</button>
            {hasApiKey
              ? <button className="secondary-button" type="button" disabled={loading} onClick={() => void loadAlternatives()}>{loading ? t("Öneriler hazırlanıyor…") : alternatives.length === 0 ? t("Alternatifler öner") : t("Yeniden öner")}</button>
              : <button className="link-like" type="button" onClick={onOpenSettings}>{t("API anahtarım var")}</button>}
          </div>
          {copied ? <p className="muted">{t("İsteği ChatGPT'ye ya da Claude'a yapıştırın, beğendiğiniz cevabı aşağıdaki kutuya yapıştırın.")}</p> : null}
          {error === null ? null : <p className="error" role="alert">{error}</p>}
          {alternatives.length === 0 ? null : <div className="alternatives">
            {alternatives.map((alternative, index) => (
              <button key={`${index}-${alternative.style}`} type="button" className={`alternative ${paraphrase === alternative.text ? "chosen" : ""}`} onClick={() => setParaphrase(alternative.text)}>
                <span className="alternative-style">{alternative.style}</span>
                {alternative.text}
              </button>
            ))}
          </div>}
          <label htmlFor="paraphrase-text">{t("Benim paraphrase'im (yazın ya da bir öneriyi yapıştırıp düzenleyin)")}</label>
          <textarea id="paraphrase-text" rows={5} required value={paraphrase} onChange={(event) => setParaphrase(event.target.value)} placeholder={t("Fikri kendi akademik cümlelerinizle yazın")} />
        </> : null}

        <div className="dialog-footer">
          <label htmlFor="paraphrase-section">{t("Eklenecek bölüm")}</label>
          <select id="paraphrase-section" value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
            {sections.map((section) => <option key={section.id} value={section.id}>{section.title || t("Başlıksız bölüm")}</option>)}
          </select>
          <button type="submit" disabled={inserting || (isParaphrase && paraphrase.trim().length === 0)}>{inserting ? t("Ekleniyor…") : t("Referansla ekle")}</button>
        </div>
      </form>
    </div>
  );
}

interface UpdateSettings {
  isDesktop: boolean;
  hasUpdateToken: boolean;
  openAtLogin: boolean;
  updateStatus: { message: string; at: string } | null;
}

function SettingsDialog({ hasApiKey, figureLabel, onFigureLabel, onClose, onSaved }: { hasApiKey: boolean; figureLabel: string; onFigureLabel: (label: string) => void; onClose: () => void; onSaved: (hasApiKey: boolean) => void }) {
  const [apiKey, setApiKey] = useState("");
  const [updateToken, setUpdateToken] = useState("");
  const [updates, setUpdates] = useState<UpdateSettings>({ isDesktop: false, hasUpdateToken: false, openAtLogin: true, updateStatus: null });
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Polled while open so a check started by saving the token shows its outcome here.
  useEffect(() => {
    const load = () => void fetch("/api/settings").then(async (response) => response.ok ? response.json() : null).then((payload: Partial<UpdateSettings> | null) => {
      if (payload !== null) setUpdates({ isDesktop: payload.isDesktop === true, hasUpdateToken: payload.hasUpdateToken === true, openAtLogin: payload.openAtLogin !== false, updateStatus: payload.updateStatus ?? null });
    });
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, []);

  async function put(body: Record<string, string | boolean>): Promise<Record<string, unknown> | null> {
    const response = await fetch("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload: unknown = await response.json();
    if (!response.ok || typeof payload !== "object" || payload === null || !("hasApiKey" in payload)) {
      setError(getErrorMessage(payload));
      return null;
    }
    return payload as Record<string, unknown>;
  }

  async function saveApiKey(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const payload = await put({ apiKey });
    if (payload !== null) onSaved(payload.hasApiKey === true);
  }

  async function saveUpdateToken(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const payload = await put({ updateToken });
    if (payload === null) return;
    setUpdates((current) => ({ ...current, hasUpdateToken: payload.hasUpdateToken === true }));
    setUpdateToken("");
    setUpdateMessage(payload.hasUpdateToken === true ? t("Kaydedildi. Program güncellemeleri bu anahtarla kontrol edecek.") : t("Anahtar silindi."));
  }

  async function saveOpenAtLogin(openAtLogin: boolean): Promise<void> {
    setUpdates((current) => ({ ...current, openAtLogin }));
    const payload = await put({ openAtLogin });
    if (payload !== null) setUpdates((current) => ({ ...current, openAtLogin: payload.openAtLogin !== false }));
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="app-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
        <div className="dialog-header">
          <h2 id="settings-heading">{t("Ayarlar")}</h2>
          <button className="delete-button" type="button" title={t("Kapat")} onClick={onClose}>×</button>
        </div>
        <div className="settings-section">
          <h3>{currentLanguage() === "tr" ? "Dil · Language" : "Language · Dil"}</h3>
          <label htmlFor="app-language">{t("Programın dili")}</label>
          <select id="app-language" value={currentLanguage()} onChange={(event) => {
            void put({ language: event.target.value }).then((payload) => { if (payload !== null) window.location.reload(); });
          }}>
            <option value="en">English</option>
            <option value="tr">Türkçe</option>
          </select>
          <p className="muted">{t("Dil değişince program yeniden yüklenir; yazdıklarınız kaybolmaz.")}</p>
        </div>
        <form className="settings-section" onSubmit={saveApiKey}>
          <h3>{t("Paraphrase önerileri")}</h3>
          <p>{t("Paraphrase önerileri Claude yapay zekâsıyla hazırlanır. Bunun için bir Anthropic API anahtarı gerekir (console.anthropic.com adresinden alınır). Anahtar yalnızca bu bilgisayarda saklanır; öneri isterken seçtiğiniz metin Anthropic'e gönderilir.")}</p>
          <p className="muted">{hasApiKey ? t("Bir anahtar kayıtlı. Değiştirmek için yenisini girin, silmek için boş bırakıp kaydedin.") : t("Henüz anahtar girilmedi.")}</p>
          <label htmlFor="api-key">{t("Anthropic API anahtarı")}</label>
          <input id="api-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-ant-..." />
          <div className="dialog-footer">
            <button type="submit">{t("Kaydet")}</button>
          </div>
        </form>
        <div className="settings-section">
          <h3>{t("Resim yazıları")}</h3>
          <label htmlFor="figure-label">{t("Resimlerin altındaki numara")}</label>
          <select id="figure-label" value={figureLabel} onChange={(event) => {
            const label = event.target.value;
            onFigureLabel(label);
            void put({ figureLabel: label });
          }}>
            <option value="Şekil">Şekil 1.1, Şekil 1.2 …</option>
            <option value="Figure">Figure 1.1, Figure 1.2 …</option>
          </select>
          <p className="muted">{t("İlk sayı bölümün sırası, ikincisi o bölümdeki resmin sırasıdır. Word'e aktarınca Word'ün kendi \"Resim Yazısı\" olarak gelir; Word'de şekiller listesi de oluşturabilirsiniz.")}</p>
        </div>
        {updates.isDesktop ? (
          <div className="settings-section">
            <h3>{t("Açılış")}</h3>
            <label className="checkbox-row">
              <input type="checkbox" checked={updates.openAtLogin} onChange={(event) => void saveOpenAtLogin(event.target.checked)} />
              {t("Bilgisayar açılınca programı başlat")}
            </label>
            <p className="muted">{t("Program her açılışta en son çalıştığınız projeye, bölüme, PDF'e ve sayfaya döner. Yazdıklarınız ve notlarınız siz yazarken kaydedilir.")}</p>
          </div>
        ) : null}
        {updates.isDesktop ? (
          <form className="settings-section" onSubmit={saveUpdateToken}>
            <h3>{t("Otomatik güncelleme")}</h3>
            <p>{t("Güncellemeler gizli GitHub deposundan indirilir. Bunun için GitHub'da oluşturduğunuz, yalnızca okuma izni olan erişim anahtarını buraya bir kez girin. Anahtar yalnızca bu bilgisayarda saklanır.")}</p>
            <p className="muted">{updates.hasUpdateToken ? t("Bir anahtar kayıtlı. Değiştirmek için yenisini girin, silmek için boş bırakıp kaydedin.") : t("Henüz anahtar girilmedi.")}</p>
            <label htmlFor="update-token">{t("GitHub erişim anahtarı")}</label>
            <input id="update-token" type="password" autoComplete="off" value={updateToken} onChange={(event) => setUpdateToken(event.target.value)} placeholder="github_pat_..." />
            {updateMessage === null ? null : <p className="success" role="status">{updateMessage}</p>}
            {updates.updateStatus === null ? null : <p className="muted">{t("Son kontrol ({at}): {message}", { at: new Date(updates.updateStatus.at).toLocaleString(locale()), message: updates.updateStatus.message })}</p>}
            <div className="dialog-footer">
              <button type="submit">{t("Kaydet")}</button>
            </div>
          </form>
        ) : null}
        {error === null ? null : <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  );
}

// A ready-made request for any chat assistant, for people who use the app without an API key.
function buildParaphraseRequest(text: string, note: string, language: string): string {
  const english = currentLanguage() === "en";
  const target = language === "en" ? (english ? "in English" : "İngilizce") : language === "source" ? t("metnin kendi dilinde") : english ? "in Turkish" : "Türkçe";
  return [
    t("Aşağıdaki akademik alıntıyı {target} olarak 4 farklı şekilde paraphrase et.", { target }),
    t("Anlamı, iddiaları ve temkinli ifadeleri aynen koru; yeni bilgi, örnek ya da yorum ekleme."),
    t("Seçenekler yaklaşım olarak farklı olsun: yakın akademik ifade, cümle yapısı değiştirilmiş hali, kısa özet ve daha sade bir anlatım."),
    t("Teknik terimler ve özel adlar dışında alıntıdan art arda dörtten fazla kelime kopyalama. Kaynak, tırnak işareti veya sayfa numarası ekleme."),
    ...(note.trim() ? [t("Bu alıntıyı şu amaçla kullanıyorum: {note}", { note: note.trim() })] : []),
    "",
    t("Alıntı:"),
    `"${text}"`
  ].join("\n");
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

function getErrorMessage(value: unknown): string {
  return typeof value === "object" && value !== null && "error" in value && typeof value.error === "string" ? value.error : t("İşlem tamamlanamadı.");
}
