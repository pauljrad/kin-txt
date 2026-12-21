import { useEffect, useMemo, useRef, useState } from 'react';

import { type Story, type Country, mapStoriesToCountries } from "@/lib/globalVoicesCountries";

export function GlobalVoicesGlobe({ stories, onFilter }: { stories: Story[]; onFilter: (ids: string[] | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json').then(r => { if (!r.ok) throw Error(); return r.json(); }).then(data => {
      if (active) setNames(data.objects.countries.geometries.map((g: Country) => g.properties.name).filter(Boolean));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const mapping = useMemo(() => new Map([...mapStoriesToCountries(stories, names)]
    .map(([country, items]) => [country, items.map(item => item.id)])), [stories, names]);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'ready') setReady(true);
        if (msg.type === 'countryClicked') setSelected(mapping.has(msg.countryName) ? msg.countryName : '');
      } catch { /* ignore unrelated messages */ }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [mapping]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage(JSON.stringify({ type: 'newsCountries', names: [...mapping.keys()] }), location.origin);
  }, [ready, mapping]);
  useEffect(() => { onFilter(selected && mapping.has(selected) ? mapping.get(selected)! : null); }, [selected, mapping, onFilter]);
  return <div className="mb-5">
    <div className="overflow-hidden rounded-xl bg-black">
      <iframe ref={frame} src="/global-voices-globe.html" title="Interactive Global Voices news globe" className="block w-full border-0" style={{height: 'min(65vh, 520px)', minHeight: 300}} />
    </div>
    <p className="mt-2 text-xs text-muted-foreground text-center">{failed ? 'Country detection unavailable. All stories remain below.' : 'Orange: places mentioned in headlines or descriptions. Rotate, zoom or select a country.'}</p>
    <div className="mt-3 flex flex-wrap justify-center gap-2">
      <button onClick={() => setSelected('')} className="rounded-lg bg-secondary px-3 py-1 text-xs" aria-pressed={!selected}>All stories</button>
      {[...mapping.keys()].sort().map(name => <button key={name} onClick={() => setSelected(name)} aria-pressed={selected === name} className={'rounded-lg px-3 py-1 text-xs ' + (selected === name ? 'bg-foreground text-background' : 'bg-secondary')}>{name} · {mapping.get(name)?.length}</button>)}
    </div>
  </div>;
}
