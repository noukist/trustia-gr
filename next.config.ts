import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Point next-intl at our server-side request config
const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false, // no need to tell attackers what runs here

  // Rules every browser follows on every page
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        // No other site may show ours inside itself and steal clicks
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com" },
        { key: "X-Frame-Options",         value: "SAMEORIGIN" },
        // A file is only what we say it is
        { key: "X-Content-Type-Options",  value: "nosniff" },
        // Other sites learn our domain, not the page the visitor came from
        { key: "Referrer-Policy",         value: "strict-origin-when-cross-origin" },
        // The site asks for the location only ("near me"), never camera or microphone
        { key: "Permissions-Policy",      value: "camera=(), microphone=(), geolocation=(self)" },
      ],
    }];
  },
};

export default withNextIntl(nextConfig);
