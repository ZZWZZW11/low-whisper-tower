/** Match the server text limit, which counts Unicode code points. */
export function limitPlayerText(value: string, maximum: number): string {
  return Array.from(value).slice(0, maximum).join("");
}
