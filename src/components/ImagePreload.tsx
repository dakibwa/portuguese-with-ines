"use client";

/**
 * Preload a route's priority hero AVIF only when that route actually renders.
 *
 * Rendering <link rel="preload"> directly inside a Server Component causes React
 * to emit an RSC flight hint (:HL) into the route's prefetched payload, so every
 * other page that links to /approach/ or /lessons/ eagerly downloads their hero
 * art at high priority (and duplicates the tags in static HTML). Keeping the
 * links in a Client Component preserves the cold-load <head> preload in static
 * HTML while leaving prefetched RSC payloads free of cross-route image hints.
 */
export function ImagePreload({ avifPath, mobileAvifPath }: { avifPath?: string; mobileAvifPath?: string }) {
  return (
    <>
      {mobileAvifPath ? (
        <link
          rel="preload"
          as="image"
          href={mobileAvifPath}
          media="(max-width: 720px)"
          type="image/avif"
          fetchPriority="high"
        />
      ) : null}
      {avifPath ? (
        <link
          rel="preload"
          as="image"
          href={avifPath}
          media={mobileAvifPath ? "(min-width: 721px)" : undefined}
          type="image/avif"
          fetchPriority="high"
        />
      ) : null}
    </>
  );
}
