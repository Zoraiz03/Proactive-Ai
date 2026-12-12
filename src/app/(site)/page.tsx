import type { Metadata } from "next";
import Hero from "@/components/home/Hero";
import Faq from "@/components/home/Faq";
import DownloadCta from "@/components/site/DownloadCta";
import {
  AssistSection,
  ContextSection,
  FinalCta,
  HowItWorksSection,
  ObserverSection,
  PrivacySection,
  ReviewSection,
  ShowcaseSection,
  ToolsSection,
} from "@/components/home/Sections";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  description: SITE.description,
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <ShowcaseSection />
      <ObserverSection />
      <AssistSection />
      <ContextSection />
      <ReviewSection />
      <ToolsSection />
      <PrivacySection />
      <HowItWorksSection />
      <Faq />
      <FinalCta>
        <DownloadCta showSecondary={false} />
      </FinalCta>
    </>
  );
}
