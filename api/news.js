// Public RSS aggregation. Only fetches feeds intended for public syndication.
const FEEDS = [
  { name: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  { name: "MarketWatch", url: "https://feeds.marketwatch.com/marketwatch/topstories/" },
  { name: "Investing.com", url: "https://www.investing.com/rss/news.rss" }
];
function clean(s) {
  return String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}
function tag(xml, name) {
  const m = xml.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i"));
  return m ? clean(m[1]) : "";
}
module.exports = async (_req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  const results = await Promise.all(FEEDS.map(async feed => {
    try {
      const r = await fetch(feed.url, { headers: { "User-Agent": "PersonalBloomberg/1.0 RSS reader" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const xml = await r.text();
      const itemRe = new RegExp("<item>([\\\\s\\\\S]*?)</item>", "gi");
      const items = [...xml.matchAll(itemRe)].slice(0, 12).map(m => {
        const block = m[1];
        const link = tag(block, "link") || (block.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || "";
        return { title: tag(block, "title"), link, description: tag(block, "description"), publishedAt: tag(block, "pubDate"), source: feed.name };
      }).filter(x => x.title && x.link.startsWith("http"));
      return items;
    } catch (_) { return []; }
  }));
  const items = results.flat().sort((a,b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0)).slice(0, 25);
  res.statusCode = 200;
  res.end(JSON.stringify({ items, updatedAt: new Date().toISOString(), sources: FEEDS.map(x=>x.name) }));
};
