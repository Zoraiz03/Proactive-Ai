import ThemeToggle from "@/components/site/ThemeToggle";
import Logo from "@/components/Logo";
import { ButtonLink } from "@/components/site/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 text-center">
      <div className="absolute right-5 top-3"><ThemeToggle /></div>
      <Logo />
      <h1 className="mt-10 text-4xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-3 max-w-md text-muted">That page does not exist. Proactive AI is a desktop application, so there is no online workspace to open.</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/">Back to home</ButtonLink>
        <ButtonLink href="/download" variant="secondary">Downloads</ButtonLink>
      </div>
    </div>
  );
}
