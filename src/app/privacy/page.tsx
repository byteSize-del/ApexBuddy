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
  title: "Privacy Policy — ApexBuddy",
  description:
    "How ApexBuddy collects, uses, stores and deletes your Google account, YouTube channel, livestream and live chat data.",
};

const TOC: LegalTocItem[] = [
  { id: "overview", title: "Overview" },
  { id: "data-we-collect", title: "Data we collect" },
  { id: "google-data", title: "Google & YouTube data" },
  { id: "how-we-use", title: "How we use data" },
  { id: "sharing", title: "When we share data" },
  { id: "retention", title: "Storage, retention & deletion" },
  { id: "cookies", title: "Cookies & browser storage" },
  { id: "security", title: "Security" },
  { id: "your-choices", title: "Your choices & rights" },
  { id: "children", title: "Children’s privacy" },
  { id: "international", title: "International transfers" },
  { id: "changes", title: "Changes to this policy" },
  { id: "contact", title: "Contact" },
];

export default function PrivacyPage() {
  return (
    <LegalShell
      current="/privacy"
      kicker="Privacy Policy"
      title="Privacy Policy"
      summary="ApexBuddy is a soundboard and chat-command companion for YouTube Live. This policy explains exactly what we read from your Google account and YouTube channel, how the dashboard and OBS overlay handle it, and how you can access or delete it."
      toc={TOC}
    >
      <LegalSection id="overview" num="01" title="Overview">
        <p>
          ApexBuddy (&ldquo;ApexBuddy&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) turns commands in your YouTube
          live chat into sound effects played through OBS Studio. This Privacy Policy covers the ApexBuddy
          website, dashboard, API relay and transparent OBS overlay (together, the &ldquo;Service&rdquo;).
        </p>
        <p>
          We designed ApexBuddy to collect as little as possible. You sign in with Google only to prove who you
          are, read your own YouTube channel, livestream and live chat, and — only when you turn on the Chat Bot
          in your dashboard — post your own plain-text replies, redemption notices or timed messages into your
          live chat. Our use of information received from Google APIs is limited as described in{" "}
          <a href="#google-data">Section 03</a>.
        </p>
        <p>
          By using the Service you agree to the handling described here. This policy works together with our{" "}
          <Link href="/terms">Terms of Service</Link> and <Link href="/cookies">Cookie Policy</Link>.
        </p>
      </LegalSection>

      <LegalSection id="data-we-collect" num="02" title="What we collect">
        <h3>Google account details</h3>
        <p>
          When you choose <strong>Continue with Google</strong>, authentication is handled by Supabase Auth using
          Google OAuth. We receive your basic Google account information: your <strong>email address</strong>,{" "}
          <strong>name</strong>, Google account identifier and, if Google provides one, your profile picture. Your
          email and name are stored on your ApexBuddy profile so the dashboard can show who is signed in.
        </p>

        <h3>YouTube channel &amp; livestream data</h3>
        <p>
          With your permission we request the{" "}
          <code>https://www.googleapis.com/auth/youtube.force-ssl</code> scope. Using the YouTube Data API v3, while
          you use the Service, we read:
        </p>
        <ul>
          <li>
            <strong>Your channel:</strong> channel ID, channel title, avatar URL and subscriber count.
          </li>
          <li>
            <strong>Your livestreams:</strong> the ID and live-chat ID of your active live broadcast so the
            dashboard can attach to its chat automatically, or the title and live-chat ID of a video URL or video
            ID you paste into the manual override.
          </li>
          <li>
            <strong>Live chat messages:</strong> the message text, timestamp, author display name and author
            channel ID needed to spot <code>!command</code> messages and award loyalty points.
          </li>
        </ul>
        <p>
          When you explicitly enable YouTube chat posting in your Chat Bot settings, ApexBuddy also sends your
          configured plain-text redemption messages, text-command replies and timed messages to your active live
          chat using your account. ApexBuddy never deletes or moderates YouTube content, and never accesses Gmail,
          Google Drive, Contacts or any Google service you have not connected.
        </p>

        <h3>Content you create in ApexBuddy</h3>
        <ul>
          <li>
            <strong>Commands:</strong> trigger, label, category, audio URL, volume, sound cooldown,
            per-viewer cooldown, point cost, play count and enabled state.
          </li>
          <li>
            <strong>Audio:</strong> sound files you upload to our Supabase Storage bucket (up to 5 MB each) or
            direct audio links you paste. Uploaded files are stored under a folder unique to your account.
          </li>
          <li>
            <strong>Settings:</strong> master volume, global cooldown, per-viewer board cooldown, viewer
            point rules, overlay leaderboard preferences and your secret overlay key.
          </li>
          <li>
            <strong>Activity logs:</strong> when a command fires, the trigger, viewer display name, source
            (YouTube chat or your dashboard), result (played, cooldown or insufficient points) and time.
          </li>
          <li>
            <strong>Viewer loyalty balances:</strong> for chat viewers, a key derived from their YouTube author
            channel ID (or lowercased display name when no channel ID is provided), display name, point balance,
            lifetime earned/spent totals and first/last-seen timestamps.
          </li>
        </ul>

        <h3>Chat messages and viewer data</h3>
        <p>
          Live chat is processed in your open dashboard tab to detect commands and calculate points. We do{" "}
          <strong>not</strong> store your chat history as a message archive — message text is discarded after the
          command and points logic runs. Only the resulting log row (trigger, viewer name, status, time) and the
          viewer&rsquo;s points balance are saved.
        </p>

        <h3>Technical data and preferences</h3>
        <p>
          Like most web apps, our hosting and infrastructure providers process standard technical information
          needed to deliver the Service, such as IP address, browser/device type, timestamps and requested URLs,
          in their server logs. Your browser also keeps a few essential preferences and tokens as described in
          our <Link href="/cookies">Cookie Policy</Link>.
        </p>
      </LegalSection>

      <LegalSection id="google-data" num="03" title="How we use Google & YouTube data">
        <LegalCallout tone="key" title="Limited Use disclosure">
          <p>
            ApexBuddy&rsquo;s use and transfer to any other app of information received from Google APIs will
            adhere to the{" "}
            <a
              href={EXTERNAL_LINKS.googleApiPolicy}
              target="_blank"
              rel="noopener noreferrer"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
        </LegalCallout>

        <p>Information received from Google APIs is used only to provide and improve the user-facing features of ApexBuddy:</p>
        <ul>
          <li>
            <strong>Channel linking:</strong> show your channel name, avatar and subscriber count in the
            dashboard.
          </li>
          <li>
            <strong>Chat listener:</strong> find your active livestream and poll its live chat to recognize
            commands and award loyalty points.
          </li>
          <li>
            <strong>Playback &amp; overlay:</strong> send matched sounds and points updates to your dashboard and
            OBS overlay, and record the activity log.
          </li>
        </ul>
        <p>
          We do <strong>not</strong> use Google user data for advertising, remarketing, creditworthiness,
          eligibility or profiling; we do not sell it; we do not share it with data brokers; and we do not use it
          to train, fine-tune or improve generalized artificial-intelligence or machine-learning models. No human
          at ApexBuddy reads your Google data except when you ask for support, when necessary for security or
          abuse investigation, or when required by law.
        </p>

        <h3>Your Google OAuth token</h3>
        <p>
          The YouTube access token Google issues is stored in an <strong>HttpOnly</strong>,{" "}
          <strong>SameSite=Lax</strong> cookie (marked <strong>Secure</strong> on HTTPS) set by our auth
          callback. Browser JavaScript cannot read it, and it is never written to <code>sessionStorage</code>,{" "}
          <code>localStorage</code> or our database. When the dashboard needs channel, livestream or live-chat
          data (or sends an enabled chat bot reply), it calls ApexBuddy&rsquo;s same-origin relay (<code>/api/youtube/*</code>). The relay verifies
          your Supabase session, applies a per-user rate limit, attaches the token on the server and forwards
          only allowlisted YouTube API requests; the token and message contents are never logged, echoed back or stored. The cookie is
          deleted when you sign out, when Google rejects it as expired or revoked, or after about 55 minutes,
          whichever comes first.
        </p>
        <p>
          Our server and relay operational logs are structured and minimized: request ID, HTTP method, route,
          status code, duration and error code only — never YouTube tokens, cookies, email addresses or chat
          message contents.
        </p>

        <h3>YouTube API Services</h3>
        <p>
          ApexBuddy uses YouTube API Services. By using ApexBuddy, you agree to be bound by the{" "}
          <a href={EXTERNAL_LINKS.youtubeTerms} target="_blank" rel="noopener noreferrer">
            YouTube Terms of Service
          </a>
          . You can review Google&rsquo;s practices in the{" "}
          <a href={EXTERNAL_LINKS.googlePrivacy} target="_blank" rel="noopener noreferrer">
            Google Privacy Policy
          </a>
          .
        </p>
        <p>
          You can revoke ApexBuddy&rsquo;s access to your Google account at any time from your{" "}
          <a href={EXTERNAL_LINKS.googlePermissions} target="_blank" rel="noopener noreferrer">
            Google Account permissions
          </a>{" "}
          page. Revoking access stops future YouTube reads; you can sign in again to reconnect.
        </p>
      </LegalSection>

      <LegalSection id="how-we-use" num="04" title="How we use data">
        <ul>
          <li>
            <strong>Provide the Service:</strong> sign you in, link your channel, detect your livestream, parse
            chat commands, play sounds, track loyalty points and ship events to your OBS overlay.
          </li>
          <li>
            <strong>Keep it reliable:</strong> remember your settings and preferences (volume, mute, cooldowns,
            points rules), show your activity log and recover from connection drops.
          </li>
          <li>
            <strong>Protect users:</strong> prevent abuse, enforce cooldowns and point costs, debug errors and
            enforce our <Link href="/acceptable-use">Acceptable Use Policy</Link>.
          </li>
          <li>
            <strong>Communicate:</strong> respond when you contact us for support or privacy requests.
          </li>
          <li>
            <strong>Legal compliance:</strong> meet our obligations and enforce our terms.
          </li>
        </ul>
        <p>
          Where the law requires a legal basis (for example under the UK/EU GDPR), we rely on: performance of a
          contract with you (providing the Service you signed in for), our legitimate interests (keeping the
          Service secure and working), your consent (when you authorize Google sign-in and YouTube access, which
          you can withdraw at any time), and legal obligation where applicable.
        </p>
      </LegalSection>

      <LegalSection id="sharing" num="05" title="When we share data">
        <p>
          <strong>We do not sell your personal information</strong> and we do not share it for cross-context
          behavioral advertising. We share data only with the providers that make ApexBuddy run, under their own
          privacy commitments:
        </p>
        <ul>
          <li>
            <strong>Supabase</strong> — authentication, Postgres database, file storage and Realtime
            Broadcast. See the{" "}
            <a href={EXTERNAL_LINKS.supabasePrivacy} target="_blank" rel="noopener noreferrer">
              Supabase Privacy Policy
            </a>
            .
          </li>
          <li>
            <strong>Vercel</strong> — hosting and delivery of the website and the small API relay. See the{" "}
            <a href={EXTERNAL_LINKS.vercelPrivacy} target="_blank" rel="noopener noreferrer">
              Vercel Privacy Policy
            </a>
            .
          </li>
          <li>
            <strong>Google</strong> — sign-in and YouTube Data API requests when you connect your channel. See the{" "}
            <a href={EXTERNAL_LINKS.googlePrivacy} target="_blank" rel="noopener noreferrer">
              Google Privacy Policy
            </a>
            .
          </li>
        </ul>

        <h3>What your OBS overlay can see</h3>
        <p>
          The overlay is designed to be public-keyed, not account-authenticated. Anyone who has your secret
          overlay URL (which contains your overlay key) can see the sounds it plays, the trigger, label and viewer
          display name shown in play toasts, &ldquo;needs points&rdquo; notices (viewer name, cost and balance),
          and — if you enable it — your leaderboard of top viewer display names, points and ranks. The overlay
          never receives your email address, account ID, viewer channel IDs or OAuth token. Keep your overlay URL
          private and regenerate the key if it leaks.
        </p>

        <h3>Other situations</h3>
        <ul>
          <li>
            <strong>Legal &amp; safety:</strong> we may disclose data if required by law or necessary to protect
            rights, safety or security, or to investigate abuse.
          </li>
          <li>
            <strong>Service providers&rsquo; sub-processors:</strong> Supabase, Vercel and Google may process data
            in other countries as described in their policies.
          </li>
          <li>
            <strong>Business changes:</strong> if the Service is reorganized, data may be transferred as part of
            that change, still subject to this policy.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="retention" num="06" title="Storage, retention & deletion">
        <p>
          Data is stored in the Supabase project configured by the ApexBuddy operator running your instance, and
          pages are served by Vercel. Uploaded sounds are kept in a public-read storage bucket under a folder
          unique to your account — anyone who has a file&rsquo;s URL can play it — so avoid uploading private
          recordings.
        </p>

        <h3>How long we keep data</h3>
        <ul>
          <li>
            <strong>Profile &amp; settings:</strong> while your account is active, until you ask us to delete
            it.
          </li>
          <li>
            <strong>Commands &amp; uploaded sounds:</strong> until you delete the command (which removes its
            uploaded file on a best-effort basis) or delete your account.
          </li>
          <li>
            <strong>Activity logs:</strong> until you press <strong>Clear log</strong> or delete your account.
          </li>
          <li>
            <strong>Viewer points balances:</strong> while the channel uses loyalty points, until removed by the
            streamer or on account deletion.
          </li>
          <li>
            <strong>Browser tokens:</strong> the YouTube token cookie is{" "}
            <code>HttpOnly</code>, <code>Secure</code> on HTTPS and <code>SameSite=Lax</code>; it lasts until
            sign-out, until Google rejects the token, or for at most ~55 minutes.
          </li>
          <li>
            <strong>Provider logs:</strong> retained for a short period by Supabase and Vercel under their own
            policies.
          </li>
        </ul>

        <h3>Deleting your data</h3>
        <ul>
          <li>
            <strong>In the app:</strong> clear your Activity Log, delete commands (and their sounds), regenerate
            your overlay key, sign out to clear the YouTube token cookie, and edit settings at any time.
          </li>
          <li>
            <strong>Google access:</strong> remove ApexBuddy from your{" "}
            <a href={EXTERNAL_LINKS.googlePermissions} target="_blank" rel="noopener noreferrer">
              Google Account permissions
            </a>
            .
          </li>
          <li>
            <strong>Full account deletion:</strong> email{" "}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Privacy%20request%20—%20delete%20my%20data`}>
              {LEGAL_CONTACT_EMAIL}
            </a>{" "}
            from the Google account you signed in with. We will delete your profile and the rows that cascade
            from it (commands, activity logs, viewer points balances) and your uploaded sound files, and confirm
            when done. Backup copies, if any, expire on the provider&rsquo;s normal backup cycle.
          </li>
          <li>
            <strong>Chat viewers:</strong> if you appear on a streamer&rsquo;s points table and want your balance
            removed, ask that streamer or contact us and we will help route the request.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="cookies" num="07" title="Cookies & browser storage">
        <p>
          ApexBuddy uses only essential cookies and browser storage: sign-in session cookies managed by Supabase
          Auth, a short-lived HttpOnly YouTube token cookie, and a few local preferences such as your mute toggle
          and the dismissed storage notice. We do not use advertising cookies, analytics scripts, pixels or
          cross-site tracking. Every item is listed in our <Link href="/cookies">Cookie Policy</Link>.
        </p>
      </LegalSection>

      <LegalSection id="security" num="08" title="Security">
        <p>
          We work to protect your information with measures including:
        </p>
        <ul>
          <li>
            Row Level Security on every database table, so your rows are only readable and writable by your
            signed-in account.
          </li>
          <li>
            Per-user storage folder policies and server-side upload limits.
          </li>
          <li>
            No service-role or secret keys in the browser; the app uses only the public anon key with RLS.
          </li>
          <li>
            Scoped YouTube OAuth, short-lived HttpOnly token handling and a secret overlay key you can rotate at
            any time.
          </li>
          <li>
            Sanitized database functions for the overlay so it never receives emails, account IDs or tokens.
          </li>
        </ul>
        <p>
          No online service is perfectly secure. If you believe your account or overlay key has been
          compromised, regenerate the key, revoke Google access and contact us.
        </p>
      </LegalSection>

      <LegalSection id="your-choices" num="09" title="Your choices & rights">
        <ul>
          <li>
            <strong>Access &amp; correction:</strong> view and update your account details, settings, commands
            and logs in the dashboard, or contact us for a copy of your data.
          </li>
          <li>
            <strong>Deletion:</strong> clear logs, delete commands, or request full account deletion as described
            in <a href="#retention">Section 06</a>.
          </li>
          <li>
            <strong>Withdraw consent:</strong> sign out to end the session and clear the tab token, or revoke
            ApexBuddy in your{" "}
            <a href={EXTERNAL_LINKS.googlePermissions} target="_blank" rel="noopener noreferrer">
              Google Account permissions
            </a>
            . Withdrawing consent does not affect processing that already happened.
          </li>
          <li>
            <strong>Object, restrict or port:</strong> depending on where you live (for example EEA/UK GDPR or
            California CCPA/CPRA), you may have the right to object, restrict processing, request portability,
            or appeal a refusal. You can also lodge a complaint with your local data-protection authority.
          </li>
          <li>
            <strong>No sale or sharing for ads:</strong> we do not sell personal information or share it for
            cross-context behavioral advertising, and we will not discriminate against you for exercising your
            rights.
          </li>
          <li>
            <strong>Cookies:</strong> clear or block cookies and site data in your browser at any time; blocking
            essential cookies will prevent sign-in.
          </li>
        </ul>
        <p>
          To exercise a right, email <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. We may
          need to verify your request by matching the email you write from to the Google account on file, and we
          respond within the time required by applicable law.
        </p>
      </LegalSection>

      <LegalSection id="children" num="10" title="Children’s privacy">
        <p>
          ApexBuddy is not directed to children under 13 (or the minimum age for digital consent in your
          country, if higher). We do not knowingly collect personal information from children. If you believe a
          child has provided us information, contact us and we will delete it. YouTube itself requires users to
          be at least 13 or have a parent&rsquo;s permission where applicable; you must meet YouTube&rsquo;s
          requirements to connect a channel.
        </p>
      </LegalSection>

      <LegalSection id="international" num="11" title="International transfers">
        <p>
          ApexBuddy and its infrastructure providers (Supabase, Vercel, Google) may store and process data in
          countries other than your own, including the United States. Where required by law, we rely on
          appropriate safeguards such as standard contractual clauses offered by those providers.
        </p>
      </LegalSection>

      <LegalSection id="changes" num="12" title="Changes to this policy">
        <p>
          We may update this policy as the Service evolves. When we do, we will revise the &ldquo;Last
          updated&rdquo; date at the top of this page and, for material changes, provide a clear notice in the
          app. Continuing to use ApexBuddy after an update means you accept the revised policy to the extent
          permitted by law.
        </p>
      </LegalSection>

      <LegalSection id="contact" num="13" title="Contact">
        <p>
          Questions, requests or complaints about privacy? Email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. Please include enough detail for us
          to understand your request and the Google account involved. If you are in the EEA or UK and are not
          satisfied with our response, you may complain to your local data-protection supervisory authority.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
