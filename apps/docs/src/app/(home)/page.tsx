import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  GitCompareArrows,
  HelpCircle,
  Layers,
} from 'lucide-react';

const stats = [
  { label: 'فایل PDF محلی PMI', value: '۵ کتاب' },
  { label: 'صفحات فیزیکی PDF', value: '۱,۴۳۶ صفحه' },
  { label: 'اسناد ایندکس RAG ترکیبی', value: '۲,۸۹۶ سند' },
  { label: 'مراحل تأیید MR بلوکی', value: '۸ مرحله' },
];

const sections = [
  {
    title: 'داکیومنت‌های داخل پروژه',
    description:
      'PRD تدارکات بلوکی، نقشه پیاده‌سازی، ماژول ۱۷ طرح اولیه، دسترسی‌های بخش ۹.۵، بلوپرینت Module 12، Spec 012 و درخت تصمیم.',
    href: '/docs/project-docs',
    badge: 'منبع داخلی',
    icon: FileText,
    tone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20',
  },
  {
    title: 'منابع PDF محلی PMI',
    description:
      'ارجاعات دقیق فصل/بخش/صفحه چاپی و PDF در Construction Extension فصل ۱۲، PMBOK 8 ضمیمه X4، Process Groups، WBS و Scheduling.',
    href: '/docs/pmi-pdfs',
    badge: 'استاندارد خارجی',
    icon: BookOpen,
    tone: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    title: 'ماتریس شکاف‌ها و وضعیت کد',
    description:
      'مقایسه سه‌جانبه قابلیت‌ها بین داکیومنت‌های پروژه، PDFهای PMI و کد فعلی اپ‌های procurement و resources.',
    href: '/docs/codebase-status/gap-matrix',
    badge: 'تحلیل فنی',
    icon: GitCompareArrows,
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    title: 'ابهام‌ها و تصمیم‌های باز',
    description:
      'سوالات کلیدی درباره دامنه (RFQ، PO چندآیتمی، اتصال زمان‌بندی، Spec 012) پیش از شروع طراحی و کدنویسی.',
    href: '/docs/codebase-status/open-questions',
    badge: 'نیازمند تأیید',
    icon: HelpCircle,
    tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
];

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16 md:py-24">
      <div className="mx-auto w-full max-w-5xl">
        <div className="flex flex-col items-center text-center">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-fd-border bg-fd-muted/60 px-4 py-1.5 text-xs font-medium text-fd-muted-foreground">
            <Layers className="size-3.5 text-fd-primary" />
            مستندات فارسی RTL · ماژول تأمین و خرید Velora
          </span>

          <h1 className="max-w-3xl text-3xl font-bold leading-snug tracking-tight text-fd-foreground md:text-5xl md:leading-tight">
            مرجع یکپارچه و تفکیک‌شده‌ی{' '}
            <span className="text-fd-primary">تأمین و خرید (Procurement)</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-8 text-fd-muted-foreground md:text-lg">
            همه‌ی یافته‌های استخراج‌شده از <strong>RAG ترکیبی پروژه</strong>،{' '}
            <strong>۵ کتاب رسمی PDF از PMI</strong> و <strong>ممیزی مستقیم کد</strong> — با
            تفکیک شفاف منبع، ارجاع دقیق صفحه و ماتریس شکاف‌ها.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-xl bg-fd-primary px-6 py-3 text-sm font-semibold text-fd-primary-foreground shadow-sm transition hover:opacity-90"
            >
              ورود به مستندات
              <ArrowLeft className="size-4" />
            </Link>
            <Link
              href="/docs/codebase-status/gap-matrix"
              className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-card px-6 py-3 text-sm font-semibold text-fd-foreground transition hover:bg-fd-accent"
            >
              مشاهده ماتریس شکاف‌ها
            </Link>
          </div>
        </div>

        <section className="mt-14 grid grid-cols-2 gap-4 rounded-2xl border border-fd-border bg-fd-card/70 p-6 md:grid-cols-4">
          {stats.map((item) => (
            <div key={item.label} className="text-center">
              <div className="text-xl font-bold text-fd-foreground md:text-2xl">
                {item.value}
              </div>
              <div className="mt-1 text-xs text-fd-muted-foreground md:text-sm">
                {item.label}
              </div>
            </div>
          ))}
        </section>

        <section className="mt-12 grid gap-5 md:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <Link
                key={section.href}
                href={section.href}
                className="group flex flex-col justify-between rounded-2xl border border-fd-border bg-fd-card p-6 transition hover:border-fd-primary/50 hover:shadow-sm"
              >
                <div>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span
                      className={`inline-flex size-10 items-center justify-center rounded-xl border ${section.tone}`}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="rounded-full border border-fd-border bg-fd-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-fd-muted-foreground">
                      {section.badge}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-fd-foreground group-hover:text-fd-primary">
                    {section.title}
                  </h2>
                  <p className="mt-2 text-sm leading-7 text-fd-muted-foreground">
                    {section.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-fd-primary">
                  مطالعه بخش
                  <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-1" />
                </span>
              </Link>
            );
          })}
        </section>

        <p className="mt-12 text-center text-xs leading-6 text-fd-muted-foreground">
          برای رعایت حق تکثیر، متن خام کتاب‌های PMI در این اپ کپی نشده است و تنها عنوان بخش‌ها،
          شماره صفحات چاپی/PDF و تحلیل اختصاصی Velora ثبت شده‌اند.
        </p>
      </div>
    </main>
  );
}
