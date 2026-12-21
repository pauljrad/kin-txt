import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getVerifiedPreviewDocuments, type SavedDocument } from "@/lib/documentDatabase";
import { KineticPlayer } from "@/components/KineticPlayer";
import { supabase } from "@/integrations/supabase/client";
import { type Story, mapStoriesToCountries } from "@/lib/globalVoicesCountries";

const protocol = "kin-cinema-read-v1";
const frameSrc = "/cinema-artwork/index.html";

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
  const [openId, setOpenId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const valid = userId && !isLoading && !signingOut && library?.owner === userId ? library : null;
  const phase = signingOut ? "signedout" : isLoading ? "loading" : !userId ? "signedout" : valid?.phase ?? "loading";
  const titles = useMemo(() => valid?.items.map(toWheelTitle) ?? [], [valid]);
  const active = valid?.items.find(doc => doc.id === openId);
  const postLibrary = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ protocol, type: "library", phase, titles }, window.location.origin);
  }, [phase, titles]);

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
      if (data.type === "ready") { postLibrary(); postWorld(); }
      if (data.type === "world-feed") void loadWorld(false);
      if (data.type === "world-retry") void loadWorld(true);
      if (data.type === "signin" && phase === "signedout") navigate("/login?returnTo=cinema");
      if (data.type === "retry" && phase === "error") {
        setLibrary(null);
        setRequest(n => n + 1);
      }
      if (data.type === "signout" && userId && !signingOut) {
        setSigningOut(true);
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
  }, [navigate, phase, postLibrary, postWorld, loadWorld, userId, signingOut, valid]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <iframe ref={frame} onLoad={() => { postLibrary(); postWorld(); }} src={frameSrc} title="KiN-TXT Cinema of Words"
        style={{ position: "absolute", inset: 0, border: 0, width: "100%", height: "100%",
          visibility: active ? "hidden" : "visible" }} />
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
