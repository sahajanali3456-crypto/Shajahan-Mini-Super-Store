import React, { useState } from 'react';
import { Store } from 'lucide-react';

interface StoreLogoProps {
  logo?: string;
  storeName: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  rounded?: 'xl' | '2xl' | 'full';
  className?: string;
}

const SIZE_MAP = {
  xs: { box: 'w-7 h-7', icon: 'w-3.5 h-3.5' },
  sm: { box: 'w-8 h-8', icon: 'w-4 h-4' },
  md: { box: 'w-11 h-11', icon: 'w-5 h-5' },
  lg: { box: 'w-16 h-16', icon: 'w-7 h-7' },
  xl: { box: 'w-20 h-20', icon: 'w-9 h-9' },
};

const RADIUS_MAP = {
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
};

export const StoreLogo: React.FC<StoreLogoProps> = ({
  logo,
  storeName,
  size = 'sm',
  rounded = 'xl',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const dims = SIZE_MAP[size];
  const rad = RADIUS_MAP[rounded];

  // Reset error flag if logo changes
  React.useEffect(() => {
    setImgFailed(false);
  }, [logo]);

  if (logo && !imgFailed) {
    return (
      <div
        className={`${dims.box} ${rad} overflow-hidden border border-orange-200/80 dark:border-orange-500/30 bg-white dark:bg-slate-800 shrink-0 ${className}`}
      >
        <img
          src={logo}
          alt={`${storeName} logo`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims.box} ${rad} bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-xs ${className}`}
    >
      <Store className={dims.icon} />
    </div>
  );
};
