import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { faceFor } from "../logic";

/** Flat, friendly decoration. None of it carries information, so none of it is announced to a screen reader. */
const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const;

export function Face({ id, size = 40, coat = false }: { id: number; size?: number; coat?: boolean }) {
  const f = faceFor(id);
  return (
    <Svg viewBox="0 0 48 48" width={size} height={size} {...HIDDEN}>
      <Circle cx="24" cy="24" r="24" fill={f.bg} />
      {coat ? (
        <Path d="M6 48c2-10 10-14 18-14s16 4 18 14z" fill="#FFFFFF" stroke="#D6D9EA" />
      ) : (
        <Path d="M8 48c2-9 9-13 16-13s14 4 16 13z" fill="#7C83FD" />
      )}
      {f.style === "hijab" ? (
        <Path d="M10 26c0-12 6-18 14-18s14 6 14 18c0 10-6 18-14 18S10 36 10 26z" fill="#6D5BD0" />
      ) : null}
      {f.style === "long" ? <Path d="M10 22c0-10 6-14 14-14s14 4 14 14v18H10z" fill={f.hair} /> : null}
      <Ellipse cx="24" cy="25" rx="10" ry="11.5" fill={f.skin} />
      {f.style === "short" || f.style === "bun" ? (
        <Path d="M13 22c0-8 5-11 11-11s11 3 11 11c-3-4-8-6-11-6s-8 2-11 6z" fill={f.hair} />
      ) : null}
      {f.style === "bun" ? <Circle cx="24" cy="9" r="5" fill={f.hair} /> : null}
      {f.style === "long" ? <Path d="M13 22c0-7 5-10 11-10s11 3 11 10c-3-3-8-5-11-5s-8 2-11 5z" fill={f.hair} /> : null}
      <Circle cx="20" cy="26" r="1.6" fill="#2B2B3A" />
      <Circle cx="28" cy="26" r="1.6" fill="#2B2B3A" />
      <Path d="M20.5 31c1.2 1.4 5.8 1.4 7 0" stroke="#7A3B2E" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <Circle cx="17.5" cy="29.5" r="1.8" fill="#F4A3A3" opacity="0.5" />
      <Circle cx="30.5" cy="29.5" r="1.8" fill="#F4A3A3" opacity="0.5" />
    </Svg>
  );
}

export function Flame({ size = 22 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 32 32" width={size} height={size} {...HIDDEN}>
      <Path d="M16 2c1 6 8 9 8 18a8 8 0 0 1-16 0c0-4 2-6 3-8 1 3 3 3 3 1 0-3-1-6 2-11z" fill="#F97316" />
      <Path d="M16 14c2 3 5 5 5 9a5 5 0 0 1-10 0c0-3 3-5 5-9z" fill="#FBBF24" />
      <Circle cx="14" cy="23" r="1" fill="#7C2D12" />
      <Circle cx="18.5" cy="23" r="1" fill="#7C2D12" />
      <Path d="M14.5 25.5c1 .9 2.5.9 3.5 0" stroke="#7C2D12" strokeWidth="0.9" fill="none" strokeLinecap="round" />
    </Svg>
  );
}

export function Pill({ size = 72 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 96 96" width={size} height={size} {...HIDDEN}>
      <G rotation={-18} origin="48, 52">
        <Rect x="28" y="12" width="40" height="74" rx="20" fill="#C7D2FE" />
        <Path d="M28 50h40v16a20 20 0 0 1-20 20 20 20 0 0 1-20-20z" fill="#4F46E5" />
        <Circle cx="40" cy="44" r="4.2" fill="#FFFFFF" />
        <Circle cx="56" cy="44" r="4.2" fill="#FFFFFF" />
        <Circle cx="41" cy="45" r="2" fill="#1E1B4B" />
        <Circle cx="57" cy="45" r="2" fill="#1E1B4B" />
        <Path d="M43 56c2.5 3 7.5 3 10 0" stroke="#1E1B4B" strokeWidth="2" fill="none" strokeLinecap="round" />
        <Circle cx="35" cy="54" r="3" fill="#FB7185" opacity="0.5" />
        <Circle cx="61" cy="54" r="3" fill="#FB7185" opacity="0.5" />
      </G>
    </Svg>
  );
}

export function DoctorChar({ size = 80 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 96 96" width={size} height={size} {...HIDDEN}>
      <Circle cx="48" cy="48" r="46" fill="#FFE4EF" />
      <Path d="M14 92c3-18 16-26 34-26s31 8 34 26z" fill="#FFFFFF" stroke="#E9C5D6" />
      <Path d="M34 72c0 10 6 12 10 12" stroke="#9D1450" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <Circle cx="46" cy="84" r="3.4" fill="#9D1450" />
      <Circle cx="48" cy="17" r="8" fill="#3B2418" />
      <Ellipse cx="48" cy="42" rx="19" ry="21" fill="#F5D0B0" />
      <Path d="M28 38c0-13 8-19 20-19s20 6 20 19c-6-7-13-10-20-10s-14 3-20 10z" fill="#3B2418" />
      <Circle cx="41" cy="43" r="2.4" fill="#2B2B3A" />
      <Circle cx="55" cy="43" r="2.4" fill="#2B2B3A" />
      <Path d="M41 51c3.5 4 10.5 4 14 0" stroke="#7A3B2E" strokeWidth="2" fill="none" strokeLinecap="round" />
    </Svg>
  );
}

export function Gift({ size = 100 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 96 96" width={size} height={size} {...HIDDEN}>
      <Rect x="16" y="40" width="64" height="44" rx="8" fill="#6366F1" />
      <Rect x="44" y="40" width="8" height="44" fill="#FBBF24" />
      <Rect x="12" y="28" width="72" height="16" rx="6" fill="#818CF8" />
      <Rect x="44" y="28" width="8" height="16" fill="#FBBF24" />
      <Circle cx="38" cy="62" r="3" fill="#FFFFFF" />
      <Circle cx="58" cy="62" r="3" fill="#FFFFFF" />
      <Path d="M41 70c4 4 10 4 14 0" stroke="#FFFFFF" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </Svg>
  );
}
