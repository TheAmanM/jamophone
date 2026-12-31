import type { ReactElement } from 'react'
import type { InstrumentId } from '../model'

/*
 * Every instrument is cut from the same few tones of its layer color,
 * plus white and ink, so an icon always reads as part of its layer.
 */
const c = 'var(--c)'
const d = 'color-mix(in srgb, var(--c) 75%, var(--color-foreground))'
const l = 'color-mix(in srgb, var(--c) 40%, var(--color-background))'
const ink = 'var(--color-foreground)'
const string = { stroke: 'var(--color-background)', strokeWidth: 0.8, opacity: 0.85 }

const art: Record<InstrumentId, ReactElement> = {
  piano: (
    <>
      <path d="M11 50h5v8h-5zM48 50h5v8h-5z" fill={d} />
      <rect x="9" y="11" width="46" height="42" rx="3" fill={c} />
      <rect x="6" y="7" width="52" height="6" rx="2" fill={d} />
      <rect x="14" y="17" width="36" height="13" rx="2" fill={l} />
      <rect x="23" y="16" width="18" height="12" rx="1.5" fill="var(--color-background)" />
      <path d="M26 20h12M26 23.5h8" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
      <rect x="4" y="33" width="56" height="13" rx="2.5" fill={d} />
      <rect x="7" y="35" width="50" height="9" rx="1.2" fill="var(--color-background)" />
      <path d="M14.1 35v9M21.3 35v9M28.4 35v9M35.6 35v9M42.7 35v9M49.9 35v9" stroke="var(--color-input)" strokeWidth=".8" />
      <path d="M12.3 35h3.6v5.4h-3.6zM19.5 35h3.6v5.4h-3.6zM33.8 35h3.6v5.4h-3.6zM40.9 35h3.6v5.4h-3.6zM48.1 35h3.6v5.4h-3.6z" fill={ink} />
    </>
  ),
  synth: (
    <>
      <path d="m17 46-7 12M47 46l7 12M12 58l38-11M52 58 14 47" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
      <rect x="3" y="20" width="58" height="28" rx="4" fill={c} />
      <rect x="7" y="24" width="15" height="7" rx="1.5" fill={ink} />
      <path d="m9.500 28 2-2 2.500 3 2.500-3.500 2 2.500" stroke={l} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <g fill="var(--color-background)"><circle cx="28" cy="27.500" r="2.600" /><circle cx="36" cy="27.500" r="2.600" /><circle cx="44" cy="27.500" r="2.600" /></g>
      <path d="M28 27.500v-2.400M36 27.500l1.800-1.600M44 27.500l-1.800-1.600" stroke={d} strokeWidth="1.300" strokeLinecap="round" />
      <path d="M51 24.500v6M55 24.500v6" stroke={d} strokeWidth="1.600" strokeLinecap="round" />
      <rect x="7" y="34" width="50" height="11" rx="1.300" fill="var(--color-background)" />
      <path d="M14.100 34v11M21.300 34v11M28.400 34v11M35.600 34v11M42.700 34v11M49.900 34v11" stroke="var(--color-input)" strokeWidth=".8" />
      <path d="M12.300 34h3.600v6.500h-3.600zM19.500 34h3.600v6.500h-3.600zM33.800 34h3.600v6.500h-3.600zM40.900 34h3.600v6.500h-3.600zM48.100 34h3.600v6.500h-3.600z" fill={ink} />
    </>
  ),
  marimba: (
    <>
      <g fill={l}><rect x="8" y="30" width="6" height="27" rx="3" /><rect x="17" y="30" width="6" height="24" rx="3" /><rect x="26" y="30" width="6" height="20" rx="3" /><rect x="35" y="30" width="6" height="16" rx="3" /><rect x="44" y="30" width="6" height="13" rx="3" /><rect x="53" y="30" width="5" height="10" rx="2.500" /></g>
      <g fill={c}><rect x="7" y="16" width="8" height="28" rx="2" /><rect x="16" y="17.500" width="8" height="25" rx="2" /><rect x="25" y="19" width="8" height="22" rx="2" /><rect x="34" y="20.500" width="8" height="19" rx="2" /><rect x="43" y="22" width="8" height="16" rx="2" /><rect x="52" y="23.500" width="7" height="13" rx="2" /></g>
      <path d="M4 22.500 61 26.500M4 38.500 61 34" stroke={d} strokeWidth="1.800" strokeLinecap="round" />
      <path d="m27 14 24-9M37 17l21-5" stroke={ink} strokeWidth="1.800" strokeLinecap="round" />
      <circle cx="26" cy="14.500" r="4" fill={d} /><circle cx="36" cy="17.500" r="4" fill={d} />
    </>
  ),
  bells: (
    <>
      <path d="M12 58V12a4 4 0 0 1 4-4h32a4 4 0 0 1 4 4v46" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M6 58h12M46 58h12" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      <path d="M21 9v8M32 9v8M43 9v8" stroke={d} strokeWidth="1.500" />
      <circle cx="21" cy="40.500" r="2.600" fill={d} /><circle cx="32" cy="46.500" r="3" fill={d} /><circle cx="43" cy="35.500" r="2.400" fill={d} />
      <path d="M16 39c1.600-2 1.600-4 1.600-13 0-6 1-9 3.400-9s3.400 3 3.400 9c0 9 0 11 1.600 13z" fill={l} />
      <path d="M25.500 45c2-3 2.200-6 2.200-16 0-8 1.300-12 4.300-12s4.300 4 4.300 12c0 10 .2 13 2.200 16z" fill={c} />
      <path d="M38 34c1.500-2 1.500-3 1.500-9s1-8 3.500-8 3.500 2 3.500 8 0 7 1.500 9z" fill={l} />
    </>
  ),
  strings: (
    <g transform="rotate(32 32 32)">
      <path d="M50 5v54" stroke={ink} strokeWidth="1.800" strokeLinecap="round" /><path d="M53.500 9v46" stroke={l} strokeWidth="1.400" />
      <path d="M50 8h3.500M50 56h3.500" stroke={ink} strokeWidth="2.400" strokeLinecap="round" />
      <path d="M29 26c-6 0-10 3-10 8 0 3.500 2.500 4.500 2.500 6.500S16 44 16 51c0 7 6 10 14 10s14-3 14-10c0-7-5.500-8.500-5.500-10.500S41 37.500 41 34c0-5-4-8-10-8z" fill={c} />
      <path d="M23.500 41v7M36.500 41v7" stroke={d} strokeWidth="1.800" strokeLinecap="round" />
      <rect x="27.500" y="6" width="5" height="33" rx="1.500" fill={ink} />
      <rect x="25.500" y="48" width="9" height="2.500" rx="1" fill={l} /><path d="M27.500 51h5l-1 8h-3z" fill={ink} />
      <path d="M29 9v43M31 9v43" {...string} />
      <circle cx="30" cy="4" r="3" fill={d} /><path d="M24 7h12M24 11h12" stroke={d} strokeWidth="2.200" strokeLinecap="round" />
    </g>
  ),
  guitar: (
    <g transform="rotate(32 32 32)">
      <path d="M30 26c-7 0-11 3-11 8.500 0 3 1.500 4 1.500 6S14 44 14 51c0 7.500 7 11 16 11s16-3.500 16-11c0-7-6.500-8.500-6.500-10.500s1.500-3 1.500-6C41 29 37 26 30 26z" fill={c} />
      <circle cx="30" cy="42" r="6" fill={ink} /><circle cx="30" cy="42" r="7.300" fill="none" stroke={l} strokeWidth="1.200" />
      <rect x="27" y="7" width="6" height="33" rx="1" fill={d} />
      <path d="M27 14h6M27 19h6M27 24h6M27 29h6M27 34h6" stroke={l} strokeWidth=".9" />
      <rect x="23.500" y="52" width="13" height="3" rx="1.200" fill={ink} />
      <path d="M28.500 6v47M30 6v47M31.500 6v47" {...string} strokeWidth=".6" />
      <path d="M25.500 0h9l-1 9h-7z" fill={ink} /><path d="M23.500 2.500h2M23.500 6h2M34.500 2.500h2M34.500 6h2" stroke={l} strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  bass: (
    <g transform="rotate(38 32 32)">
      <path d="M21 31c-4-1-5 4-3 8 1.500 3-3 6-3 13 0 7 7 9 15.500 9S45 58 45 51c0-6-4-8-3-12 1-5 1-9-3-9-3 0-3 5-8.500 5S24 32 21 31z" fill={c} />
      <path d="M36 44c5 0 6 4 6 8 0 4-4 6-9 6 4-4 0-9 3-14z" fill="var(--color-background)" />
      <rect x="28" y="4" width="5" height="38" rx="1" fill={ink} />
      <path d="M28 11h5M28 17h5M28 23h5M28 29h5M28 35h5" stroke={l} strokeWidth=".9" />
      <rect x="25" y="45" width="11" height="3.500" rx="1.200" fill={ink} /><rect x="26" y="54" width="9" height="3" rx="1" fill={d} />
      <path d="M29.500 3v52M31.500 3v52" {...string} strokeWidth=".7" />
      <path d="M27-3h7l1 9h-8z" fill={d} /><path d="M24.500-1h2M24.500 3h2" stroke={ink} strokeWidth="2.200" strokeLinecap="round" />
    </g>
  ),
  flute: (
    <g transform="rotate(-36 32 32)">
      <rect x="-3" y="28" width="70" height="8" rx="3" fill={c} />
      <rect x="-5" y="27.500" width="5" height="9" rx="1.500" fill={d} /><rect x="17" y="27" width="4" height="10" rx="1.500" fill={d} /><rect x="51" y="27" width="4" height="10" rx="1.500" fill={d} />
      <rect x="4" y="25.500" width="9" height="5" rx="2.500" fill={l} /><ellipse cx="8.500" cy="28" rx="2.500" ry="1.300" fill={ink} />
      <g fill="var(--color-background)" stroke={d} strokeWidth="1.200"><circle cx="26" cy="31" r="2.700" /><circle cx="33" cy="31" r="2.700" /><circle cx="40" cy="31" r="2.700" /><circle cx="47" cy="31" r="2.700" /><circle cx="60" cy="31" r="2.700" /></g>
      <path d="M24 38h26" stroke={ink} strokeWidth="1.800" strokeLinecap="round" />
    </g>
  ),
  trumpet: (
    <g transform="rotate(-14 32 32)">
      <rect x="17" y="29" width="31" height="16" rx="8" fill="none" stroke={d} strokeWidth="4" />
      <path d="M4 27h34c10 0 14-4 20-12v30c-6-8-10-12-20-12H4z" fill={c} />
      <ellipse cx="58" cy="30" rx="3.500" ry="15" fill={l} />
      <rect x="0" y="26" width="5" height="8" rx="2" fill={ink} />
      <g fill={l}><rect x="22" y="21" width="5" height="26" rx="2" /><rect x="29.500" y="21" width="5" height="26" rx="2" /><rect x="37" y="21" width="5" height="26" rx="2" /></g>
      <path d="M24.500 21v-5M32 21v-5M39.500 21v-5" stroke={ink} strokeWidth="1.800" /><path d="M22.500 15.500h4M30 15.500h4M37.500 15.500h4" stroke={ink} strokeWidth="2.600" strokeLinecap="round" />
    </g>
  ),
  drums: (
    <>
      <path d="M10 17v41M54 17v41M5 59l5-7 5 7M49 59l5-7 5 7" stroke={ink} strokeWidth="1.800" fill="none" strokeLinecap="round" />
      <ellipse cx="10.500" cy="16.500" rx="9.500" ry="2.600" fill={l} transform="rotate(-10 10.500 16.500)" /><ellipse cx="53.500" cy="16.500" rx="9.500" ry="2.600" fill={l} transform="rotate(10 53.500 16.500)" />
      <circle cx="10.500" cy="15" r="1.600" fill={d} /><circle cx="53.500" cy="15" r="1.600" fill={d} />
      <g transform="rotate(8 23 25)"><rect x="15" y="18" width="15" height="14" rx="2.500" fill={c} /><rect x="14" y="17" width="17" height="4" rx="2" fill="var(--color-background)" stroke={d} strokeWidth="1.300" /></g>
      <g transform="rotate(-8 41 25)"><rect x="34" y="18" width="15" height="14" rx="2.500" fill={c} /><rect x="33" y="17" width="17" height="4" rx="2" fill="var(--color-background)" stroke={d} strokeWidth="1.300" /></g>
      <path d="m19 55-4 5M45 55l4 5" stroke={ink} strokeWidth="2.400" strokeLinecap="round" />
      <circle cx="32" cy="44" r="16" fill={d} /><circle cx="32" cy="44" r="13.500" fill={c} /><circle cx="32" cy="44" r="11" fill="var(--color-background)" /><circle cx="32" cy="44" r="4" fill={l} />
    </>
  ),
  bongos: (
    <>
      <rect x="26" y="30" width="12" height="8" fill={ink} />
      <path d="M5 21h27l-4 31a3 3 0 0 1-3 2.500H12A3 3 0 0 1 9 52z" fill={c} /><path d="M35 23h24l-3.500 24a3 3 0 0 1-3 2.500H42a3 3 0 0 1-3-2.500z" fill={d} />
      <path d="M12.500 28 14 48M24.500 28 23 48" stroke={l} strokeWidth="1.600" strokeLinecap="round" /><path d="m42 30 1.300 13M52 30l-1.300 13" stroke={l} strokeWidth="1.600" strokeLinecap="round" />
      <ellipse cx="18.500" cy="20" rx="14.500" ry="6" fill={ink} /><ellipse cx="18.500" cy="18.500" rx="13" ry="4.800" fill="var(--color-background)" />
      <ellipse cx="47" cy="22" rx="13" ry="5.400" fill={ink} /><ellipse cx="47" cy="20.500" rx="11.500" ry="4.200" fill="var(--color-background)" />
    </>
  ),
  maracas: (
    <>
      <g transform="rotate(-28 20 30)"><rect x="17.500" y="30" width="5" height="30" rx="2.500" fill={ink} /><ellipse cx="20" cy="20" rx="12" ry="14.500" fill={c} /><path d="M8.300 17h23.400M8.600 24h22.800" stroke={l} strokeWidth="2.600" /><path d="m11 20.500 2.500-2 2.500 3.500 3-3.500 3 3.500 3-3.500 3 3" stroke="var(--color-background)" strokeWidth="1.300" fill="none" /></g>
      <g transform="rotate(24 46 34)"><rect x="43.500" y="34" width="5" height="26" rx="2.500" fill={ink} /><ellipse cx="46" cy="26" rx="10.500" ry="13" fill={d} /><path d="M36 23h20M36 29.500h20" stroke={l} strokeWidth="2.400" /></g>
    </>
  ),
}

export function Illustration({ id, size = 40, color, className }: { id: InstrumentId; size?: number; color?: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" overflow="visible" style={color ? { ['--c' as string]: color } : undefined}>
      {art[id]}
    </svg>
  )
}

/* ---------- Drum pieces, one per row of a drum grid ---------- */

const pad = (fill: string) => <><path d="M7 15v11c0 4 6 7 13 7s13-3 13-7V15z" fill={fill} /><ellipse cx="20" cy="15" rx="13" ry="6" fill="var(--color-background)" stroke={d} strokeWidth="2" /></>
const cymbal = (y: number, tilt = 0) => <g transform={`rotate(${tilt} 20 ${y})`}><ellipse cx="20" cy={y} rx="16" ry="4" fill={c} /><path d={`M15 ${y - 2.500}q5-5 10 0z`} fill={d} /></g>
const stand = <path d="M20 12v22M13 37l7-6 7 6" stroke={ink} strokeWidth="2" fill="none" strokeLinecap="round" />

const pieces: Record<string, ReactElement> = {
  Kick: <><path d="m9 32-3 5M31 32l3 5" stroke={ink} strokeWidth="2.400" strokeLinecap="round" /><circle cx="20" cy="20" r="16" fill={d} /><circle cx="20" cy="20" r="12.500" fill="var(--color-background)" /><circle cx="20" cy="20" r="5" fill={c} /></>,
  Snare: <><path d="M7 14v12c0 4 6 7 13 7s13-3 13-7V14z" fill={c} /><path d="M12 21v9M20 22v10M28 21v9" stroke="var(--color-background)" strokeWidth="1.600" strokeLinecap="round" /><ellipse cx="20" cy="14" rx="13" ry="6" fill="var(--color-background)" stroke={d} strokeWidth="2" /></>,
  Clap: <><g transform="rotate(-18 14 24)"><rect x="8" y="14" width="13" height="19" rx="6" fill={d} /><path d="M10.500 17V8M14.500 16V6M18.500 17V8" stroke={d} strokeWidth="3.600" strokeLinecap="round" /></g><g transform="rotate(16 26 24)"><rect x="19" y="15" width="13" height="19" rx="6" fill={c} /><path d="M21.500 18V9M25.500 17V7M29.500 18V9" stroke={c} strokeWidth="3.600" strokeLinecap="round" /></g></>,
  Tom: pad(d),
  Hat: <>{stand}{cymbal(16)}{cymbal(12.500)}</>,
  'Open hat': <>{stand}{cymbal(20)}{cymbal(9, -10)}</>,
  Crash: <>{stand}{cymbal(12, 14)}<path d="m4 6 3 2M11 2l1 3M36 6l-3 1" stroke={d} strokeWidth="2" strokeLinecap="round" /></>,
  Low: pad(c), High: pad(d),
  'Low slap': <>{pad(c)}<path d="m10 4 2 3M20 1v4M30 4l-2 3" stroke={ink} strokeWidth="2" strokeLinecap="round" /></>,
  'High slap': <>{pad(d)}<path d="m10 4 2 3M20 1v4M30 4l-2 3" stroke={ink} strokeWidth="2" strokeLinecap="round" /></>,
}
const shaker = <g transform="rotate(25 20 20)"><path d="M20 20v17" stroke={ink} strokeWidth="4" strokeLinecap="round" /><ellipse cx="20" cy="13" rx="8.500" ry="10.500" fill={c} /><path d="M12 13h16" stroke={l} strokeWidth="2.400" /></g>

export const DrumPiece = ({ name, size }: { name: string; size: number }) => (
  <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" overflow="visible">{pieces[name] ?? shaker}</svg>
)
