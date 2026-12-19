import { source } from '@/lib/source';
import { notFound } from 'next/navigation';
import { generateOGImage } from 'fumadocs-ui/og';
import { getPageImageUrl } from '@/lib/shared';

export const revalidate = false;

export async function GET(_req: Request, { params }: RouteContext<'/og/docs/[...slug]'>) {
  const { slug } = await params;
  const page = source.getPage(slug.slice(0, -1));
  if (!page) notFound();

  const label = page.slugs.length
    ? page.slugs.join(' / ').replace(/-/g, ' ')
    : 'Procurement Overview';

  return generateOGImage({
    title: label.toUpperCase(),
    description: 'Velora RTL Documentation - RAG & PMI Sources',
    site: 'Velora Docs',
  });
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({
    lang: page.locale,
    slug: getPageImageUrl(page).segments,
  }));
}
