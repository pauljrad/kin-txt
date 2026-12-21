export type Story = { id: string; title: string; description: string };
export type Country = { properties: { name: string } };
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
export function mapStoriesToCountries<T extends Story>(stories: T[], names: string[]) {
  const result = new Map<string, T[]>();
  for (const story of stories) {
    const find = (value: string) => names.filter(name =>
      [name, ...(aliases[name] || [])].some(term => matches(value, term)));
    const headline = find(story.title);
    for (const country of headline.length ? headline : find(story.description.replace(/<[^>]*>/g, ' '))) {
      result.set(country, [...(result.get(country) || []), story]);
    }
  }
  return result;
}
