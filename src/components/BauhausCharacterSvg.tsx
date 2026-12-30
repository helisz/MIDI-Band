import React, { useId } from 'react';
import {
  AccessoryType,
  CharacterConfig,
  CoatPalette,
  EyeStyle,
  OutfitStyle,
  Species,
} from '../types/music';
import { COAT_STYLES, StageSlotLayout } from '../config/defaults';

export interface CharacterDomRefs {
  rootG: SVGGElement | null;
  torsoG: SVGGElement | null;
  headG: SVGGElement | null;
  tailG: SVGGElement | null;
  instrumentAccent: SVGElement | null;
  instrumentBodyG: SVGGElement | null;
  soundWavesG: SVGGElement | null;
  leftPawG: SVGGElement | null;
  rightPawG: SVGGElement | null;
  keyHighlight: SVGRectElement | null;
  bowG: SVGGElement | null;
  vocalMouth: SVGEllipseElement | null;
  noteBadgeG: SVGGElement | null;
  noteBadgeBg: SVGRectElement | null;
  noteBadgeText: SVGTextElement | null;
  // Drum-specific nodes
  kickDrumG: SVGGElement | null;
  kickFace: SVGCircleElement | null;
  kickPawG: SVGGElement | null;
  snareG: SVGGElement | null;
  snareFace: SVGRectElement | null;
  tomG: SVGGElement | null;
  tomFace: SVGRectElement | null;
  hhG: SVGGElement | null;
  cyG: SVGGElement | null;
  leftStickG: SVGGElement | null;
  rightStickG: SVGGElement | null;
  bubbleG: SVGGElement | null;
  bubbleText: SVGTextElement | null;
}

interface BauhausCharacterSvgProps {
  character: CharacterConfig;
  slot: StageSlotLayout;
  isSelected: boolean;
  accentColor: string;
  onSelect: (id: string) => void;
  registerRefs: (id: string, refs: CharacterDomRefs) => void;
}

const CAT_HEAD_PATH =
  'M -26,-3 C -26,-21 -14,-28 0,-28 C 14,-28 26,-21 26,-3 C 27,12 17,20 0,20 C -17,20 -27,12 -26,-3 Z';
const DOG_HEAD_PATH =
  'M -24,-4 C -24,-22 -14,-28 0,-28 C 14,-28 24,-22 24,-4 C 26,11 18,21 0,21 C -18,21 -26,11 -24,-4 Z';
const TORSO_PATH =
  'M -21,-6 C -21,-14 -11,-17 0,-17 C 11,-17 21,-14 21,-6 L 26,28 C 27,37 18,41 0,41 C -18,41 -27,37 -26,28 Z';

export const BauhausHeadSvg: React.FC<{
  species: Species;
  coat: CoatPalette;
  eyeStyle: EyeStyle;
  accessory: AccessoryType;
  accentColor: string;
}> = React.memo(({ species, coat, eyeStyle, accessory, accentColor }) => {
  const uid = useId().replace(/:/g, '');
  const headClipId = `head-clip-${uid}`;
  const c = COAT_STYLES[coat];
  const ink = '#171717';
  const strokeW = 2.35;
  const headPath = species === 'cat' ? CAT_HEAD_PATH : DOG_HEAD_PATH;
  const hasFullHat =
    accessory === 'beret' ||
    accessory === 'top-hat' ||
    accessory === 'beanie' ||
    accessory === 'visor';

  return (
    <g>
      <defs>
        <clipPath id={headClipId}>
          <path d={headPath} />
        </clipPath>
      </defs>

      {/* === SOFT ROUNDED EARS === */}
      {species === 'cat' ? (
        <g>
          {/* Left cat ear with gently curved rounded tip */}
          <path
            d="M -23,-14 C -27,-28 -25,-42 -19,-43 C -13,-44 -6,-33 -3,-25 Z"
            fill={c.body}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
          <path
            d="M -20,-19 C -22,-28 -21,-35 -18,-36 C -14,-37 -10,-30 -8,-24 Z"
            fill={c.earInner}
          />
          {/* Right cat ear */}
          <path
            d="M 23,-14 C 27,-28 25,-42 19,-43 C 13,-44 6,-33 3,-25 Z"
            fill={c.body}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
          <path
            d="M 20,-19 C 22,-28 21,-35 18,-36 C 14,-37 10,-30 8,-24 Z"
            fill={c.earInner}
          />
        </g>
      ) : (
        <g>
          {/* Plump, soft teardrop floppy dog ears */}
          <path
            d="M -20,-20 C -33,-21 -38,-8 -36,7 C -35,16 -27,19 -22,12 C -19,6 -18,-8 -19,-18 Z"
            fill={c.secondary}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
          <path
            d="M -29,-8 C -31,0 -31,8 -28,12"
            fill="none"
            stroke={c.body}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.35"
          />
          <path
            d="M 20,-20 C 33,-21 38,-8 36,7 C 35,16 27,19 22,12 C 19,6 18,-8 19,-18 Z"
            fill={c.secondary}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
          <path
            d="M 29,-8 C 31,0 31,8 28,12"
            fill="none"
            stroke={c.body}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.35"
          />
        </g>
      )}

      {/* === MAIN PLUMP ROUNDED HEAD === */}
      <path d={headPath} fill={c.body} />

      {/* Clipped Coat Markings (hug head curves smoothly) */}
      <g clipPath={`url(#${headClipId})`}>
        {coat === 'bauhaus-ivory' && (
          <path
            d="M 1,-30 C 16,-30 29,-20 29,-2 L 8,-2 C 2,-2 1,-10 1,-30 Z"
            fill={c.secondary}
            opacity="0.92"
          />
        )}
        {coat === 'cobalt-spot' && (
          <>
            <circle cx="-13" cy="-12" r="8.5" fill={c.secondary} opacity="0.88" />
            <circle cx="15" cy="-18" r="7.5" fill={c.secondary} opacity="0.88" />
            <circle cx="18" cy="10" r="6" fill={c.secondary} opacity="0.82" />
          </>
        )}
        {coat === 'vermilion-tabby' && (
          <>
            <rect x="-11" y="-29" width="4.2" height="11" rx="2.1" fill={c.secondary} />
            <rect x="-2.1" y="-29" width="4.2" height="13.5" rx="2.1" fill={c.secondary} />
            <rect x="6.8" y="-29" width="4.2" height="11" rx="2.1" fill={c.secondary} />
            <path d="M -27,2 L -19,3 M -27,7 L -20,7 M 27,2 L 19,3 M 27,7 L 20,7" stroke={c.secondary} strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}
        {coat === 'ink-tuxedo' && (
          <path
            d="M -18,5 C -12,-3 12,-3 18,5 L 18,24 L -18,24 Z"
            fill={c.muzzle}
          />
        )}
        {coat === 'ochre-shiba' && (
          <>
            <path
              d="M -25,4 C -15,-5 -5,-1 0,2 C 5,-1 15,-5 25,4 L 24,24 L -24,24 Z"
              fill={c.muzzle}
            />
            {/* Cute Shiba eyebrow dots */}
            <circle cx="-10" cy="-14" r="2.2" fill={c.muzzle} />
            <circle cx="10" cy="-14" r="2.2" fill={c.muzzle} />
          </>
        )}
        {coat === 'arch-slate' && (
          <path
            d="M -28,-12 C -14,-20 14,-20 28,-12 L 28,-30 L -28,-30 Z"
            fill={c.secondary}
            opacity="0.4"
          />
        )}
      </g>

      {/* Crisp Outer Head Ink Contour */}
      <path d={headPath} fill="none" stroke={ink} strokeWidth={strokeW} strokeLinejoin="round" />

      {/* Cute little crown fur tuft when not wearing a full hat */}
      {!hasFullHat && (
        <path
          d="M -4,-27 C -3,-33 1,-33 2,-28 C 4,-32 8,-30 6,-26"
          fill={c.body}
          stroke={ink}
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Soft Rosy Cheeks */}
      <ellipse cx="-16.5" cy="4.5" rx="4.4" ry="2.7" fill={c.cheek} opacity="0.55" />
      <ellipse cx="16.5" cy="4.5" rx="4.4" ry="2.7" fill={c.cheek} opacity="0.55" />

      {/* === ROUNDED SNOUT / NOSE / WHISKERS === */}
      {species === 'dog' ? (
        <g>
          {/* Plump rounded dog muzzle */}
          <ellipse
            cx="0"
            cy="7.5"
            rx="13.5"
            ry="9.5"
            fill={c.muzzle}
            stroke={ink}
            strokeWidth={2}
          />
          {/* Shiny jellybean nose */}
          <ellipse cx="0" cy="3.8" rx="5.2" ry="3.6" fill={ink} />
          <ellipse cx="-1.6" cy="2.6" rx="1.6" ry="0.9" fill="#FAF6EE" opacity="0.7" />
          {/* Friendly smile + subtle pink tongue peek */}
          <path
            d="M 0,7.2 L 0,10.2 M -5.2,10.4 Q -2.6,13.5 0,10.4 Q 2.6,13.5 5.2,10.4"
            fill="none"
            stroke={ink}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M -2.3,12.2 C -2.3,15.5 2.3,15.5 2.3,12.2 Z"
            fill="#E87966"
            stroke={ink}
            strokeWidth={1.2}
          />
        </g>
      ) : (
        <g>
          {/* Cute rounded heart-triangle cat nose */}
          <path
            d="M -3.6,2.2 C -3.6,0.6 3.6,0.6 3.6,2.2 C 3.6,4.2 1.2,6.4 0,6.8 C -1.2,6.4 -3.6,4.2 -3.6,2.2 Z"
            fill={coat === 'ink-tuxedo' ? '#E88B7B' : ink}
          />
          {/* Sweet "w" cat mouth */}
          <path
            d="M -5.8,9.2 Q -2.9,12.6 0,9.5 Q 2.9,12.6 5.8,9.2"
            fill="none"
            stroke={ink}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Softly curved whiskers */}
          <path d="M -30,2.5 Q -23,3.5 -16,5" fill="none" stroke={ink} strokeWidth={1.65} strokeLinecap="round" />
          <path d="M -29,8.5 Q -23,8.5 -16,8.8" fill="none" stroke={ink} strokeWidth={1.65} strokeLinecap="round" />
          <path d="M 30,2.5 Q 23,3.5 16,5" fill="none" stroke={ink} strokeWidth={1.65} strokeLinecap="round" />
          <path d="M 29,8.5 Q 23,8.5 16,8.8" fill="none" stroke={ink} strokeWidth={1.65} strokeLinecap="round" />
        </g>
      )}

      {/* === EXPRESSIVE ROUNDED EYES === */}
      {eyeStyle === 'dot' && (
        <g>
          <circle cx="-10.2" cy="-6.8" r="3.7" fill={c.eyeColor} />
          <circle cx="10.2" cy="-6.8" r="3.7" fill={c.eyeColor} />
          {/* Catchlight sparkles */}
          <circle cx="-11.3" cy="-8.1" r="1.3" fill={coat === 'ink-tuxedo' ? '#171717' : '#FFFFFF'} />
          <circle cx="9.1" cy="-8.1" r="1.3" fill={coat === 'ink-tuxedo' ? '#171717' : '#FFFFFF'} />
        </g>
      )}
      {eyeStyle === 'focused' && (
        <g>
          <path d="M -15,-12.5 Q -10,-14.5 -5,-11.5" fill="none" stroke={ink} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M 15,-12.5 Q 10,-14.5 5,-11.5" fill="none" stroke={ink} strokeWidth={2.4} strokeLinecap="round" />
          <circle cx="-10" cy="-6.2" r="3.4" fill={c.eyeColor} />
          <circle cx="10" cy="-6.2" r="3.4" fill={c.eyeColor} />
          <circle cx="-11.1" cy="-7.4" r="1.15" fill={coat === 'ink-tuxedo' ? '#171717' : '#FFFFFF'} />
          <circle cx="8.9" cy="-7.4" r="1.15" fill={coat === 'ink-tuxedo' ? '#171717' : '#FFFFFF'} />
        </g>
      )}
      {eyeStyle === 'half-moon' && (
        <g>
          {/* Chill cozy smiling crescent eyes */}
          <path
            d="M -15,-6.2 Q -10,-11.5 -5,-6.2"
            fill="none"
            stroke={c.eyeColor}
            strokeWidth={2.7}
            strokeLinecap="round"
          />
          <path
            d="M 5,-6.2 Q 10,-11.5 15,-6.2"
            fill="none"
            stroke={c.eyeColor}
            strokeWidth={2.7}
            strokeLinecap="round"
          />
        </g>
      )}
      {eyeStyle === 'glasses' && (
        <g>
          <circle cx="-10.5" cy="-6.5" r="7.4" fill="#FCF9F2" stroke={ink} strokeWidth={2.2} />
          <circle cx="10.5" cy="-6.5" r="7.4" fill="#FCF9F2" stroke={ink} strokeWidth={2.2} />
          <path d="M -3.1,-6.5 Q 0,-8.5 3.1,-6.5" fill="none" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
          {/* Temples */}
          <line x1="-18" y1="-7" x2="-23" y2="-8.5" stroke={ink} strokeWidth={2} strokeLinecap="round" />
          <line x1="18" y1="-7" x2="23" y2="-8.5" stroke={ink} strokeWidth={2} strokeLinecap="round" />
          {/* Pupils + sparkle */}
          <circle cx="-9.8" cy="-6.5" r="2.7" fill={ink} />
          <circle cx="11.2" cy="-6.5" r="2.7" fill={ink} />
          <circle cx="-10.8" cy="-7.6" r="0.95" fill="#FFFFFF" />
          <circle cx="10.2" cy="-7.6" r="0.95" fill="#FFFFFF" />
          {/* Soft lens glint */}
          <path d="M -15,-9.5 Q -13.5,-11.5 -11.5,-11" fill="none" stroke="#DFA31A" strokeWidth={1.3} strokeLinecap="round" opacity="0.65" />
          <path d="M 6,-9.5 Q 7.5,-11.5 9.5,-11" fill="none" stroke="#DFA31A" strokeWidth={1.3} strokeLinecap="round" opacity="0.65" />
        </g>
      )}
      {eyeStyle === 'shades' && (
        <g>
          {/* Rounded retro jazz shades */}
          <rect x="-20.5" y="-13" width="17.5" height="12" rx="6" fill={ink} />
          <rect x="3" y="-13" width="17.5" height="12" rx="6" fill={ink} />
          <path d="M -3.2,-8.5 Q 0,-10.5 3.2,-8.5" fill="none" stroke={ink} strokeWidth={2.6} strokeLinecap="round" />
          <line x1="-20.5" y1="-8.5" x2="-24" y2="-9.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
          <line x1="20.5" y1="-8.5" x2="24" y2="-9.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
          {/* Twin diagonal shine streaks */}
          <line x1="-16.5" y1="-4.5" x2="-10.5" y2="-10.5" stroke="#FAF6EE" strokeWidth={1.9} strokeLinecap="round" />
          <line x1="-12" y1="-4.2" x2="-9.2" y2="-7" stroke="#FAF6EE" strokeWidth={1.4} strokeLinecap="round" opacity="0.7" />
          <line x1="7" y1="-4.5" x2="13" y2="-10.5" stroke="#FAF6EE" strokeWidth={1.9} strokeLinecap="round" />
          <line x1="11.5" y1="-4.2" x2="14.3" y2="-7" stroke="#FAF6EE" strokeWidth={1.4} strokeLinecap="round" opacity="0.7" />
        </g>
      )}

      {/* === DISTINCTIVE ROUNDED ACCESSORIES === */}
      {accessory === 'beret' && (
        <g transform="translate(2,-26) rotate(-7)">
          {/* Plush puffy artist beret */}
          <path
            d="M -23,3 C -26,-11 -10,-18 6,-16 C 21,-14 27,-5 21,3 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          {/* Soft drape crease */}
          <path d="M -10,-9 Q 2,-13 13,-7" fill="none" stroke="#FAF6EE" strokeWidth={1.6} strokeLinecap="round" opacity="0.45" />
          {/* Ribbed band */}
          <rect x="-20" y="0.5" width="40" height="4.8" rx="2.4" fill="#171717" />
          {/* Curled top stem */}
          <path d="M 1,-16 Q 4,-22 8,-20" fill="none" stroke={ink} strokeWidth={2.4} strokeLinecap="round" />
        </g>
      )}

      {accessory === 'top-hat' && (
        <g transform="translate(0,-27)">
          {/* Sweeping curved jazz brim */}
          <path
            d="M -26,1 Q 0,6 26,1 Q 27,-3 18,-3 L -18,-3 Q -27,-3 -26,1 Z"
            fill={ink}
          />
          {/* Curved-waist vintage crown */}
          <path
            d="M -14,-2 C -15,-10 -16,-18 -14,-22 C -6,-25 6,-25 14,-22 C 16,-18 15,-10 14,-2 Z"
            fill={ink}
          />
          {/* Gold satin ribbon */}
          <path d="M -14.5,-8.5 Q 0,-5.5 14.5,-8.5 L 14.2,-3.2 Q 0,-0.4 -14.2,-3.2 Z" fill="#DFA31A" />
          {/* Tiny Bauhaus feather tucked in band */}
          <path
            d="M 11,-7 C 16,-15 21,-20 18,-23 C 14,-21 10,-15 9,-7 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={1.5}
          />
        </g>
      )}

      {accessory === 'beanie' && (
        <g transform="translate(0,-25)">
          {/* Rounded knit dome */}
          <path
            d="M -21,2 C -21,-14 -12,-20 0,-20 C 12,-20 21,-14 21,2 Z"
            fill="#1B4FA0"
            stroke={ink}
            strokeWidth={2.2}
          />
          {/* Knit seam lines */}
          <path d="M -8,-18 Q -11,-8 -10,0" fill="none" stroke="#FAF6EE" strokeWidth={1.3} opacity="0.4" />
          <path d="M 8,-18 Q 11,-8 10,0" fill="none" stroke="#FAF6EE" strokeWidth={1.3} opacity="0.4" />
          {/* Chunky ribbed cuff */}
          <rect x="-23.5" y="-2.5" width="47" height="8.5" rx="4.2" fill="#FAF6EE" stroke={ink} strokeWidth={2.1} />
          {[-14, -7, 0, 7, 14].map((rx) => (
            <line key={rx} x1={rx} y1="-1.5" x2={rx} y2="5" stroke={ink} strokeWidth={1.3} opacity="0.35" />
          ))}
          {/* Fluffy pom-pom */}
          <circle cx="0" cy="-22.5" r="5.8" fill="#DFA31A" stroke={ink} strokeWidth={2} />
          <circle cx="-1.5" cy="-24" r="1.6" fill="#FAF6EE" opacity="0.55" />
        </g>
      )}

      {accessory === 'headphones' && (
        <g>
          {/* Padded studio headband arch */}
          <path
            d="M -25,-8 A 27,28 0 0 1 25,-8"
            fill="none"
            stroke={ink}
            strokeWidth={5.2}
            strokeLinecap="round"
          />
          <path
            d="M -18,-25 A 25,25 0 0 1 18,-25"
            fill="none"
            stroke={accentColor}
            strokeWidth={2.6}
            strokeLinecap="round"
          />
          {/* Left plush oval earcup */}
          <rect x="-32" y="-15" width="10.5" height="19" rx="5.2" fill={accentColor} stroke={ink} strokeWidth={2.1} />
          <rect x="-29.5" y="-11" width="3.5" height="11" rx="1.7" fill="#FAF6EE" opacity="0.5" />
          {/* Right plush oval earcup */}
          <rect x="21.5" y="-15" width="10.5" height="19" rx="5.2" fill={accentColor} stroke={ink} strokeWidth={2.1} />
          <rect x="26" y="-11" width="3.5" height="11" rx="1.7" fill="#FAF6EE" opacity="0.5" />
        </g>
      )}

      {accessory === 'visor' && (
        <g transform="translate(0,-24)">
          {/* Rounded jazz / street cap crown */}
          <path
            d="M -21,1 C -21,-11 -11,-16 0,-16 C 11,-16 21,-11 21,1 Z"
            fill="#1B4FA0"
            stroke={ink}
            strokeWidth={2.2}
          />
          <circle cx="0" cy="-16.5" r="2.6" fill="#DFA31A" stroke={ink} strokeWidth={1.5} />
          {/* Swooping rounded brim */}
          <path
            d="M -18,0 C -4,-3 18,-2 33,4 C 34,8 22,9 6,7 C -8,6 -18,4 -18,0 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={2.1}
            strokeLinejoin="round"
          />
        </g>
      )}

      {accessory === 'bowtie' && (
        <g transform="translate(0,22.5)">
          {/* Puffy rounded silk ribbon loops */}
          <path
            d="M -2,0 C -7,-7 -16,-9 -16,0 C -16,9 -7,7 -2,0 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={2}
          />
          <path
            d="M 2,0 C 7,-7 16,-9 16,0 C 16,9 7,7 2,0 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={2}
          />
          {/* Pleat lines */}
          <line x1="-11" y1="-1.5" x2="-6" y2="-0.5" stroke={ink} strokeWidth={1.2} strokeLinecap="round" opacity="0.45" />
          <line x1="11" y1="-1.5" x2="6" y2="-0.5" stroke={ink} strokeWidth={1.2} strokeLinecap="round" opacity="0.45" />
          {/* Rounded central knot */}
          <rect x="-4.2" y="-4.2" width="8.4" height="8.4" rx="4" fill="#DFA31A" stroke={ink} strokeWidth={1.8} />
        </g>
      )}

      {accessory === 'scarf' && (
        <g transform="translate(0,20)">
          {/* Draped scarf tail with stripes & tassels */}
          <path
            d="M 6,2 C 13,2 17,6 16,21 C 15,24 8,24 7,21 L 6,6 Z"
            fill={accentColor}
            stroke={ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <rect x="6.5" y="13" width="9" height="3.2" fill="#DFA31A" />
          <line x1="8.5" y1="22.5" x2="8.5" y2="26.5" stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
          <line x1="11.5" y1="22.5" x2="11.5" y2="26.5" stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
          <line x1="14.5" y1="22.5" x2="14.5" y2="26.5" stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
          {/* Cozy wrapped neck roll */}
          <rect x="-20.5" y="-4" width="41" height="10.5" rx="5.2" fill={accentColor} stroke={ink} strokeWidth={2.1} />
          <path d="M -12,-3.5 Q -8,1.5 -12,6" fill="none" stroke="#FAF6EE" strokeWidth={1.4} opacity="0.45" />
          <path d="M 4,-3.5 Q 8,1.5 4,6" fill="none" stroke="#FAF6EE" strokeWidth={1.4} opacity="0.45" />
        </g>
      )}

      {accessory === 'crown' && (
        <g transform="translate(4,-29) rotate(9)">
          {/* Mini rounded Bauhaus jazz crown */}
          <path
            d="M -13,3 L -15,-9 C -15,-11 -12,-11 -10,-8 L -5,-3 L -1,-12 C 0,-14 2,-14 3,-12 L 7,-3 L 12,-8 C 14,-11 17,-11 16,-8 L 13,3 Z"
            fill="#DFA31A"
            stroke={ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <circle cx="-13.5" cy="-10" r="2.2" fill={accentColor} stroke={ink} strokeWidth={1.3} />
          <circle cx="1" cy="-13.5" r="2.5" fill="#1B4FA0" stroke={ink} strokeWidth={1.3} />
          <circle cx="14.5" cy="-9.5" r="2.2" fill={accentColor} stroke={ink} strokeWidth={1.3} />
        </g>
      )}

      {accessory === 'flower' && (
        <g transform="translate(19,-22) rotate(12)">
          {/* Cheerful rounded 5-petal Bauhaus daisy */}
          <path d="M -8,6 Q -14,2 -10,-4" fill="#1F7A6F" stroke={ink} strokeWidth={1.5} />
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-6"
              rx="4.2"
              ry="5.5"
              fill={accentColor}
              stroke={ink}
              strokeWidth={1.6}
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="4.2" fill="#DFA31A" stroke={ink} strokeWidth={1.6} />
        </g>
      )}
    </g>
  );
});

export const BauhausCharacterSvg: React.FC<BauhausCharacterSvgProps> = React.memo(({
  character,
  slot,
  isSelected,
  accentColor,
  onSelect,
  registerRefs,
}) => {
  const uid = useId().replace(/:/g, '');
  const torsoClipId = `torso-clip-${uid}`;
  const c = COAT_STYLES[character.coat];
  const ink = '#171717';
  const strokeW = 2.35;

  const refs = React.useRef<CharacterDomRefs>({
    rootG: null,
    torsoG: null,
    headG: null,
    tailG: null,
    instrumentAccent: null,
    instrumentBodyG: null,
    soundWavesG: null,
    leftPawG: null,
    rightPawG: null,
    keyHighlight: null,
    bowG: null,
    vocalMouth: null,
    noteBadgeG: null,
    noteBadgeBg: null,
    noteBadgeText: null,
    kickDrumG: null,
    kickFace: null,
    kickPawG: null,
    snareG: null,
    snareFace: null,
    tomG: null,
    tomFace: null,
    hhG: null,
    cyG: null,
    leftStickG: null,
    rightStickG: null,
    bubbleG: null,
    bubbleText: null,
  });

  React.useEffect(() => {
    registerRefs(character.id, refs.current);
  }, [character.id, character.instrumentType, character.species, registerRefs]);

  const setRef =
    <K extends keyof CharacterDomRefs>(key: K) =>
    (el: CharacterDomRefs[K]) => {
      refs.current[key] = el;
    };

  const inst = character.instrumentType;
  const outfits: OutfitStyle[] = ['sweater', 'overalls', 'cardigan', 'stripes'];
  const outfit: OutfitStyle = character.outfit || outfits[character.slotIndex % outfits.length];
  const shirtPrimary =
    character.slotIndex % 4 === 0
      ? '#EAE3D4'
      : character.slotIndex % 4 === 1
        ? '#2B2A28'
        : character.slotIndex % 4 === 2
          ? '#DCE4F0'
          : '#F2E5C9';
  const badgeColor = character.slotIndex % 2 === 0 ? '#E04328' : '#1B4FA0';

  return (
    <g
      ref={setRef('rootG')}
      transform={`translate(${slot.x}, ${slot.y}) scale(${slot.scale})`}
      className={`stage-character-group ${isSelected ? 'is-spotlighted' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(character.id);
      }}
      style={{ cursor: 'pointer' }}
    >
      <defs>
        <clipPath id={torsoClipId}>
          <path d={TORSO_PATH} />
        </clipPath>
      </defs>

      {/* Soft ground shadow ellipse directly beneath each performer */}
      <ellipse
        cx="0"
        cy={inst === 'drums' ? 72 : 68}
        rx={inst === 'drums' ? 92 : 46}
        ry={inst === 'drums' ? 14 : 9}
        fill="#3A2D20"
        opacity="0.22"
      />

      {/* === FLUFFY ROUNDED TAIL BEHIND BODY === */}
      <g ref={setRef('tailG')} transform="translate(-25, 22)">
        {character.species === 'cat' ? (
          <>
            <path
              d="M 2,10 C -18,6 -24,-10 -17,-26 C -14,-33 -7,-35 -5,-29"
              fill="none"
              stroke={ink}
              strokeWidth={9}
              strokeLinecap="round"
            />
            <path
              d="M 2,10 C -18,6 -24,-10 -17,-26 C -14,-33 -7,-35 -5,-29"
              fill="none"
              stroke={c.body}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            <circle cx="-5.5" cy="-29" r="3" fill={c.secondary} />
          </>
        ) : (
          <>
            <path
              d="M 2,8 C -15,3 -22,-11 -13,-22"
              fill="none"
              stroke={ink}
              strokeWidth={11}
              strokeLinecap="round"
            />
            <path
              d="M 2,8 C -15,3 -22,-11 -13,-22"
              fill="none"
              stroke={c.body}
              strokeWidth={6.5}
              strokeLinecap="round"
            />
          </>
        )}
      </g>

      {/* === ROUNDED LEGS & SHOES === */}
      {inst !== 'drums' && (
        <g>
          <rect x="-17" y="34" width="12.5" height="32" rx="6.2" fill={c.body} stroke={ink} strokeWidth={strokeW} />
          <rect x="4.5" y="34" width="12.5" height="32" rx="6.2" fill={c.body} stroke={ink} strokeWidth={strokeW} />
          {/* Rounded shoes */}
          <rect x="-21" y="60" width="19" height="9" rx="4.5" fill={ink} />
          <rect x="2" y="60" width="19" height="9" rx="4.5" fill={ink} />
          <ellipse cx="-14" cy="63" rx="3" ry="1.2" fill="#FAF6EE" opacity="0.35" />
          <ellipse cx="14" cy="63" rx="3" ry="1.2" fill="#FAF6EE" opacity="0.35" />
        </g>
      )}

      {/* === ANIMATED ROUNDED TORSO + OUTFIT + HEAD === */}
      <g ref={setRef('torsoG')} transform={`rotate(${slot.baseTilt})`}>
        {/* Base rounded body */}
        <path d={TORSO_PATH} fill={shirtPrimary} />

        {/* Clipped distinctive Bauhaus outfits */}
        <g clipPath={`url(#${torsoClipId})`}>
          {outfit === 'stripes' && (
            <>
              <rect x="-30" y="-4" width="60" height="7" fill={badgeColor} opacity="0.85" />
              <rect x="-30" y="9" width="60" height="7" fill="#171717" opacity="0.85" />
              <rect x="-30" y="22" width="60" height="7" fill="#DFA31A" opacity="0.9" />
            </>
          )}
          {outfit === 'overalls' && (
            <>
              <rect x="-30" y="-18" width="60" height="62" fill="#FAF6EE" />
              {/* Overalls bib & straps */}
              <rect x="-15" y="-16" width="6.5" height="22" rx="2" fill="#1B4FA0" stroke={ink} strokeWidth={1.6} />
              <rect x="8.5" y="-16" width="6.5" height="22" rx="2" fill="#1B4FA0" stroke={ink} strokeWidth={1.6} />
              <path d="M -28,6 L 28,6 L 28,44 L -28,44 Z" fill="#1B4FA0" stroke={ink} strokeWidth={1.8} />
              <rect x="-12" y="12" width="24" height="14" rx="5" fill="#235CB8" stroke={ink} strokeWidth={1.5} />
              {/* Brass buttons */}
              <circle cx="-11.5" cy="9" r="2.6" fill="#DFA31A" stroke={ink} strokeWidth={1.2} />
              <circle cx="11.5" cy="9" r="2.6" fill="#DFA31A" stroke={ink} strokeWidth={1.2} />
            </>
          )}
          {outfit === 'cardigan' && (
            <>
              <rect x="-30" y="-18" width="60" height="62" fill={shirtPrimary} />
              {/* Cream inner V-tee */}
              <path d="M -11,-17 L 0,10 L 11,-17 Z" fill="#FAF6EE" stroke={ink} strokeWidth={1.7} />
              <line x1="0" y1="10" x2="0" y2="42" stroke={ink} strokeWidth={1.8} />
              {/* Cute round cardigan buttons */}
              <circle cx="-4.5" cy="17" r="2.2" fill={badgeColor} />
              <circle cx="-4.5" cy="26" r="2.2" fill="#DFA31A" />
              <circle cx="-4.5" cy="35" r="2.2" fill={badgeColor} />
            </>
          )}
          {outfit === 'sweater' && (
            <>
              {/* Cozy ribbed collar + Bauhaus geometric chest emblem */}
              <path d="M -12,-17 Q 0,-7 12,-17" fill="none" stroke={ink} strokeWidth={2.4} />
              <circle cx="-7" cy="12" r="6" fill={badgeColor} />
              <polygon points="4,18 14,18 9,7" fill="#DFA31A" />
              <rect x="-28" y="33" width="56" height="9" fill={ink} opacity="0.14" />
            </>
          )}
        </g>

        {/* Crisp Rounded Torso Outline */}
        <path d={TORSO_PATH} fill="none" stroke={ink} strokeWidth={strokeW} strokeLinejoin="round" />

        {/* Head */}
        <g ref={setRef('headG')} transform="translate(0, -34)">
          <BauhausHeadSvg
            species={character.species}
            coat={character.coat}
            eyeStyle={character.eyeStyle}
            accessory={character.accessory}
            accentColor={accentColor}
          />
        </g>

        {/* === INSTRUMENT: BRASS / HORN === */}
        {inst === 'brass' && (
          <g>
            {/* Rounded arm holding horn */}
            <path
              d="M 14,-2 Q 30,-8 49,-21"
              fill="none"
              stroke={ink}
              strokeWidth={9}
              strokeLinecap="round"
            />
            <path
              d="M 14,-2 Q 30,-8 49,-21"
              fill="none"
              stroke={c.body}
              strokeWidth={4.6}
              strokeLinecap="round"
            />

            <g ref={setRef('instrumentBodyG')} transform="translate(22, -28) rotate(-14)">
              {/* Mouthpiece & main tube */}
              <rect x="-4" y="-3.5" width="44" height="7" rx="3.5" fill="#FAF6EE" stroke={ink} strokeWidth={2} />
              {/* Rounded valve block */}
              <rect x="14" y="-9.5" width="15" height="15" rx="4" fill="#DFA31A" stroke={ink} strokeWidth={2} />
              <line x1="18" y1="-13.5" x2="18" y2="-9.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
              <line x1="21.5" y1="-13.5" x2="21.5" y2="-9.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
              <line x1="25" y1="-13.5" x2="25" y2="-9.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" />
              {/* Curvy flared bell (flashes in accentColor on play!) */}
              <path
                ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
                d="M 38,-4 Q 50,-7 61,-16 C 63,-16 63,16 61,16 Q 50,7 38,4 Z"
                fill="#E8E1D1"
                stroke={ink}
                strokeWidth={2.2}
                strokeLinejoin="round"
              />
              {/* Sound Burst Rays */}
              <g ref={setRef('soundWavesG')} opacity="0">
                <line x1="68" y1="-11" x2="79" y2="-16" stroke={accentColor} strokeWidth={3.2} strokeLinecap="round" />
                <line x1="69" y1="0" x2="82" y2="0" stroke={accentColor} strokeWidth={3.2} strokeLinecap="round" />
                <line x1="68" y1="11" x2="79" y2="16" stroke={accentColor} strokeWidth={3.2} strokeLinecap="round" />
              </g>
            </g>
          </g>
        )}

        {/* === INSTRUMENT: BASS === */}
        {inst === 'bass' && (
          <g ref={setRef('instrumentBodyG')} transform="translate(8, 12)">
            {/* Guitar strap */}
            <line x1="-14" y1="-22" x2="16" y2="16" stroke={ink} strokeWidth={4.2} strokeLinecap="round" />
            {/* Neck */}
            <g transform="rotate(-28)">
              <rect x="0" y="-5" width="74" height="10" rx="4" fill="#E8DFCE" stroke={ink} strokeWidth={2.2} />
              {/* Rounded Headstock */}
              <rect x="70" y="-9" width="20" height="16" rx="6" fill={ink} />
              <circle cx="76" cy="-10.5" r="2.3" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              <circle cx="81.5" cy="-11" r="2.3" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              <circle cx="87" cy="-10.5" r="2.3" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              {/* Curvy Bass Body */}
              <path
                ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
                d="M -34,-17 C -22,-20 -6,-15 4,-14 C 14,-12 13,-4 11,1 C 14,10 10,18 -4,19 C -16,20 -26,22 -36,19 C -49,15 -50,-13 -34,-17 Z"
                fill="#DDD6C7"
                stroke={ink}
                strokeWidth={2.4}
              />
              {/* Pickguard */}
              <circle cx="-16" cy="2" r="9.5" fill="#FAF6EE" stroke={ink} strokeWidth={1.8} />
              <rect x="-12" y="-3.5" width="12" height="10" rx="4" fill={ink} />
              {/* Strings */}
              <line x1="-26" y1="-2" x2="72" y2="-2" stroke={ink} strokeWidth={0.9} opacity="0.7" />
              <line x1="-26" y1="2" x2="72" y2="2" stroke={ink} strokeWidth={0.9} opacity="0.7" />
            </g>
            {/* Chubby Fretting & Plucking Paws */}
            <g ref={setRef('leftPawG')} transform="translate(32, -16)">
              <circle cx="0" cy="0" r="7.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
            </g>
            <g ref={setRef('rightPawG')} transform="translate(-14, 14)">
              <circle cx="0" cy="0" r="7.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
            </g>
          </g>
        )}

        {/* === INSTRUMENT: GUITAR (Acoustic / Electric Hollow-body) === */}
        {inst === 'guitar' && (
          <g ref={setRef('instrumentBodyG')} transform="translate(6, 13)">
            <line x1="-15" y1="-22" x2="15" y2="16" stroke={ink} strokeWidth={3.8} strokeLinecap="round" />
            <g transform="rotate(-22)">
              {/* Shorter 6-string guitar neck */}
              <rect x="6" y="-4.5" width="58" height="9" rx="3.5" fill="#E8DFCE" stroke={ink} strokeWidth={2.1} />
              {/* Rounded guitar headstock */}
              <rect x="61" y="-7.5" width="16" height="15" rx="5" fill="#3B2B22" stroke={ink} strokeWidth={2} />
              <circle cx="65" cy="-9" r="1.8" fill="#DFA31A" />
              <circle cx="70" cy="-9" r="1.8" fill="#DFA31A" />
              <circle cx="75" cy="-9" r="1.8" fill="#DFA31A" />
              <circle cx="65" cy="9" r="1.8" fill="#DFA31A" />
              <circle cx="70" cy="9" r="1.8" fill="#DFA31A" />
              <circle cx="75" cy="9" r="1.8" fill="#DFA31A" />
              {/* Classic figure-8 warm guitar body */}
              <path
                ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
                d="M -30,-19 C -19,-21 -12,-11 -5,-12 C 4,-14 14,-11 14,0 C 14,11 4,14 -5,12 C -12,11 -19,21 -30,19 C -45,16 -45,-16 -30,-19 Z"
                fill="#D97A42"
                stroke={ink}
                strokeWidth={2.3}
              />
              {/* Sound hole & cream Bauhaus rosette */}
              <circle cx="-6" cy="0" r="8.5" fill="#FAF6EE" stroke={ink} strokeWidth={1.5} />
              <circle cx="-6" cy="0" r="6" fill={ink} />
              {/* Bridge */}
              <rect x="-26" y="-6.5" width="4.5" height="13" rx="2" fill={ink} />
              {/* Strings */}
              <line x1="-22" y1="-2.2" x2="61" y2="-2.2" stroke="#FAF6EE" strokeWidth={0.9} opacity="0.75" />
              <line x1="-22" y1="0" x2="61" y2="0" stroke="#FAF6EE" strokeWidth={0.9} opacity="0.75" />
              <line x1="-22" y1="2.2" x2="61" y2="2.2" stroke="#FAF6EE" strokeWidth={0.9} opacity="0.75" />
            </g>
            {/* Fretting paw (left) & strumming paw (right) */}
            <g ref={setRef('leftPawG')} transform="translate(30, -11)">
              <circle cx="0" cy="0" r="7" fill={c.body} stroke={ink} strokeWidth={2.1} />
            </g>
            <g ref={setRef('rightPawG')} transform="translate(-8, 12)">
              <circle cx="0" cy="0" r="7.2" fill={c.body} stroke={ink} strokeWidth={2.1} />
            </g>
          </g>
        )}

        {/* === INSTRUMENT: VIOLIN / VIOLA === */}
        {inst === 'violin' && (
          <g>
            <g ref={setRef('instrumentBodyG')} transform="translate(-14, -10) rotate(-18)">
              {/* Slender violin neck & scroll extending left */}
              <rect x="-44" y="-3" width="32" height="6" rx="2.5" fill="#3B291E" stroke={ink} strokeWidth={1.8} />
              <circle cx="-46" cy="0" r="4.5" fill="#B56532" stroke={ink} strokeWidth={1.8} />
              {/* Curved figure-8 violin body tucked under chin */}
              <path
                ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
                d="M -14,-11 C -6,-13 -2,-6 4,-7 C 11,-9 20,-13 25,-8 C 30,-2 30,2 25,8 C 20,13 11,9 4,7 C -2,6 -6,13 -14,11 C -21,9 -21,-9 -14,-11 Z"
                fill="#C96F36"
                stroke={ink}
                strokeWidth={2.2}
              />
              {/* Chinrest, bridge & F-holes */}
              <ellipse cx="20" cy="4" rx="6" ry="3.5" fill={ink} />
              <rect x="2" y="-5" width="2.4" height="10" rx="1" fill="#FAF6EE" />
              <path d="M -5,-5 Q -2,-2 -5,0 M -5,5 Q -2,2 -5,0" fill="none" stroke={ink} strokeWidth={1.2} />
              {/* Left paw supporting violin neck */}
              <g ref={setRef('leftPawG')} transform="translate(-26, 3)">
                <circle cx="0" cy="0" r="6.5" fill={c.body} stroke={ink} strokeWidth={2} />
              </g>
            </g>
            {/* Animated Violin Bow sweeping across strings */}
            <g ref={setRef('bowG')} transform="translate(-6, -6) rotate(48)">
              <line x1="-34" y1="0" x2="36" y2="0" stroke="#7A3E1E" strokeWidth={3} strokeLinecap="round" />
              <line x1="-30" y1="2.8" x2="32" y2="2.8" stroke="#FAF6EE" strokeWidth={1.4} />
              <rect x="28" y="-1" width="7" height="4.5" rx="1.5" fill={ink} />
              {/* Right paw holding bow frog */}
              <circle cx="32" cy="1" r="6.8" fill={c.body} stroke={ink} strokeWidth={2} />
            </g>
          </g>
        )}

        {/* === INSTRUMENT: SAXOPHONE (Golden J-curve) === */}
        {inst === 'sax' && (
          <g>
            {/* Arms cradling sax */}
            <path d="M 10,0 Q 24,10 34,2" fill="none" stroke={ink} strokeWidth={8.5} strokeLinecap="round" />
            <path d="M 10,0 Q 24,10 34,2" fill="none" stroke={c.body} strokeWidth={4.2} strokeLinecap="round" />
            <g ref={setRef('instrumentBodyG')} transform="translate(8, -20)">
              {/* Mouthpiece & curved neck */}
              <path d="M 0,-3 Q 14,-8 18,4 L 22,30 C 24,42 40,42 42,26 L 44,12" fill="none" stroke={ink} strokeWidth={10.5} strokeLinecap="round" strokeLinejoin="round" />
              <path d="M 0,-3 Q 14,-8 18,4 L 22,30 C 24,42 40,42 42,26 L 44,12" fill="none" stroke="#E5B031" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
              {/* Pearl key buttons */}
              <circle cx="19" cy="10" r="2.2" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              <circle cx="20.5" cy="17" r="2.2" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              <circle cx="22" cy="24" r="2.2" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
              {/* Upturned flared bell (flashes in accentColor!) */}
              <path
                ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
                d="M 38,14 Q 36,4 30,0 L 58,2 Q 52,6 49,14 Z"
                fill="#E5B031"
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              {/* Upward jazz sound rays */}
              <g ref={setRef('soundWavesG')} opacity="0">
                <line x1="36" y1="-6" x2="31" y2="-16" stroke={accentColor} strokeWidth={3} strokeLinecap="round" />
                <line x1="45" y1="-8" x2="46" y2="-19" stroke={accentColor} strokeWidth={3} strokeLinecap="round" />
                <line x1="54" y1="-5" x2="61" y2="-14" stroke={accentColor} strokeWidth={3} strokeLinecap="round" />
              </g>
            </g>
          </g>
        )}

        {/* === INSTRUMENT: WOODWIND (Concert Flute) === */}
        {inst === 'woodwind' && (
          <g>
            <g ref={setRef('instrumentBodyG')} transform="translate(4, -22) rotate(6)">
              {/* Sleek silver transverse flute */}
              <rect
                ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
                x="-12"
                y="-3.2"
                width="74"
                height="6.4"
                rx="3.2"
                fill="#E8EDF2"
                stroke={ink}
                strokeWidth={2}
              />
              {/* Key pads */}
              {[12, 20, 28, 38, 46, 54].map((kx) => (
                <circle key={kx} cx={kx} cy="-2.2" r="2.2" fill="#FAF6EE" stroke={ink} strokeWidth={1.1} />
              ))}
              {/* Graceful paws holding flute */}
              <g ref={setRef('leftPawG')} transform="translate(18, 4)">
                <circle cx="0" cy="0" r="6" fill={c.body} stroke={ink} strokeWidth={2} />
              </g>
              <g ref={setRef('rightPawG')} transform="translate(44, 4)">
                <circle cx="0" cy="0" r="6" fill={c.body} stroke={ink} strokeWidth={2} />
              </g>
              {/* Soft airy shimmer lines */}
              <g ref={setRef('soundWavesG')} opacity="0">
                <path d="M 66,-6 Q 73,-9 78,-5" fill="none" stroke={accentColor} strokeWidth={2.5} strokeLinecap="round" />
                <path d="M 67,1 Q 75,0 81,2" fill="none" stroke={accentColor} strokeWidth={2.5} strokeLinecap="round" />
                <path d="M 66,7 Q 73,10 78,7" fill="none" stroke={accentColor} strokeWidth={2.5} strokeLinecap="round" />
              </g>
            </g>
          </g>
        )}

        {/* === INSTRUMENT: PERCUSSION (Tambourine & Maraca) === */}
        {inst === 'percussion' && (
          <g>
            {/* Left paw shaking Bauhaus maraca */}
            <g ref={setRef('leftPawG')} transform="translate(-32, -4)">
              <line x1="0" y1="0" x2="-12" y2="-16" stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
              <ellipse cx="-16" cy="-22" rx="9" ry="11" transform="rotate(-32 -16 -22)" fill="#1B4FA0" stroke={ink} strokeWidth={2.1} />
              <path d="M -22,-20 L -10,-25" stroke="#DFA31A" strokeWidth={2.6} />
              <circle cx="0" cy="0" r="6.8" fill={c.body} stroke={ink} strokeWidth={2.1} />
            </g>
            {/* Right paw shaking Tambourine */}
            <g ref={setRef('rightPawG')} transform="translate(34, -6)">
              <circle cx="10" cy="-12" r="18" fill="#FAF6EE" stroke={ink} strokeWidth={2.4} />
              <circle
                ref={setRef('instrumentAccent') as React.Ref<SVGCircleElement>}
                cx="10"
                cy="-12"
                r="13"
                fill="#E8DFCE"
                stroke={ink}
                strokeWidth={1.6}
              />
              {/* Golden jingle pairs around rim */}
              {[0, 60, 120, 180, 240, 300].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                return (
                  <circle
                    key={deg}
                    cx={10 + Math.cos(rad) * 16.5}
                    cy={-12 + Math.sin(rad) * 16.5}
                    r="3.2"
                    fill="#DFA31A"
                    stroke={ink}
                    strokeWidth={1.2}
                  />
                );
              })}
              <circle cx="0" cy="0" r="6.8" fill={c.body} stroke={ink} strokeWidth={2.1} />
              <g ref={setRef('soundWavesG')} opacity="0">
                <line x1="28" y1="-26" x2="36" y2="-32" stroke={accentColor} strokeWidth={2.6} strokeLinecap="round" />
                <line x1="32" y1="-12" x2="41" y2="-12" stroke={accentColor} strokeWidth={2.6} strokeLinecap="round" />
                <line x1="28" y1="2" x2="36" y2="8" stroke={accentColor} strokeWidth={2.6} strokeLinecap="round" />
              </g>
            </g>
          </g>
        )}

        {/* === VOCAL SINGING MOUTH OVERLAY (scales open when singing!) === */}
        {inst === 'vocal' && (
          <ellipse
            ref={setRef('vocalMouth')}
            cx="0"
            cy="-23"
            rx="5.2"
            ry="0.2"
            fill="#8F2828"
            stroke={ink}
            strokeWidth={1.6}
            opacity="0"
          />
        )}
      </g>

      {/* === INSTRUMENT: VOCAL MICROPHONE STAND === */}
      {inst === 'vocal' && (
        <g transform="translate(26, -2)">
          {/* Weighted round mic base & slim stand */}
          <ellipse cx="4" cy="67" rx="16" ry="4.5" fill={ink} />
          <line x1="4" y1="-14" x2="4" y2="66" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
          {/* Angled vintage studio mic head */}
          <g ref={setRef('instrumentBodyG')} transform="translate(4, -20) rotate(-26)">
            <rect x="-4" y="4" width="8" height="10" rx="3" fill={ink} />
            <rect
              ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
              x="-8.5"
              y="-15"
              width="17"
              height="21"
              rx="8.5"
              fill="#EAE4D7"
              stroke={ink}
              strokeWidth={2.2}
            />
            {/* Chrome grill lines */}
            <line x1="-6" y1="-9" x2="6" y2="-9" stroke={ink} strokeWidth={1.5} />
            <line x1="-7" y1="-5" x2="7" y2="-5" stroke={ink} strokeWidth={1.5} />
            <line x1="-6" y1="-1" x2="6" y2="-1" stroke={ink} strokeWidth={1.5} />
            {/* Expanding singing sound arcs */}
            <g ref={setRef('soundWavesG')} opacity="0">
              <path d="M 13,-10 A 10,10 0 0 1 13,2" fill="none" stroke={accentColor} strokeWidth={2.6} strokeLinecap="round" />
              <path d="M 19,-15 A 16,16 0 0 1 19,7" fill="none" stroke={accentColor} strokeWidth={2.4} strokeLinecap="round" opacity="0.7" />
            </g>
          </g>
          {/* Cute paw holding mic stand */}
          <g ref={setRef('rightPawG')} transform="translate(-4, 4)">
            <circle cx="0" cy="0" r="7" fill={c.body} stroke={ink} strokeWidth={2.1} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: CELLO (Upright Classical Cello) === */}
      {inst === 'cello' && (
        <g transform="translate(4, 4)">
          <g ref={setRef('instrumentBodyG')}>
            {/* Metallic endpin resting on stage */}
            <line x1="0" y1="42" x2="0" y2="64" stroke={ink} strokeWidth={3} strokeLinecap="round" />
            {/* Tall neck & scroll rising beside left cheek */}
            <rect x="-4" y="-44" width="8" height="44" rx="3" fill="#3B291E" stroke={ink} strokeWidth={2} />
            <circle cx="0" cy="-47" r="5.5" fill="#B5602C" stroke={ink} strokeWidth={2} />
            <line x1="-8" y1="-41" x2="8" y2="-41" stroke={ink} strokeWidth={2} strokeLinecap="round" />
            {/* Warm resonant figure-8 upright cello body */}
            <path
              ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
              d="M -17,-6 C -21,4 -11,8 -13,15 C -24,20 -25,44 -10,47 L 10,47 C 25,44 24,20 13,15 C 11,8 21,4 17,-6 C 12,-14 -12,-14 -17,-6 Z"
              fill="#C46630"
              stroke={ink}
              strokeWidth={2.4}
            />
            {/* Tailpiece, bridge & strings */}
            <polygon points="-4,45 4,45 5,31 -5,31" fill={ink} />
            <rect x="-8" y="21" width="16" height="3.2" rx="1.5" fill="#FAF6EE" stroke={ink} strokeWidth={1} />
            <line x1="-2" y1="-40" x2="-2" y2="31" stroke="#FAF6EE" strokeWidth={0.9} opacity="0.7" />
            <line x1="2" y1="-40" x2="2" y2="31" stroke="#FAF6EE" strokeWidth={0.9} opacity="0.7" />
            {/* Left fretting paw moving along fingerboard */}
            <g ref={setRef('leftPawG')} transform="translate(-8, -22)">
              <circle cx="0" cy="0" r="6.8" fill={c.body} stroke={ink} strokeWidth={2.1} />
            </g>
          </g>
          {/* Animated Wide Horizontal Cello Bow */}
          <g ref={setRef('bowG')} transform="translate(8, 17) rotate(-8)">
            <line x1="-38" y1="0" x2="38" y2="0" stroke="#6E3519" strokeWidth={3.2} strokeLinecap="round" />
            <line x1="-34" y1="3" x2="34" y2="3" stroke="#FAF6EE" strokeWidth={1.5} />
            <rect x="28" y="-1" width="8" height="5" rx="1.5" fill={ink} />
            <circle cx="33" cy="1" r="7" fill={c.body} stroke={ink} strokeWidth={2.1} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: SYNTH / DJ LAUNCHPAD CONSOLE === */}
      {inst === 'synth' && (
        <g transform="translate(0, 14)">
          {/* Sleek angled studio stand */}
          <line x1="-44" y1="26" x2="-48" y2="56" stroke={ink} strokeWidth={4.2} strokeLinecap="round" />
          <line x1="44" y1="26" x2="48" y2="56" stroke={ink} strokeWidth={4.2} strokeLinecap="round" />
          <line x1="-46" y1="42" x2="46" y2="42" stroke={ink} strokeWidth={3} />
          {/* Dark Bauhaus DJ / Synth deck chassis */}
          <rect
            ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
            x="-60"
            y="-4"
            width="120"
            height="32"
            rx="8"
            fill="#282A33"
            stroke={ink}
            strokeWidth={2.4}
          />
          {/* Left twin filter knobs */}
          <circle cx="-46" cy="6" r="5.5" fill="#FAF6EE" stroke={ink} strokeWidth={1.6} />
          <line x1="-46" y1="6" x2="-43" y2="2" stroke={accentColor} strokeWidth={2} strokeLinecap="round" />
          <circle cx="-46" cy="19" r="5.5" fill="#DFA31A" stroke={ink} strokeWidth={1.6} />
          <line x1="-46" y1="19" x2="-42" y2="17" stroke={ink} strokeWidth={2} strokeLinecap="round" />
          {/* Center 2x4 RGB Launchpad Grid */}
          {[-30, -14, 2, 18].map((px) => (
            <React.Fragment key={px}>
              <rect x={px} y="1" width="12" height="9.5" rx="2.5" fill="#464A58" stroke={ink} strokeWidth={1.3} />
              <rect x={px} y="13.5" width="12" height="9.5" rx="2.5" fill="#464A58" stroke={ink} strokeWidth={1.3} />
            </React.Fragment>
          ))}
          {/* Active glowing pad highlight */}
          <rect
            ref={setRef('keyHighlight')}
            x="-14"
            y="1"
            width="12"
            height="22"
            rx="3"
            fill={accentColor}
            opacity="0"
          />
          {/* Right DJ fader tracks */}
          <line x1="40" y1="3" x2="40" y2="22" stroke="#FAF6EE" strokeWidth={2.2} strokeLinecap="round" />
          <rect x="36.5" y="9" width="7" height="4.5" rx="1.5" fill="#E04328" stroke={ink} strokeWidth={1.2} />
          <line x1="50" y1="3" x2="50" y2="22" stroke="#FAF6EE" strokeWidth={2.2} strokeLinecap="round" />
          <rect x="46.5" y="14" width="7" height="4.5" rx="1.5" fill="#1B4FA0" stroke={ink} strokeWidth={1.2} />
          {/* Bouncing DJ paws */}
          <g ref={setRef('leftPawG')} transform="translate(-20, 0)">
            <rect x="-6.5" y="-8" width="13" height="14" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
          <g ref={setRef('rightPawG')} transform="translate(20, 0)">
            <rect x="-6.5" y="-8" width="13" height="14" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: HARP (Golden Concert Harp) === */}
      {inst === 'harp' && (
        <g transform="translate(18, 6)">
          {/* Pedestal base */}
          <rect x="-24" y="54" width="44" height="9" rx="4.5" fill="#C98D26" stroke={ink} strokeWidth={2.1} />
          {/* Shimmering Harp Strings */}
          {[-14, -9, -4, 1, 6, 11, 16].map((sx, idx) => (
            <line
              key={sx}
              x1={sx}
              y1={-28 + idx * 4.2}
              x2={sx}
              y2={52 - (6 - idx) * 5.2}
              stroke="#FAF6EE"
              strokeWidth={1.3}
              opacity="0.9"
            />
          ))}
          {/* Active plucked string glow bar */}
          <rect
            ref={setRef('keyHighlight')}
            x="0"
            y="-20"
            width="4.5"
            height="58"
            rx="2.2"
            fill={accentColor}
            opacity="0"
          />
          {/* Sculpted Golden Frame (Pillar, Curved Neck, Diagonal Soundboard) */}
          <path
            ref={setRef('instrumentAccent') as React.Ref<SVGPathElement>}
            d="M 22,-36 L 22,56 L 14,56 L 14,-28 C 4,-22 -8,-24 -20,-12 L -20,56 L -28,56 L -28,-14 C -14,-32 4,-30 15,-39 C 19,-42 22,-40 22,-36 Z"
            fill="#E2AB34"
            stroke={ink}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          {/* Diagonal soundboard */}
          <path d="M -24,54 L 18,10 L 18,22 L -16,56 Z" fill="#C98D26" stroke={ink} strokeWidth={2} />
          {/* Gliding harp paws */}
          <g ref={setRef('leftPawG')} transform="translate(-8, 4)">
            <circle cx="0" cy="0" r="6.5" fill={c.body} stroke={ink} strokeWidth={2} />
          </g>
          <g ref={setRef('rightPawG')} transform="translate(8, 12)">
            <circle cx="0" cy="0" r="6.5" fill={c.body} stroke={ink} strokeWidth={2} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: KEYS (Synth Stand in Front of Player) === */}
      {inst === 'keys' && (
        <g transform="translate(0, 14)">
          <line x1="-38" y1="22" x2="36" y2="56" stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
          <line x1="38" y1="22" x2="-36" y2="56" stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
          {/* Rounded Synth Chassis */}
          <rect
            ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
            x="-60"
            y="-4"
            width="120"
            height="29"
            rx="8"
            fill="#242322"
            stroke={ink}
            strokeWidth={2.4}
          />
          <rect x="-53" y="3" width="106" height="15" rx="3" fill="#FAF6EE" stroke={ink} strokeWidth={1.6} />
          <rect
            ref={setRef('keyHighlight')}
            x="-10"
            y="3"
            width="14"
            height="15"
            rx="2"
            fill={accentColor}
            opacity="0"
          />
          {[-46, -36, -18, -8, 2, 20, 30, 42].map((kx) => (
            <rect key={kx} x={kx} y="3" width="5.5" height="9" rx="1.5" fill={ink} />
          ))}
          {/* Chubby paws */}
          <g ref={setRef('leftPawG')} transform="translate(-24, 2)">
            <rect x="-6.5" y="-8" width="13" height="14.5" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
          <g ref={setRef('rightPawG')} transform="translate(22, 2)">
            <rect x="-6.5" y="-8" width="13" height="14.5" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: ELECTRIC PIANO === */}
      {inst === 'epiano' && (
        <g transform="translate(0, 12)">
          <rect x="-54" y="24" width="7.5" height="36" rx="3.5" fill={ink} />
          <rect x="46.5" y="24" width="7.5" height="36" rx="3.5" fill={ink} />
          <rect
            ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
            x="-64"
            y="-4"
            width="128"
            height="34"
            rx="9"
            fill="#EAE3D3"
            stroke={ink}
            strokeWidth={2.4}
          />
          <rect x="-62" y="21" width="124" height="7" rx="3.5" fill="#2A2927" />
          <rect x="-56" y="2" width="112" height="16" rx="3" fill="#FAF6EE" stroke={ink} strokeWidth={1.8} />
          <rect
            ref={setRef('keyHighlight')}
            x="0"
            y="2"
            width="16"
            height="16"
            rx="2"
            fill={accentColor}
            opacity="0"
          />
          {[-48, -38, -20, -10, 0, 18, 28, 38].map((kx) => (
            <rect key={kx} x={kx} y="2" width="5.5" height="9.5" rx="1.5" fill={ink} />
          ))}
          <g ref={setRef('leftPawG')} transform="translate(-22, 0)">
            <rect x="-6.5" y="-9" width="13" height="14.5" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
          <g ref={setRef('rightPawG')} transform="translate(22, 0)">
            <rect x="-6.5" y="-9" width="13" height="14.5" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: VIBRAPHONE === */}
      {inst === 'vibraphone' && (
        <g transform="translate(0, 14)">
          <line x1="-55" y1="6" x2="-55" y2="54" stroke={ink} strokeWidth={3.8} strokeLinecap="round" />
          <line x1="55" y1="6" x2="55" y2="54" stroke={ink} strokeWidth={3.8} strokeLinecap="round" />
          <circle cx="-55" cy="54" r="4" fill={ink} />
          <circle cx="55" cy="54" r="4" fill={ink} />
          {Array.from({ length: 11 }).map((_, idx) => {
            const bx = -48 + idx * 9.6;
            const pipeH = 38 - idx * 1.4;
            return (
              <rect
                key={idx}
                x={bx}
                y={6}
                width="6"
                height={pipeH}
                rx="3"
                fill="#CFC8B8"
                stroke={ink}
                strokeWidth={1.3}
              />
            );
          })}
          <rect
            ref={setRef('instrumentAccent') as React.Ref<SVGRectElement>}
            x="-60"
            y="-4"
            width="120"
            height="13"
            rx="6"
            fill="#FAF6EE"
            stroke={ink}
            strokeWidth={2.2}
          />
          <rect
            ref={setRef('keyHighlight')}
            x="-6"
            y="-4"
            width="12"
            height="13"
            rx="4"
            fill={accentColor}
            opacity="0"
          />
          <g ref={setRef('leftPawG')} transform="translate(-22, -6)">
            <line x1="0" y1="-16" x2="0" y2="4" stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
            <circle cx="0" cy="4" r="5.5" fill={accentColor} stroke={ink} strokeWidth={1.8} />
          </g>
          <g ref={setRef('rightPawG')} transform="translate(22, -6)">
            <line x1="0" y1="-16" x2="0" y2="4" stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
            <circle cx="0" cy="4" r="5.5" fill={accentColor} stroke={ink} strokeWidth={1.8} />
          </g>
        </g>
      )}

      {/* === INSTRUMENT: FULL BAUHAUS DRUM KIT === */}
      {inst === 'drums' && (
        <g transform="translate(0, 12)">
          <rect x="-46" y="24" width="13" height="34" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          <rect x="33" y="24" width="13" height="34" rx="6.5" fill={c.body} stroke={ink} strokeWidth={2.2} />
          <rect x="-53" y="53" width="23" height="9" rx="4.5" fill={ink} />
          <rect x="30" y="53" width="23" height="9" rx="4.5" fill={ink} />

          {/* Hi-Hat Stand */}
          <line x1="-78" y1="-18" x2="-78" y2="58" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
          <line x1="-88" y1="58" x2="-68" y2="58" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
          <g ref={setRef('hhG')} transform="translate(-78, -14)">
            <path d="M -25,0 Q 0,-8 25,0 Z" fill="#DFA31A" stroke={ink} strokeWidth={2} strokeLinejoin="round" />
            <line x1="-22" y1="3.5" x2="22" y2="3.5" stroke={ink} strokeWidth={2} strokeLinecap="round" />
          </g>

          {/* Crash/Ride Cymbal Stand */}
          <line x1="80" y1="-28" x2="80" y2="58" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
          <line x1="68" y1="58" x2="92" y2="58" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
          <g ref={setRef('cyG')} transform="translate(80, -24)">
            <path d="M -29,0 Q 0,-9 29,0 Z" fill="#DFA31A" stroke={ink} strokeWidth={2} strokeLinejoin="round" />
          </g>

          {/* Snare Drum */}
          <g ref={setRef('snareG')} transform="translate(-62, 20)">
            <line x1="0" y1="22" x2="0" y2="40" stroke={ink} strokeWidth={3} strokeLinecap="round" />
            <rect
              ref={setRef('snareFace')}
              x="-20"
              y="0"
              width="40"
              height="22"
              rx="5"
              fill="#FAF6EE"
              stroke={ink}
              strokeWidth={2.2}
            />
            <ellipse cx="0" cy="0" rx="20" ry="5" fill="#EAE3D3" stroke={ink} strokeWidth={2} />
          </g>

          {/* Rack Tom */}
          <g ref={setRef('tomG')} transform="translate(-22, -4)">
            <rect
              ref={setRef('tomFace')}
              x="-18"
              y="0"
              width="36"
              height="20"
              rx="5"
              fill="#DDD6C7"
              stroke={ink}
              strokeWidth={2.2}
            />
            <ellipse cx="0" cy="0" rx="18" ry="4.5" fill="#FAF6EE" stroke={ink} strokeWidth={2} />
          </g>

          {/* Floor Tom */}
          <g transform="translate(56, 18)">
            <rect x="-18" y="0" width="36" height="34" rx="5" fill="#EAE3D3" stroke={ink} strokeWidth={2.2} />
            <ellipse cx="0" cy="0" rx="18" ry="5" fill="#FAF6EE" stroke={ink} strokeWidth={2} />
          </g>

          {/* Center Kick Drum with Cute Paw Emblem */}
          <g ref={setRef('kickDrumG')} transform="translate(0, 32)">
            <circle cx="0" cy="0" r="35" fill={ink} />
            <circle
              ref={setRef('kickFace')}
              cx="0"
              cy="0"
              r="30"
              fill="#FAF6EE"
              stroke={ink}
              strokeWidth={2.2}
            />
            <g ref={setRef('kickPawG')} fill={accentColor}>
              <circle cx="-11" cy="-9" r="5" />
              <circle cx="0" cy="-14" r="5.4" />
              <circle cx="11" cy="-9" r="5" />
              <path d="M -11,5 Q 0,-4 11,5 C 14,15 -14,15 -11,5 Z" />
            </g>
          </g>

          {/* Drumsticks */}
          <g ref={setRef('leftStickG')} transform="translate(-26, -12)">
            <line x1="0" y1="0" x2="-36" y2="-10" stroke={ink} strokeWidth={3.6} strokeLinecap="round" />
            <circle cx="-37" cy="-10" r="3.4" fill={accentColor} />
          </g>
          <g ref={setRef('rightStickG')} transform="translate(26, -12)">
            <line x1="0" y1="0" x2="36" y2="-10" stroke={ink} strokeWidth={3.6} strokeLinecap="round" />
            <circle cx="37" cy="-10" r="3.4" fill={accentColor} />
          </g>

          {/* Rounded Comic Speech Bubble */}
          <g ref={setRef('bubbleG')} transform="translate(56, -78)" opacity="0">
            <rect x="-33" y="-16" width="66" height="25" rx="12" fill="#171717" />
            <polygon points="-15,8 -7,8 -17,16" fill="#171717" />
            <text
              ref={setRef('bubbleText')}
              x="0"
              y="0.5"
              textAnchor="middle"
              fill="#FAF6EE"
              fontSize="11"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              MEOW!
            </text>
          </g>
        </g>
      )}

      {/* Floating Borderless Theme-Colored Note Name */}
      <g ref={setRef('noteBadgeG')} transform="translate(0, -86)" opacity="0" pointerEvents="none">
        <text
          ref={setRef('noteBadgeText')}
          x="0"
          y="0"
          textAnchor="middle"
          fill={accentColor}
          fontSize="17"
          fontWeight="800"
          fontFamily="Jost, IBM Plex Mono, sans-serif"
          letterSpacing="-0.02em"
        >
          C4
        </text>
      </g>
    </g>
  );
});
