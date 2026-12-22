import Link from "next/link";
import { ArrowRight, Bike, Package, ShoppingBag, Store } from "lucide-react";
import { OrbitalLogo } from "@/components/brand/orbital-logo";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ButtonLink } from "@/components/ui/button";
import { routes } from "@/lib/routes";
export function WelcomeScreen() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas px-4 py-5 text-text sm:px-6"
    >
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div aria-hidden="true" className="absolute -bottom-40 -left-32 h-80 w-[55%] rounded-[50%] bg-surface-brand-soft" />
      <div aria-hidden="true" className="absolute -right-44 -top-44 size-[28rem] rounded-full bg-surface-subtle" />
      <header className="absolute inset-x-0 top-5 z-10 flex items-center justify-between px-5 sm:top-7 sm:px-10 lg:px-16">
        <BrandLogo className="h-10 w-44 sm:h-12 sm:w-52" />
        <ButtonLink
          href={routes.login}
          variant="ghost"
          className="min-h-9 px-2 text-sm font-medium text-success sm:text-base"
        >
          Log In <span aria-hidden="true">↗</span>
        </ButtonLink>
      </header>
      <section
        className="relative z-10 flex w-full max-w-2xl flex-col items-center pt-12 text-center sm:pt-16"
        aria-labelledby="welcome-title"
      >
        <OrbitalLogo priority />
        <h1 id="welcome-title" className="mt-6 text-[2rem] font-semibold leading-[1.08] tracking-[-.04em] sm:mt-8 sm:text-5xl lg:text-6xl">
          <span className="block text-success">Go about your day.</span>
          <span className="block text-action">We&apos;ll handle the errands.</span>
        </h1>
        <p className="mt-3 text-sm text-text-muted sm:text-base">Everything you need around campus, delivered.</p>
        <div className="my-6 flex items-center justify-center divide-x divide-border text-sm font-medium text-success sm:my-8 sm:text-base">
          {[
            [ShoppingBag, "Shop"], [Package, "Send"], [Store, "Request"], [Bike, "Earn"],
          ].map(([Icon, label]) => {
            const ServiceIcon = Icon as typeof ShoppingBag;
            return <div key={String(label)} className="flex items-center gap-1.5 px-2.5 first:pl-0 last:pr-0 sm:gap-2 sm:px-4"><ServiceIcon className="size-4 text-action sm:size-5" aria-hidden="true" />{label as string}</div>;
          })}
        </div>
        <div className="grid w-full max-w-xl gap-3 sm:gap-4">
          <ButtonLink href={routes.signup} className="min-h-13 w-full rounded-2xl text-base sm:min-h-15 sm:text-lg">
            Get Started <ArrowRight className="size-4" aria-hidden="true" />
          </ButtonLink>
          <ButtonLink href={`${routes.home}?guest=1`} variant="secondary" className="min-h-13 w-full rounded-2xl border-2 border-success text-base text-success sm:min-h-15 sm:text-lg">
            Explore as Guest
          </ButtonLink>
        </div>
        <p className="mt-4 text-center text-xs text-text-muted sm:mt-5 sm:text-sm">
          Already have an account?{" "}
          <ButtonLink href={routes.login} variant="ghost" className="min-h-9 px-1.5 text-xs sm:text-sm">
            Log In
          </ButtonLink>
        </p>
        <p className="mt-2 text-center text-xs text-text-muted">
          <Link className="underline hover:text-action" href={routes.terms}>Terms</Link>
          {" · "}
          <Link className="underline hover:text-action" href={routes.privacy}>Privacy</Link>
        </p>
      </section>
    </main>
  );
}
