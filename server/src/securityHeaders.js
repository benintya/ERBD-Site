// Browser security headers (v1.33): no framing by other sites (clickjacking), scripts only from this site,
// no MIME sniffing, a tighter Referer, and no camera / microphone / location. Vercel also sends these for the
// built pages (vercel.json); this covers the API and running the server yourself.
export const SECURITY_HEADERS = [
  [
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self' https://docs.google.com https://drive.google.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  ],
  [
    "X-Frame-Options",
    "DENY"
  ],
  [
    "X-Content-Type-Options",
    "nosniff"
  ],
  [
    "Referrer-Policy",
    "strict-origin-when-cross-origin"
  ],
  [
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()"
  ]
];
export const securityHeaders = (req, res, next) => { for (const [k, v] of SECURITY_HEADERS) res.setHeader(k, v); next(); };
