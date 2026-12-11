/**
 * Schema.org JSON-LD Structured Data Generators for Student Career Platform
 */

import { SITE_URL } from "../seo/pages.js";

const BASE_URL = SITE_URL;

// new Date("bad").toISOString() throws, which would take the whole page down.
function toIsoDate(value, fallback) {
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback.toISOString();
}

export function getWebsiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "AspirePath",
    "alternateName": ["Aspire Path", "aspirespath.com"],
    "inLanguage": "en-IN",
    "url": BASE_URL,
    "description": "From your first project to your first job. Discover open-source student projects, craft ATS-optimized resumes, check your resume against job descriptions, and land entry-level tech roles.",
    "potentialAction": {
      "@type": "SearchAction",
      "target": {
        "@type": "EntryPoint",
        "urlTemplate": `${BASE_URL}/projects?search={search_term_string}`
      },
      "query-input": "required name=search_term_string"
    }
  };
}

export function getOrganizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "AspirePath",
    "url": BASE_URL,
    "logo": {
      "@type": "ImageObject",
      "url": `${BASE_URL}/logo-mark.png`,
      "width": 260,
      "height": 273
    },
    "email": "aspirepath.team@gmail.com",
    "description": "Connecting university students and self-taught developers with impactful project showcases and hiring tech companies.",
    "sameAs": [
      "https://www.linkedin.com/company/aspirepath-career-platform/",
      "https://www.instagram.com/aspirepath.official/"
    ]
  };
}

export function getBreadcrumbListSchema(crumbs = []) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": crumb.name,
      "item": crumb.path ? `${BASE_URL}${crumb.path}` : BASE_URL
    }))
  };
}

// Jobs on AspirePath show pay in rupees, e.g. "₹45,000/mo" or
// "₹12,00,000 - ₹15,00,000/yr" or "8-12 LPA". Return a schema.org amount, or
// null when the text has no number we can trust.
export function parseSalary(text) {
  if (!text || typeof text !== "string") return null;
  const lower = text.toLowerCase();
  const isLpa = /\blpa\b|\blakhs?\b/.test(lower);
  const numbers = (text.match(/\d[\d,]*(?:\.\d+)?/g) || [])
    .map((n) => Number(n.replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => (isLpa ? n * 100000 : n));
  if (numbers.length === 0) return null;

  let unitText = "YEAR";
  if (/\/\s*mo|month/.test(lower)) unitText = "MONTH";
  else if (/\/\s*h(ou)?r|hour/.test(lower)) unitText = "HOUR";

  const currency = /\$|usd/.test(lower) && !/₹|inr|rs\.?\s/.test(lower) ? "USD" : "INR";
  const [first, second] = numbers;
  const value =
    second !== undefined
      ? { "@type": "QuantitativeValue", minValue: Math.min(first, second), maxValue: Math.max(first, second), unitText }
      : { "@type": "QuantitativeValue", value: first, unitText };
  return { "@type": "MonetaryAmount", currency, value };
}

export function getJobPostingSchema(job) {
  if (!job) return null;

  const validThrough = toIsoDate(job.deadline, new Date(Date.now() + 60 * 24 * 60 * 60 * 1000));

  const isRemote = job.work_mode?.toLowerCase() === "remote";

  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    "title": job.title,
    "description": job.description || `${job.title} at ${job.company_name}`,
    "identifier": {
      "@type": "PropertyValue",
      "name": job.company_name,
      "value": job.id
    },
    "datePosted": toIsoDate(job.created_at, new Date()),
    "validThrough": validThrough,
    "employmentType": job.job_type === "Internship" ? "INTERN" : (job.job_type === "Part-time" ? "PART_TIME" : "FULL_TIME"),
    "hiringOrganization": {
      "@type": "Organization",
      "name": job.company_name,
      "sameAs": job.company_website || undefined,
      "logo": job.company_logo_url || undefined
    },
    "jobLocation": job.location
      ? {
          "@type": "Place",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": job.location
          }
        }
      : undefined,
    ...(isRemote ? { "jobLocationType": "TELECOMMUTE" } : {}),
    "baseSalary": parseSalary(job.stipend_or_salary) || undefined,
    "skills": Array.isArray(job.skills_required) ? job.skills_required.join(", ") : job.skills_required,
    "directApply": Boolean(job.apply_url)
  };
}

export function getProjectCreativeWorkSchema(project) {
  if (!project) return null;

  const createdDate = toIsoDate(project.created_at, new Date());

  const techLanguage = Array.isArray(project.tech_stack)
    ? project.tech_stack.join(", ")
    : (typeof project.tech_stack === "string" ? project.tech_stack : "Full Stack");

  return {
    "@context": "https://schema.org",
    "@type": "SoftwareSourceCode",
    "name": project.title || "Project Blueprint",
    "description": project.short_description || project.problem_statement || project.title || "Student Engineering Project",
    "url": `${BASE_URL}/projects/${project.slug || ""}`,
    "programmingLanguage": techLanguage,
    "codeRepository": project.github_url || undefined,
    "author": {
      "@type": "Person",
      "name": project.author_name || project.owner?.full_name || "Student Developer"
    },
    "dateCreated": createdDate,
    "applicationCategory": project.domain || "DeveloperApplication"
  };
}

export function getSoftwareApplicationSchema(name, description, path) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "name": name,
    "description": description,
    "url": `${BASE_URL}${path}`,
    "applicationCategory": "BusinessApplication",
    "operatingSystem": "All",
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "INR"
    }
  };
}

// Question and answer pairs shown on the page, as schema.org FAQPage.
export function getFaqSchema(items = []) {
  const valid = items.filter((item) => item?.question && item?.answer);
  if (valid.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": valid.map((item) => ({
      "@type": "Question",
      "name": item.question,
      "acceptedAnswer": { "@type": "Answer", "text": item.answer }
    }))
  };
}

export function getProfilePageSchema(profile, path) {
  if (!profile) return null;
  const name = profile.full_name || profile.username;
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    "url": `${BASE_URL}${path}`,
    "mainEntity": {
      "@type": "Person",
      "name": name,
      "alternateName": profile.username || undefined,
      "description": profile.headline || profile.bio || undefined,
      "image": profile.avatar_url || undefined
    }
  };
}
