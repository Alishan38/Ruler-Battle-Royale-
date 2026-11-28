import React from 'react';
import { WeaponSpec } from '../types/game';

interface IconProps {
  className?: string;
}

/** Diagonal cartridge + muzzle blast lines for the armed FIRE button */
export const FireBulletIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.5 16.5L13.2 8.8C14.7 7.3 17.5 6.3 19.2 6.8C19.7 8.5 18.7 11.3 17.2 12.8L9.5 20.5L5.5 16.5Z"
      fill="currentColor"
    />
    <path
      d="M4.2 17.8L6.2 19.8"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M17 3.5L18.2 5.2M20.8 7L19 8M19.8 11.5L21.5 12.2M7.5 11.5L10.5 8.5M12.5 16.5L15.5 13.5"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

/** Bold clenched fist with impact arcs for unarmed PUNCH button */
export const FistPunchIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.5 10.2C5.5 9.1 6.3 8.2 7.4 8.2H8.6V7.2C8.6 6.2 9.4 5.4 10.4 5.4H11.5V6.6H12.4V5.2C13.4 5.2 14.2 6 14.2 7V7.4H15.1V6.3C16.1 6.3 17 7.1 17 8.1V13.8C17 16.4 15.1 18.4 12.5 18.4H9.2C7.2 18.4 5.5 16.9 5.5 14.8V10.2Z"
      fill="currentColor"
    />
    <path
      d="M5.2 12.4C5.2 11.5 6 10.7 6.9 10.7H11.2C12 10.7 12.6 11.3 12.6 12.1C12.6 12.9 12 13.5 11.2 13.5H7.2"
      stroke="#0f172a"
      strokeOpacity="0.45"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    {/* Impact arcs on right */}
    <path
      d="M18.6 7.5C20 9.4 20 14.2 18.6 16.1M20.8 9.2C21.6 10.8 21.6 12.8 20.8 14.4"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

/** Leaping soldier holding rifle silhouette for the big JUMP button */
export const JumpFigureIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    {/* Head */}
    <circle cx="15.5" cy="6.2" r="2.6" fill="currentColor" />
    {/* Torso + backpack silhouette */}
    <path
      d="M11.5 10.2C12.2 9.2 13.4 8.8 14.8 9.2L17.8 10.4L19.4 14.6L14.2 17.8L11.2 15.2L11.5 10.2Z"
      fill="currentColor"
    />
    {/* Rifle held forward */}
    <path
      d="M15.5 11.4L27.5 8.2L28 9.6L19.8 12.4L19 14.2L17.4 14.4L17.6 12.8L14.2 13.4L15.5 11.4Z"
      fill="currentColor"
    />
    {/* Bent jumping legs */}
    <path
      d="M14.4 17.2L11.6 21.4L14.2 26.5M17.2 15.8L20.8 19.6L18.5 24.2"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Crouching soldier holding rifle silhouette for CROUCH button */
export const CrouchFigureIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="14.5" cy="7.5" r="2.5" fill="currentColor" />
    <path
      d="M11.2 11.2C12.2 10.3 13.8 10.4 14.8 11.2L16.5 15.5L13.2 18.8L10.5 16.8L11.2 11.2Z"
      fill="currentColor"
    />
    {/* Aimed rifle */}
    <path
      d="M14.5 13.2H27V14.7H20.8L19.8 17.2H18L18.4 14.8H14L14.5 13.2Z"
      fill="currentColor"
    />
    {/* Crouching legs */}
    <path
      d="M12.5 18L9 23.8L12.5 26M14.5 18L17.8 21.4L16.8 26"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Lying-flat prone soldier aiming sniper rifle silhouette for PRONE button */
export const ProneFigureIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="20.2" cy="14.2" r="2.2" fill="currentColor" />
    {/* Flat body + legs */}
    <path
      d="M3.5 19.5L9.5 17.8L18.5 16.5L22.5 18.6L16.5 20.2L4.2 21.2L3.5 19.5Z"
      fill="currentColor"
    />
    {/* Long rifle & optic */}
    <path
      d="M21 15.5H29.5V16.8H22.5V18.2H20.5V15.5Z"
      fill="currentColor"
    />
    <path d="M22.2 13.8H25.8V15H22.2V13.8Z" fill="currentColor" />
  </svg>
);

/** Telescopic optic scope lens + reticle for ADS button */
export const ScopeReticleIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="13" r="6.8" stroke="currentColor" strokeWidth="2.1" />
    <path d="M10.2 4.2H13.8V6.2H10.2V4.2Z" fill="currentColor" />
    <circle cx="12" cy="13" r="1.4" fill="currentColor" />
    <path
      d="M12 6.8V10M12 16V19.2M5.8 13H9M15 13H18.2"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/** Circular reload arrow framing 3 upright cartridges */
export const ReloadBulletIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    {/* Curved arrows top-left & bottom-right */}
    <path
      d="M6.5 15.2A6.8 6.8 0 0 1 13.2 5.4M17.8 9.2A6.8 6.8 0 0 1 11 18.8"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M11.6 3.8L14.2 5.4L11.8 7.2M12.4 20.4L9.8 18.8L12.2 17"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* 3 angled cartridges */}
    <path
      d="M8.8 15.8L10.6 9.5L11.8 10L10 16.2L8.8 15.8ZM11.5 15.8L13.3 9.5L14.5 10L12.7 16.2L11.5 15.8ZM14.2 15.8L16 9.5L17.2 10L15.4 16.2L14.2 15.8Z"
      fill="currentColor"
    />
  </svg>
);

/** Fragmentation grenade silhouette for Throwable button */
export const GrenadeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M10.5 4.2H13.5V6.5H10.5V4.2ZM13.5 5H16.2C17.2 5 18 5.8 18 6.8V10"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="8.2" cy="5.5" r="1.5" stroke="currentColor" strokeWidth="1.5" />
    <rect x="7.5" y="7.5" width="9" height="12.2" rx="4.2" fill="currentColor" />
    <path
      d="M8 11.5H16M8 15.2H16M12 8V19.2"
      stroke="#0f172a"
      strokeWidth="1.2"
      strokeOpacity="0.65"
    />
  </svg>
);

/** Dynamic running soldier with speed lines for Sprint / Auto-Sprint button */
export const SprintFigureIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <circle cx="17.5" cy="5.8" r="2.2" fill="currentColor" />
    <path
      d="M11.5 10.5L16.2 8.8L19.5 12L22.5 10.8M15.8 9.2L13.2 15.2L17.8 17.5L16.2 23.2M13.2 15.2L9.2 20.8L6.2 20.5"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.5 9.5H8.5M2.5 13H6.8M4 16.5H7.2"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

/** Tactical yellow/gold backpack icon for Backpack HUD button */
export const TacticalBackpackIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    {/* Top handle */}
    <path d="M9.5 5.5V4.2C9.5 3.5 10.1 3 10.8 3H13.2C13.9 3 14.5 3.5 14.5 4.2V5.5" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
    {/* Main pack */}
    <rect x="6" y="5.5" width="12" height="15" rx="3.2" fill="#facc15" stroke="#1e293b" strokeWidth="1.2" />
    {/* Top flap */}
    <path d="M6.5 9.5C8.5 11.2 15.5 11.2 17.5 9.5" stroke="#1e293b" strokeWidth="1.3" />
    {/* Front pouch */}
    <rect x="8.2" y="12.5" width="7.6" height="5.5" rx="1.4" fill="#ca8a04" stroke="#1e293b" strokeWidth="1.1" />
    {/* Straps */}
    <path d="M9.5 8V14M14.5 8V14" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

/** Clean white medical kit box with cross for Heal button */
export const MedkitBoxIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M9 6V4.5C9 3.9 9.5 3.5 10.1 3.5H13.9C14.5 3.5 15 3.9 15 4.5V6" stroke="currentColor" strokeWidth="1.8" />
    <rect x="3.5" y="6" width="17" height="13.5" rx="2" fill="currentColor" />
    <path
      d="M12 9.2V16.2M8.5 12.7H15.5"
      stroke="#0f172a"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

/** Isometric brick wall icon for Cover Wall button */
export const CoverWallIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    {/* Front wall face */}
    <path d="M4 9.5L18 14V23.5L4 19V9.5Z" fill="currentColor" fillOpacity="0.92" stroke="#0f172a" strokeWidth="1.1" />
    {/* Side depth face */}
    <path d="M18 14L24 11V20.5L18 23.5V14Z" fill="currentColor" fillOpacity="0.7" stroke="#0f172a" strokeWidth="1.1" />
    {/* Top face */}
    <path d="M4 9.5L10 6.5L24 11L18 14L4 9.5Z" fill="currentColor" stroke="#0f172a" strokeWidth="1.1" />
    {/* Mortar brick lines */}
    <path
      d="M4 12.7L18 17.2M4 16L18 20.5M9 11.1V14.3M13.5 15.8V19M8.5 17.5V20.5M18 17.2L24 14.2M18 20.4L24 17.4"
      stroke="#0f172a"
      strokeWidth="1"
      strokeOpacity="0.65"
    />
  </svg>
);

/** Open parachute canopy icon for Plane Jump & Parachute deploy */
export const ParachuteIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.5 11.5C3.5 6.8 7.3 3.5 12 3.5C16.7 3.5 20.5 6.8 20.5 11.5C18.5 10.3 16.5 10.3 14.8 11.5C13 10.3 11 10.3 9.2 11.5C7.5 10.3 5.5 10.3 3.5 11.5Z"
      fill="currentColor"
    />
    <path
      d="M4.5 11.5L12 18.2M9.2 11.5L12 18.2M14.8 11.5L12 18.2M19.5 11.5L12 18.2"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
    />
    <circle cx="12" cy="19.6" r="1.6" fill="currentColor" />
  </svg>
);

/** Bullet / magazine icon for Ammo loot */
export const AmmoBoxIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.5 4.5C8.5 5.8 9.2 7.5 9.2 9V19H5.8V9C5.8 7.5 6.5 5.8 7.5 4.5ZM12.5 4.5C13.5 5.8 14.2 7.5 14.2 9V19H10.8V9C10.8 7.5 11.5 5.8 12.5 4.5ZM17.5 4.5C18.5 5.8 19.2 7.5 19.2 9V19H15.8V9C15.8 7.5 16.5 5.8 17.5 4.5Z"
      fill="currentColor"
    />
    <path d="M5 20.5H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** Crisp tactical silhouette per weapon category for Weapon Slots & Loot rows */
export const WeaponSilhouetteIcon: React.FC<{
  category: WeaponSpec['category'];
  className?: string;
}> = ({ category, className = 'w-6 h-4' }) => {
  if (category === 'melee') {
    return <FistPunchIcon className={className} />;
  }
  if (category === 'pistol') {
    return (
      <svg viewBox="0 0 28 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M4 4H22V7.2H11.5L9.2 14H5.2L7.5 7.5H4V4Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (category === 'smg') {
    return (
      <svg viewBox="0 0 32 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M3 5.5H24V7H29V8.5H24V9.5H19L17.5 14.5H14.8L15.8 9.5H11.5L9.5 14H6.5L8 9.5H3V5.5Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (category === 'shotgun') {
    return (
      <svg viewBox="0 0 36 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M2 8L7 6.2H34V8H22L20 10H12L7.5 13.5H3L6 9.5H2V8Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (category === 'sniper' || category === 'musket') {
    return (
      <svg viewBox="0 0 40 16" fill="none" className={className} aria-hidden="true">
        <path d="M13 3H21V5H13V3Z" fill="currentColor" />
        <path
          d="M2 7.5L8 6.2H38V7.6H23L20.5 10H15.5L14.5 13.5H12.2L12.8 10H9.5L6.5 13.5H2.5L5 9.5H2V7.5Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  // Assault Rifle ('ar')
  return (
    <svg viewBox="0 0 36 16" fill="none" className={className} aria-hidden="true">
      <path
        d="M2 6.5L8 5.5H25V6.8H34V8.2H25V9.5H20L21.5 14.5H18.5L16.8 9.5H12L10 13.8H7.2L8.5 9.5H2V6.5Z"
        fill="currentColor"
      />
    </svg>
  );
};
