import { useState } from 'react';

interface Props {
  name: string;
  photoUrl?: string;
  gender?: string;
  age?: number | null;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES = [
  'from-indigo-100 to-indigo-200 text-[#2b1d84]',
  'from-rose-100 to-rose-200 text-rose-800',
  'from-emerald-100 to-emerald-200 text-emerald-800',
  'from-amber-100 to-amber-200 text-amber-800',
  'from-sky-100 to-sky-200 text-sky-800'
];

function getRelevantPhotoUrl(name: string, gender?: string, age?: number | null): string {
  const hash = Math.abs(name.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));
  const isFemale = (gender || '').toLowerCase().startsWith('f');
  const folder = isFemale ? 'women' : 'men';
  // Pick age-appropriate portrait index range (0..99)
  const baseIdx = age && age >= 55 ? 60 + (hash % 30) : age && age <= 25 ? 1 + (hash % 25) : 25 + (hash % 35);
  return `https://randomuser.me/api/portraits/${folder}/${baseIdx}.jpg`;
}

export function PatientAvatar({ name, photoUrl, gender, age, size = 'md' }: Props) {
  const [imgError, setImgError] = useState(false);

  const sizeClass =
    size === 'sm' ? 'h-8 w-8 text-[11px]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-9 w-9 text-xs';

  const resolvedSrc = photoUrl || (!imgError ? getRelevantPhotoUrl(name, gender, age) : '');

  if (resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover border border-slate-200 shadow-2xs`}
      />
    );
  }

  const hash = name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = PALETTES[hash % PALETTES.length];
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className={`${sizeClass} shrink-0 rounded-full bg-gradient-to-br ${palette} flex items-center justify-center font-bold border border-white shadow-2xs`}
    >
      {initials || 'P'}
    </div>
  );
}
