/**
 * Exercise thumbnail.
 *
 * Mirrors the portal's Avatar behaviour: render the artwork, and fall back to
 * an initial tile if the file is missing so a row never shows a broken image.
 */

'use client';

import React, { useState } from 'react';

export default function ExerciseThumb({
  name,
  image,
  className = 'w-12 h-12',
  rounded = 'rounded',
}: {
  name: string;
  image?: string;
  className?: string;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);

  // object-contain, not cover: the illustrations are full-body poses on white,
  // so cropping a small square tile to its centre would cut off the movement.
  // The tile background matches the artwork's own white so it reads seamlessly.
  if (image && !failed) {
    return (
      <img
        src={image}
        alt={name}
        onError={() => setFailed(true)}
        className={`${className} ${rounded} object-contain flex-shrink-0 bg-white`}
      />
    );
  }

  return (
    <div
      className={`${className} ${rounded} bg-gray-200 flex items-center justify-center flex-shrink-0`}
      aria-label={name}
    >
      <span className="font-semibold text-sr-muted">{name.charAt(0)}</span>
    </div>
  );
}
