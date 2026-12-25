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
  title: "Cookie Policy — ApexBuddy",
  description:
    "The essential cookies and browser-storage keys ApexBuddy uses to sign you in, protect your YouTube token and store preferences — and what it never uses.",
};

const TOC: LegalTocItem[] = [
  { id: "overview", title: "Overview" },
  { id: "cookies", title: "Cookies we set" },
  { id: "browser-storage", title: "Browser storage" },
  { id: "what-we-dont-use", title: "What we never use" },
  { id: "managing", title: "Managing storage" },
  { id: "changes", title: "Changes" },
  { id: "contact", title: "Contact" },
];

export default function CookiesPage() {
  return (
    <LegalShell
      current="/cookies"
      kicker="Cookie Policy"
      title="Cookie Policy"
      summary="ApexBuddy works with a tiny, strictly necessary set of cookies and browser-storage keys: sign-in, a short-lived secure YouTube token cookie, and a few interface preferences. There are no advertising or analytics cookies."
      toc={TOC}
    >
      <LegalSection id="overview" num="01" title="Overview">
        <p>
          This Cookie Policy explains how ApexBuddy uses cookies and similar browser technologies such as{" "}
          <code>localStorage</code> and <code>sessionStorage</code> on this website, in the dashboard and in the
          OBS overlay. It supplements our <Link href="/privacy">Privacy Policy</Link>.
        </p>
        <p>
          We only use <strong>strictly necessary</strong> storage: items required to sign you in and to remember
          a few interface preferences. Because none of it is used for advertising, analytics or cross-site tracking,
          there is no tracking to opt out of — the notice you see on first visit is informational.
        </p>
      </LegalSection>

      <LegalSection id="cookies" num="02" title="Cookies we set">
        <p>
          All cookies listed here are first-party (set on the ApexBuddy domain) and exist only to run the
          Service. Actual cookie names depend on your Supabase project reference and may be split across numbered
          chunks.
        </p>
        <div className="legal-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Set by</th>
                <th scope="col">Purpose</th>
                <th scope="col">Duration</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>sb-&lt;project-ref&gt;-auth-token</code>{" "}
                  <span className="font-normal text-muted">(and numeric chunks such as .0, .1)</span>
                </td>
                <td>Supabase Auth</td>
                <td>
                  Keeps you signed in. Stores your Supabase session so the dashboard and auth callback can
                  authenticate you; refreshed automatically while you use the app.
                </td>
                <td>
                  Persistent until sign-out or expiry; removed when you sign out.
                </td>
              </tr>
              <tr>
                <td>
                  <code>sb-&lt;project-ref&gt;-auth-token-code-verifier</code>
                </td>
                <td>Supabase Auth</td>
                <td>
                  Temporary PKCE security code that binds the Google sign-in redirect to your browser so the
                  login cannot be hijacked.
                </td>
                <td>Short-lived; deleted once sign-in completes.</td>
              </tr>
              <tr>
                <td>
                  <code>ab_yt_token</code>
                </td>
                <td>ApexBuddy auth callback</td>
                <td>
                  Your Google OAuth access token, stored as an <strong>HttpOnly</strong>,{" "}
                  <strong>SameSite=Lax</strong> cookie (also <strong>Secure</strong> on HTTPS). Page
                  JavaScript cannot read it. Only ApexBuddy&rsquo;s server-side YouTube relay uses it to
                  read YouTube data and send enabled chat bot replies on your behalf; it is never logged or
                  stored in the database.
                </td>
                <td>
                  At most 55 minutes, refreshed when you reconnect YouTube; deleted on sign-out, when
                  Google rejects the token, or when it expires.
                </td>
              </tr>
              <tr>
                <td>
                  <code>ab_yt_at</code>
                </td>
                <td>ApexBuddy auth callback</td>
                <td>
                  HttpOnly timestamp paired with <code>ab_yt_token</code> so the dashboard can tell when
                  the token was stored and whether it is still fresh.
                </td>
                <td>Same lifetime as <code>ab_yt_token</code>; deleted with it.</td>
              </tr>
              <tr>
                <td>
                  <code>ab_sidebar_hidden</code>
                </td>
                <td>ApexBuddy dashboard</td>
                <td>
                  Remembers whether you hid the desktop dashboard sidebar (<code>1</code>) or left it visible
                  (<code>0</code>). A functional preference only; not HttpOnly and never used for tracking.
                </td>
                <td>
                  Up to 1 year; updated whenever you toggle the sidebar; removed when you clear site data.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The OBS overlay route (<code>/overlay</code>) does not set cookies. It connects to Supabase Realtime and
          calls sanitized read-only database functions using the overlay key in its URL.
        </p>
      </LegalSection>

      <LegalSection id="browser-storage" num="03" title="Browser storage">
        <p>
          Your YouTube access token is <strong>not</strong> stored in <code>sessionStorage</code>,{" "}
          <code>localStorage</code> or IndexedDB — it lives only in the HttpOnly cookie described above.
          The remaining keys are small interface preferences:
        </p>
        <div className="legal-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Storage &amp; key</th>
                <th scope="col">Purpose</th>
                <th scope="col">Lifetime</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>localStorage</code>
                  <br />
                  <code>apexbuddy:muted</code>
                </td>
                <td>
                  Remembers whether your dashboard monitor is muted (<code>1</code>) or not (<code>0</code>).
                </td>
                <td>Until you clear site data in your browser.</td>
              </tr>
              <tr>
                <td>
                  <code>localStorage</code>
                  <br />
                  <code>apexbuddy:auto-listen</code>
                </td>
                <td>
                  Remembers whether the dashboard auto-starts the YouTube live chat listener (<code>1</code>) or stays paused (<code>0</code>).
                </td>
                <td>Until you clear site data in your browser.</td>
              </tr>
              <tr>
                <td>
                  <code>localStorage</code>
                  <br />
                  <code>apexbuddy:storage-notice:v1</code>
                </td>
                <td>
                  Remembers that you clicked &ldquo;Got it&rdquo; on the cookie &amp; storage notice so it is not
                  shown again.
                </td>
                <td>Until you clear site data in your browser.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection id="what-we-dont-use" num="04" title="What we never use">
        <ul>
          <li>No advertising cookies, remarketing pixels or social-media buttons that track you.</li>
          <li>No analytics or session-replay scripts (no Google Analytics, heatmaps or A/B-testing trackers).</li>
          <li>No cross-site tracking, fingerprinting or selling of cookie data.</li>
          <li>
            No third-party cookies are set by ApexBuddy itself. When you sign in, Google&rsquo;s own pages set
            their cookies under <a href={EXTERNAL_LINKS.googlePrivacy} target="_blank" rel="noopener noreferrer">Google&rsquo;s Privacy Policy</a>.
          </li>
        </ul>
        <p>
          Because ApexBuddy does not track you across sites, it does not respond differently to{" "}
          <em>Do Not Track</em> or <em>Global Privacy Control</em> signals — there is simply no tracking to
          switch off. See <Link href="/privacy#your-choices">Your choices &amp; rights</Link> in our Privacy
          Policy for more.
        </p>
      </LegalSection>

      <LegalSection id="managing" num="05" title="Managing storage">
        <LegalCallout tone="key" title="Essential items can’t be disabled without breaking sign-in">
          <p>
            The Supabase auth cookies and the HttpOnly <code>ab_yt_token</code> cookie are strictly necessary
            for Google sign-in and YouTube chat listening. If you block them, you can still browse the landing
            page and policy pages, but the dashboard and chat listener will not work.
          </p>
        </LegalCallout>
        <ul>
          <li>
            <strong>Clear or block in your browser:</strong> use your browser&rsquo;s settings for cookies and
            site data on this domain to view, delete or block them. Clearing site data signs you out and resets
            your mute preference, sidebar visibility and the storage-notice dismissal.
          </li>
          <li>
            <strong>Sign out:</strong> signing out ends your Supabase session, removes the auth cookies and
            deletes the YouTube token cookie on that browser.
          </li>
          <li>
            <strong>Revoke Google access:</strong> remove ApexBuddy in your{" "}
            <a href={EXTERNAL_LINKS.googlePermissions} target="_blank" rel="noopener noreferrer">
              Google Account permissions
            </a>{" "}
            to stop future YouTube API access.
          </li>
          <li>
            <strong>Private or strict browsing:</strong> if your browser blocks storage, the dashboard may not
            stay signed in or remember preferences between reloads.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="changes" num="06" title="Changes">
        <p>
          If we ever add new cookies or storage keys (for example, a new preference), we will update this page and
          its &ldquo;Last updated&rdquo; date before or when the change takes effect. We do not currently use any
          non-essential cookies; if that changes, we will ask for consent where required.
        </p>
      </LegalSection>

      <LegalSection id="contact" num="07" title="Contact">
        <p>
          Questions about cookies or storage? Email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> or read the full{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
