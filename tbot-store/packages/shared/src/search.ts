const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

export function normalizeSearchText(input: string): string {
  const lower = input
    .toLowerCase()
    .replace(/[`'‘’ʻʼ"']/g, '')
    .replace(/o['‘’ʻʼ]/g, 'o')
    .replace(/g['‘’ʻʼ]/g, 'g');

  let translit = '';
  for (const ch of lower) {
    translit += CYRILLIC_MAP[ch] ?? ch;
  }

  return translit
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSearchTokens(parts: string[]): string[] {
  const set = new Set<string>();
  for (const part of parts) {
    const norm = normalizeSearchText(part);
    if (!norm) continue;
    set.add(norm);
    for (const word of norm.split(' ')) {
      if (word.length >= 2) {
        set.add(word);
      }
    }
  }
  return Array.from(set);
}

export function matchesSearchQuery(searchableText: string, query: string): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const target = normalizeSearchText(searchableText);
  const words = q.split(' ').filter(Boolean);
  return words.every((w) => target.includes(w));
}
