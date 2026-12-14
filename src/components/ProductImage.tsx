import { useEffect, useState } from 'react';
import { Coffee } from 'lucide-react';
import { resolveProductImageSrc } from '../types';

interface ProductImageProps {
  imageKey: string;
  alt: string;
  title: string;
  className?: string;
}

export function ProductImage({ imageKey, alt, title, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);
  const src = resolveProductImageSrc(imageKey);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-[#F3EFE9] via-[#EAE4DA] to-[#DFD7CA] flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <Coffee className="w-7 h-7 text-[#9A4D2A] mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium text-[#5A534C] line-clamp-2">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
