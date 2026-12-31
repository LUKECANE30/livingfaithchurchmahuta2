import React from 'react';

interface LivingFaithLogoProps {
  className?: string;
  variant?: 'light' | 'dark' | 'color';
  size?: number | string;
}

export const LivingFaithLogo: React.FC<LivingFaithLogoProps> = ({
  className = 'w-10 h-10',
  variant = 'dark',
}) => {
  // variant 'light': white globe/shield for dark backgrounds
  // variant 'dark': black globe/shield for white backgrounds
  const globeColor = variant === 'light' ? '#FFFFFF' : '#111827';
  const flameColor = '#E51924';

  return (
    <svg
      viewBox="0 0 500 520"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-label="Living Faith Church Logo"
    >
      {/* Red Flame */}
      <g id="flame" fill={flameColor}>
        <path d="M84 195 C84 195 90 135 125 140 C140 142 145 155 150 170 C160 115 190 40 250 0 C265 65 270 120 285 105 C310 80 345 50 380 110 C395 136 390 175 410 160 C425 148 430 175 422 195 C380 180 330 170 250 170 C170 170 120 180 84 195 Z" />
        <path d="M86 195 C98 178 120 148 132 152 C146 156 148 178 160 175 C185 105 215 35 250 5 C260 55 268 118 288 108 C315 75 350 48 382 112 C395 138 392 170 412 162 C418 160 422 172 420 195 C370 174 320 164 250 164 C180 164 130 174 86 195 Z" fill="#EE2737" />
      </g>

      {/* Globe Outlines & Grid */}
      <g id="globe-grid" stroke={globeColor} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="250" cy="355" rx="230" ry="145" fill="none" />
        <path d="M28 355 Q250 395 472 355" fill="none" />
        <path d="M50 290 Q250 315 450 290" fill="none" strokeWidth="10" />
        <path d="M50 420 Q250 455 450 420" fill="none" strokeWidth="10" />
        <path d="M250 210 L250 500" fill="none" />
        <path d="M120 232 Q170 355 120 478" fill="none" strokeWidth="10" />
        <path d="M380 232 Q330 355 380 478" fill="none" strokeWidth="10" />
        <path d="M180 216 Q215 355 180 494" fill="none" strokeWidth="8" />
        <path d="M320 216 Q285 355 320 494" fill="none" strokeWidth="8" />
        <path d="M60 270 Q110 355 60 440" fill="none" strokeWidth="8" />
        <path d="M440 270 Q390 355 440 440" fill="none" strokeWidth="8" />
      </g>

      {/* Central Crest / Shield */}
      <g id="shield-crest">
        <path
          d="M90 265 Q170 215 250 245 Q330 215 410 265 C410 370 350 445 250 490 C150 445 90 370 90 265 Z"
          fill="none"
          stroke={globeColor}
          strokeWidth="16"
          strokeLinejoin="round"
        />
        <path
          d="M112 278 Q175 238 250 262 Q325 238 388 278 C388 360 338 425 250 465 C162 425 112 360 112 278 Z"
          fill="none"
          stroke={globeColor}
          strokeWidth="9"
          strokeLinejoin="round"
        />

        {/* Continents */}
        <g fill={globeColor}>
          <path d="M245 270 C245 270 255 260 260 268 C265 275 275 275 280 285 C285 295 305 290 315 295 C335 305 370 300 375 315 C380 330 375 355 360 365 C345 375 340 400 345 425 C340 420 325 385 310 380 C295 375 290 345 275 340 C260 335 265 375 270 410 C273 425 270 445 260 450 C252 455 248 435 248 410 C248 380 230 365 225 345 C220 325 230 295 240 280 Z" />
          <path d="M125 310 C140 310 150 330 145 355 C140 380 160 405 185 410 C180 425 155 430 140 415 C125 400 120 360 120 330 Z" />
          <path d="M380 375 C395 375 400 395 395 420 C385 435 370 430 375 405 C378 390 375 380 380 375 Z" />
        </g>
      </g>
    </svg>
  );
};
