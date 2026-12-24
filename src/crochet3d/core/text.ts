/** Folds case, accents and typographic variants. Always keeps the same length, so offsets stay valid. */
export function fold(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '×' || c === '✕') out += 'x'
    else if (/[‐-―−]/.test(c)) out += '-'
    else if (c === '’') out += "'"
    else if (/\s/.test(c)) out += ' '
    else out += c.normalize('NFD')[0].toLowerCase()[0]
  }
  return out
}

function distance(a: string, b: string): number {
  // Optimal string alignment: a swap of two letters counts as one typo.
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

export function suggest(word: string, candidates: string[]): string | null {
  if (candidates.some((c) => fold(c) === word)) return null
  if (word.length < 2 || word.length > 30) return null
  let best: string | null = null
  let bestDistance = word.length <= 4 ? 2 : 3
  for (const candidate of candidates) {
    const d = distance(word, fold(candidate))
    if (d < bestDistance) {
      best = candidate
      bestDistance = d
    }
  }
  return best
}
