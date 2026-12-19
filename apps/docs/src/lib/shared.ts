import { createGetUrl } from 'fumadocs-core/source';

export const appName = 'مستندات Velora';
export const appDescription =
  'مرجع یکپارچه، راست‌به‌چپ و تفکیک‌شده‌ی دانش پروژه، اسناد نیازمندی و ارجاعات استاندارد PMI برای سیستم مدیریت پروژه ساختمانی Velora.';
export const docsRoute = '/docs';
export const docsImageRoute = '/og/docs';

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, 'image.png'];

  return { segments, url: getImageUrl(segments, page.locale) };
}
