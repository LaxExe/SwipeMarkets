import type { Headline, NewsProvider, NewsQuery } from "@/shared/types";
import { GdeltProvider } from "./gdelt";
import { GoogleNewsRssProvider } from "./googleNewsRss";

export class CompositeNewsProvider implements NewsProvider {
  private readonly primary: NewsProvider;
  private readonly fallback: NewsProvider;

  constructor() {
    if (process.env.NEWS_PROVIDER === "gdelt") {
      this.primary = new GdeltProvider();
      this.fallback = new GoogleNewsRssProvider();
    } else {
      this.primary = new GoogleNewsRssProvider();
      this.fallback = new GdeltProvider();
    }
  }

  async search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    const first = await this.primary.search(q);
    if (first.articles.length > 0) return first;
    const second = await this.fallback.search(q);
    return second.articles.length > 0 ? second : first;
  }
}

export function getNewsProvider(): NewsProvider {
  return new CompositeNewsProvider();
}
