import Image from "next/image";
import { ArrowRight, Bike, Package, ShoppingBag, Store } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ButtonLink } from "@/components/ui/button";
import { routes } from "@/lib/routes";
export function WelcomeScreen() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="relative grid min-h-dvh place-items-center overflow-hidden bg-[#fbfdfa] px-4 py-5 text-text sm:px-6"
    >
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div
        aria-hidden="true"
        className="absolute -bottom-32 -left-28 h-72 w-[58%] rounded-[50%] bg-[#eaf8ee]"
      />
      <div
        aria-hidden="true"
        className="absolute -right-36 -top-36 size-96 rounded-full bg-[#eff9f1]"
      />
      <section
        className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center"
        aria-labelledby="welcome-title"
      >
        <header className="absolute inset-x-0 -top-1 flex items-center justify-between px-1 sm:-top-2">
          <BrandLogo className="h-10 !w-40 sm:h-12 sm:!w-48" />
          <ButtonLink
            href={routes.login}
            variant="ghost"
            className="min-h-9 px-2 text-sm font-medium text-[#075c35]"
          >
            Log In <span aria-hidden="true">↗</span>
          </ButtonLink>
        </header>
        <div className="mt-14 grid size-20 place-items-center rounded-[1.65rem] bg-action shadow-card sm:mt-16 sm:size-24">
          <Image src="/brand/quickerrand-icon.png" alt="" width={96} height={96} className="size-full rounded-[1.65rem] object-cover" priority />
        </div>
        <h1 id="welcome-title" className="mt-5 text-[2rem] font-semibold leading-[1.08] tracking-[-.04em] sm:mt-6 sm:text-5xl">
          <span className="block text-[#075c35]">Go about your day.</span>
          <span className="block text-action">We&apos;ll handle the errands.</span>
        </h1>
        <p className="mt-3 text-sm text-text-muted sm:text-base">Everything you need around campus, delivered.</p>
        <div className="my-6 flex items-center justify-center divide-x divide-border text-sm font-medium text-[#075c35] sm:my-8 sm:text-base">
          {[
            [ShoppingBag, "Shop"], [Package, "Send"], [Store, "Request"], [Bike, "Earn"],
          ].map(([Icon, label]) => {
            const ServiceIcon = Icon as typeof ShoppingBag;
            return <div key={String(label)} className="flex items-center gap-1.5 px-2.5 first:pl-0 last:pr-0 sm:gap-2 sm:px-4"><ServiceIcon className="size-4 text-action sm:size-5" aria-hidden="true" />{label as string}</div>;
          })}
        </div>
        <div className="grid w-full max-w-md gap-2.5 sm:grid-cols-2">
          <ButtonLink href={routes.signup} className="w-full">
            Get Started <ArrowRight className="size-4" aria-hidden="true" />
          </ButtonLink>
          <ButtonLink href={`${routes.home}?guest=1`} variant="secondary" className="w-full">
            Explore as Guest
          </ButtonLink>
        </div>
        <p className="mt-4 text-center text-xs text-text-muted sm:text-sm">
          Already have an account?{" "}
          <ButtonLink
            href={routes.login}
            variant="ghost"
            className="min-h-11 px-2"
          >
            Log In
          </ButtonLink>
        </p>
      </section>
    </main>
  );
}
