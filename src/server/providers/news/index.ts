import type { Headline, NewsProvider, NewsQuery } from "@/shared/types";
import { BingNewsRssProvider } from "./bingNewsRss";
import { GdeltProvider } from "./gdelt";
import { GoogleNewsRssProvider } from "./googleNewsRss";

export { getTransientArticleImage } from "./bingNewsRss";

export class CompositeNewsProvider implements NewsProvider {
  private readonly providers: NewsProvider[];

  constructor() {
    if (process.env.NEWS_PROVIDER === "gdelt") {
      this.providers = [new GdeltProvider(), new BingNewsRssProvider(), new GoogleNewsRssProvider()];
    } else {
      this.providers = [new BingNewsRssProvider(), new GoogleNewsRssProvider(), new GdeltProvider()];
    }
  }

  async search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    let last: { articles: Headline[]; stale: boolean } = { articles: [], stale: true };
    for (const p of this.providers) {
      const res = await p.search(q);
      last = res;
      if (res.articles.length > 0) return res;
    }
    return last;
  }
}

export function getNewsProvider(): NewsProvider {
  return new CompositeNewsProvider();
}
