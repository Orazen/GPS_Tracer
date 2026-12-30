/* Drawings of tracker types. They are our own, because makers' photos belong to the makers. */
export type Kind = 'wired' | 'inputs' | 'obd' | 'battery' | 'camera' | 'phone'

export const KINDS: Record<Kind, { name: string; about: string; examples: string[] }> = {
  wired: { name: 'Small box with wires', about: 'Two or three wires to the vehicle battery. Best for most trucks and vans.', examples: ['Teltonika FMC920', 'Jimi IoT JM-VL03', 'Sinotrack ST-901', 'Queclink GV300', 'Coban GPS-103-A'] },
  inputs: { name: 'Box with a wide plug', about: 'Extra wires for doors, fuel and temperature sensors.', examples: ['Teltonika FMC130', 'Teltonika FMC650', 'Ruptela FM-Pro3', 'Ruptela FM-Eco3'] },
  obd: { name: 'Plugs into the OBD socket', about: 'No wiring. Done in a minute, easy to move.', examples: ['Teltonika FMC003', 'Teltonika FMB003', 'Queclink GV500'] },
  battery: { name: 'Battery or magnet', about: 'No wires at all. For trailers, containers and machines.', examples: ['Teltonika TAT100', 'Teltonika TAT140', 'Teltonika TMT250', 'Queclink GL300'] },
  camera: { name: 'Dashcam with GPS', about: 'Only its position comes in here, not the video.', examples: ['Jimi IoT JC400'] },
  phone: { name: 'A phone', about: 'Works in TraceTruck itself, on Android and iPhone. Try it today.', examples: [] },
}

/** Best guess from the model name. Anything unknown is drawn as a small wired box, the most common kind. */
export function kindOf(model: string, protocol?: string): Kind {
  if (protocol === 'osmand') return 'phone'
  if (/\bJC\d|cam\b|camera|dvr/i.test(model)) return 'camera'
  if (/F[MT][A-Z]\d*00[0-9A]|obd|GV500|VL50\d/i.test(model)) return 'obd'
  if (/TAT\d|TMT|\bGL\d|\bLL\d|\bAT[1-6]\b|magnet|asset|personal|trailer/i.test(model)) return 'battery'
  if (/F[MT][A-Z](125|130|225|230|234|6\d\d)|FM-|MVT|T366|T633/i.test(model)) return 'inputs'
  return 'wired'
}

const DARK = '#24312b', BODY = '#33423b', EDGE = '#4b5d54', LIT = '#5fd39b'
export const WIRES = { power: '#c8102e', ground: '#13211a', ignition: '#d9820a', other: '#8fa39a' }
const Label = ({ x, y, w, text }: { x: number; y: number; w: number; text?: string }) => <><rect x={x} y={y} width={w} height="24" rx="3" fill="#eef4f0" />{text ? <text x={x + w / 2} y={y + 16.5} textAnchor="middle" fontSize="13" fontWeight="700" fill={DARK} textLength={text.length > 9 ? w - 8 : undefined} lengthAdjust="spacingAndGlyphs">{text}</text> : <path d={`M${x + 8} ${y + 9}h${w - 16}M${x + 8} ${y + 16}h${w - 30}`} stroke="#9fb0a7" strokeWidth="3" />}</>
const Lights = ({ x, y }: { x: number; y: number }) => <><circle cx={x} cy={y} r="3" fill={LIT} /><circle cx={x + 11} cy={y} r="3" fill="#f0c419" /></>

const DRAW: Record<Kind, (label?: string) => React.ReactNode> = {
  wired: (l) => <>
    {[WIRES.power, WIRES.ground, WIRES.ignition].map((c, i) => <path key={c} d={`M150 ${58 + i * 11}h14q14 0 14 ${14 + i * 3}v${46 - i * 12}`} transform={`translate(${i * -7} 0)`} fill="none" stroke={c} strokeWidth="4.5" strokeLinecap="round" />)}
    <rect x="28" y="34" width="118" height="72" rx="12" fill={BODY} stroke={EDGE} strokeWidth="2" /><rect x="138" y="50" width="16" height="40" rx="3" fill={DARK} /><Label x={42} y={62} w={82} text={l} /><Lights x={46} y={49} />
  </>,
  inputs: (l) => <>
    {[WIRES.power, WIRES.ground, WIRES.ignition, WIRES.other, '#2458a6', '#2f7d5b'].map((c, i) => <path key={c} d={`M156 ${40 + i * 11}h12q8 0 8 8v${84 - i * 11}`} transform={`translate(${i * -4 + 8} 0)`} fill="none" stroke={c} strokeWidth="3.5" strokeLinecap="round" />)}
    <path d="M22 30h118q8 0 8 8v64q0 8-8 8H22z" fill={BODY} stroke={EDGE} strokeWidth="2" /><path d="M12 44h12v14H12zM12 82h12v14H12z" fill={EDGE} /><rect x="142" y="34" width="20" height="72" rx="3" fill={DARK} /><path d="M147 42h10m-10 11h10m-10 11h10m-10 11h10m-10 11h10m-10 11h10" stroke="#8fa39a" strokeWidth="3" /><Label x={36} y={62} w={90} text={l} /><Lights x={40} y={47} />
  </>,
  obd: (l) => <>
    <rect x="52" y="20" width="96" height="58" rx="10" fill={BODY} stroke={EDGE} strokeWidth="2" /><Label x={62} y={42} w={76} text={l} /><Lights x={66} y={32} />
    <path d="M44 78h112l-10 32H54z" fill={DARK} stroke={EDGE} strokeWidth="2" strokeLinejoin="round" /><path d="M62 90h76M66 100h68" stroke="#d8b45a" strokeWidth="5" strokeDasharray="4 6" />
  </>,
  battery: (l) => <>
    <rect x="34" y="26" width="132" height="78" rx="16" fill={BODY} stroke={EDGE} strokeWidth="2" /><Label x={50} y={42} w={78} text={l} /><Lights x={56} y={82} />
    <rect x="138" y="44" width="14" height="34" rx="3" fill="none" stroke={LIT} strokeWidth="2.5" /><path d="M142 40h6" stroke={LIT} strokeWidth="4" /><path d="M141 74h8v-6h-8zm0-9h8v-6h-8zm0-9h8v-6h-8z" fill={LIT} />
    <path d="M52 104h26v9H52zM122 104h26v9h-26z" fill="#9aa8a1" /><path d="M20 117h160" stroke="#b9c6bf" strokeWidth="5" />
  </>,
  camera: (l) => <>
    <path d="M58 16h84" stroke="#b9c6bf" strokeWidth="5" /><path d="M92 16h16v18H92z" fill={EDGE} /><rect x="30" y="32" width="140" height="70" rx="14" fill={BODY} stroke={EDGE} strokeWidth="2" />
    <circle cx="68" cy="67" r="25" fill={DARK} stroke={EDGE} strokeWidth="3" /><circle cx="68" cy="67" r="14" fill="#1d3a5c" /><circle cx="63" cy="62" r="4.5" fill="#a9c8ea" /><Label x={101} y={55} w={60} text={l} /><circle cx="152" cy="45" r="3.5" fill="#e5484d" />
  </>,
  phone: () => <>
    <rect x="68" y="10" width="64" height="118" rx="11" fill={DARK} stroke={EDGE} strokeWidth="2" /><rect x="74" y="19" width="52" height="98" rx="4" fill="#dcebe3" /><path d="M74 92q18-22 26-12t26-20" fill="none" stroke="#9cc5b0" strokeWidth="7" />
    <path d="M100 84q-15-17-15-27a15 15 0 0 1 30 0q0 10-15 27z" fill="#005a36" /><circle cx="100" cy="57" r="6" fill="#fff" />
  </>,
}

const shortName = (model?: string) => model?.replace(/^(Teltonika|Jimi IoT|Sinotrack|SinoTrack|Queclink|Ruptela|Coban|Concox|Meitrack)\s+/, '').replace(/\s*\(.*/, '')
export function DevicePicture({ kind, model, className = '' }: { kind: Kind; model?: string; className?: string }) {
  const label = shortName(model)
  return <svg viewBox="0 0 200 140" className={`rounded-lg bg-gradient-to-b from-[#eef4f0] to-[#d9e4de] ${className}`} aria-hidden>{DRAW[kind](label && label.length <= 12 ? label : undefined)}</svg>
}

/** Where each wire goes, with the fuse on the plus side. */
export function Wiring({ ignition }: { ignition: string }) {
  const t = { fontSize: 16, fill: '#13211a' }
  return (
    <svg viewBox="0 0 520 268" role="img" aria-label={`Red wire through a 3 amp fuse to battery plus, black wire to battery minus, ${ignition} to the ignition line`} className="w-full max-w-[560px]">
      <rect x="1" y="1" width="518" height="266" rx="12" fill="#f2f5f3" />
      <rect x="22" y="66" width="140" height="92" rx="7" fill="#33423b" /><path d="M22 86h140" stroke="#4b5d54" strokeWidth="2" /><path d="M42 54h24v12H42zM116 54h24v12h-24z" fill="#8fa39a" />
      <text x="54" y="112" textAnchor="middle" fontSize="28" fontWeight="700" fill="#fff">+</text><text x="128" y="110" textAnchor="middle" fontSize="30" fontWeight="700" fill="#fff">−</text><text x="92" y="146" textAnchor="middle" fontSize="15" fill="#dcebe3">Battery 12/24 V</text>
      <circle cx="92" cy="212" r="25" fill="#fff" stroke="#8fa39a" strokeWidth="3" /><path d="M92 200v24" stroke="#33423b" strokeWidth="7" strokeLinecap="round" /><text x="92" y="256" textAnchor="middle" {...t}>Ignition key</text>
      <path d="M54 54V30h300v64h24" fill="none" stroke={WIRES.power} strokeWidth="5" strokeLinejoin="round" /><rect x="196" y="18" width="62" height="24" rx="6" fill="#fff" stroke={WIRES.power} strokeWidth="2.5" /><text x="227" y="35.5" textAnchor="middle" fontSize="15" fontWeight="700" fill={WIRES.power}>3 A fuse</text>
      <path d="M128 54V46h70v66h180" fill="none" stroke={WIRES.ground} strokeWidth="5" strokeLinejoin="round" /><path d="M118 212h120v-82h140" fill="none" stroke={WIRES.ignition} strokeWidth="5" strokeLinejoin="round" />
      <text x="270" y="54" {...t} fontWeight="700" fill={WIRES.power}>Red: plus</text><text x="212" y="103" {...t} fontWeight="700">Black: minus</text><text x="250" y="153" {...t} fontWeight="700" fill="#9a5a00">{ignition}</text>
      <rect x="374" y="78" width="16" height="66" rx="3" fill="#24312b" /><rect x="388" y="66" width="112" height="90" rx="12" fill="#33423b" /><rect x="402" y="100" width="84" height="26" rx="3" fill="#eef4f0" /><text x="444" y="118" textAnchor="middle" fontSize="14" fontWeight="700" fill="#24312b">Tracker</text><circle cx="408" cy="84" r="4" fill={LIT} /><circle cx="423" cy="84" r="4" fill="#f0c419" />
    </svg>
  )
}

/** The sticker people are looking for. */
export function LabelPicture() {
  return <svg viewBox="0 0 320 74" aria-hidden className="mt-2 w-full max-w-[320px]"><rect x="1" y="1" width="318" height="72" rx="8" fill="#fff" stroke="#b9c6bf" strokeWidth="2" /><path d="M16 14v26M22 14v26M25 14v26M33 14v26M37 14v26M44 14v26M47 14v26M55 14v26M62 14v26M66 14v26M73 14v26M80 14v26M83 14v26M91 14v26M95 14v26M103 14v26" stroke="#13211a" strokeWidth="3" /><text x="14" y="60" fontSize="15" fontWeight="700" fill="#13211a" className="font-mono">IMEI 350000000000016</text><rect x="226" y="12" width="82" height="50" rx="6" fill="#e2f0e9" /><text x="267" y="34" textAnchor="middle" fontSize="12.5" fill="#005a36">Type these</text><text x="267" y="51" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#005a36">15 digits</text></svg>
}
