import type { Metadata } from "next";
import { getTag, TagListPage } from "@/components/site/tag-list-page";
import { decodeRouteParam } from "@/lib/pagination";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tag = await getTag(decodeRouteParam((await params).slug));
  return { title: tag ? `标签：${tag.name}` : "标签" };
}

export default async function TagPage({ params }: Props) {
  const slug = decodeRouteParam((await params).slug);
  return <TagListPage slug={slug} page={1} />;
}
