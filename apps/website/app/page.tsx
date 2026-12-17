import { Demo } from '../components/Demo';
import { Download, GitHubGlyph } from '../components/Download';
import { REPO_URL } from '../lib/release';
import { latestRelease } from '../lib/release-build';

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export default async function Home() {
  const release = await latestRelease();

  return (
    <>
      <main>
        <header className="hero">
          <img className="app-icon" src={`${base}/icon.png`} alt="" width={72} height={72} />
          <h1>Easel</h1>
          <h2>The browser on an infinite canvas</h2>
          <p className="aside">
            Open sites as tiles, follow links as trails, zoom out to see it all.
            <br />
            Free and open source.
          </p>
          <Download release={release} />
        </header>
        <Demo />
      </main>
      <footer className="site-footer">
        <nav className="community-links" aria-label="Community">
          <a href={REPO_URL} aria-label="Easel on GitHub">
            <GitHubGlyph size={20} />
          </a>
        </nav>
        <nav className="footer-links" aria-label="Project">
          <a href={`${REPO_URL}/blob/main/CHANGELOG.md`}>Changelog</a>
          <a href={`${REPO_URL}/issues`}>Report a bug</a>
          <a href={`${REPO_URL}/blob/main/LICENSE`}>Apache-2.0 licence</a>
        </nav>
      </footer>
    </>
  );
}
