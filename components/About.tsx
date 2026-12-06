import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import AboutGallery from "@/components/AboutGallery";

export default function About() {
  const t = useTranslations("about");

  return (
    <section className="bg-indigo-tint">
      <div className="mx-auto grid max-w-6xl items-center gap-15 px-5 md:px-8 py-14 md:py-22 md:grid-cols-[0.85fr_1.15fr]">
        <div className="group relative mr-3 mb-3 md:mr-4 md:mb-4">
          {/* Offset gold frame behind */}
          <div
            aria-hidden
            className="absolute inset-0 translate-x-3 translate-y-3 rounded-md border-[1.5px] border-gold transition-transform duration-500 ease-out group-hover:translate-x-1.5 group-hover:translate-y-1.5 motion-reduce:transition-none md:translate-x-4 md:translate-y-4 md:group-hover:translate-x-2 md:group-hover:translate-y-2"
          />

          {/* Mat + image */}
          <div className="relative aspect-[4/5] overflow-hidden rounded-md border-[6px] border-white bg-indigo-deep shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)]">
            {/* <Image
              src="/image.png"
              alt={"community/teaching image"}
              fill
              sizes="(min-width: 1152px) 440px, (min-width: 768px) 40vw, 100vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
            />*/}
            

            {/* Inner keyline */}
            {/*<div
              aria-hidden
              className="pointer-events-none absolute inset-2.5 border border-gold-soft/80 transition-all duration-500 group-hover:inset-4 motion-reduce:transition-none"
            />
          </div>*/}
            <AboutGallery/>
        </div>

        <div>
          <div className="mb-3.5 text-[14.5px] font-medium text-indigo">
            {t("eyebrow")}
          </div>
          <h2 className="mb-4.5 max-w-lg font-display text-[30px] leading-tight text-indigo-deep">
            {t("heading")}
          </h2>
          <p className="mb-3.5 max-w-lg text-[15.5px] text-ink/70">
            {t("body")}
          </p>
          <Link
            href="/about"
            className="mt-2.5 inline-block border-b-[1.5px] border-gold pb-0.5 text-[14.5px] font-semibold text-indigo"
          >
            {t("readMore")}
          </Link>
        </div>
      </div>
    </section>
  );
            }
