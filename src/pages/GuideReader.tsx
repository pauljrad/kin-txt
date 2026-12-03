import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { trackMarketingEvent } from '@/lib/marketingAnalytics';
import { KineticPlayer } from '@/components/KineticPlayer';
import { parseTextContent, processTextStyles, type ProcessedTextResult } from '@/lib/textParser';

function ArticlePlayer({ slug, view, excerpt }: { slug: string; view: 'word' | 'page'; excerpt: boolean }) {
  const path = '/blog/' + slug;
  const [article, setArticle] = useState<ProcessedTextResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function loadArticle() {
      const response = await fetch(path, { signal: controller.signal });
      if (!response.ok) throw new Error('Guide unavailable');
      const html = new DOMParser().parseFromString(await response.text(), 'text/html');
      const selector = excerpt ? 'article [data-sample]' : 'article [data-reader]';
      const paragraphs = Array.from(html.querySelectorAll(selector), node => node.textContent?.trim());
      if (!paragraphs.length) throw new Error('Missing article text');
      if (!controller.signal.aborted) {
        document.title = html.title;
        setArticle(processTextStyles(parseTextContent(paragraphs.join('\n\n'))));
      }
    }
    loadArticle().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, excerpt]);

  if (!article) return <main className="mx-auto max-w-lg px-6 py-16">
    <p role="status">{failed ? 'This guide could not be opened in the reader.' : 'Opening this guide…'}</p>
    <a className="underline" href={failed ? '/blog' : path}>{failed ? 'Browse the guides' : 'Read the article as text'}</a>
  </main>;

  function returnToGuide() {
    if (document.referrer && new URL(document.referrer).origin === location.origin &&
        new URL(document.referrer).pathname.replace(/\/$/, '') === path && history.length > 1) history.back();
    else location.replace(path);
  }
  function sampleNext(mode: 'word' | 'page') {
    const other = mode === 'word' ? 'page' : 'word';
    const sampleLink = '/guide-reader?' + new URLSearchParams({ article: slug, mode: other, excerpt: '1' });
    const track = (action: string) => {
      // Preview clicks are not real prospects and must not count towards this test.
      if (window.location.hostname !== 'kin-txt.com') return;
      trackMarketingEvent('guide_sample_next_click', { guide_slug: slug, mode, action });
    };
    return <>
      <Link to={sampleLink} onClick={() => track('compare_mode')} className="control-button w-full py-3 text-center text-sm font-semibold">
        Try {other === 'page' ? 'Page' : 'Word'} mode
      </Link>
      <Link to="/home" onClick={() => track('open_reader')} className="control-button-secondary w-full py-3 text-center text-sm">
        Open the free reader
      </Link>
      <Link to="/pricing" onClick={() => track('see_pro')} className="text-sm text-center underline underline-offset-4 px-2 py-2">
        See KiN-TXT Pro
      </Link>
    </>;
  }

  return <div className="fixed inset-0 z-50 bg-background">
    <KineticPlayer parsedText={article.cleanedText} guideSlug={slug} initialView={view} onBack={returnToGuide}
      renderSampleCompletion={excerpt ? sampleNext : undefined}
      emphasisWords={article.detectedEmphasis} whisperedWords={article.detectedWhispered} />
  </div>;
}

export default function GuideReader() {
  const [params] = useSearchParams();
  const slug = params.get('article') ?? '';
  const mode = params.get('mode');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || (mode !== 'word' && mode !== 'page')) {
    return <main className="mx-auto max-w-lg px-6 py-16"><h1>Choose a guide to read</h1><a className="underline" href="/blog">Browse the guides</a></main>;
  }
  const excerpt = params.get('excerpt') === '1';
  return <ArticlePlayer key={`${slug}-${mode}-${excerpt}`} slug={slug} view={mode} excerpt={excerpt} />;
}
