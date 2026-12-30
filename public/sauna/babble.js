// Animal-style babble: one short synthesized vowel per spoken letter, with no audio files.
// First two resonances (Hz) of each vowel, raised for a small, cute voice.
const mouths = {
  a: [1050, 1750],
  e: [700, 2700],
  v: [780, 1350],
  o: [560, 1050],
  u: [430, 950],
  w: [450, 1800],
  i: [380, 3300],
}
// The 21 Hangul medial vowels in Unicode order.
const vowels = 'aeaeveveoaeeouveiuwii'
const gap = 0.085
let free = 0

export function babble(ctx, letter, volume) {
  const now = ctx.currentTime
  if (ctx.state !== 'running' || volume <= 0 || !/[\p{L}\p{N}]/u.test(letter)) return
  if (now < free) return
  free = now + gap
  const code = letter.codePointAt(0)
  const syllable = code - 0xac00
  const hangul = syllable >= 0 && syllable < 11172
  const [low, high] = mouths[vowels[hangul ? Math.floor((syllable % 588) / 28) : code % 21]]
  // The same letter always gets the same pitch, so repeated words sound alike.
  const pitch = 400 * 2 ** (((hangul ? Math.floor(syllable / 588) : code) % 6) / 12)
  const end = now + 0.09
  const osc = ctx.createOscillator()
  const amp = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(pitch * 1.08, now)
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.94, end)
  amp.gain.setValueAtTime(0, now)
  amp.gain.linearRampToValueAtTime(0.22 * volume, now + 0.012)
  amp.gain.setValueAtTime(0.22 * volume, now + 0.045)
  amp.gain.linearRampToValueAtTime(0, end)
  for (const hz of [low, high]) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = 4
    osc.connect(filter).connect(amp)
  }
  amp.connect(ctx.destination)
  osc.start(now)
  osc.stop(end)
}
