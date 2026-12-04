// Builds stats and language SVG cards from the GitHub GraphQL API.
// Real numbers only: everything shown comes from the API response.
import { writeFileSync, mkdirSync } from "node:fs";

const login = process.env.GH_LOGIN ?? "Nilay132001";
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required");
const out = process.argv[2] ?? "dist";

const query = `query($login:String!){ user(login:$login){
  contributionsCollection{ contributionCalendar{ totalContributions } totalCommitContributions totalPullRequestContributions }
  repositories(ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC, first:100){
    totalCount
    nodes{ stargazerCount languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges{ size node{ name color } } } }
  } } }`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  signal: AbortSignal.timeout(30_000),
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? res.status));
const u = json.data.user;
if (!u) throw new Error(`GitHub user "${login}" not found`);

const repos = u.repositories.nodes;
const stars = repos.reduce((s, r) => s + r.stargazerCount, 0);
const langs = new Map();
for (const r of repos) for (const e of r.languages.edges) {
  const cur = langs.get(e.node.name) ?? { size: 0, color: e.node.color ?? "#8b98a9" };
  cur.size += e.size; langs.set(e.node.name, cur);
}
const total = [...langs.values()].reduce((s, l) => s + l.size, 0) || 1;
const top = [...langs.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 6);

const rows = [
  ["Public contributions (last year)", u.contributionsCollection.contributionCalendar.totalContributions],
  ["Public commits (last year)", u.contributionsCollection.totalCommitContributions],
  ["Public pull requests (last year)", u.contributionsCollection.totalPullRequestContributions],
  ["Public repositories", u.repositories.totalCount],
  ["Stars earned", stars],
];

// One theme that reads on both GitHub's light and dark pages (and in PDF export):
// transparent background and mid-tone colours, instead of <picture> switching on OS appearance.
const themes = {
  neutral: { bg: "none", border: "#7D8590", fg: "#7D8590", sub: "#7D8590", accent: "#0EA5C6" },
};
const font = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

mkdirSync(out, { recursive: true });
for (const [name, t] of Object.entries(themes)) {
  const stat = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="200" viewBox="0 0 420 200" role="img" aria-label="GitHub statistics">
<rect x="0.5" y="0.5" width="419" height="199" rx="10" fill="${t.bg}" stroke="${t.border}" stroke-opacity="0.5"/>
<g ${font}><text x="24" y="38" font-size="16" font-weight="600" fill="${t.accent}">Public GitHub activity</text>
${rows.map(([k, v], i) => `<text x="24" y="${74 + i * 26}" font-size="13" fill="${t.sub}">${esc(k)}</text><text x="396" y="${74 + i * 26}" font-size="13" font-weight="600" fill="${t.accent}" text-anchor="end">${v}</text>`).join("\n")}
</g></svg>`;
  let x = 24;
  const bar = top.map(([n, l]) => { const w = (l.size / total) * 372; const r = `<rect x="${x}" y="54" width="${w}" height="8" fill="${l.color}"/>`; x += w; return r; }).join("");
  const lang = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="200" viewBox="0 0 420 200" role="img" aria-label="Most used languages">
<rect x="0.5" y="0.5" width="419" height="199" rx="10" fill="${t.bg}" stroke="${t.border}" stroke-opacity="0.5"/>
<clipPath id="c"><rect x="24" y="54" width="372" height="8" rx="4"/></clipPath>
<g ${font}><text x="24" y="38" font-size="16" font-weight="600" fill="${t.accent}">Languages in public repos</text>
<g clip-path="url(#c)">${bar}</g>
${top.map(([n, l], i) => { const cx = 24 + (i % 2) * 196, cy = 98 + Math.floor(i / 2) * 30; return `<circle cx="${cx + 5}" cy="${cy - 4}" r="5" fill="${l.color}"/><text x="${cx + 16}" y="${cy}" font-size="13" fill="${t.fg}">${esc(n)} <tspan fill="${t.sub}">${((l.size / total) * 100).toFixed(1)}%</tspan></text>`; }).join("\n")}
</g></svg>`;
  writeFileSync(`${out}/stats.svg`, stat);
  writeFileSync(`${out}/languages.svg`, lang);
}
console.log("wrote cards to", out);
