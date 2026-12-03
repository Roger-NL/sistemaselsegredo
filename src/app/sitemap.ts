import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/dashboard", "/first-day", "/termos", "/privacidade"].map(route => ({ url: `https://basedspeak.com${route}`, changeFrequency: "monthly", priority: route === "/dashboard" ? 1 : 0.5 }));
}
