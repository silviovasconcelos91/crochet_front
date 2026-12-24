import { fold } from './text'

/** Yarn colors usable by name in a pattern. */
export const COLORS: Record<string, string> = {
  blanc: '#f7f4ec',
  écru: '#eadfc8',
  crème: '#f3e6c4',
  beige: '#d8bf9a',
  caramel: '#b9783f',
  marron: '#7a4b2a',
  chocolat: '#4b2e20',
  noir: '#26242a',
  gris: '#8d8f94',
  'gris clair': '#c3c5c8',
  'gris foncé': '#55575c',
  rouge: '#c0392b',
  bordeaux: '#7b1e2e',
  corail: '#ee7a63',
  orange: '#e67e2c',
  saumon: '#f2a48c',
  jaune: '#f2c53d',
  moutarde: '#c99a2c',
  vert: '#4f9a55',
  'vert clair': '#a4cf8b',
  'vert foncé': '#2c5e3b',
  kaki: '#7a7a45',
  menthe: '#a5dcc4',
  turquoise: '#35b0ab',
  bleu: '#2f6db5',
  'bleu clair': '#92bfe3',
  'bleu marine': '#1f3358',
  violet: '#7d4fa3',
  lilas: '#c3a6dc',
  rose: '#ee9db6',
  'rose clair': '#f8cfda',
  fuchsia: '#d13d85',
}

const byFoldedName = new Map(Object.entries(COLORS).map(([name, hex]) => [fold(name), hex]))

/** Accepts a color name, in any case and with or without accents, or a #rrggbb code. */
export function findColor(name: string): string | null {
  const key = fold(name).trim().replace(/ +/g, ' ')
  if (/^#[0-9a-f]{6}$/.test(key)) return key
  return byFoldedName.get(key) ?? null
}
