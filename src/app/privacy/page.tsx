import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { Section, Container } from "@/components/Section";
import { PrivacyChoices } from "@/components/PrivacyChoices";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How Pita Bowl handles information you share through our website, contact and catering forms, online ordering and orders at the restaurant.",
  path: "/privacy",
});

const h2 = "text-2xl font-bold text-foreground mt-12 mb-4";
const p = "text-lg text-muted-foreground leading-relaxed mb-4";
const ul = "list-disc pl-6 space-y-2 text-lg text-muted-foreground leading-relaxed mb-4";
const a = "text-primary hover:underline";

export default function PrivacyPage() {
  return (
    <Section className="bg-background">
      <Container className="max-w-4xl">
        <div className="rounded-3xl border border-border/50 bg-card p-10 md:p-16 shadow-xl">
          <h1 className="text-4xl font-bold mb-4">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground uppercase tracking-wide mb-8">
            Last updated: December 19, 2026
          </p>

          <p className={p}>
            This policy explains what information Pita Bowl (3833 Mission Blvd, San Diego, CA
            92109) collects through thepitabowl.com and when you order from us, how we use it,
            and the choices you have.
          </p>

          <h2 className={h2}>Information we collect</h2>
          <ul className={ul}>
            <li>
              <strong className="text-foreground">What you send us.</strong> When you use our
              contact or catering forms we receive what you type in: your name, email address,
              phone number if you give one, and your message or event details.
            </li>
            <li>
              <strong className="text-foreground">Online orders.</strong> Orders are placed on
              pages run by Toast, our ordering provider. Toast collects your order, contact and
              payment details under its own privacy policy and passes us what we need to prepare
              your order.
            </li>
            <li>
              <strong className="text-foreground">Orders and receipts.</strong> When you order at
              the counter or online, our point-of-sale system (also Toast) records what you
              bought, when, and the total. If you order online, join our rewards program or ask
              for an emailed or texted receipt, it also records the email address or phone number
              you give us.
            </li>
            <li>
              <strong className="text-foreground">How the site is used.</strong> Like most
              websites, we automatically collect which pages are viewed, which buttons are
              clicked (for example Order Online, our phone number or directions), the site or ad
              that brought you here, and basic device details such as browser type and IP
              address, which shows your approximate area.
            </li>
          </ul>

          <h2 className={h2}>How we use it</h2>
          <ul className={ul}>
            <li>To answer your messages and catering requests.</li>
            <li>To understand how people find and use the site so we can improve it.</li>
            <li>
              To measure how our advertising performs and to show our ads to people likely to be
              interested in them.
            </li>
          </ul>

          <h2 className={h2}>Analytics and advertising partners</h2>
          <p className={p}>
            We use cookies and similar technologies from two partners:
          </p>
          <ul className={ul}>
            <li>
              <strong className="text-foreground">Google Analytics</strong> tells us how visitors
              use the site, in aggregate.
            </li>
            <li>
              <strong className="text-foreground">Meta (Facebook and Instagram).</strong> We use
              the Meta Pixel and Meta&apos;s Conversions API. They receive events such as page
              views, clicks on our Order Online button and form submissions, together with
              identifiers such as your IP address, browser details and Meta&apos;s cookie IDs.
              When you submit one of our forms, we also send Meta a scrambled (hashed) version of
              your email address or phone number so it can match the visit to an account. Meta
              uses this to measure our ads and to show our ads to relevant people.
            </li>
          </ul>
          <p className={p}>
            Toast&apos;s ordering pages may also report order activity to Google Analytics and
            Meta on our behalf, subject to the privacy choices you make on those pages.
          </p>
          <p className={p}>
            To learn whether our ads lead to orders, we also send Meta a daily record of orders
            placed at the restaurant or online that have an email address or phone number
            attached. Each record has the order&apos;s time, total and order number, plus your
            email address, phone number and name, which are scrambled (hashed) before they leave
            our systems. Meta uses these records to tell whether people who saw our ads later
            ordered from us, and to improve which people see our ads. We don&apos;t send what you
            ordered, your payment details, or orders placed through delivery apps.
          </p>

          <h2 className={h2}>Your choices</h2>
          <p className={p}>
            You can turn off advertising tracking on this site at any time. If your browser sends
            a Global Privacy Control signal, we treat it the same way automatically.
          </p>
          <PrivacyChoices />
          <ul className={`${ul} mt-6`}>
            <li>
              You can block or delete cookies in your browser settings. The site still works
              without them.
            </li>
            <li>
              To keep your orders out of the records we send Meta, email or call us (details
              below) with the email address or phone number you use when ordering, and we will
              add it to our do-not-share list. The control above can&apos;t do this, because these
              records come from our point-of-sale system, not your browser.
            </li>
            <li>
              Google offers a{" "}
              <a className={a} href="https://tools.google.com/dlpage/gaoptout" rel="noopener noreferrer" target="_blank">
                browser add-on to opt out of Google Analytics
              </a>
              .
            </li>
            <li>
              You can manage how Meta uses your activity for ads in your{" "}
              <a className={a} href="https://accountscenter.facebook.com/ad_preferences" rel="noopener noreferrer" target="_blank">
                Meta ad preferences
              </a>
              .
            </li>
          </ul>

          <h2 className={h2}>Who we share information with</h2>
          <p className={p}>
            We do not sell your personal information for money. We share it only with the
            companies that help us run the business: Toast (online ordering and our
            point-of-sale system), Google and Meta (analytics and advertising, as described
            above), Amazon Web Services (website hosting and form email) and GitHub (which runs
            the daily job that sends order records to Meta). We may also disclose information
            when the law requires it.
          </p>
          <p className={p}>
            Some privacy laws, including California&apos;s, treat passing information to an
            advertising partner such as Meta as &ldquo;sharing&rdquo;. You can opt out of that
            with the control above, and for order records by asking us to add you to our
            do-not-share list.
          </p>

          <h2 className={h2}>How long we keep it</h2>
          <p className={p}>
            We keep form messages for as long as we need them to respond and keep our records.
            Analytics data is kept by Google for up to 14 months. The copies of order records
            used to report to Meta are deleted at the end of each daily run.
          </p>

          <h2 className={h2}>Children</h2>
          <p className={p}>
            This site is not directed to children under 13, and we do not knowingly collect their
            personal information.
          </p>

          <h2 className={h2}>California residents</h2>
          <p className={p}>
            You may ask us what personal information we hold about you, ask us to correct or
            delete it, and opt out of its sharing for advertising. We will not treat you
            differently for making a request.
          </p>

          <h2 className={h2}>Changes and contact</h2>
          <p className={p}>
            We will post any changes to this policy on this page. Questions or requests? Email{" "}
            <a className={a} href="mailto:orders@thepitabowl.com">
              orders@thepitabowl.com
            </a>
            , call{" "}
            <a className={a} href="tel:+18582109524">
              (858) 210-9524
            </a>{" "}
            or use our{" "}
            <Link className={a} href="/contact">
              contact page
            </Link>
            .
          </p>
        </div>
      </Container>
    </Section>
  );
}
