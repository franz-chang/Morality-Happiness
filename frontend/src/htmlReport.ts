/** Bundle the current production UI with its data for offline, interactive viewing. */
export async function createHtmlReport(data: unknown, language: string, scenario: string): Promise<string> {
  const existingBundle = document.getElementById("report-app");
  let javascript = existingBundle?.textContent ?? "";
  if (!javascript) {
    const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
    if (!entry) throw new Error("Application bundle unavailable");
    const response = await fetch(entry.src);
    if (!response.ok) throw new Error("Failed to read application bundle");
    javascript = await response.text();
  }
  const styles: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    styles.push(Array.from(sheet.cssRules).map((rule) => rule.cssText).join("\n"));
  }
  const payload = JSON.stringify({ result: data, language, scenario }).replace(/</g, "\\u003c");
  const snapshot = document.getElementById("root")?.innerHTML ?? "";
  return `<!doctype html>
<html lang="${language === "en" ? "en" : "zh-CN"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Morality Happiness Lab — Experiment report</title>
<style id="report-styles">${styles.join("\n").replace(/<\/style/gi, "<\\/style")}</style></head>
<body><div id="root">${snapshot}</div>
<script id="experiment-report" type="application/json">${payload}</script>
<script id="report-app" type="module">${javascript.replace(/<\/script/gi, "<\\/script")}</script>
</body></html>`;
}
