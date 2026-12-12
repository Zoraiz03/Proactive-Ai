import Image from "next/image";

/**
 * A real screenshot of the desktop app, framed. Width and height are the file's true size, so the page never
 * shifts while it loads. Alt text describes what the picture shows.
 */
export default function Screenshot({
  src,
  alt,
  width,
  height,
  priority = false,
  sizes = "(min-width: 1152px) 1100px, 100vw",
  className = "",
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-xl border border-line-strong bg-surface shadow-[var(--shadow-window)] ${className}`}>
      {/* On phones the window is shown at a readable size and can be panned sideways. */}
      <div className="overflow-x-auto sm:overflow-visible">
        {src === "/screenshots/hero-explain.webp" && (
          <Image
            src="/screenshots/hero-explain-light.webp"
            alt={alt}
            width={width}
            height={height}
            sizes={`(max-width: 639px) 820px, ${sizes}`}
            className="light-only block h-auto w-full min-w-[820px] sm:min-w-0"
          />
        )}
        <Image
          src={src}
          alt={alt}
          width={width}
          height={height}
          sizes={`(max-width: 639px) 820px, ${sizes}`}
          priority={priority}
          className={`block h-auto w-full min-w-[820px] sm:min-w-0 ${src === "/screenshots/hero-explain.webp" ? "dark-only" : ""}`}
        />
      </div>
      <p className="border-t border-line px-3 py-2 text-xs text-subtle sm:hidden">Swipe sideways to see the whole window.</p>
    </div>
  );
}
