import React from 'react';

/** Shows the whole photo, never cropped. Any space left over is filled with a blur of the same photo. */
export default function PlatePhoto({ src, alt, className = '', eager = false, dishId }) {
  const loading = eager ? 'eager' : 'lazy';
  return (
    <span data-dish={dishId} className={`relative block overflow-hidden bg-cream-50 ${className}`}>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading={loading}
        className="absolute inset-0 h-full w-full scale-125 object-cover blur-md"
      />
      <img
        src={src}
        alt={alt}
        loading={loading}
        className="absolute inset-0 h-full w-full object-contain"
      />
    </span>
  );
}
