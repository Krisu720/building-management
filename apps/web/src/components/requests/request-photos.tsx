'use client';

import * as Lightbox from '@ramka/react/lightbox';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import type { IssuePhoto } from '@/lib/api/models';

const controlClassName =
  'grid size-11 place-items-center rounded-full bg-slate-800 text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40';

export function RequestPhotos({ photos }: { photos: readonly IssuePhoto[] }) {
  return (
    <Lightbox.Root itemIds={photos.map(({ id }) => id)}>
      <div className="mt-4 flex flex-wrap gap-2">
        {photos.map((photo, index) => (
          <Lightbox.Trigger
            key={photo.id}
            itemId={photo.id}
            aria-label={`Powiększ zdjęcie ${index + 1}`}
            className="size-16 cursor-zoom-in overflow-hidden rounded-md border border-[#e5eaf1] bg-[#f6f8fb] hover:border-[#70a8fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5]"
          >
            {({ imageRef }) => (
              <img
                ref={imageRef}
                src={photo.url}
                alt=""
                loading="lazy"
                decoding="async"
                width={64}
                height={64}
                className="size-full object-cover"
              />
            )}
          </Lightbox.Trigger>
        ))}
      </div>
      <Lightbox.Portal>
        <Lightbox.Backdrop className="fixed inset-0 z-[110] bg-slate-950/95" />
        <Lightbox.Content
          aria-label="Podgląd zdjęć zgłoszenia"
          className="fixed inset-0 z-[110]"
        >
          <Lightbox.Slides aria-label="Zdjęcia zgłoszenia" className="h-full">
            {photos.map((photo, index) => (
              <Lightbox.Slide key={photo.id} className="h-full w-full shrink-0">
                <Lightbox.Item
                  itemId={photo.id}
                  index={index}
                  className="grid h-full place-items-center px-4 py-16"
                >
                  <Lightbox.Zoom>
                    <Lightbox.Media>
                      <img
                        src={photo.url}
                        alt={`Zdjęcie ${index + 1} do zgłoszenia`}
                        className="max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-2rem)] object-contain"
                      />
                    </Lightbox.Media>
                  </Lightbox.Zoom>
                </Lightbox.Item>
              </Lightbox.Slide>
            ))}
          </Lightbox.Slides>
          <div className="absolute left-4 top-4 flex gap-2">
            <Lightbox.ZoomOut aria-label="Pomniejsz zdjęcie" className={controlClassName}>
              <Minus size={22} aria-hidden="true" />
            </Lightbox.ZoomOut>
            <Lightbox.ZoomIn aria-label="Powiększ zdjęcie" className={controlClassName}>
              <Plus size={22} aria-hidden="true" />
            </Lightbox.ZoomIn>
          </div>
          <Lightbox.Close
            aria-label="Zamknij podgląd"
            className={controlClassName + ' absolute right-4 top-4'}
          >
            <X size={22} aria-hidden="true" />
          </Lightbox.Close>
          {photos.length > 1 && (
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-3">
              <Lightbox.Previous aria-label="Poprzednie zdjęcie" className={controlClassName}>
                <ChevronLeft size={22} aria-hidden="true" />
              </Lightbox.Previous>
              <Lightbox.Next aria-label="Następne zdjęcie" className={controlClassName}>
                <ChevronRight size={22} aria-hidden="true" />
              </Lightbox.Next>
            </div>
          )}
        </Lightbox.Content>
      </Lightbox.Portal>
    </Lightbox.Root>
  );
}
