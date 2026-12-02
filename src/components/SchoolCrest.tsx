import React from 'react';

interface SchoolCrestProps {
  logoDataUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const SchoolCrest: React.FC<SchoolCrestProps> = ({ logoDataUrl, size = 'md' }) => {
  const dimensions =
    size === 'sm' ? 'h-10 w-10' : size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';

  if (logoDataUrl) {
    return (
      <div
        className={`${dimensions} shrink-0 overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200/80 flex items-center justify-center`}
      >
        <img
          src={logoDataUrl}
          alt="Logo SMP Negeri 1 Gegesik"
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dimensions} shrink-0 flex items-center justify-center rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200/80`}
      aria-label="Lambang SMP Negeri 1 Gegesik"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        {/* Outer Shield */}
        <path
          d="M32 4L56 12V31C56 45.2 45.6 55.6 32 60C18.4 55.6 8 45.2 8 31V12L32 4Z"
          fill="#1D4ED8"
          stroke="#F59E0B"
          strokeWidth="3"
        />
        {/* Inner Shield Accent */}
        <path
          d="M32 8.5L51.5 15V31C51.5 42.6 43 51.3 32 55.2C21 51.3 12.5 42.6 12.5 31V15L32 8.5Z"
          fill="#0F4C81"
        />
        {/* Star at Top */}
        <path
          d="M32 13L33.9 17.5L38.8 18L35.1 21.2L36.2 26L32 23.4L27.8 26L28.9 21.2L25.2 18L30.1 17.5L32 13Z"
          fill="#FBBF24"
        />
        {/* Open Book */}
        <path
          d="M19 32.5C23 30.5 28 31 32 33.5C36 31 41 30.5 45 32.5V43.5C41 41.8 36 42.3 32 44.5C28 42.3 23 41.8 19 43.5V32.5Z"
          fill="#FFFFFF"
        />
        <path d="M32 33.5V44.5" stroke="#1D4ED8" strokeWidth="1.5" />
        {/* Laurel / Academic Ribbon */}
        <path
          d="M22 48.5C25.5 50.5 28.5 51.5 32 51.5C35.5 51.5 38.5 50.5 42 48.5"
          stroke="#10B981"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
