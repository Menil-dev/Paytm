'use client'

import { useState } from 'react'

/** Screenshot with caption. If the image file hasn't been added yet, show a quiet placeholder instead of a broken image. */
export function Shot({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <figure className="overflow-hidden rounded-xl border border-white/10 bg-card/40">
      {failed ? (
        <div className="flex h-40 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          Screenshot not added yet
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="w-full" />
      )}
      <figcaption className="border-t border-white/10 px-4 py-3 text-sm">{caption}</figcaption>
    </figure>
  )
}
