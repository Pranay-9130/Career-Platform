import SEO from './SEO';
import { NOINDEX_PAGES } from '@/seo/pages';

// Title and a noindex tag for public pages that should stay out of search
// results, such as the login and sign-up screens.
export default function NoIndex({ path, title }) {
  const meta = (path && NOINDEX_PAGES[path]) || {};
  return (
    <SEO
      title={title || meta.title}
      description={meta.description}
      canonical={path}
      noindex
    />
  );
}
