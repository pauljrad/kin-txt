import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useCreatorAccess, getCreatorApproval } from "@/hooks/useCreatorAccess";
import { getVerifiedPreviewDocuments, type SavedDocument } from "@/lib/documentDatabase";
import { AVAILABLE_EBOOKS } from "@/components/EbookLibrary";
import { type ParsedText, parseFile } from "@/lib/textParser";
import { importCinemaText, type CinemaImport, type CinemaImportResult } from "@/lib/cinemaImport";
import { KineticPlayer } from "@/components/KineticPlayer";
import { supabase } from "@/integrations/supabase/client";
import { type Story, mapStoriesToCountries } from "@/lib/globalVoicesCountries";

const protocol = "kin-cinema-read-v1";
const frameSrc = "/cinema-artwork/index.html";
type DraftImport = CinemaImportResult & { id: string; owner: string | null; progress: { paragraph: number; word: number } };
const shelfBooks = AVAILABLE_EBOOKS.map(({ id, title, author }) => ({ id, title, author }));

function toWheelTitle(doc: SavedDocument) {
  let count = 0;
  let before = 0;
  doc.parsedText.paragraphs.forEach((words, i) => {
    count += words.length;
    if (i < doc.progress.paragraph) before += words.length;
  });
  const percent = count ? Math.round(100 * (before + doc.progress.word) / count) : 0;
  return {
    id: doc.id, title: doc.title, is_completed: doc.completed,
    progress: doc.completed ? 100 : Math.max(0, Math.min(100, percent)),
  };
}

type WorldStory = Story & { link: string; author: string };
type WorldState = { phase: "loading" | "ready" | "error"; stories: WorldStory[]; names: string[] };
const initialWorld: WorldState = { phase: "loading", stories: [], names: [] };

function publicStory(value: unknown): WorldStory | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.link !== "string" || typeof row.title !== "string" || !row.title.trim()) return null;
  try {
    const url = new URL(row.link);
    if (url.protocol !== "https:" || !["globalvoices.org", "www.globalvoices.org"].includes(url.hostname)) return null;
    url.hash = "";
    url.search = "";
    return { id: url.href, link: url.href, title: row.title, description: typeof row.description === "string" ? row.description : "",
      author: typeof row.author === "string" ? row.author : "Global Voices" };
  } catch { return null; }
}

type LibraryState = { owner: string; phase: "ready" | "error"; items: SavedDocument[] };

export default function CinemaPreview() {
  const { user, isLoading } = useAuth();
  const creatorAccess = useCreatorAccess();
  const userId = user?.id ?? null;
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [world, setWorld] = useState<WorldState>(initialWorld);
  const worldFetch = useRef({ loading: false, lastAttempt: 0 });
  const publicGroups = useMemo(() => [...mapStoriesToCountries(world.stories, world.names)]
    .map(([country, stories]) => ({ country, stories: stories.map(({ title, link, author }) => ({ title, link, author })) }))
    .sort((a, b) => a.country.localeCompare(b.country)), [world]);
  const loadWorld = useCallback(async (retry = false) => {
    const attempt = worldFetch.current;
    if (attempt.loading || (!retry && Date.now() - attempt.lastAttempt < 5 * 60_000)) return;
    attempt.loading = true;attempt.lastAttempt = Date.now();
    setWorld(initialWorld);
    try {
      const [feed, geo] = await Promise.all([
        supabase.functions.invoke("fetch-news", { body: { category: "top" } }),
        fetch("/cinema-artwork/map-data/country-names.json"),
      ]);
      if (feed.error || !feed.data?.success || !Array.isArray(feed.data.news) || !geo.ok) throw new Error("World feed unavailable");
      const names: string[] = await geo.json();
      if (!Array.isArray(names) || !names.every(name => typeof name === "string")) throw new Error("Invalid country inventory");
      const deduped = new Map<string, WorldStory>();
      for (const value of feed.data.news) {
        const story = publicStory(value);
        if (story && !deduped.has(story.id)) deduped.set(story.id, story);
      }
      setWorld({ phase: "ready", names, stories: [...deduped.values()] });
    } catch { setWorld({ phase: "error", names: [], stories: [] }); }
    finally { attempt.loading = false; }
  }, []);
  const postWorld = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "world-data", phase: world.phase, groups: publicGroups,
      stories: world.stories.map(({ title, link, author }) => ({ title, link, author })) }, window.location.origin);
  }, [world, publicGroups]);
  useEffect(postWorld, [postWorld]);
  const [request, setRequest] = useState(0);
  const [ebook, setEbook] = useState<{ id: string; parsed: ParsedText } | null>(null);
  const ebookLoading = useRef<AbortController | null>(null);
  const postShelf = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "ebooks", books: shelfBooks }, window.location.origin);
  }, []);
  const openEbook = useCallback(async (id: string) => {
    const selected = AVAILABLE_EBOOKS.find(book => book.id === id);
    if (!selected || ebookLoading.current) return;
    const request = new AbortController();
    ebookLoading.current = request;
    const timer = window.setTimeout(() => request.abort("timeout"), 18000);
    try {
      const response = await fetch(selected.filePath, { signal: request.signal });
      if (!response.ok) throw new Error("Ebook unavailable");
      const file = new File([await response.blob()], selected.id + ".epub", { type: "application/epub+zip" });
      const parsed = await parseFile(file);
      if (!parsed.paragraphs.length) throw new Error("Empty book");
      if (ebookLoading.current !== request) return;
      setEbook({ id, parsed });
      frame.current?.contentWindow?.postMessage({ protocol, type: "ebook-result", phase: "ready" }, window.location.origin);
    } catch {
      if (ebookLoading.current === request) frame.current?.contentWindow?.postMessage({ protocol, type: "ebook-result", phase: "error" }, window.location.origin);
    } finally {
      window.clearTimeout(timer);
      if (ebookLoading.current === request) ebookLoading.current = null;
    }
  }, []);
  // Imported material remains in React memory only. Never write to the production
  // documents table, update reading progress, or trigger paid emphasis analysis.
  const [drafts, setDrafts] = useState<DraftImport[]>([]);
  const [draftOpenId, setDraftOpenId] = useState<string | null>(null);
  const pendingImport = useRef<AbortController | null>(null);
  const currentOwner = useRef(userId);
  currentOwner.current = userId;
  const scopedDrafts = useMemo(() => drafts.filter(item => item.owner === userId), [drafts, userId]);
  const draftActive = scopedDrafts.find(item => item.id === draftOpenId);
  const updateDraftProgress = useCallback((paragraph: number, word: number) => {
    setDrafts(items => items.map(item => item.id === draftOpenId &&
      (item.progress.paragraph !== paragraph || item.progress.word !== word) ? { ...item, progress: { paragraph, word } } : item));
  }, [draftOpenId]);
  const postImportResult = useCallback((value: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "import-result", ...value }, window.location.origin);
  }, []);
  const cancelImport = useCallback(() => {
    pendingImport.current?.abort();
    pendingImport.current = null;
  }, []);
  useEffect(() => {
    cancelImport(); setDrafts(items => items.filter(item => item.owner === userId)); setDraftOpenId(null);
    return cancelImport;
  }, [userId, cancelImport]);

  const submitImport = useCallback(async (input: CinemaImport, requestId: string) => {
    if (pendingImport.current) return;
    const controller = new AbortController();
    pendingImport.current = controller;
    const owner = currentOwner.current;
    const timer = window.setTimeout(() => controller.abort("timeout"), 45_000);
    try {
      const result = await importCinemaText(input, controller.signal);
      if (pendingImport.current !== controller || owner !== currentOwner.current) return;
      const id = "draft-" + crypto.randomUUID();
      setDrafts(items => [{ ...result, id, owner, progress: { paragraph: 0, word: 0 } }, ...items.filter(item => item.owner === owner)].slice(0, 12));
      postImportResult({ phase: "ready", requestId, id, title: result.title, words: result.words, source: result.source });
    } catch (error) {
      if (pendingImport.current === controller) {
        postImportResult({ phase: "error", requestId, message: controller.signal.aborted ? "Import timed out. Try a smaller text or another public link." :
          error instanceof Error ? error.message : "Couldn’t import this text." });
      }
    } finally {
      window.clearTimeout(timer);
      if (pendingImport.current === controller) pendingImport.current = null;
    }
  }, [postImportResult]);
  const postDrafts = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "import-drafts", items: scopedDrafts.map(({ id, title, words, source }) => ({ id, title, words, source })) }, window.location.origin);
  }, [scopedDrafts]);
  useEffect(postDrafts, [postDrafts]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const creatorApproved = Boolean(userId && !isLoading && !signingOut && !creatorAccess.loading && creatorAccess.isCreator);
  const approvedNow = useRef(creatorApproved); approvedNow.current = creatorApproved;
  const postCreator = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "creator-access", approved: creatorApproved,
      open: creatorApproved && new URLSearchParams(location.search).get("tab") === "creator" }, window.location.origin);
  }, [creatorApproved]);
  useEffect(postCreator, [postCreator]);
  const valid = userId && !isLoading && !signingOut && library?.owner === userId ? library : null;
  const authPhase = signingOut ? "signedout" : isLoading ? "loading" : !userId ? "signedout" : valid?.phase ?? "loading";
  const phase = scopedDrafts.length && !signingOut ? "ready" : authPhase;
  const titles = useMemo(() => [
    ...(valid?.items.map(toWheelTitle) ?? []),
    ...scopedDrafts.map(doc => {
      const wordsBefore = doc.parsed.paragraphs.slice(0, doc.progress.paragraph).reduce((total, para) => total + para.length, 0) + doc.progress.word;
      return { id: doc.id, title: doc.title, is_completed: false, progress: Math.min(99, Math.floor(100 * wordsBefore / doc.words)), preview_import: true };
    }),
  ], [valid, scopedDrafts]);
  const active = valid?.items.find(doc => doc.id === openId);
  const postLibrary = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "library", phase, titles, connected: Boolean(valid) }, window.location.origin);
  }, [phase, titles, valid]);

  useEffect(() => {
    let live = true;
    if (!userId || isLoading || signingOut) {
      setLibrary(null);
      setOpenId(null);
      return;
    }
    getVerifiedPreviewDocuments(userId).then(
      items => { if (live) setLibrary({ owner: userId, phase: "ready", items }); },
      () => { if (live) setLibrary({ owner: userId, phase: "error", items: [] }); }
    );
    return () => { live = false; };
  }, [userId, isLoading, signingOut, request]);

  useEffect(postLibrary, [postLibrary]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.protocol !== protocol) return;
      if (data.type === "ready") { postLibrary(); postWorld(); postShelf(); postDrafts(); postCreator(); }
      // Only the verified signed-in account can request entry. Re-check the
      // current active row at the point of navigation, not a client flag.
      if (data.type === "creator-open" && creatorApproved && userId && (data.id === "new" || data.id === "submissions")) {
        const owner = userId, action = data.id;
        void getCreatorApproval(owner).then(result => {
          if (currentOwner.current !== owner || !approvedNow.current) return;
          if (!result.isCreator) {
            frame.current?.contentWindow?.postMessage({ protocol, type: "creator-access", approved: false }, window.location.origin);
            return;
          }
          navigate(action === "submissions" ? "/create?cinema=1&tab=submissions" : "/create?cinema=1");
        }).catch(() => frame.current?.contentWindow?.postMessage({ protocol, type: "creator-access", approved: false }, window.location.origin));
      }
      if (data.type === "ebook-open" && typeof data.id === "string") void openEbook(data.id);
      if (data.type === "ebook-cancel") {
        const request = ebookLoading.current;
        ebookLoading.current = null;
        request?.abort();
      }
      if (data.type === "world-feed") void loadWorld(false);
      if (data.type === "world-retry") void loadWorld(true);
      if (data.type === "import-cancel") cancelImport();
      if (data.type === "import-submit" && typeof data.requestId === "string") {
        const input = data.input;
        if (input?.mode === "file" && input.file instanceof File ||
            input?.mode === "url" && typeof input.url === "string" ||
            input?.mode === "paste" && typeof input.text === "string") {
          void submitImport(input as CinemaImport, data.requestId);
        }
      }
      if ((data.type === "import-open" || data.type === "open") && typeof data.id === "string" &&
          scopedDrafts.some(doc => doc.id === data.id)) setDraftOpenId(data.id);
      if (data.type === "signin" && authPhase === "signedout") navigate("/login?returnTo=cinema");
      if (data.type === "retry" && authPhase === "error") {
        setLibrary(null);
        setRequest(n => n + 1);
      }
      if (data.type === "signout" && userId && !signingOut) {
        approvedNow.current = false;
        frame.current?.contentWindow?.postMessage({ protocol, type: "creator-access", approved: false }, window.location.origin);
        setSigningOut(true);
        cancelImport(); setDrafts([]); setDraftOpenId(null);
        setLibrary(null);
        setOpenId(null);
        // A preview sign-out must not revoke production sessions on other origins.
        supabase.auth.signOut({ scope: "local" })
          .then(({ error }) => { if (error) throw error; })
          .catch(() => navigate("/cinema", { replace: true }))
          .finally(() => setSigningOut(false));
      }
      if (data.type === "open" && phase === "ready" && typeof data.id === "string" &&
          valid?.items.some(doc => doc.id === data.id)) setOpenId(data.id);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [navigate, phase, authPhase, postLibrary, postWorld, loadWorld, userId, signingOut, valid, postShelf, openEbook, submitImport, cancelImport, scopedDrafts, postDrafts, creatorApproved, postCreator]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <iframe ref={frame} onLoad={() => { postLibrary(); postWorld(); postShelf(); postDrafts(); postCreator(); }} src={frameSrc} title="KiN-TXT Cinema of Words"
        style={{ position: "absolute", inset: 0, border: 0, width: "100%", height: "100%",
          visibility: active || ebook || draftActive ? "hidden" : "visible" }} />
      {draftActive && (
        <div className="fixed inset-0 z-50 bg-background" aria-label="Imported TXT preview reader">
          <KineticPlayer key={draftActive.id} privatePreview parsedText={draftActive.parsed} isEbook={draftActive.isEbook}
            initialProgress={draftActive.progress} onProgressChange={updateDraftProgress}
            onBack={() => {
              setDraftOpenId(null);
              frame.current?.contentWindow?.postMessage({ protocol, type: "import-return" }, window.location.origin);
            }} />
        </div>
      )}
      {ebook && (
        <div className="fixed inset-0 z-50 bg-background" aria-label="KiN-TXT ebook reader">
          <KineticPlayer key={ebook.id} parsedText={ebook.parsed} isEbook
            onBack={() => {
              setEbook(null);
              frame.current?.contentWindow?.postMessage({ protocol, type: "library-return" }, window.location.origin);
            }} />
        </div>
      )}
      {active && (
        <div className="fixed inset-0 z-50 bg-background" aria-label="Read-only saved-text preview">
          <KineticPlayer key={active.id} parsedText={active.parsedText} initialProgress={active.progress}
            emphasisWords={active.emphasisWords} whisperedWords={active.whisperedWords}
            isEbook={active.fileType === "epub"} creatorExperience={active.creatorExperience}
            onBack={() => {
              setOpenId(null);
              frame.current?.contentWindow?.postMessage({ protocol, type: "read-replay" }, window.location.origin);
            }} />
        </div>
      )}
    </div>
  );
}
