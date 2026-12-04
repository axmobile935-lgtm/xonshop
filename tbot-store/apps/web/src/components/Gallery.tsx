import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface GalleryProps {
  images: string[];
  alt: string;
  variantImages?: string[];
  compact?: boolean;
}

export function Gallery({ images, alt, variantImages = [], compact = false }: GalleryProps) {
  const all = [...(variantImages.length > 0 ? variantImages : []), ...images];
  const unique = Array.from(new Set(all)).filter(Boolean);
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const startXRef = useRef<number | null>(null);

  useEffect(() => setIndex(0), [images.join(','), variantImages.join(',')]);

  const prev = useCallback(() => setIndex((i) => (i > 0 ? i - 1 : unique.length - 1)), [unique.length]);
  const next = useCallback(() => setIndex((i) => (i < unique.length - 1 ? i + 1 : 0)), [unique.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (startXRef.current === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - startXRef.current;
    if (Math.abs(dx) > 40) dx < 0 ? next() : prev();
    startXRef.current = null;
  };

  if (unique.length === 0) {
    return (
      <div className="aspect-square bg-card rounded-3xl flex items-center justify-center">
        <span className="text-4xl opacity-30">📱</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* Main hero image container */}
      <div
        className="relative bg-card rounded-3xl overflow-hidden select-none cursor-pointer aspect-square w-full flex items-center justify-center p-4 shadow-sm"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={() => setLightboxOpen(true)}
      >
        <img
          src={unique[index]}
          alt={`${alt} - ${index + 1}`}
          className="w-full h-full object-contain pointer-events-none transition-transform duration-300"
          loading="eager"
          decoding="async"
        />

        {unique.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); prev(); }}
              aria-label="Previous image"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center text-white/90 hover:text-white active:scale-90 transition-all"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); next(); }}
              aria-label="Next image"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center text-white/90 hover:text-white active:scale-90 transition-all"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <span className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-md text-white/90 text-[11px] px-2 py-0.5 rounded-full font-medium">
              {index + 1}/{unique.length}
            </span>
          </>
        )}
      </div>

      {/* Thumbnails */}
      {unique.length > 1 && !compact && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5 px-0.5">
          {unique.map((src, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              className={`flex-shrink-0 w-12 h-12 rounded-xl overflow-hidden bg-card p-1 transition-all ${
                i === index ? 'ring-2 ring-accent scale-105' : 'opacity-60 hover:opacity-100'
              }`}
              aria-label={`Image ${i + 1}`}
            >
              <img src={src} alt="" className="w-full h-full object-contain pointer-events-none" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4 backdrop-blur-sm"
          role="dialog"
          aria-label="Image viewer"
          onClick={() => setLightboxOpen(false)}
        >
          <img
            src={unique[index]}
            alt={alt}
            className="max-w-full max-h-[85vh] object-contain select-none"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 text-white text-lg flex items-center justify-center hover:bg-white/20 active:scale-95"
          >
            ✕
          </button>
          {unique.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); prev(); }}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 active:scale-95"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); next(); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 active:scale-95"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
