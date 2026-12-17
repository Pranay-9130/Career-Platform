import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  PAGE_SEO,
  SITE_NAME,
  absoluteUrl,
  formatTitle,
} from "@/seo/pages";

const INDEX_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
const NOINDEX_ROBOTS = "noindex, follow";

// Canonical URLs always point at the primary domain and drop query strings,
// so filtered or tracked links and the old vercel.app host fold into one URL.
function canonicalFor(canonical) {
  if (canonical) return absoluteUrl(canonical);
  const path = typeof window !== "undefined" ? window.location.pathname : "/";
  return absoluteUrl(path.replace(/\/+$/, "") || "/");
}

/**
 * Sets the title, description, canonical, social and robots tags for a page.
 * Pass `page` with a path from src/seo/pages.js to use the shared metadata,
 * or pass title/description directly for pages built from data.
 */
export default function SEO({
  page,
  title,
  description,
  canonical,
  ogType = "website",
  ogImage = DEFAULT_OG_IMAGE,
  ogImageAlt = DEFAULT_OG_IMAGE_ALT,
  schema = null,
  noindex = false,
}) {
  // Re-apply on every path change: the signed-in top bar sets a default tab title
  // first, and a page that stays mounted across paths must put its own back.
  const { pathname } = useLocation();
  const shared = page ? PAGE_SEO[page] : null;
  const finalTitle = formatTitle(title || shared?.title);
  const finalDescription = description || shared?.description || PAGE_SEO["/"].description;
  const finalCanonical = canonical || page;
  const schemaKey = schema ? JSON.stringify(schema) : "";

  useEffect(() => {
    document.title = finalTitle;

    const setMetaTag = (attrName, attrValue, content) => {
      let el = document.querySelector(`meta[${attrName}="${attrValue}"]`);
      if (!content) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    const setLinkTag = (rel, href) => {
      let el = document.querySelector(`link[rel="${rel}"]`);
      if (!el) {
        el = document.createElement("link");
        el.setAttribute("rel", rel);
        document.head.appendChild(el);
      }
      el.setAttribute("href", href);
    };

    const canonicalUrl = canonicalFor(finalCanonical);
    const image = absoluteUrl(ogImage);
    const isDefaultImage = image === DEFAULT_OG_IMAGE;

    setMetaTag("name", "description", finalDescription);
    setMetaTag("name", "robots", noindex ? NOINDEX_ROBOTS : INDEX_ROBOTS);
    setLinkTag("canonical", canonicalUrl);

    setMetaTag("property", "og:site_name", SITE_NAME);
    setMetaTag("property", "og:locale", "en_IN");
    setMetaTag("property", "og:type", ogType);
    setMetaTag("property", "og:title", finalTitle);
    setMetaTag("property", "og:description", finalDescription);
    setMetaTag("property", "og:url", canonicalUrl);
    setMetaTag("property", "og:image", image);
    setMetaTag("property", "og:image:alt", ogImageAlt);
    // Width and height are only known for the default preview image.
    setMetaTag("property", "og:image:width", isDefaultImage ? "1200" : null);
    setMetaTag("property", "og:image:height", isDefaultImage ? "630" : null);

    setMetaTag("name", "twitter:card", "summary_large_image");
    setMetaTag("name", "twitter:title", finalTitle);
    setMetaTag("name", "twitter:description", finalDescription);
    setMetaTag("name", "twitter:image", image);
    setMetaTag("name", "twitter:image:alt", ogImageAlt);

    document.getElementById("json-ld-seo")?.remove();
    if (schemaKey) {
      const script = document.createElement("script");
      script.id = "json-ld-seo";
      script.type = "application/ld+json";
      script.textContent = schemaKey;
      document.head.appendChild(script);
    }

    return () => {
      document.getElementById("json-ld-seo")?.remove();
    };
  }, [finalTitle, finalDescription, finalCanonical, ogType, ogImage, ogImageAlt, schemaKey, noindex, pathname]);

  return null;
}
