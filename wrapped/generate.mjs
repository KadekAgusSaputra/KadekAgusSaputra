import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const configPath = fileURLToPath(new URL("./config.json", import.meta.url));
const config = JSON.parse(await readFile(configPath, "utf8"));
const apiBase = "https://api.github.com";
const outputDir = fileURLToPath(new URL("./cards/", import.meta.url));

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function card(content, height = 220) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${height}" role="img">
  <defs>
    <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#111827"/>
      <stop offset="1" stop-color="#172554"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#38bdf8"/>
      <stop offset="1" stop-color="#a78bfa"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="${height}" rx="28" fill="url(#background)"/>
  <circle cx="920" cy="30" r="180" fill="#38bdf8" opacity=".08"/>
  <circle cx="40" cy="${height}" r="150" fill="#a78bfa" opacity=".08"/>
  <g font-family="Inter,Segoe UI,Arial,sans-serif" fill="#f8fafc">${content}</g>
</svg>`;
}

async function github(endpoint) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "profile-cards-generator",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await fetch(`${apiBase}${endpoint}`, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API request failed (${response.status}): ${endpoint}`);
  }
  return response.json();
}

const user = await github(`/users/${encodeURIComponent(config.login)}`);
const repositories = await github(
  `/users/${encodeURIComponent(config.login)}/repos?type=owner&per_page=100&sort=updated`,
);
const ownedRepositories = repositories.filter((repo) => !repo.fork && !repo.archived);
const stars = ownedRepositories.reduce((total, repo) => total + repo.stargazers_count, 0);
const forks = ownedRepositories.reduce((total, repo) => total + repo.forks_count, 0);
const languages = new Map();
for (const repo of ownedRepositories) {
  if (repo.language) {
    languages.set(repo.language, (languages.get(repo.language) ?? 0) + 1);
  }
}
const topLanguages = [...languages.entries()]
  .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
  .slice(0, 5);
const topRepositories = [...ownedRepositories]
  .sort((left, right) => right.stargazers_count - left.stargazers_count || left.name.localeCompare(right.name))
  .slice(0, 5);

const hero = card(`
  <text x="54" y="76" font-size="17" letter-spacing="3" fill="#7dd3fc">GITHUB PROFILE</text>
  <text x="50" y="137" font-size="44" font-weight="700">${escapeXml(config.displayName)}</text>
  <text x="54" y="178" font-size="20" fill="#cbd5e1">${escapeXml(config.tagline)}</text>
  <text x="54" y="205" font-size="14" fill="#94a3b8">@${escapeXml(config.login)}</text>
`);

const statItems = [
  ["PUBLIC REPOS", ownedRepositories.length],
  ["STARS", stars],
  ["FORKS", forks],
  ["FOLLOWERS", user.followers],
];
const statMarkup = statItems
  .map(([label, value], index) => {
    const x = 54 + index * 235;
    return `<g>
      <text x="${x}" y="106" font-size="14" letter-spacing="1.5" fill="#94a3b8">${label}</text>
      <text x="${x}" y="158" font-size="38" font-weight="700">${value}</text>
    </g>`;
  })
  .join("");
const languageMarkup = topLanguages
  .map(([name], index) => {
    const x = 54 + index * 180;
    return `<text x="${x}" y="204" font-size="16" fill="#7dd3fc">${escapeXml(name)}</text>`;
  })
  .join("");
const stats = card(`
  <text x="54" y="48" font-size="17" letter-spacing="2" fill="#7dd3fc">GITHUB STATS</text>
  ${statMarkup}
  <text x="54" y="181" font-size="13" letter-spacing="1.5" fill="#94a3b8">TOP LANGUAGES</text>
  ${languageMarkup}
`);

const repoRows = topRepositories.length
  ? topRepositories
      .map((repo, index) => {
        const y = 93 + index * 31;
        return `<text x="58" y="${y}" font-size="18" font-weight="600">${escapeXml(repo.name)}</text>
          <text x="928" y="${y}" text-anchor="end" font-size="16" fill="#7dd3fc">${repo.stargazers_count} stars</text>`;
      })
      .join("")
  : `<text x="58" y="105" font-size="18" fill="#cbd5e1">No public repositories yet</text>`;
const top = card(`
  <text x="54" y="48" font-size="17" letter-spacing="2" fill="#7dd3fc">TOP PUBLIC REPOSITORIES</text>
  ${repoRows}
`, 250);

const careerRows = (config.career ?? [])
  .map((item, index) => {
    const y = 112 + index * 54;
    return `<text x="58" y="${y}" font-size="20" font-weight="700">${escapeXml(item.name)}</text>
      <text x="258" y="${y}" font-size="17" fill="#cbd5e1">${escapeXml(item.role)}</text>
      <text x="928" y="${y}" text-anchor="end" font-size="15" fill="#7dd3fc">${escapeXml(item.period)}</text>`;
  })
  .join("");
const career = card(`
  <text x="54" y="48" font-size="17" letter-spacing="2" fill="#7dd3fc">EXPERIENCE</text>
  ${careerRows || `<text x="58" y="112" font-size="18" fill="#cbd5e1">Experience will be added here</text>`}
`, Math.max(180, 90 + (config.career?.length ?? 0) * 54));

await mkdir(outputDir, { recursive: true });
await Promise.all([
  writeFile(path.join(outputDir, "hero.svg"), hero),
  writeFile(path.join(outputDir, "stats.svg"), stats),
  writeFile(path.join(outputDir, "top.svg"), top),
  writeFile(path.join(outputDir, "career.svg"), career),
]);
console.log(`Generated profile cards for ${config.login}.`);
