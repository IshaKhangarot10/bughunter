// "Dot", an original ladybug detective mascot drawn in SVG.
// mood: 'idle' (gentle bounce + blink) | 'searching' (magnifier wiggle, eyes scan) | 'happy' | 'surprised'
import { motion, useReducedMotion } from 'framer-motion';

const INK = '#2b2540';
const fillBox = { transformBox: 'fill-box', transformOrigin: 'center' };

function Eyes({ mood, still }) {
  if (mood === 'happy') {
    return (
      <g stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none">
        <path d="M63 54 q6 -7 12 0" /><path d="M85 54 q6 -7 12 0" />
      </g>
    );
  }
  const big = mood === 'surprised';
  const r = big ? 9.5 : 8;
  const pupil = big ? 2.6 : 3.8;
  const scanning = mood === 'searching' && !still;
  return (
    <motion.g style={fillBox} animate={still || mood !== 'idle' ? { scaleY: 1 } : { scaleY: [1, 1, 0.1, 1] }}
      transition={{ duration: 4, times: [0, 0.92, 0.96, 1], repeat: mood === 'idle' && !still ? Infinity : 0 }}>
      {[69, 91].map((x) => (
        <g key={x}>
          <circle cx={x} cy="52" r={r} fill="#fff" />
          <motion.circle cy="53" r={pupil} fill={INK} initial={{ cx: x }}
            animate={{ cx: scanning ? [x - 2.5, x + 2.5, x - 2.5] : x }}
            transition={scanning ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 }} />
          <circle cx={x + 2.2} cy="49.5" r="1.6" fill="#fff" />
        </g>
      ))}
    </motion.g>
  );
}

function Mouth({ mood }) {
  if (mood === 'surprised') return <ellipse cx="80" cy="67" rx="4" ry="5" fill="#ffb4c0" />;
  if (mood === 'happy') return <path d="M70 63 q10 11 20 0 z" fill="#ffb4c0" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />;
  if (mood === 'searching') return <path d="M75 66 h10" stroke="#ffb4c0" strokeWidth="3" strokeLinecap="round" />;
  return <path d="M73 64 q7 6 14 0" stroke="#ffb4c0" strokeWidth="3" fill="none" strokeLinecap="round" />;
}

export default function Mascot({ mood = 'idle', className = '' }) {
  const still = useReducedMotion();
  const body = still ? {} : {
    idle: { y: [0, -5, 0], transition: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' } },
    searching: { y: [0, -3, 0], rotate: [-2, 2, -2], transition: { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } },
    happy: { y: [0, -12, 0], transition: { duration: 0.9, repeat: Infinity, repeatDelay: 0.6, ease: 'easeOut' } },
    surprised: { y: [0, -14, 0], scale: [1, 1.05, 1], transition: { duration: 0.45, ease: 'easeOut' } },
  }[mood];
  const magnifier = still ? {} : mood === 'searching'
    ? { rotate: [-14, 12, -14], x: [-3, 3, -3], transition: { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } }
    : { rotate: 0, x: 0 };

  const label = { idle: 'Ladybug detective mascot', searching: 'Mascot searching for bugs', happy: 'Mascot happy: everything passed', surprised: 'Mascot surprised: bugs found' }[mood];

  return (
    <svg viewBox="0 0 160 160" role="img" aria-label={label} className={className}>
      <defs>
        <radialGradient id="shell" cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ff8a7d" /><stop offset="60%" stopColor="#f2504a" /><stop offset="100%" stopColor="#d23a3f" />
        </radialGradient>
        <radialGradient id="lens" cx="35%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="100%" stopColor="#bfe3ff" stopOpacity="0.55" />
        </radialGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="80" cy="148" rx="40" ry="6" fill={INK} opacity="0.12" />

      <motion.g style={fillBox} animate={body}>
        {/* legs */}
        <g stroke={INK} strokeWidth="4" strokeLinecap="round">
          <path d="M45 118 l-10 10" /><path d="M115 118 l10 10" /><path d="M62 136 l-4 9" /><path d="M98 136 l4 9" />
        </g>
        {/* shell */}
        <circle cx="80" cy="100" r="44" fill="url(#shell)" />
        <path d="M80 60 V144" stroke={INK} strokeWidth="3" opacity="0.85" />
        <g fill={INK}>
          <circle cx="58" cy="92" r="7" /><circle cx="102" cy="92" r="7" /><circle cx="62" cy="120" r="6" />
          <circle cx="98" cy="120" r="6" /><circle cx="80" cy="132" r="4" opacity="0" />
        </g>
        <ellipse cx="62" cy="76" rx="12" ry="6" fill="#fff" opacity="0.35" transform="rotate(-25 62 76)" />

        {/* antennae */}
        <g stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M70 30 q-8 -14 -16 -16" /><path d="M90 30 q8 -14 16 -16" />
        </g>
        <circle cx="53" cy="14" r="4" fill={INK} /><circle cx="107" cy="14" r="4" fill={INK} />

        {/* head */}
        <circle cx="80" cy="56" r="27" fill={INK} />
        {/* detective hat */}
        <path d="M56 40 q24 -26 48 0 z" fill="#c99a6b" />
        <path d="M54 40 h52" stroke="#a87a4d" strokeWidth="5" strokeLinecap="round" />
        <path d="M60 36 q20 -6 40 0" stroke="#7a5534" strokeWidth="3" fill="none" />
        {/* cheeks */}
        <ellipse cx="62" cy="63" rx="5" ry="3" fill="#ff8fa3" opacity={mood === 'happy' ? 0.9 : 0.55} />
        <ellipse cx="98" cy="63" rx="5" ry="3" fill="#ff8fa3" opacity={mood === 'happy' ? 0.9 : 0.55} />
        <Eyes mood={mood} still={still} />
        <Mouth mood={mood} />

        {/* arm + magnifying glass */}
        <path d="M118 96 q10 -4 14 -12" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
        <motion.g style={{ transformBox: 'view-box', transformOrigin: '132px 84px' }} animate={magnifier}>
          <path d="M132 84 l8 -12" stroke="#7a5534" strokeWidth="5" strokeLinecap="round" />
          <circle cx="146" cy="62" r="12" fill="url(#lens)" stroke="#f4b740" strokeWidth="4" />
          <path d="M140 57 q3 -4 7 -4" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
        </motion.g>

        {/* surprise marks / happy sparkles */}
        {mood === 'surprised' && (
          <motion.g initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} fill="#ff6f61">
            <rect x="24" y="22" width="5" height="16" rx="2.5" /><circle cx="26.5" cy="44" r="3" />
            <rect x="34" y="14" width="4" height="12" rx="2" opacity="0.7" /><circle cx="36" cy="30" r="2.4" opacity="0.7" />
          </motion.g>
        )}
        {mood === 'happy' && (
          <motion.g initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: [0, 1, 0.6, 1], scale: 1 }} transition={{ duration: 1.2 }} fill="#f4b740" style={fillBox}>
            <path d="M24 34 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
            <path d="M136 112 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
          </motion.g>
        )}
      </motion.g>
    </svg>
  );
}
