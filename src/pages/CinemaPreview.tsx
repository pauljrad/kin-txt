import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getVerifiedPreviewDocuments, type SavedDocument } from "@/lib/documentDatabase";
import { KineticPlayer } from "@/components/KineticPlayer";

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

type LibraryState = { owner: string; phase: "ready" | "error"; items: SavedDocument[] };

export default function CinemaPreview() {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [library, setLibrary] = useState<LibraryState | null>(null);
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
      if (data.type === "ready") postLibrary();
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
        import("@/integrations/supabase/client").then(({ supabase }) => supabase.auth.signOut({ scope: "local" }))
          .then(({ error }) => { if (error) throw error; })
          .catch(() => navigate("/cinema", { replace: true }))
          .finally(() => setSigningOut(false));
      }
      if (data.type === "open" && phase === "ready" && typeof data.id === "string" &&
          valid?.items.some(doc => doc.id === data.id)) setOpenId(data.id);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [navigate, phase, postLibrary, userId, signingOut, valid]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <iframe ref={frame} onLoad={postLibrary} src={frameSrc} title="KiN-TXT Cinema of Words"
        style={{ position: "absolute", inset: 0, border: 0, width: "100%", height: "100%",
          visibility: active ? "hidden" : "visible" }} />
      {active && (
        <div className="fixed inset-0 z-50 bg-background" aria-label="Read-only saved-text preview">
          <KineticPlayer key={active.id} parsedText={active.parsedText} initialProgress={active.progress}
            emphasisWords={active.emphasisWords} whisperedWords={active.whisperedWords}
            isEbook={active.fileType === "epub"} creatorExperience={active.creatorExperience}
            onBack={() => setOpenId(null)} />
        </div>
      )}
    </div>
  );
}
