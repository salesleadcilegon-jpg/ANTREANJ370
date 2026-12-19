import { useState } from 'react';
import { normalizePhotoUrl } from '../utils/photoUrl';

interface SmtAvatarProps {
  name: string;
  photoUrl?: string;
  employeeId: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  highlight?: boolean;
}

const AVATAR_PALETTES = [
  'from-[#233A2B] to-[#132118]',
  'from-[#2E4B38] to-[#18291E]',
  'from-[#3B5B45] to-[#1B2C21]',
  'from-[#493A2B] to-[#1C281F]',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getPalette(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

const SIZE_MAP = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export function SmtAvatar({
  name,
  photoUrl,
  employeeId,
  size = 'md',
  highlight = false,
}: SmtAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedUrl = normalizePhotoUrl(photoUrl);
  const showImage = Boolean(resolvedUrl && !imgFailed);
  const ringClass = highlight
    ? 'ring-2 ring-[#FF3B1A] ring-offset-2 ring-offset-[#16261B]'
    : 'ring-1 ring-[#EADBBF]/25';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-[#EADBBF] bg-gradient-to-br ${getPalette(employeeId)} ${SIZE_MAP[size]} ${ringClass}`}
    >
      {showImage ? (
        <img
          src={resolvedUrl}
          alt={`Foto profil ${name}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
    </div>
  );
}
