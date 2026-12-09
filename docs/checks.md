# Checks

golive ships 60 checks. This page is generated from the source (`node scripts/gen-checks-doc.mjs`), so it is always in sync.

## Scoring

- Each check is **pass** (full points), **warn** (half) or **fail** (none). Skipped checks do not count.
- Checks are weighted by severity: critical 10, high 6, medium 3, low 1.
- Each category gets a 0-100 score; the overall score is the weighted average of the categories that ran.
- Any **critical** failure caps the overall score at 59 (lower with more criticals) and forces a NO-GO.
- **GO** is 85+ with no critical failure, **CAUTION** is 65-84, **NO-GO** is below 65.
- "Fix first" ranks problems by severity x stake x status. Stakes: breach risk (security, x1.3), wasted ad spend (ads, x1.25), lost revenue (revenue, x1.2), lost reach (reach, x1), lost trust (trust, x1).

Profiles change category weights and some severities:

| Profile | Weight changes | Severity changes |
|---|---|---|
| `default` | - | - |
| `saas` | Copy 8 | `conversion-events` high |
| `ecommerce` | Tracking 20, Trust & Legal 12 | `conversion-events` high, `utm-survival` critical |
| `portfolio` | Tracking 5, Social & Brand 20 | `analytics` medium, `conversion-events` low |
| `gcc` | Trust & Legal 12 | `consent` high |

## Security (weight 25)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `https` | Served over HTTPS | critical | Browsers mark the site "Not secure" and block form autofill. Visitors leave. | Put the site behind HTTPS (most hosts give free certificates via Let's Encrypt) and redirect all http:// traffic. |
| `https-redirect` | http:// redirects to https:// | high | Anyone typing your domain without https lands on an unencrypted page. | Add a permanent 301 redirect from http:// to https:// at your host or CDN. |
| `hsts` | HSTS header | medium | Without HSTS, a first visit can be downgraded to http on hostile Wi-Fi. | Send `Strict-Transport-Security: max-age=31536000`. Add `includeSubDomains` once every subdomain serves HTTPS. |
| `csp` | Content-Security-Policy | medium | One injected script can skim forms or swap your checkout links. | Start with `Content-Security-Policy-Report-Only`, watch reports for a week, then enforce. |
| `clickjacking` | Clickjacking protection | medium | Another site can frame yours and trick people into clicking your buttons. | Send `X-Frame-Options: DENY` or `Content-Security-Policy: frame-ancestors 'self'`. |
| `nosniff` | X-Content-Type-Options | low | Browsers may guess file types and run uploads as scripts. | Send `X-Content-Type-Options: nosniff`. |
| `referrer-policy` | Referrer-Policy | low | An unsafe policy sends full URLs, including tokens in query strings, to every site you link to. | Remove the unsafe value or send `Referrer-Policy: strict-origin-when-cross-origin` (the modern browser default). |
| `server-leak` | No stack fingerprint headers | low | X-Powered-By tells attackers exactly which exploits to try. | Remove `X-Powered-By` (Express: `app.disable('x-powered-by')`; PHP: `expose_php = Off`). |
| `tls-expiry` | TLS certificate not expiring soon | high | An expired certificate shows a full-page browser warning. Traffic drops to near zero. | Turn on auto-renewal at your host, or renew the certificate now. |
| `mixed-content` | No mixed content | medium | Browsers block http:// scripts and images on https pages, so parts of the page silently break. | Change every http:// asset URL to https:// or a relative path. |
| `form-action` | Forms submit over HTTPS | critical | Form data, including emails and passwords, travels in plain text. | Point every form `action` at an https:// endpoint. |
| `exposed-files` | No exposed .env or .git | critical | Your database passwords and API keys are one download away. | Move the files out of the web root, block dotfiles at the server except /.well-known (nginx: `location ~ /\.(?!well-known) { deny all; }`), and rotate every key that was exposed. |
| `secrets` | No secret keys in page or bundles | critical | Anything in client code is public. Anyone can open DevTools and copy the key, and scrapers search for them. | Move the key to a server-side environment variable, call the API from your backend, and rotate the leaked key today. |
| `source-maps` | Source maps not public | medium | Public source maps hand out your original source code, comments and internal API routes. | Disable production source maps (Vite: `build.sourcemap: false`; Next.js: `productionBrowserSourceMaps: false`) or upload them privately to your error tracker. |

## Search & AI (weight 20)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `title` | Real page title | high | The title is the headline of your search result and the label on the browser tab. It should say what you do. | Write a 30 to 60 character title: what it is, for whom, and the brand. |
| `meta-description` | Meta description | medium | This is the line under your search result. Missing or badly sized, Google writes its own, sometimes from your cookie banner. | Add `<meta name="description">` with 120 to 160 characters that make someone want to click. |
| `h1` | Main headline (H1) | medium | Without an H1, screen readers and search engines have no main headline to go on. | Add one <h1> that states the main promise of the page. |
| `viewport` | Mobile viewport | high | On phones the page renders zoomed out and unreadable. Most of your traffic is phones. | Add `<meta name="viewport" content="width=device-width, initial-scale=1">`. |
| `lang` | Page language declared | medium | Screen readers mispronounce everything and translation prompts misfire. | Add `lang="en"` (or your language) to the <html> tag. |
| `canonical` | Canonical URL | low | Duplicate URLs (with and without www, with tracking params) split your ranking. | Add `<link rel="canonical" href="https://yourdomain.com/page">` with an absolute URL. |
| `noindex` | Not blocked from search | critical | You told Google not to index the site. Nobody will find it. | Remove the `noindex` robots meta tag or X-Robots-Tag header (staging settings often leak into production). |
| `robots-txt` | robots.txt | medium | Crawlers guess, and a leftover `Disallow: /` hides the whole site. | Serve /robots.txt that allows crawling and points to your sitemap. `golive kit` generates one. |
| `sitemap` | XML sitemap | medium | Search engines find and refresh your pages more slowly without one. | Publish /sitemap.xml and list it in robots.txt (`Sitemap: https://yourdomain.com/sitemap.xml`). `golive kit` generates one from your links. |
| `ai-crawlers` | AI assistants can read the site | medium | ChatGPT, Claude and Perplexity cannot cite you, so you are missing from AI answers. | Allow GPTBot, ClaudeBot, PerplexityBot and Google-Extended in robots.txt unless you have a reason to block them. Run citable for a full AI visibility audit. |
| `llms-txt` | llms.txt | low | A proposed standard that tells AI agents which pages matter. Low effort, low risk to skip. | Publish /llms.txt with a one-line summary and links to your key pages. `golive kit` drafts it. |
| `structured-data` | Structured data (JSON-LD) | medium | No rich results in Google, and AI answers know less about who you are. | Add an Organization (or Product / SoftwareApplication) JSON-LD block with name, url, logo and sameAs links. |
| `js-only` | Content visible without JavaScript | high | AI crawlers and link previews see an empty page because everything renders client-side. | Pre-render or server-render key pages (Next.js/Nuxt/Astro SSG, or a prerender step for Vite apps). |
| `product-schema` | Product structured data *(profile: ecommerce)* | medium | No price, stock or rating stars in Google results, so competitors with them win the click. | Add Product JSON-LD with name, image, offers.price, offers.priceCurrency and availability. |
| `arabic-version` | Arabic version available *(profile: gcc)* | medium | Many GCC customers search and browse in Arabic. Without an Arabic version you miss them. | Publish Arabic pages and link them with `<link rel="alternate" hreflang="ar">` and a language switcher. |
| `rtl-dir` | Arabic pages set dir="rtl" *(profile: gcc)* | high | Arabic text renders left-to-right: punctuation jumps, numbers flip, layout looks broken. | Set `<html lang="ar" dir="rtl">` and use CSS logical properties (margin-inline-start, not margin-left). |

## Social & Brand (weight 15)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `og-tags` | Open Graph title and description | medium | Shared links on LinkedIn, WhatsApp and Slack show a bare URL. | Add `og:title`, `og:description`, `og:url` and `og:type` meta tags. |
| `og-image` | Share image works | high | Every share of your launch link shows a blank box instead of a picture, and gets scrolled past. | Add a 1200x630 `og:image` with an absolute https URL. `golive kit` generates one from your title. |
| `twitter-card` | X (Twitter) card | low | Links on X render as a small summary instead of a large image card. | Add `<meta name="twitter:card" content="summary_large_image">`. |
| `favicon` | Favicon | medium | A blank tab icon looks unfinished, and bookmarks and Google results show a generic globe. | Add `<link rel="icon" href="/favicon.svg">` plus a /favicon.ico fallback. |
| `touch-icon` | Apple touch icon | low | Saving to an iPhone home screen gives a blurry screenshot instead of your logo. | Add a 180x180 PNG: `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`. |
| `app-meta` | Theme color and web manifest | low | Mobile browser chrome stays default grey and "Add to home screen" looks generic. | Add `<meta name="theme-color">` and a `site.webmanifest`. `golive kit` writes the manifest. |

## Tracking (weight 15)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `analytics` | Analytics installed | high | You launch blind: no idea where visitors came from or where they dropped off. | Add one analytics tool before launch. GA4 if you run Google Ads; Plausible, Fathom or Umami if you want privacy-friendly and cookie-free. |
| `tracking-ids` | Real tracking IDs (no placeholders) | high | The tag is installed but still has a placeholder ID, so nothing is recorded. | Replace the placeholder with your real Measurement ID / Pixel ID from GA4 Admin or Meta Events Manager. |
| `retired-ua` | No retired Universal Analytics | medium | Universal Analytics stopped processing data in 2023. That tag records nothing. | Remove the UA-xxxx snippet and use a GA4 Measurement ID (G-xxxx). |
| `duplicate-tags` | No double-counting tags | high | Every visit and conversion is counted twice, so ad platforms optimise on fake numbers. | Load each tag once. If GTM fires GA4, remove the hard-coded gtag snippet (or the reverse). |
| `conversion-events` | Conversions are tracked | medium | The pixel only sees page views, so Meta and Google cannot optimise for leads or sales. | Fire a conversion event on success: `fbq('track', 'Lead')`, `gtag('event', 'generate_lead')` or the matching ecommerce event. |
| `utm-survival` | UTM parameters survive redirects | high | A redirect strips ?utm_source=, so paid traffic shows up as "direct" and you cannot tell which ads work. | Make every redirect keep the query string. Hosting redirects usually do; check custom server rules, middleware, and www or trailing-slash redirects (nginx: `return 301 https://$host$request_uri;`). |

## Trust & Legal (weight 10)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `privacy-page` | Privacy policy linked | high | Collecting emails or running pixels without a privacy policy can breach GDPR and similar laws such as the UAE PDPL. App stores and ad platforms also ask for one. | Publish a privacy policy that names the tools you actually use and link it in the footer. `golive kit` drafts one from what it detected. |
| `consent` | Cookie consent for trackers | high | No consent banner was found, so these tools likely set cookies without asking. EU and UK law require consent first. | Add a consent banner (CookieYes, Cookiebot, Klaro) and Google Consent Mode v2, or switch to a cookie-free analytics tool. |
| `terms-page` | Terms linked | low | Payment providers and app stores often ask for terms of service before approving you. | Publish terms of service and link them next to the privacy policy. |
| `contact` | A way to reach you | medium | Interested buyers with one question have nowhere to ask it. | Add a visible email, contact page, WhatsApp or chat link. |
| `pdpl` | Privacy policy covers UAE PDPL *(profile: gcc)* | medium | Your policy was written for GDPR only and does not mention the UAE Personal Data Protection Law. | Add a UAE section referencing Federal Decree-Law No. 45 of 2021 (PDPL): lawful basis, data subject rights and cross-border transfers. Have a lawyer review it. |
| `whatsapp` | WhatsApp contact *(profile: gcc)* | low | WhatsApp is how many GCC customers contact a business. Email-only feels slow. | Add a wa.me link or WhatsApp button with your business number. |

## Reliability (weight 10)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `status` | Page loads (200 OK) | critical | The homepage itself errors. Nothing else matters until this is fixed. | Check your host logs and deploy status; make sure the root URL returns 200. |
| `response-time` | Fast first response | medium | Every extra second before the page appears loses a share of visitors, more on mobile data. | Put a CDN in front, cache HTML at the edge, and check slow server work on the homepage. Timing is measured from where you run golive. |
| `compression` | HTML is compressed | low | Pages download several times larger than they need to. | Turn on gzip or Brotli at your server or CDN. |
| `page-weight` | Lean HTML | low | Huge HTML (often inlined images or data) delays first paint. | Move inlined base64 images and large JSON out of the HTML. |
| `broken-links` | No broken links | high | Launch visitors click straight into a 404, often on the pricing or signup link. | Fix or remove each broken link listed. |
| `not-found` | Real 404 page | medium | Missing pages answer 200 OK ("soft 404"), so search engines index junk URLs. | Return a 404 status for unknown paths, with a helpful page linking home. `golive kit` includes a 404 page. |
| `image-alt` | Images have alt text | low | Screen reader users hear only "image", and image search has less to go on. | Give every meaningful image an alt description; use alt="" for decorative ones. |

## Copy (weight 5)

| ID | Check | Severity | Why it matters | Fix |
|---|---|---|---|---|
| `placeholder-copy` | No placeholder text | high | Lorem ipsum on launch day gets screenshotted and shared, for the wrong reasons. | Search the codebase for each placeholder listed and replace it with real copy. |
| `stale-year` | Copyright year is current | low | "© 2022" in the footer makes a brand-new product look abandoned. | Render the year dynamically, or update it. |
| `ai-tells` | Copy sounds like you | low | Stock AI phrases ("unlock the power", "seamless", "elevate your") make readers skim and trust you less. | Rewrite those lines in plain, specific language. Run unbot for a full pass. |
| `pricing-page` | Pricing is one click away *(profile: saas)* | medium | Buyers who cannot find pricing assume it is expensive and leave. | Link a /pricing page from the main navigation, even if it says "talk to us". |
| `aed-pricing` | Prices shown in AED *(profile: gcc)* | low | Dollar-only prices make UAE buyers do conversion maths and wonder about extra fees. | Show AED (or SAR/QAR for those markets) next to or instead of USD. |

Skip any check with `--skip <id>` or `"skip": ["<id>"]` in `golive.config.json`.
