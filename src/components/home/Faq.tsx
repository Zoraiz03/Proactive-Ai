import { ChevronDown } from "lucide-react";
import { Container, Eyebrow } from "@/components/site/ui";
import { FAQ } from "@/content/faq";

export default function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="py-20 sm:py-24">
      <Container className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16">
        <div>
          <Eyebrow>FAQ</Eyebrow>
          <h2 id="faq-title" className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Frequently asked questions
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted">Short, honest answers about what Proactive AI does today.</p>
        </div>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map((item) => (
            <details key={item.question} className="faq-item group py-1">
              <summary className="flex min-h-14 items-center justify-between gap-4 rounded-md py-3 text-left text-base font-medium text-fg">
                {item.question}
                <ChevronDown size={18} className="faq-chevron shrink-0 text-muted" aria-hidden="true" />
              </summary>
              <p className="pb-5 pr-8 text-sm leading-relaxed text-muted sm:text-[15px]">{item.answer}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
