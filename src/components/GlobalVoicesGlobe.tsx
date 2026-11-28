import { useEffect, useMemo, useRef, useState } from 'react';

type Story = { id: string; title: string; description: string };
type Country = { properties: { name: string } };
const aliases: Record<string, string[]> = {
  'United States of America': ['United States', 'USA', 'U.S.', 'American', 'Washington DC'],
  'United Kingdom': ['UK', 'Britain', 'British', 'England', 'Scotland', 'Wales', 'London'],
  'Turkey': ['Türkiye', 'Turkish', 'Istanbul', 'Ankara'],
  'Russia': ['Russian', 'Moscow'], 'Ukraine': ['Ukrainian', 'Kyiv'],
  'China': ['Chinese', 'Beijing'], 'Japan': ['Japanese', 'Tokyo'],
  'India': ['Indian', 'Delhi', 'Mumbai'], 'Pakistan': ['Pakistani'],
  'France': ['French', 'Paris'], 'Germany': ['German', 'Berlin'],
  'Brazil': ['Brazilian'], 'Mexico': ['Mexican'], 'South Korea': ['South Korean', 'Seoul'],
  'Iran': ['Iranian', 'Tehran'], 'Israel': ['Israeli'], 'Palestine': ['Palestinian', 'Gaza', 'West Bank'],
  'Myanmar': ['Burma', 'Burmese'], 'Vietnam': ['Vietnamese'],
  'Taiwan': ['Taiwanese'], 'Indonesia': ['Indonesian'], 'Philippines': ['Filipino'],
  'Bangladesh': ['Bangladeshi'], 'Nigeria': ['Nigerian'], 'Kenya': ['Kenyan'],
  'South Africa': ['South African'], 'Egypt': ['Egyptian'], 'Lebanon': ['Lebanese'],
  'Syria': ['Syrian'], 'Afghanistan': ['Afghan'], 'Canada': ['Canadian'],
  'Australia': ['Australian'], 'Argentina': ['Argentinian'], 'Venezuela': ['Venezuelan'],
  'Georgia': [], 'Czechia': ['Czech Republic'], 'Dem. Rep. Congo': ['Democratic Republic of the Congo', 'DR Congo'],
};
const ambiguous = new Set(['Georgia','Chad','Jordan','Turkey','Guinea','Niger','Mali','Congo','Oman','Benin','Togo']);
function matches(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?:^|[^\\p{L}])' + escaped + '(?=$|[^\\p{L}])', ambiguous.has(term) ? 'u' : 'iu').test(text);
}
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
  const mapping = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const story of stories) {
      const find = (value: string) => names.filter(name => [name, ...(aliases[name] || [])].some(term => matches(value, term)));
      const headline = find(story.title);
      for (const name of headline.length ? headline : find(story.description.replace(/<[^>]*>/g, ' '))) {
        result.set(name, [...(result.get(name) || []), story.id]);
      }
    }
    return result;
  }, [stories, names]);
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
