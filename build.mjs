// Builds index.html from content.json. Usage: node build.mjs
// Static output on purpose: the page must be readable without JavaScript (the script only adds the image viewer).
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(root, "content.json"), "utf8"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Inline markup allowed in content: `code` and **bold**.
const rich = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
// A legacy report has one flat list and no dated sections.
const days = data.days ? [...data.days].sort((a, b) => b.date.localeCompare(a.date)) : [];
const fixes = days.length ? days.flatMap(day => day.fixes) : data.fixes;
const anchors = new Set(["method", "pending", "lb"]);
for (const id of [...days.map(d => "day-" + d.date), ...fixes.map(f => f.id)]) {
	if (!id || anchors.has(id) || /\s/.test(id)) throw new Error("Invalid or duplicate anchor: " + id);
	anchors.add(id);
}
const missing = [];
const need = (rel) => { if (!statSync(join(root, rel), { throwIfNoEntry: false })?.size) missing.push(rel); return rel; };
const mb = (rel) => existsSync(join(root, rel)) ? (statSync(join(root, rel)).size / 1048576).toFixed(1) : "?";

const list = (arr, cls = "") => arr && arr.length ? `<ul class="${cls}">${arr.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>` : "";

function media(m) {
	if (m.type === "video") {
		const poster = m.poster ? ` poster="${esc(need(m.poster))}"` : "";
		return `<figure class="shot video${m.wide ? " wide" : ""}">
	<video controls preload="metadata" playsinline${m.audible === true ? "" : " muted"}${m.loop ? " loop" : ""}${poster} src="${esc(need(m.src))}"></video>
	<figcaption><span class="kind">录屏</span>${rich(m.caption)} <a class="dl" href="${esc(m.src)}" download>下载 MP4(${mb(m.src)} MB)</a></figcaption>
</figure>`;
	}
	return `<figure class="shot${m.wide ? " wide" : ""}">
	<a href="${esc(need(m.src))}" data-zoom><img loading="lazy" src="${esc(m.src)}" alt="${esc(m.alt || m.caption)}"></a>
	<figcaption><span class="kind">${esc(m.kind || "截图")}</span>${rich(m.caption)}</figcaption>
</figure>`;
}

function table(t) {
	return `<div class="tablewrap"><table>${t.caption ? `<caption>${esc(t.caption)}</caption>` : ""}<thead><tr>${t.head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function fix(f, i) {
	const heading = days.length ? "h3" : "h2";
	const subheading = days.length ? "h4" : "h3";
	const n = String(i + 1).padStart(2, "0");
	return `<section class="fix" id="${esc(f.id)}">
	<header>
		<span class="num">${n}</span>
		<div>
			<${heading}>${esc(f.title)}</${heading}>
			<p class="tags">${(f.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</p>
		</div>
	</header>
	<div class="cols">
		<div><${subheading}>${esc((f.labels && f.labels.problem) || "问题")}</${subheading}>${(f.problem || []).map((p) => `<p>${rich(p)}</p>`).join("")}</div>
		<div><${subheading}>${esc((f.labels && f.labels.fix) || "修复")}</${subheading}>${(f.fix || []).map((p) => `<p>${rich(p)}</p>`).join("")}</div>
	</div>
	<${subheading}>${esc((f.labels && f.labels.verified) || "如何验证")}</${subheading}>
	${list(f.verified, "checks")}
	${f.gaps && f.gaps.length ? `<${subheading} class="gap-h">未覆盖 / 已知限制</${subheading}>${list(f.gaps, "gaps")}` : ""}
	${f.table ? [f.table].flat().map(table).join("\n") : ""}
	${f.media && f.media.length ? `<${subheading}>${esc(f.labels?.media || "验证材料")}</${subheading}><div class="gallery">${f.media.map(media).join("\n")}</div>` : ""}
</section>`;
}

function tocItems(items) {
	return `<ol>${items.map((f, i) => `<li><a href="#${esc(f.id)}"><span>${String(i + 1).padStart(2, "0")}</span>${esc(f.short || f.title)}</a></li>`).join("")}</ol>`;
}

function tocDay(d, i) {
	return `<details class="toc-day"${i === 0 ? " open" : ""}>
	<summary><a href="#day-${esc(d.date)}">${esc(d.label || d.date)}</a><span class="cnt">${d.fixes.length} 项</span></summary>
	${tocItems(d.fixes)}
</details>`;
}

function dayGroup(d) {
	const prefix = d.date + " · ";
	const title = d.title.startsWith(prefix) ? d.title.slice(prefix.length) : d.title;
	return `<section class="day-group" id="day-${esc(d.date)}">
	<header class="note day-header">
		<h2><time datetime="${esc(d.date)}">${esc(d.label || d.date)}</time> ${esc(title)}<span class="cnt">${d.fixes.length} 项</span></h2>
		<p>${rich(d.summary)}</p>
		${d.releaseNotes ? `<details><summary>各批发布时间与验证说明</summary><p>${rich(d.releaseNotes)}</p></details>` : ""}
	</header>
${d.fixes.map(fix).join("\n")}
</section>`;
}

const entries = fixes.flatMap(f => f.media || []);
const nVids = entries.filter(m => m.type === "video").length;
const nImages = entries.length - nVids;
const nRefs = entries.filter(m => m.type === "reference").length;

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title)}</title>
<meta name="description" content="${esc(data.description)}">
<meta name="robots" content="noindex">
<style>
:root{--bg:#0d1117;--panel:#151b23;--panel2:#1b222c;--line:#2a323d;--text:#e6edf3;--mute:#9aa7b4;--accent:#5ad1e6;--good:#4ccf7a;--warn:#e3b341;--num:#2b3440;--code:#222a35}
@media (prefers-color-scheme:light){:root{--bg:#f6f7f9;--panel:#ffffff;--panel2:#f0f2f5;--line:#d8dde3;--text:#1b2028;--mute:#5b6673;--accent:#0b7f95;--good:#17803d;--warn:#8a6100;--num:#e4e8ed;--code:#eceff3}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.7 "Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif;-webkit-text-size-adjust:100%}
a{color:var(--accent)}
code{background:var(--code);padding:.08em .38em;border-radius:4px;font:0.88em/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.hero{padding:56px 0 28px;border-bottom:1px solid var(--line)}
.hero .eyebrow{color:var(--accent);font-size:13px;letter-spacing:.14em;text-transform:uppercase;margin:0 0 10px}
.hero h1{font-size:clamp(28px,5vw,44px);line-height:1.15;margin:0 0 14px;letter-spacing:-.01em}
.hero p.lead{color:var(--mute);max-width:70ch;margin:0 0 22px}
.stats{display:flex;flex-wrap:wrap;gap:10px;margin:0;padding:0;list-style:none}
.stats li{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 16px;min-width:120px}
.stats b{display:block;font-size:22px;line-height:1.2}
.stats span{color:var(--mute);font-size:13px}
.layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:36px;align-items:start;padding-top:28px}
nav.toc{position:sticky;top:16px;max-height:calc(100vh - 32px);overflow-y:auto;font-size:14px}
nav.toc h2{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);margin:0 0 8px}
nav.toc ol{list-style:none;margin:0 0 18px;padding:0}
nav.toc a{display:flex;gap:10px;padding:5px 8px;border-radius:6px;color:var(--text);text-decoration:none;line-height:1.45}
nav.toc a:hover{background:var(--panel2)}
nav.toc a span{color:var(--mute);font-variant-numeric:tabular-nums}
summary{cursor:pointer}
.toc-day{margin:0 0 14px}
.toc-day summary{color:var(--mute);padding:4px 6px;border-bottom:1px solid var(--line)}
nav.toc summary a{display:inline-block;padding:4px 6px;color:var(--accent);font-weight:600}
nav.toc .toc-day ol{margin:6px 0 0}
.cnt{color:var(--mute);font-size:13px;font-weight:400;white-space:nowrap;font-variant-numeric:tabular-nums}
.toc-day .cnt{float:right;padding:4px}
.day-group{scroll-margin-top:16px}
main{min-width:0;overflow-wrap:anywhere}
.fix{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:26px 28px 24px;margin:0 0 26px;scroll-margin-top:16px}
.fix>header{display:flex;gap:16px;align-items:flex-start;margin-bottom:6px}
.fix .num{flex:none;font:600 15px/1 ui-monospace,Consolas,monospace;background:var(--num);color:var(--accent);padding:9px 10px;border-radius:8px;margin-top:4px}
.fix>header :is(h2,h3){font-size:23px;line-height:1.3;margin:0 0 6px}
.fix> :is(h3,h4),.cols :is(h3,h4){font-size:13px;letter-spacing:.1em;color:var(--mute);margin:20px 0 6px;font-weight:600}
.fix .gap-h{color:var(--warn)}
.fix p{margin:0 0 10px}
.tags{margin:0;display:flex;flex-wrap:wrap;gap:6px}
.tag{font-size:12px;border:1px solid var(--line);border-radius:999px;padding:1px 10px;color:var(--mute)}
.tag:first-child{color:var(--good);border-color:color-mix(in srgb,var(--good) 50%,var(--line))}
.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 30px}
ul.checks,ul.gaps{margin:0;padding:0;list-style:none}
ul.checks li,ul.gaps li{position:relative;padding:3px 0 3px 26px}
ul.checks li::before{content:"✓";position:absolute;left:2px;color:var(--good);font-weight:700}
ul.gaps li::before{content:"!";position:absolute;left:7px;color:var(--warn);font-weight:700}
.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:6px}
.shot{margin:0;background:var(--panel2);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.shot.wide{grid-column:1/-1}
.shot img,.shot video{display:block;width:100%;height:auto;background:#000}
.shot a[data-zoom]{display:block;cursor:zoom-in}
.shot figcaption{padding:9px 12px 10px;font-size:14px;line-height:1.55;color:var(--mute)}
.shot .kind{display:inline-block;font-size:11px;letter-spacing:.06em;color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 45%,var(--line));border-radius:4px;padding:0 6px;margin-right:8px;vertical-align:1px}
.shot .dl{white-space:nowrap;font-size:13px}
.tablewrap{overflow-x:auto;margin-top:8px}
table{border-collapse:collapse;width:100%;font-size:14px}
caption{text-align:left;font-weight:600;padding:6px 0}
th,td{overflow-wrap:normal;border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}
th{background:var(--panel2);color:var(--mute);font-weight:600}
.note{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:10px;padding:16px 20px;margin:0 0 26px}
.note h2{font-size:17px;margin:0 0 6px}
.note p,.note li{color:var(--mute);margin:0 0 6px}
.note ul{margin:0;padding-left:20px}
.day-header h2{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;font-size:20px;line-height:1.4;margin:0 0 10px}
.day-header time{background:var(--num);color:var(--accent);border-radius:6px;padding:5px 9px;font:600 14px/1.3 ui-monospace,Consolas,monospace}
.day-header .cnt{margin-left:auto}
.day-header p{margin:0}
.day-header details{margin-top:8px;font-size:14px;color:var(--mute)}
.day-header summary{color:var(--accent)}
footer{color:var(--mute);font-size:13px;padding:8px 0 48px}
dialog#lb{border:0;padding:0;background:transparent;max-width:96vw;max-height:96vh}
dialog#lb::backdrop{background:rgba(0,0,0,.86)}
dialog#lb img{display:block;max-width:96vw;max-height:92vh;border-radius:6px;cursor:zoom-out}
@media (max-width:860px){.layout{grid-template-columns:minmax(0,1fr);gap:10px}nav.toc{position:static;max-height:none;overflow:visible}nav.toc summary a{background:none;border:0;padding:8px}.toc-day .cnt{padding:8px 0}.day-header{padding:16px}.day-header h2{font-size:18px}nav.toc ol{display:flex;flex-wrap:wrap;gap:4px}nav.toc a{background:var(--panel);border:1px solid var(--line)}.cols,.gallery{grid-template-columns:minmax(0,1fr)}.fix{padding:20px 16px}}
@media (max-width:540px){.wrap{padding:0 14px}.hero{padding:32px 0 20px}.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.stats li{min-width:0}.day-header h2{display:grid;grid-template-columns:1fr auto;justify-items:start;row-gap:10px}.day-header .cnt{grid-area:1/2}.fix>header{gap:10px}.fix>header :is(h2,h3){font-size:20px}}
</style>
</head>
<body>
<div class="wrap">
<header class="hero">
	<p class="eyebrow">${esc(data.eyebrow)}</p>
	<h1>${esc(data.heading)}</h1>
	<p class="lead">${rich(data.lead)}</p>
	<ul class="stats">
		${days.length ? `<li><b>${days.length}</b><span>天记录</span></li>` : ""}
		<li><b>${fixes.length}</b><span>项修复与更新</span></li>
		<li><b>${nImages}</b><span>${nRefs ? "张截图与参考图" : "张验证截图"}</span></li>
		<li><b>${nVids}</b><span>段验证录屏</span></li>
		${(data.stats || []).map((s) => `<li><b>${esc(s.value)}</b><span>${esc(s.label)}</span></li>`).join("")}
	</ul>
</header>
<div class="layout">
<nav class="toc" aria-label="目录">
	<h2>更新目录</h2>
	${days.length ? days.map(tocDay).join("\n") : tocItems(fixes)}
	<h2>其他</h2>
	<ol><li><a href="#method"><span>··</span>验证方法</a></li><li><a href="#pending"><span>··</span>未随本次发布</a></li></ol>
</nav>
<main>
${days.length ? days.map(dayGroup).join("\n") : fixes.map(fix).join("\n")}
<section class="note" id="method">
	<h2>验证方法</h2>
	${list(data.method)}
</section>
<section class="note" id="pending">
	<h2>未随本次发布(进行中)</h2>
	${list(data.pending)}
</section>
<footer>${rich(data.footer)}</footer>
</main>
</div>
</div>
<dialog id="lb"></dialog>
<script>
(function(){var d=document.getElementById("lb");if(!d||!d.showModal)return;var im=document.createElement("img");d.appendChild(im);
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[data-zoom]");if(a){e.preventDefault();im.src=a.href;im.alt=(a.querySelector("img")||{}).alt||"";d.showModal();}else if(d.open&&(e.target===d||e.target===im)){d.close();}});})();
</script>
</body>
</html>
`.replace(/^[ \t]+$/gm, "");
writeFileSync(join(root, "index.html"), html);
writeFileSync(join(root, ".nojekyll"), "");
console.log(`index.html written: ${days.length} days, ${fixes.length} items, ${nImages} images, ${nVids} videos, ${missing.length} missing media, ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB`);
if (missing.length) { console.log("MISSING MEDIA:\n  " + missing.join("\n  ")); process.exitCode = 2; }
