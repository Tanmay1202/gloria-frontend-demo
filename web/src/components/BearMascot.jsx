import React from 'react';

const FUR = '#A8652F';
const FUR_DARK = '#8A4E21';
const MUZZLE = '#F3D3A2';
const INK = '#2E1A10';
const RED = '#D81F26';
const GREEN = '#2F6B4A';

function BearHead() {
  return (
    <g>
      <circle cx="72" cy="78" r="21" fill={FUR} />
      <circle cx="72" cy="78" r="11" fill={MUZZLE} />
      <circle cx="168" cy="78" r="21" fill={FUR} />
      <circle cx="168" cy="78" r="11" fill={MUZZLE} />
      <ellipse cx="120" cy="118" rx="66" ry="59" fill={FUR} />
      <ellipse cx="120" cy="137" rx="34" ry="27" fill={MUZZLE} />
      <circle cx="93" cy="110" r="7" fill={INK} />
      <circle cx="147" cy="110" r="7" fill={INK} />
      <circle cx="95.5" cy="107.5" r="2.4" fill="#fff" />
      <circle cx="149.5" cy="107.5" r="2.4" fill="#fff" />
      <circle cx="76" cy="130" r="9" fill="#E8804F" opacity=".45" />
      <circle cx="164" cy="130" r="9" fill="#E8804F" opacity=".45" />
      <path d="M108 126q12-8 24 0q-2 12-12 13q-10-1-12-13Z" fill={INK} />
      <path d="M104 144q8 12 16 2q8 10 16-2" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      {/* Alpine hat */}
      <path d="M160 58q22-24 18-48q-22 12-30 42Z" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M152 56q16-22 25-42" fill="none" stroke={RED} strokeWidth="3" strokeLinecap="round" />
      <path d="M80 66q4-42 30-44q10 8 22 0q24 4 28 44Z" fill={GREEN} />
      <path d="M79 58h83l2 12H77Z" fill="#F6B62D" />
      <ellipse cx="120" cy="71" rx="62" ry="10" fill="#24563A" />
    </g>
  );
}

/** Friendly Bavarian bear. `head` is for small sizes, `full` serves a schnitzel. */
export default function BearMascot({ variant = 'full', className = '', title }) {
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true };

  if (variant === 'head') {
    return (
      <svg viewBox="44 4 152 176" className={className} {...a11y}>
        <BearHead />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 300 330" className={className} {...a11y}>
      {/* Body */}
      <path d="M52 330q-8-150 68-156q76 6 68 156Z" fill={FUR} />
      <path d="M78 330q-6-120 42-126q48 6 42 126Z" fill="#fff" />
      {/* Lederhosen */}
      <path d="M54 276h132q4 28 3 54H51q-1-28 3-54Z" fill={FUR_DARK} />
      <path d="M80 194l10 84M160 194l-10 84" stroke={FUR_DARK} strokeWidth="13" />
      <rect x="83" y="230" width="74" height="17" rx="5" fill={FUR_DARK} />
      <path d="M120 233l5 6-5 6-5-6Z" fill="#F6B62D" />
      <circle cx="91" cy="278" r="5" fill="#F6B62D" />
      <circle cx="149" cy="278" r="5" fill="#F6B62D" />
      {/* Arm on hip */}
      <path d="M66 208q-46 26-30 62q14 18 36 8" fill="none" stroke={FUR} strokeWidth="25" strokeLinecap="round" />
      {/* Neckerchief */}
      <path d="M84 176q36 20 72 0l-8 18q-28 14-56 0Z" fill={RED} />
      <path d="M120 192l-15 26 15-6 15 6Z" fill={RED} />
      <BearHead />
      {/* Serving arm and plate */}
      <path d="M172 214q48 22 56-32" fill="none" stroke={FUR} strokeWidth="25" strokeLinecap="round" />
      <ellipse cx="236" cy="164" rx="58" ry="13" fill="#D9E6F5" />
      <ellipse cx="236" cy="160" rx="58" ry="12" fill="#fff" stroke="#C9D8EA" strokeWidth="2" />
      <path d="M192 156q2-24 34-22q34-8 50 10q6 12-10 15q-40 6-74-3Z" fill="#D98A2B" />
      <path d="M204 149q8-8 20-7M232 140q14-4 26 4M222 153q18-4 34 0" fill="none" stroke="#B66A17" strokeWidth="3" strokeLinecap="round" />
      <path d="M228 142q16-16 30 0Z" fill="#FFE05C" stroke="#EDB91B" strokeWidth="2.5" />
      <circle cx="194" cy="152" r="7" fill="#4C9A4F" />
      <circle cx="187" cy="157" r="5" fill="#3E8542" />
      <circle cx="228" cy="178" r="15" fill={FUR} />
    </svg>
  );
}
