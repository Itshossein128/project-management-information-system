import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { LogoutButton } from '@/components/logout-button';
import { appName } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
          <span
            aria-hidden="true"
            className="inline-flex size-7 items-center justify-center rounded-lg bg-fd-primary text-xs font-bold text-fd-primary-foreground shadow-sm"
          >
            V
          </span>
          <span>{appName}</span>
        </span>
      ),
    },
    links: [
      {
        text: 'مستندات',
        url: '/',
        active: 'url',
      },
      {
        text: 'مجوزها (RBAC)',
        url: '/permissions',
        active: 'nested-url',
      },
      {
        text: 'نقشه راه AaaS',
        url: '/aaas',
        active: 'nested-url',
      },
      {
        text: 'ماتریس شکاف‌ها',
        url: '/codebase-status/gap-matrix',
      },
      {
        text: 'منابع PMI',
        url: '/pmi-pdfs',
      },
      {
        text: 'دیتابیس',
        url: '/database-schema',
      },
      {
        type: 'custom',
        secondary: true,
        children: <LogoutButton />,
      },
    ],
  };
}
