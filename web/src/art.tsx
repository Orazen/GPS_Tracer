import type { ReactNode } from 'react'

export const COLOURS = ['#c8102e', '#e8a317', '#2f7d5b', '#1f5fae', '#5b6770', '#1d2a33', '#f4f6f5']
const INK = '#13211a'
/** Used when nobody has picked a colour. */
export const paint = (colour?: string | null) => colour || '#2f7d5b'

type Spot = { x: number; y: number }
/** Where things sit on the 320 x 132 drawing, for the tap points. */
export const SPOTS: Record<string, { engine: Spot; fuel?: Spot; battery: Spot; wheels: Spot; gps: Spot }> = {
  truck: { engine: { x: 291, y: 76 }, fuel: { x: 262, y: 97 }, battery: { x: 229, y: 86 }, wheels: { x: 70, y: 108 }, gps: { x: 262, y: 18 } },
  van: { engine: { x: 258, y: 78 }, fuel: { x: 150, y: 94 }, battery: { x: 228, y: 62 }, wheels: { x: 92, y: 106 }, gps: { x: 160, y: 24 } },
  car: { engine: { x: 256, y: 80 }, fuel: { x: 84, y: 74 }, battery: { x: 226, y: 72 }, wheels: { x: 96, y: 104 }, gps: { x: 160, y: 40 } },
  trailer: { engine: { x: 264, y: 86 }, battery: { x: 264, y: 86 }, wheels: { x: 92, y: 108 }, gps: { x: 160, y: 20 } },
  machine: { engine: { x: 110, y: 74 }, fuel: { x: 84, y: 60 }, battery: { x: 140, y: 74 }, wheels: { x: 120, y: 106 }, gps: { x: 170, y: 22 } },
}

function Wheel({ x, r = 14, y = 106, turning }: { x: number; r?: number; y?: number; turning: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#1c2420" />
      <g className={turning ? 'turning' : ''} style={{ transformOrigin: `${x}px ${y}px` }}>
        <circle cx={x} cy={y} r={r * 0.58} fill="#c9d1cd" />
        {[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} cx={x + r * 0.36 * Math.cos((a * Math.PI) / 180)} cy={y + r * 0.36 * Math.sin((a * Math.PI) / 180)} r={r * 0.09} fill="#55645c" />)}
        <circle cx={x} cy={y} r={r * 0.16} fill="#55645c" />
      </g>
    </g>
  )
}

const SHAPES: Record<string, (c: string, turning: boolean) => ReactNode> = {
  truck: (c, on) => <>
    <rect x="8" y="14" width="214" height="76" rx="3" fill="#fbfcfb" stroke={INK} strokeOpacity=".35" />
    <path d="M8 66h214v18a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill={c} />
    {[34, 60, 86, 112, 138, 164, 190].map((x) => <path key={x} d={`M${x} 18v44`} stroke={INK} strokeOpacity=".07" />)}
    <path d="M10 92h208v5H10z" fill="#3b4641" /><path d="M120 97h64v9h-64z" fill="#cdd5d1" />
    <path d="M214 92h84v8h-84z" fill="#3b4641" />
    <rect x="246" y="90" width="28" height="15" rx="4" fill="#a9b4ae" stroke={INK} strokeOpacity=".3" /><path d="M253 90v15M267 90v15" stroke={INK} strokeOpacity=".3" />
    <path d="M232 92V30q0-14 14-16l22-4q12-1 18 10l11 26q5 10 5 20v26z" fill={c} stroke={INK} strokeOpacity=".3" />
    <path d="M262 32h20q3 0 5 4l9 22q1 4-3 4h-31q-3 0-3-3V35q0-3 3-3z" fill="#1d3440" /><path d="M266 58l13-24h5l-13 24z" fill="#fff" opacity=".18" />
    <path d="M256 30v60" stroke={INK} strokeOpacity=".25" /><path d="M258 70h9" stroke="#fff" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" />
    <rect x="294" y="40" width="6" height="18" rx="2" fill={INK} /><path d="M284 74h18v10h-14q-4 0-4-4z" fill="#26322c" />
    <path d="M293 84h10v7h-10z" fill="#ffe9a8" /><path d="M8 82h5v6H8z" fill="#bf1029" />
    <Wheel x={44} turning={on} /><Wheel x={74} turning={on} /><Wheel x={104} turning={on} /><Wheel x={232} turning={on} /><Wheel x={288} turning={on} />
  </>,
  van: (c, on) => <>
    <path d="M36 100V34q0-12 12-12h136q14 0 24 10l24 26 40 10q14 4 14 18v14z" fill={c} stroke={INK} strokeOpacity=".3" />
    <path d="M176 32h10q8 0 13 6l17 20h-40z" fill="#1d3440" /><path d="M200 40l14 18h-6l-12-18z" fill="#fff" opacity=".2" />
    <path d="M168 26v72M100 30v66" stroke={INK} strokeOpacity=".22" /><path d="M176 68h10M106 62h10" stroke="#fff" strokeOpacity=".85" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M36 84h250v8H36z" fill={INK} opacity=".16" /><path d="M272 72q12 3 13 12h-13z" fill="#ffe9a8" /><path d="M36 58h5v16h-5z" fill="#bf1029" />
    <Wheel x={92} r={16} y={104} turning={on} /><Wheel x={240} r={16} y={104} turning={on} />
  </>,
  car: (c, on) => <>
    <path d="M30 98V78q0-10 12-12l42-6 28-20q8-5 20-5h44q12 0 22 8l26 18 44 8q18 4 18 18v11z" fill={c} stroke={INK} strokeOpacity=".3" />
    <path d="M100 60l18-14q5-4 14-4h18v18zM156 42h20q8 0 14 5l18 13h-52z" fill="#1d3440" />
    <path d="M153 42v54" stroke={INK} strokeOpacity=".22" /><path d="M270 74q12 2 14 10h-14z" fill="#ffe9a8" /><path d="M30 72h7v10h-7z" fill="#bf1029" />
    <Wheel x={92} r={16} y={102} turning={on} /><Wheel x={236} r={16} y={102} turning={on} />
  </>,
  trailer: (c, on) => <>
    <rect x="30" y="14" width="260" height="76" rx="3" fill="#fbfcfb" stroke={INK} strokeOpacity=".35" /><path d="M30 66h260v22H30z" fill={c} />
    <path d="M32 92h256v5H32z" fill="#3b4641" /><path d="M252 97v20m-8 0h16" stroke="#3b4641" strokeWidth="5" />
    <Wheel x={66} turning={on} /><Wheel x={96} turning={on} /><Wheel x={126} turning={on} />
  </>,
  machine: (c, on) => <>
    <path d="M70 90V60q0-8 8-8h72V30q0-8 8-8h38q8 0 10 8l8 32v28z" fill={c} stroke={INK} strokeOpacity=".3" /><path d="M160 32h34l8 28h-42z" fill="#1d3440" />
    <path d="M212 70l34-34 34 40" fill="none" stroke={c} strokeWidth="10" strokeLinejoin="round" /><path d="M264 74h34l-6 26h-24q-8 0-8-8z" fill="#3b4641" />
    <Wheel x={98} r={20} y={98} turning={on} /><Wheel x={192} r={20} y={98} turning={on} />
  </>,
}

/** Side view, painted in the vehicle's own colour. */
export function VehicleArt({ type, colour, moving = false, road = false, className = '' }: { type: string; colour?: string | null; moving?: boolean; road?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 320 132" className={className} aria-hidden>
      {road && <><path d="M0 121h320" stroke="#b9c6bf" strokeWidth="2" /><path d="M-40 128h400" stroke="#b9c6bf" strokeWidth="2.5" strokeDasharray="22 18" className={moving ? 'road-moving' : ''} /></>}
      <ellipse cx="160" cy="120" rx="146" ry="3.5" fill={INK} opacity=".14" />
      {(SHAPES[type] ?? SHAPES.truck)(paint(colour), moving)}
    </svg>
  )
}

/** Stands in until the driver has a photo. The same figure for everybody, only the jacket changes. */
export function DriverPicture({ d, className = '' }: { d: { id: number; name: string; photo_url: string | null }; className?: string }) {
  const jacket = ['#005c38', '#2456a6', '#b45309', '#7a3e8e', '#0f6b74'][d.id % 5]
  return (
    <span className={`relative block overflow-hidden rounded-lg bg-gradient-to-b from-[#eaf1ed] to-[#cfdcd5] ${className}`}>
      {d.photo_url ? <img src={d.photo_url} alt={d.name} className="absolute inset-0 size-full object-cover" /> : <svg viewBox="0 0 100 112" role="img" aria-label={`Drawing for ${d.name}, no photo yet`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
        <path d="M10 112c0-24 15-34 40-34s40 10 40 34Z" fill={jacket} /><path d="M27 82l7 30M73 82l-7 30" stroke="#f0c419" strokeWidth="6" />
        <path d="M41 66h18v14q-9 8-18 0Z" fill="#b98a68" /><ellipse cx="50" cy="51" rx="18" ry="21" fill="#cf9f7b" />
        <path d="M31 45q0-22 19-22t19 22Z" fill={jacket} /><path d="M29 45q22-7 46 1-3 4-10 3-17-5-36-1Z" fill="#13211a" />
        <circle cx="43" cy="54" r="1.8" fill="#13211a" /><circle cx="57" cy="54" r="1.8" fill="#13211a" /><path d="M44 63q6 4 12 0" fill="none" stroke="#13211a" strokeWidth="1.6" strokeLinecap="round" />
      </svg>}
    </span>
  )
}

/** The person's own photo if there is one, else the drawing. */
export function VehiclePicture({ v, className = '', moving }: { v: { name: string; type: string; colour?: string | null; photo?: string | null }; className?: string; moving?: boolean }) {
  return (
    <span className={`relative block overflow-hidden rounded-lg bg-gradient-to-b from-[#eaf1ed] to-[#d5e0da] ${className}`}>
      {v.photo ? <img src={v.photo} alt={v.name} className="absolute inset-0 size-full object-cover" /> : <VehicleArt type={v.type} colour={v.colour} moving={moving} className="absolute inset-0 size-full p-[5%]" />}
    </span>
  )
}

/** Seen from above, nose up, for the map. Plain text because the map builds its own elements. */
export function topView(type: string, colour?: string | null) {
  const c = /^#[0-9a-f]{6}$/i.test(colour ?? '') ? colour! : paint()
  const glass = '#1d3440', edge = `stroke="${INK}" stroke-width="1.2"`
  const body = {
    truck: `<rect x="11" y="20" width="18" height="42" rx="1.5" fill="#fdfefd" ${edge}/><path d="M12 22h16v5H12z" fill="${c}"/><path d="M20 30v28" stroke="${INK}" stroke-opacity=".15"/><path d="M12 56h16v4H12z" fill="${c}"/><rect x="11.5" y="3" width="17" height="15" rx="3.5" fill="${c}" ${edge}/><path d="M13.5 6.2q6.500-2.600 13 0l-1 3.600h-11z" fill="${glass}"/><path d="M9 7v4M31 7v4" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>`,
    van: `<rect x="11.500" y="9" width="17" height="44" rx="5" fill="${c}" ${edge}/><path d="M13.500 18q6.500-4.500 13 0l-1.200 5.500H14.700z" fill="${glass}"/><path d="M14.500 28h11v21h-11z" fill="#fff" opacity=".25"/><path d="M9.500 20v3M30.500 20v3" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>`,
    car: `<rect x="12" y="14" width="16" height="34" rx="6" fill="${c}" ${edge}/><path d="M14 24q6-4 12 0l-1.200 5h-9.600zM15 40h10l1 4H14z" fill="${glass}"/>`,
    trailer: `<rect x="11" y="10" width="18" height="44" rx="1.500" fill="#fdfefd" ${edge}/><path d="M12 12h16v6H12z" fill="${c}"/>`,
    machine: `<rect x="10" y="20" width="20" height="30" rx="4" fill="${c}" ${edge}/><rect x="14" y="28" width="12" height="11" rx="2" fill="${glass}"/><path d="M12 12h16v6H12z" fill="#3b4641"/>`,
  }[type] ?? ''
  return `<svg viewBox="0 0 40 64" width="40" height="64">${body || `<circle cx="20" cy="32" r="9" fill="${c}" ${edge}/>`}</svg>`
}
