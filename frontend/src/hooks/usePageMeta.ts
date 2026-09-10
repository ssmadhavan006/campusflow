import { useEffect } from 'react';

const SITE_NAME = 'CampusFlow';
const DEFAULT_DESCRIPTION =
  'CampusFlow — department event registration, QR ticketing, gate check-in and automated On-Duty letters.';

interface PageMetaOptions {
  /** Rendered as "{title} | CampusFlow". Pass nothing to just show "CampusFlow". */
  title?: string;
  description?: string;
  /** Only set on genuinely public, shareable pages (landing, OD verification). */
  og?: { title?: string; description?: string };
  /** Set true for pages whose URL is a stable, canonical identity worth pointing at. */
  canonical?: boolean;
}

const setMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

/**
 * Every route previously left `document.title` and the meta description at whatever
 * static value index.html shipped — every tab said "CampusFlow" and every page had the
 * same generic description, which hurts SEO, browser-tab/bookmark clarity, and screen
 * reader users who rely on a title change to know navigation happened. This hook is a
 * dependency-free stand-in for react-helmet, sufficient for a single active route at a
 * time (no nested/stacked titles needed here).
 */
export const usePageMeta = ({ title, description, og, canonical }: PageMetaOptions) => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title ? `${title} | ${SITE_NAME}` : SITE_NAME;

    const desc = description || DEFAULT_DESCRIPTION;
    setMetaTag('name', 'description', desc);

    if (og) {
      setMetaTag('property', 'og:title', og.title || title || SITE_NAME);
      setMetaTag('property', 'og:description', og.description || desc);
      setMetaTag('property', 'og:type', 'website');
      setMetaTag('property', 'og:url', window.location.href);
    }

    let canonicalEl: HTMLLinkElement | null = null;
    if (canonical) {
      canonicalEl = document.querySelector('link[rel="canonical"]');
      if (!canonicalEl) {
        canonicalEl = document.createElement('link');
        canonicalEl.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalEl);
      }
      canonicalEl.setAttribute('href', window.location.origin + window.location.pathname);
    }

    return () => {
      document.title = previousTitle;
    };
  }, [title, description, og?.title, og?.description, canonical]);
};
