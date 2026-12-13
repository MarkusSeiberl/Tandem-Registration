import type { Gender } from './api'

type Silhouette = 'male' | 'female' | 'diverse'

// Hair is drawn a shade darker than face and body: in one flat gray the three
// people would differ only in their outline.
const HAIR: Record<Silhouette, string> = {
  male: 'M33.5 41 C32 27 40 21 50 21 C60 21 68 27 66.5 41 C64 34 58 30 50 30 C42 30 36 34 33.5 41 Z',
  female: 'M31 46 C29 25 39 18 50 18 C61 18 71 25 69 46 L71 64 C64 61 58 59 50 59 C42 59 36 61 29 64 Z',
  diverse: 'M33 46 C31 26 40 20 51 20 C61 20 68 26 67 38 C60 31 50 30 44 33 C39 36 37 44 37 58 L32 58 Z',
}

const BODY: Record<Silhouette, string> = {
  male: 'M12 100 C12 77 29 65 50 65 C71 65 88 77 88 100 Z',
  female: 'M20 100 C20 79 33 68 50 68 C67 68 80 79 80 100 Z',
  diverse: 'M16 100 C16 78 31 66 50 66 C69 66 84 78 84 100 Z',
}

/** Stands in for a guest photo not taken yet. A guest without gender gets the diverse one. */
export default function PersonSilhouette({ gender }: { gender: Gender | null }) {
  const kind: Silhouette = gender === 'male' || gender === 'female' ? gender : 'diverse'
  return (
    <svg
      className="guest-photo-placeholder"
      role="img"
      aria-label="Kein Foto"
      data-silhouette={kind}
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMax meet"
    >
      {kind === 'female' && <path className="hair" d={HAIR.female} />}
      <path className="person" d={BODY[kind]} />
      <circle className="person" cx="50" cy="41" r="16" />
      {kind !== 'female' && <path className="hair" d={HAIR[kind]} />}
    </svg>
  )
}
