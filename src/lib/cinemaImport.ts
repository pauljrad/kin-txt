import { parseFile, parseTextContent, type ParsedText } from "@/lib/textParser";
import { SUPABASE_ANON_KEY, SUPABASE_FUNCTIONS_URL } from "@/integrations/supabase/client";

export type CinemaImport =
  | { mode: "file"; file: File }
  | { mode: "url"; url: string }
  | { mode: "paste"; text: string };

export type CinemaImportResult = {
  title: string; parsed: ParsedText; words: number; isEbook: boolean; source: "file" | "url" | "paste";
};

const maxFileBytes = 32 * 1024 * 1024;
const maxWords = 350_000;
function normalizedURL(value: string) {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : "https://" + value.trim()); }
  catch { throw new Error("Enter a valid public webpage address."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048 ||
      !url.hostname.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || /\.(local|localhost|internal|test|invalid|onion)$/.test(url.hostname) ||
      (url.port && url.port !== "80" && url.port !== "443")) {
    throw new Error("Use a public HTTP or HTTPS webpage, without login details.");
  }
  url.hash = "";
  return url.href;
}

export async function importCinemaText(input: CinemaImport, signal: AbortSignal): Promise<CinemaImportResult> {
  let title: string, parsed: ParsedText, isEbook = false;
  if (input.mode === "file") {
    if (!(input.file instanceof File) || input.file.size === 0) throw new Error("Choose a non-empty file.");
    if (input.file.size > maxFileBytes) throw new Error("This preview supports files up to 32 MB.");
    const extension = input.file.name.split(".").pop()?.toLowerCase();
    if (extension === "doc") throw new Error("Older Word .doc files need to be saved as .docx first.");
    if (!extension || !["pdf", "epub", "docx", "txt"].includes(extension)) throw new Error("Choose a PDF, EPUB, DOCX or TXT file.");
    title = input.file.name.replace(/\.[^.]+$/, "").trim() || "Imported document";
    isEbook = extension === "epub";
    parsed = await parseFile(input.file);
  } else if (input.mode === "paste") {
    const value = input.text.trim();
    if (!value) throw new Error("Paste some text first.");
    if (value.length > 2_000_000) throw new Error("This text is too long for the preview. Try importing a smaller section.");
    title = value.split(/\n/)[0].slice(0, 80) || "Pasted TXT";
    parsed = parseTextContent(value);
  } else {
    const url = normalizedURL(input.url);
    // Reuse the existing direct-extraction service anonymously. Its server-side
    // renderer is restricted to authenticated users, so previews never request
    // a potentially paid rendering fallback or send an account token.
    const response = await fetch(SUPABASE_FUNCTIONS_URL + "/scrape-url", {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY },
      body: JSON.stringify({ url }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || typeof data.text !== "string" || !data.text.trim()) {
      throw new Error(typeof data?.error === "string" ? data.error : "Couldn’t extract this page. Try an accessible public link or paste its text.");
    }
    title = typeof data.title === "string" ? data.title : "Web article";
    parsed = parseTextContent(data.text);
  }
  if (signal.aborted) throw new DOMException("Import cancelled", "AbortError");
  const words = parsed.paragraphs.reduce((count, paragraph) => count + paragraph.length, 0);
  if (!words) throw new Error("No readable text found. Scanned PDFs need OCR; locked or DRM-protected books cannot be imported here.");
  if (words > maxWords) throw new Error("This text exceeds the preview’s 350,000-word limit.");
  return { title: title.slice(0, 220), parsed, words, isEbook, source: input.mode };
}
