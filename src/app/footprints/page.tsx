import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { FootprintsApp } from "@/components/site/footprints-app";
import { getContent } from "@/lib/content";
import type { PostListItem } from "@/lib/content-types";

export const metadata: Metadata = { title: "足迹" };

export default async function FootprintsPage() {
  // 足迹由内容的省市地址自动点亮：把带地点的内容整理成索引传给地图
  const { posts } = await getContent();
  const items: PostListItem[] = posts
    // 国内帖子有省，海外帖子只有国家：两类都要进地图索引
    .filter((p) => p.locationProvince || p.locationCountry)
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      kind: p.kind,
      publishedAt: p.publishedAt,
      tags: p.tags,
      cover: p.cover,
      photoCount: p.photoCount,
      videoCount: p.videoCount,
      draft: p.draft,
      location: p.location,
      locationScope: p.locationScope,
      locationProvince: p.locationProvince,
      locationCity: p.locationCity,
      locationCountry: p.locationCountry,
      locationOverview: p.locationOverview,
    }));

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="text-center">
          <div className="font-script text-2xl text-accent">footprints</div>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">足迹</h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
            我们两个人一起去过的地方，由发布内容的地址自动点亮。点省份下钻，能看到那个省去过哪些市、有哪些照片和视频。
          </p>
        </div>
        <div className="mt-10">
          <FootprintsApp items={items} />
        </div>
      </div>
    </PageShell>
  );
}
