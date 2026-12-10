import React from 'react';
import { useResolvedMediaUrl } from '../services/cloudMedia.ts';

interface CloudImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
}

export function CloudImage({ src, alt, ...rest }: CloudImageProps) {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return null;
  }
  return <img src={resolved} alt={alt || ''} referrerPolicy="no-referrer" {...rest} />;
}
