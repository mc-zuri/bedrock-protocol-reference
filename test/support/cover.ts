// The fewest packets that have every form.

/** `packets` has the forms of each packet, by its hex. Greedy: always the packet, by its hex, with the most new forms, the shorter one if two are equal. `had` are forms that are not needed. */
export function cover (packets: Map<string, string[]>, had: ReadonlySet<string> = new Set()): string[] {
  const missing = new Set([...packets.values()].flat().filter(form => !had.has(form)))
  const chosen: string[] = []
  while (missing.size) {
    let best = '', most = 0, gone: string[] = []
    for (const [hex, forms] of packets) {
      const n = new Set(forms.filter(f => missing.has(f))).size
      if (n > most || (n === most && n > 0 && hex.length < best.length)) { best = hex; most = n; gone = forms }
    }
    for (const form of gone) missing.delete(form)
    chosen.push(best)
  }
  return chosen
}
