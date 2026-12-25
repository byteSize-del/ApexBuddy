import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalCallout,
  LegalSection,
  LegalShell,
  type LegalTocItem,
} from "@/components/legal/LegalShell";
import { EXTERNAL_LINKS, LEGAL_CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service — ApexBuddy",
  description:
    "The terms that govern your use of ApexBuddy, the YouTube Live soundboard and chat-command companion for OBS Studio.",
};

const TOC: LegalTocItem[] = [
  { id: "acceptance", title: "Acceptance of these terms" },
  { id: "eligibility", title: "Who can use ApexBuddy" },
  { id: "service", title: "The service" },
  { id: "google-youtube", title: "Google & YouTube" },
  { id: "your-content", title: "Your content & sounds" },
  { id: "acceptable-use", title: "Acceptable use" },
  { id: "streamer-duties", title: "Streamer responsibilities" },
  { id: "points", title: "Loyalty points" },
  { id: "third-parties", title: "Third-party services" },
  { id: "availability", title: "Availability & changes" },
  { id: "termination", title: "Termination" },
  { id: "disclaimers", title: "Disclaimers" },
  { id: "liability", title: "Limitation of liability" },
  { id: "indemnity", title: "Indemnification" },
  { id: "law", title: "Governing law" },
  { id: "changes", title: "Changes to these terms" },
  { id: "contact", title: "Contact" },
];

export default function TermsPage() {
  return (
    <LegalShell
      current="/terms"
      kicker="Terms of Service"
      title="Terms of Service"
      summary="These terms are the agreement between you and ApexBuddy for using our YouTube Live soundboard, chat commands, loyalty points and OBS overlay. Please read them — by using the Service you accept them."
      toc={TOC}
    >
      <LegalSection id="acceptance" num="01" title="Acceptance of these terms">
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of the ApexBuddy website,
          dashboard, API relay, realtime overlay and related services (together, the &ldquo;Service&rdquo;). The
          Service is operated by the ApexBuddy project (&ldquo;ApexBuddy&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).
        </p>
        <p>
          By signing in, opening the dashboard or using the overlay, you agree to be bound by these Terms and
          acknowledge our <Link href="/privacy">Privacy Policy</Link> and{" "}
          <Link href="/cookies">Cookie Policy</Link>. If you do not agree, do not use the Service. If you use the
          Service on behalf of an organization or channel, you confirm you have authority to bind it.
        </p>
      </LegalSection>

      <LegalSection id="eligibility" num="02" title="Who can use ApexBuddy">
        <p>
          You must be at least 13 years old (or the minimum age required to use YouTube and to consent to data
          processing in your country, if higher) and legally able to enter into a binding contract. You must have
          a Google account and a YouTube channel in good standing to connect the chat listener. You may not use
          the Service if you have previously been removed for a violation of these Terms.
        </p>
      </LegalSection>

      <LegalSection id="service" num="03" title="The service">
        <p>
          ApexBuddy is a companion tool for streamers. It links your YouTube channel, watches your live chat for
          commands (such as <code>!airhorn</code>), plays matching sounds in your dashboard and through a
          transparent OBS Browser Source overlay, tracks viewer loyalty points and keeps an activity log.
        </p>
        <ul>
          <li>
            The Service runs on free-tier third-party infrastructure (Supabase and Vercel) together with your
            open dashboard tab. It is provided free of charge.
          </li>
          <li>
            ApexBuddy is an independent tool. It is <strong>not affiliated with, endorsed by or sponsored by</strong>{" "}
            YouTube, Google LLC, OBS or any streaming platform.
          </li>
          <li>
            We may add, modify, limit or discontinue features at any time, including cooldowns, quota protections
            and overlay behavior.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="google-youtube" num="04" title="Google &amp; YouTube">
        <p>
          The Service uses YouTube API Services. By using ApexBuddy, you agree to be bound by the{" "}
          <a href={EXTERNAL_LINKS.youtubeTerms} target="_blank" rel="noopener noreferrer">
            YouTube Terms of Service
          </a>{" "}
          and acknowledge the{" "}
          <a href={EXTERNAL_LINKS.googlePrivacy} target="_blank" rel="noopener noreferrer">
            Google Privacy Policy
          </a>
          .
        </p>
        <ul>
          <li>
            ApexBuddy requests the YouTube scope (<code>youtube.force-ssl</code>) so it can read your channel,
            live broadcasts, video details you submit and live chat messages — and, only when you explicitly turn
            on Chat Bot replies or timers, post your configured plain-text messages to your active live chat. It
            never edits or deletes videos or comments.
          </li>
          <li>
            You are responsible for complying with the YouTube Terms of Service, Google APIs Terms of Service,
            YouTube Community Guidelines and any applicable platform policies in how you use ApexBuddy on your
            stream.
          </li>
          <li>
            Google alone controls Google sign-in, YouTube API quotas, pricing and availability. We do not
            guarantee that the YouTube Data API will remain available, within quota or error-free.
          </li>
          <li>
            You can revoke ApexBuddy&rsquo;s access at any time in your{" "}
            <a href={EXTERNAL_LINKS.googlePermissions} target="_blank" rel="noopener noreferrer">
              Google Account permissions
            </a>
            . Revoking access stops the chat listener from reading YouTube until you reconnect.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="your-content" num="05" title="Your content &amp; sounds">
        <p>
          &ldquo;Your Content&rdquo; means sound files, direct audio URLs, triggers, labels, categories, settings
          and other material you add to the Service. You keep ownership of Your Content.
        </p>
        <ul>
          <li>
            <strong>Limited license:</strong> you grant us a worldwide, non-exclusive, royalty-free license to
            host, store, cache, play and transmit Your Content only as needed to operate the Service for you
            (dashboard playback, storage, realtime delivery to your overlay, and the optional public leaderboard).
          </li>
          <li>
            <strong>Your rights:</strong> you represent and warrant that you own or have all necessary rights,
            licenses and permissions to use, upload and play Your Content — including any music, sound effects,
            memes, voices or clips — and that doing so does not infringe anyone&rsquo;s intellectual property,
            privacy or publicity rights.
          </li>
          <li>
            <strong>Uploaded audio is public-read:</strong> files you upload are stored in a public-read storage
            bucket under an unguessable path under your account. Anyone with the file URL can play it. Do not
            upload private, confidential or sensitive recordings.
          </li>
          <li>
            <strong>Removal:</strong> we may remove or disable content that we believe violates these Terms or the
            law, or in response to a valid takedown request. You can delete your own commands and uploaded sounds
            at any time.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="acceptable-use" num="06" title="Acceptable use">
        <p>
          Your use of the Service must comply with our{" "}
          <Link href="/acceptable-use">Acceptable Use Policy</Link>, which is part of these Terms. In short, do
          not use ApexBuddy to break the law, infringe rights, harass people, or attack, overload or abuse the
          Service, its infrastructure or other users. Prohibited conduct includes unauthorized access attempts,
          bypassing security or RLS, brute-forcing overlay keys, scraping, denial-of-service, spam and evading
          cooldowns, quotas or rate limits.
        </p>
      </LegalSection>

      <LegalSection id="streamer-duties" num="07" title="Streamer responsibilities">
        <p>
          You are the host of your channel and your community. You are responsible for:
        </p>
        <ul>
          <li>
            Choosing sounds, triggers, labels and commands that are lawful, appropriate for your audience and
            safe for viewers&rsquo; ears and devices.
          </li>
          <li>
            Moderating your chat, your viewers and your command abuse, and setting sensible cooldowns, global
            cooldowns and point costs.
          </li>
          <li>
            Making any disclosures required by law, YouTube or your sponsors — for example, clearly labelling
            paid promotions and not presenting ApexBuddy loyalty points as money or gambling.
          </li>
          <li>
            Keeping your overlay URL secret. Anyone with the URL can see sounds played and, if enabled, your
            top viewers&rsquo; display names and balances. Regenerate the key if it leaks.
          </li>
          <li>
            Obtaining any consents needed from people whose voices, names or content appear in Your Content.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="points" num="08" title="Loyalty points">
        <p>
          ApexBuddy can award viewers virtual &ldquo;points&rdquo; for chatting, charge a point cost for certain
          commands and show a leaderboard. Points are a gameplay/engagement feature:
        </p>
        <ul>
          <li>
            Points have <strong>no monetary value</strong>, are not redeemable for cash, goods or services, are
            non-transferable and create no property or payment right.
          </li>
          <li>
            Points are tracked per streamer and viewer (based on YouTube channel ID or display name), can be
            adjusted or removed by the streamer, and may be reset or lost if the Service changes or is
            discontinued.
          </li>
          <li>
            We are not a payment processor, bank, gambling operator or prize sponsor. Do not sell, trade or
            promise points for money or real-world rewards.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="third-parties" num="09" title="Third-party services">
        <p>
          The Service depends on Google (sign-in and YouTube API), Supabase (database, storage, realtime) and
          Vercel (hosting). Your use of those services is governed by their own terms and privacy policies. We
          are not responsible for third-party outages, quota changes, account suspensions or actions taken by
          YouTube or Google against your channel. Direct audio URLs you paste are fetched by your own browser
          and OBS overlay from third-party hosts.
        </p>
      </LegalSection>

      <LegalSection id="availability" num="10" title="Availability &amp; changes">
        <p>
          The Service is provided on a best-effort, free-tier basis. It requires your open dashboard tab to
          listen to chat and coordinate sounds, and depends on third-party services that may pause, throttle or
          change. We do not guarantee uptime, latency, delivery of any sound, quota availability, data retention
          or that the Service will remain available or unchanged.
        </p>
        <p>
          We may modify, suspend or discontinue all or part of the Service at any time, with or without notice.
          We will try to give reasonable notice of material changes when practical, but urgent security or
          legal fixes may be immediate.
        </p>
      </LegalSection>

      <LegalSection id="termination" num="11" title="Termination">
        <p>
          You may stop using the Service at any time and revoke Google access from your account. You can clear
          your data as described in the <Link href="/privacy#retention">Privacy Policy</Link> or contact us for
          full account deletion.
        </p>
        <p>
          We may suspend or terminate your access if we reasonably believe you violated these Terms, created
          risk or legal exposure, or abused the Service or its infrastructure. Where appropriate we may first
          remove offending content or rotate keys. Sections that by their nature should survive termination
          (such as content licenses, disclaimers, liability limits and indemnities) survive.
        </p>
      </LegalSection>

      <LegalSection id="disclaimers" num="12" title="Disclaimers">
        <LegalCallout tone="info" title="Plain-language summary">
          <p>
            ApexBuddy is a free tool provided as-is. It may miss commands, hit YouTube quotas, play the wrong
            sound or go offline — test it before you go live and keep a backup plan.
          </p>
        </LegalCallout>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE SERVICE AND ALL CONTENT, SOUNDS, POINTS AND FEATURES ARE
          PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo;, WITHOUT WARRANTIES OF ANY KIND, WHETHER
          EXPRESS, IMPLIED OR STATUTORY, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
          PURPOSE, TITLE, NON-INFRINGEMENT, ACCURACY, QUIET ENJOYMENT OR UNINTERRUPTED, SECURE OR ERROR-FREE
          OPERATION. We do not warrant that the Service will be compatible with your OBS setup, stream platform,
          browser or device, or that sounds will play correctly or at safe volumes. Some jurisdictions do not
          allow certain warranties to be excluded, so some of the above may not apply to you.
        </p>
      </LegalSection>

      <LegalSection id="liability" num="13" title="Limitation of liability">
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT WILL APEXBUDDY OR ITS OPERATORS, CONTRIBUTORS OR
          SUPPLIERS BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY OR PUNITIVE
          DAMAGES, OR FOR LOSS OF PROFITS, REVENUE, SUBSCRIBERS, VIEWERS, GOODWILL, DATA, SOUNDS, LOGS, POINTS OR
          BUSINESS OPPORTUNITY, ARISING OUT OF OR RELATING TO THE SERVICE OR THESE TERMS, EVEN IF ADVISED OF THE
          POSSIBILITY. THIS INCLUDES MISSED OR MISFIRED SOUNDS, YOUTUBE STRIKES OR CHAT INCIDENTS, CONTENT YOU
          UPLOAD, AND SERVICE OUTAGES.
        </p>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, OUR TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS RELATING TO THE
          SERVICE WILL NOT EXCEED THE GREATER OF (A) THE AMOUNT YOU PAID US FOR THE SERVICE IN THE TWELVE (12)
          MONTHS BEFORE THE EVENT GIVING RISE TO THE CLAIM (WHICH FOR THE FREE SERVICE IS ZERO) OR (B) USD $50.
          Nothing in these Terms limits liability that cannot be limited by law, including liability for fraud,
          wilful misconduct or death or personal injury caused by negligence.
        </p>
      </LegalSection>

      <LegalSection id="indemnity" num="14" title="Indemnification">
        <p>
          To the extent permitted by law, you agree to defend, indemnify and hold harmless ApexBuddy and its
          operators from and against claims, damages, losses, liabilities and expenses (including reasonable legal
          fees) arising out of or relating to: (a) Your Content, including copyright or other intellectual
          property claims over sounds you use; (b) your use of the Service, your channel or your chat; or (c) your
          breach of these Terms or applicable law. We will notify you of such claims and may participate in the
          defense.
        </p>
      </LegalSection>

      <LegalSection id="law" num="15" title="Governing law &amp; disputes">
        <p>
          These Terms are governed by the laws of the jurisdiction in which the operator of the ApexBuddy
          instance you use is established, without regard to conflict-of-law rules. Before filing a claim, please
          contact us at <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> so we can try to resolve
          the issue informally. Nothing in this section deprives you of mandatory consumer protections or the
          right to bring a claim in a court where you are entitled to do so under the law of your country of
          residence.
        </p>
        <p>
          If any provision of these Terms is found unenforceable, the rest will remain in effect, and the
          unenforceable provision will be limited to the minimum extent necessary. Our failure to enforce a
          provision is not a waiver. These Terms, together with the Privacy Policy, Cookie Policy and Acceptable
          Use Policy, are the entire agreement between you and us regarding the Service.
        </p>
      </LegalSection>

      <LegalSection id="changes" num="16" title="Changes to these terms">
        <p>
          We may update these Terms from time to time to reflect changes to the Service or the law. When we do,
          we will update the &ldquo;Last updated&rdquo; date at the top of this page and, for material changes,
          provide a reasonable notice in the app. Continuing to use the Service after the effective date means
          you accept the updated Terms. If you do not agree, stop using the Service.
        </p>
      </LegalSection>

      <LegalSection id="contact" num="17" title="Contact">
        <p>
          Questions about these Terms? Email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. For privacy requests, see the{" "}
          <Link href="/privacy#contact">Privacy Policy</Link>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
