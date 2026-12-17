import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Download,
  CheckCircle2,
  RefreshCw,
  UserCheck,
  Feather,
  Smartphone,
  Monitor,
  MoreVertical,
  Share,
  PlusSquare,
  ChevronDown,
} from 'lucide-react';
import { Button } from '@/components/common';
import SEO from '@/components/common/SEO';
import { getFaqSchema } from '@/utils/seoSchemas';
import useInstallApp from '@/hooks/useInstallApp';
import { isIos, isAndroid } from '@/services/installApp';

const BENEFITS = [
  {
    icon: RefreshCw,
    title: 'Always up to date',
    text: 'The app is the AspirePath website on your home screen. Every update to the site shows in the app right away. Nothing to update by hand.',
  },
  {
    icon: UserCheck,
    title: 'Same account, same features',
    text: 'Sign in with Google or email. Your resume, projects, applications and career guidance are the same on the app and the website.',
  },
  {
    icon: Feather,
    title: 'Small and safe',
    text: 'Under 1 MB, no APK file and no unknown sources setting. It installs through your phone browser like any other app.',
  },
];

const STEPS = {
  android: {
    label: 'Android',
    icon: Smartphone,
    steps: [
      { icon: Download, text: 'Tap Install app on this page.' },
      { icon: CheckCircle2, text: 'Tap Install in the box that opens.' },
      { icon: Smartphone, text: 'Open AspirePath from your home screen or app list.' },
    ],
    note: 'No install button? Open this page in Chrome, tap the menu (three dots) and choose Install app or Add to Home screen.',
  },
  ios: {
    label: 'iPhone',
    note: 'Safari works best. On newer iPhones, Chrome also has Add to Home Screen in its Share menu.',
    icon: Smartphone,
    steps: [
      { icon: Share, text: 'Open aspirespath.com in Safari and tap the Share button.' },
      { icon: PlusSquare, text: 'Scroll down and tap Add to Home Screen.' },
      { icon: CheckCircle2, text: 'Tap Add. AspirePath now opens like an app.' },
    ],
  },
  desktop: {
    label: 'Computer',
    icon: Monitor,
    steps: [
      { icon: Download, text: 'Open aspirespath.com in Chrome or Edge.' },
      { icon: MoreVertical, text: 'Click the install icon in the address bar, or the menu, then Install AspirePath.' },
      { icon: CheckCircle2, text: 'AspirePath opens in its own window and sits in your Start menu or Dock.' },
    ],
  },
};

const FAQS = [
  {
    q: 'Is this a real app?',
    a: 'Yes. It installs on your phone, gets its own icon, opens full screen without the browser bar and shows in your app list. It runs the same AspirePath you use on the website.',
  },
  {
    q: 'How do I update the app?',
    a: 'You do not need to. The app always loads the latest AspirePath, so any change on the website is in the app the next time you open it.',
  },
  {
    q: 'Do I need the Play Store or an APK file?',
    a: 'No. It installs from your browser in one tap. There is no APK to download and no security setting to change.',
  },
  {
    q: 'I installed the old AspirePath APK. What should I do?',
    a: 'Uninstall the old app from your phone settings, then install the new one from this page. Your account and data stay the same.',
  },
  {
    q: 'How do I remove it?',
    a: 'Long press the AspirePath icon and choose Uninstall or Remove, like any other app.',
  },
];

function detectPlatform() {
  if (isIos()) return 'ios';
  if (isAndroid()) return 'android';
  return 'desktop';
}

export default function DownloadAppPage() {
  const { canPrompt, installed, install } = useInstallApp();
  const [platform] = useState(detectPlatform);
  const [openFaq, setOpenFaq] = useState(0);
  const [result, setResult] = useState('');
  const { hash } = useLocation();

  // "How to install" links land here with #install-steps.
  useEffect(() => {
    if (hash === '#install-steps') document.getElementById('install-steps')?.scrollIntoView();
  }, [hash]);

  const handleInstall = async () => {
    const outcome = await install();
    if (outcome === 'accepted') setResult('Installed. Open AspirePath from your home screen.');
    else if (outcome === 'dismissed') setResult('Install cancelled. Tap Install app to try again.');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-20">
      <SEO page="/download-app" schema={getFaqSchema(FAQS.map((f) => ({ question: f.q, answer: f.a })))} />

      <section className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
              AspirePath on your phone
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Install the app in one tap. It is the same AspirePath as the website, with your account, Google sign in
              and every new update.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3">
              {installed ? (
                <p className="inline-flex items-center gap-2 rounded-button bg-emerald-50 border border-emerald-200 px-5 py-3 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  AspirePath is installed on this device
                </p>
              ) : canPrompt ? (
                <Button size="lg" onClick={handleInstall} className="font-semibold">
                  <Download className="w-5 h-5" aria-hidden="true" />
                  Install app
                </Button>
              ) : (
                <a href="#install-steps" className="inline-flex items-center justify-center gap-2 rounded-button bg-brand-primary text-white px-6 py-3 font-semibold hover:bg-blue-700">
                  <Download className="w-5 h-5" aria-hidden="true" />
                  See how to install
                </a>
              )}
              <Link to="/register" className="text-sm font-semibold text-brand-primary hover:underline underline-offset-2 px-2">
                New here? Create a free account
              </Link>
            </div>
            {result && (
              <p className="mt-3 text-sm text-slate-600" role="status">
                {result}
              </p>
            )}
            <p className="mt-6 text-sm text-slate-500">Free. Works on Android, iPhone, Windows and Mac.</p>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="w-64 rounded-[2.5rem] border-8 border-slate-900 bg-slate-100 p-5 shadow-xl">
              <div className="grid grid-cols-3 gap-4 pt-6 pb-16">
                {['bg-slate-300', 'bg-slate-300', 'app', 'bg-slate-300', 'bg-slate-300', 'bg-slate-300'].map((tile, i) =>
                  tile === 'app' ? (
                    <div key={i} className="flex flex-col items-center gap-1.5">
                      <img src="/icons/app-192.png" alt="AspirePath app icon" className="w-14 h-14 rounded-2xl bg-white shadow-md" />
                      <span className="text-[11px] font-medium text-slate-800">AspirePath</span>
                    </div>
                  ) : (
                    <div key={i} className="flex flex-col items-center gap-1.5" aria-hidden="true">
                      <div className={`w-14 h-14 rounded-2xl ${tile}`} />
                      <span className="h-2 w-10 rounded bg-slate-300" />
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="border-t-2 border-slate-200 pt-5">
              <Icon className="w-6 h-6 text-brand-primary" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-bold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="install-steps" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24">
        <h2 className="text-2xl font-bold text-slate-900">How to install</h2>
        <p className="mt-2 text-sm text-slate-600">Pick your device. It takes under a minute.</p>
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-5">
          {Object.entries(STEPS).map(([key, { label, icon: PlatformIcon, steps, note }]) => (
            <div
              key={key}
              className={`bg-white rounded-2xl border p-6 ${key === platform ? 'border-brand-primary ring-1 ring-brand-primary' : 'border-slate-200'}`}
            >
              <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <PlatformIcon className="w-5 h-5 text-brand-primary" aria-hidden="true" />
                {label}
                {key === platform && <span className="ml-auto text-xs font-semibold text-brand-primary">Your device</span>}
              </h3>
              <ol className="mt-4 space-y-3">
                {steps.map(({ icon: Icon, text }, i) => (
                  <li key={text} className="flex items-start gap-3 text-sm text-slate-700">
                    <span className="flex-none w-6 h-6 rounded-full bg-brand-primary text-white text-xs font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">
                      <Icon className="inline w-4 h-4 mr-1 -mt-0.5 text-slate-500" aria-hidden="true" />
                      {text}
                    </span>
                  </li>
                ))}
              </ol>
              {note && <p className="mt-4 text-xs text-slate-500 leading-relaxed">{note}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
        <h2 className="text-2xl font-bold text-slate-900">Questions</h2>
        <div className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
          {FAQS.map((faq, i) => (
            <div key={faq.q}>
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                aria-expanded={openFaq === i}
                className="w-full flex items-center justify-between gap-4 py-4 text-left font-semibold text-slate-900"
              >
                {faq.q}
                <ChevronDown className={`w-5 h-5 flex-none text-slate-500 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {openFaq === i && <p className="pb-4 text-sm text-slate-600 leading-relaxed">{faq.a}</p>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
