import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/600.css';
import '@fontsource/vazirmatn/700.css';
import './global.css';
import { RootProvider } from 'fumadocs-ui/provider/next';
import type { Metadata } from 'next';
import { appDescription, appName } from '@/lib/shared';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3070'),
  title: {
    default: appName,
    template: `%s | ${appName}`,
  },
  description: appDescription,
};

const faTranslations: Record<string, string> = {
  displayName: 'فارسی',
  'Search(search trigger)': 'جست‌وجو',
  'Open Search(search trigger)(aria-label)': 'باز کردن جست‌وجو',
  'Search(search dialog)': 'جست‌وجو در مستندات...',
  'Close Search(search dialog)(aria-label)': 'بستن جست‌وجو',
  'No results found(search dialog)': 'نتیجه‌ای پیدا نشد',
  'Search failed(search dialog)': 'جست‌وجو ناموفق بود',
  'On this page(table of contents)': 'در این صفحه',
  'Table of Contents(inline table of contents)': 'فهرست مطالب',
  'No Headings(table of contents)': 'سرفصلی در این صفحه وجود ندارد',
  'Next Page(pagination)': 'صفحه بعدی',
  'Previous Page(pagination)': 'صفحه قبلی',
  'Last updated on(page footer)': 'آخرین به‌روزرسانی',
  'Copy Markdown(page actions)': 'کپی Markdown',
  'Copied Markdown(page actions)': 'Markdown کپی شد',
  'Copy Text(code block)(aria-label)': 'کپی کد',
  'Copied Text(code block)(aria-label)': 'کپی شد',
  'Copy Anchor Link(heading anchor)(aria-label)': 'کپی لینک بخش',
  'Copied Anchor Link(heading anchor)(aria-label)': 'لینک کپی شد',
  'Collapse Sidebar(sidebar)(aria-label)': 'جمع کردن منوی کناری',
  'Open Sidebar(sidebar)(aria-label)': 'باز کردن منوی کناری',
  'Close Sidebar(sidebar)(aria-label)': 'بستن منوی کناری',
  'Open Sidebar(aria-label)': 'باز کردن منوی کناری',
  'Close Sidebar(aria-label)': 'بستن منوی کناری',
  'Hide Sidebar(sidebar)': 'مخفی کردن منو',
  'Show Sidebar(sidebar)': 'نمایش منو',
  'Toggle Theme(theme switcher)(aria-label)': 'تغییر پوسته',
  'Theme(site menu)': 'پوسته',
  'Dark(theme switcher)(aria-label)': 'تیره',
  'Light(theme switcher)(aria-label)': 'روشن',
  'System(theme switcher)(aria-label)': 'سیستم',
  'Toggle Menu(home layout header)(aria-label)': 'تغییر وضعیت منو',
  'Skip to Content(skip link)': 'پرش به محتوا',
  'Page Not Found(404 not found page)': 'صفحه پیدا نشد',
  'Back to Home(404 not found page)': 'بازگشت به صفحه اصلی',
};

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className="flex flex-col min-h-screen antialiased" dir="rtl">
        <RootProvider
          dir="rtl"
          search={{
            options: {
              api: '/docs/api/search',
            },
          }}
          i18n={{
            locale: 'fa',
            translations: faTranslations,
          }}
        >
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
