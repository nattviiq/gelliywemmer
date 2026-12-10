import React from 'react';
import { useResolvedMediaUrl } from '../services/cloudMedia.ts';

interface CloudImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
}

export function CloudImage({ src, alt, loading = 'lazy', decoding = 'async', ...rest }: CloudImageProps) {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return null;
  }
  return <img src={resolved} alt={alt || ''} loading={loading} decoding={decoding} referrerPolicy="no-referrer" {...rest} />;
}
