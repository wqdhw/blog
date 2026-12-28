import { TagListPage } from "@/components/site/tag-list-page";
import { decodeRouteParam, parsePage } from "@/lib/pagination";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string; page: string }> };

export default async function TagPaginatedPage({ params }: Props) {
  const { slug, page } = await params;
  return <TagListPage slug={decodeRouteParam(slug)} page={parsePage(page)} />;
}
