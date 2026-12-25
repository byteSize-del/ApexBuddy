import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalCallout,
  LegalSection,
  LegalShell,
  type LegalTocItem,
} from "@/components/legal/LegalShell";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Acceptable Use Policy — ApexBuddy",
  description:
    "Ground rules for sounds, chat commands, YouTube content, viewer points and security when using ApexBuddy.",
};

const TOC: LegalTocItem[] = [
  { id: "scope", title: "Purpose & scope" },
  { id: "sounds-content", title: "Sounds & content standards" },
  { id: "streaming", title: "Streaming & chat conduct" },
  { id: "points", title: "Points & viewers" },
  { id: "security", title: "Technical security" },
  { id: "enforcement", title: "Reporting & enforcement" },
  { id: "changes", title: "Changes & contact" },
];

export default function AcceptableUsePage() {
  return (
    <LegalShell
      current="/acceptable-use"
      kicker="Acceptable Use Policy"
      title="Acceptable Use Policy"
      summary="ApexBuddy plays sounds on your stream and reads your live chat. This policy sets the ground rules so the Service stays lawful, safe and pleasant for streamers, viewers and the people who run it."
      toc={TOC}
    >
      <LegalSection id="scope" num="01" title="Purpose &amp; scope">
        <p>
          This Acceptable Use Policy (&ldquo;AUP&rdquo;) is part of our <Link href="/terms">Terms of Service</Link>{" "}
          and applies to everyone who uses ApexBuddy: streamers who sign in, viewers whose chat commands trigger
          sounds or loyalty points, and anyone who opens an overlay URL. Capitalized terms not defined here have
          the meaning given in the Terms of Service.
        </p>
        <p>
          If you see something on a stream using ApexBuddy that breaks these rules, please report it to{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection id="sounds-content" num="02" title="Sounds &amp; content standards">
        <p>You are responsible for every file, audio URL, trigger, label and command you add. Do not upload, link to or play content that:</p>
        <ul>
          <li>
            Violates the law or anyone&rsquo;s rights — including copyrighted music, clips, sound effects,
            broadcasts, voices or trademarks you do not have permission or a valid license to use.
          </li>
          <li>
            Is sexual content involving minors, non-consensual intimate imagery, or otherwise exploits or harms
            minors.
          </li>
          <li>
            Promotes violence, terrorism, self-harm, fraud, phishing, malware, illegal drugs or other illegal
            activity.
          </li>
          <li>
            Harasses, bullies, threatens, doxxes or demeans a person or group, or incites hatred based on race,
            ethnicity, religion, sex, gender identity, sexual orientation, disability or similar characteristics.
          </li>
          <li>
            Contains private or sensitive information about someone without their consent (for example someone
            else&rsquo;s voice recordings, phone numbers, addresses or personal data).
          </li>
          <li>
            Is designed to harm viewers&rsquo; devices or ears — for example genuinely dangerous or painfully
            loud audio, jumpscare blasts at extreme volume, or files that exploit audio-player bugs.
          </li>
        </ul>
        <p>
          Sound effects can be loud and startling. Keep volumes reasonable, use cooldowns and global cooldowns,
          warn your audience if you use intense sounds, and remember uploads are public-read once you know their
          URL.
        </p>
      </LegalSection>

      <LegalSection id="streaming" num="03" title="Streaming &amp; chat conduct">
        <p>When using ApexBuddy on a livestream, you agree to:</p>
        <ul>
          <li>
            Follow the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms of Service</a>,{" "}
            <a href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noopener noreferrer">
              YouTube Community Guidelines
            </a>{" "}
            and any other platform rules that apply to your broadcast.
          </li>
          <li>
            Moderate your chat and your commands. Do not configure commands that produce harassment, spam,
            slurs, sexual content or illegal material on stream, and use cooldowns, point costs and the STOP ALL
            control to keep playback under control.
          </li>
          <li>
            Not use ApexBuddy to run scams, fake giveaways, misleading promotions, gambling or fraud, and not to
            misrepresent that ApexBuddy or YouTube endorses your stream.
          </li>
          <li>
            Make any sponsorship, advertising or affiliate disclosures required by law or platform policy.
          </li>
          <li>
            Respect your viewers&rsquo; privacy — do not configure labels, sounds or leaderboards to expose
            someone&rsquo;s personal information.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="points" num="04" title="Points &amp; viewers">
        <p>
          Loyalty points are a free engagement feature with no monetary value (see the{" "}
          <Link href="/terms#points">Terms of Service</Link>). Streamers and viewers must not:
        </p>
        <ul>
          <li>
            Sell, buy, trade or promise points for money, goods, prizes or anything of real-world value, or run
            lotteries, wagering or sweepstakes around points without complying with applicable law and platform
            rules.
          </li>
          <li>
            Use the points system or overlay leaderboard to harass, single out or expose viewers, or to collect
            personal information beyond the display name and points balance the Service provides.
          </li>
          <li>
            Spam chat with automated messages, bots or scripts to farm points, evade the earn cooldown, or
            trigger commands faster than intended.
          </li>
          <li>
            Attempt to manipulate another viewer&rsquo;s balance, impersonate others, or abuse the manual
            adjustment tools for fraud.
          </li>
        </ul>
        <p>
          The streamer&rsquo;s own channel rules may add to these standards for their community. If you are a
          viewer and want your points balance removed, contact the streamer or us.
        </p>
      </LegalSection>

      <LegalSection id="security" num="05" title="Technical security">
        <LegalCallout tone="warn" title="Don’t attack or probe the Service">
          <p>
            Security testing without written permission, bypassing access controls, or overloading the Service
            can lead to immediate suspension and, where applicable, referral to authorities.
          </p>
        </LegalCallout>
        <p>You must not:</p>
        <ul>
          <li>
            Access or attempt to access another streamer&rsquo;s account, database rows, storage files, overlay
            key or Realtime channel, or brute-force, guess or share overlay keys.
          </li>
          <li>
            Bypass or interfere with authentication, Row Level Security, rate limits, quotas, cooldowns or point
            costs.
          </li>
          <li>
            Reverse engineer, scrape, mirror or resell the Service, or use the ApexBuddy API relay for anything
            other than the app&rsquo;s own allowlisted YouTube requests.
          </li>
          <li>
            Upload malware, oversized files, prohibited file types, or files that exploit player or browser
            vulnerabilities; or attempt to hack the Service, its infrastructure or other users.
          </li>
          <li>
            Send automated requests that overload Supabase, Vercel, Google or ApexBuddy, or misuse shared
            realtime channels by publishing to channels you do not own.
          </li>
          <li>
            Use the Service in a way that violates Google API Services terms, YouTube API Services terms or
            third-party terms.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="enforcement" num="06" title="Reporting &amp; enforcement">
        <h3>Reporting abuse</h3>
        <p>
          Email <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> to report content or behavior
          that breaks this policy. Include the stream or overlay URL, the trigger or sound involved, a description
          of the issue and screenshots or timestamps if you have them. For copyright concerns, identify the
          protected work, the material you believe infringes it, and your contact details.
        </p>
        <h3>What we may do</h3>
        <p>
          Depending on severity, we may take any of the following steps, with or without prior notice:
        </p>
        <ul>
          <li>Remove or disable offending commands, sounds or content.</li>
          <li>Warn the streamer or viewer, or apply limits on the account or overlay.</li>
          <li>Rotate overlay keys or suspend the streamer&rsquo;s access.</li>
          <li>Report illegal activity to law enforcement where required or appropriate.</li>
        </ul>
        <p>
          If you believe we acted in error, email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> with details and we will review.
        </p>
      </LegalSection>

      <LegalSection id="changes" num="07" title="Changes &amp; contact">
        <p>
          We may update this AUP as the Service changes. We will revise the &ldquo;Last updated&rdquo; date at
          the top and, for material changes, give notice in the app. Questions? Email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
