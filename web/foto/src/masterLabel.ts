// "TM" is the club's own short form for Tandemmaster.
export function masterLabel(name: string | null): string {
  return name ? `TM ${name}` : 'ohne TM'
}
