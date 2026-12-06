"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const slides = ["/about-1.png", "/about-2.png", "/about-3.png"];

export default function AboutGallery() {
  const t = useTranslations("about");
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setI((n) => (n + 1) % slides.length), 4000);
    return () => clearInterval(id);
  }, [paused, i]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="relative aspect-[4/5] overflow-hidden rounded-md border-[6px] border-white bg-indigo-deep shadow-xl ring-1 ring-gold"
    >
      {slides.map((src, idx) => (
        <Image
          key={src}
          src={src}
          alt={t("imageAlt")}
          fill
          priority={idx === 0}
          sizes="(min-width: 1152px) 440px, (min-width: 768px) 40vw, 100vw"
          className={`object-cover transition-opacity duration-700 motion-reduce:transition-none ${
            idx === i ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}

      <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
        {slides.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setI(idx)}
            aria-label={`Show image ${idx + 1}`}
            className={`h-1.5 rounded-full transition-all ${
              idx === i ? "w-6 bg-gold" : "w-1.5 bg-white/70"
            }`}
          />
        ))}
      </div>
    </div>
  );
    }
