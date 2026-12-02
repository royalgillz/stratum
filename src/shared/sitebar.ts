// The site bar on the four web pages (Home, judge mode, District 7, coverage): the mark links Home, then the pages
// and GitHub, with aria-current on the page shown. Under 640 px the links fold behind a "Pages" button and open in
// the flow of the page, so nothing is covered.
// Included by one <script type="module"> line in each page's head; the phone app keeps its own app bar.
import './sitebar.css';
import { icon } from './icons.ts';

const LINKS = [
  ['Story', '/src/district/judge.html'],
  ['District 7', '/src/district/'],
  ['Evidence', '/src/district/coverage.html'],
  ['Phone app', '/src/phone/'],
] as const;
const GITHUB = 'https://github.com/royalgillz/stratum';

const here = location.pathname.replace(/index\.html$/, ''); // "/src/district/index.html" is the "/src/district/" link
const cur = (href: string) => (href === here ? ' aria-current="page"' : '');
const nav = document.createElement('nav');
nav.className = 'sitebar';
nav.setAttribute('aria-label', 'Site');
nav.innerHTML = `<a class="sb-mark" href="/"${cur('/')}><img src="/mark.svg" alt="" width="32" height="32" />STRATUM</a>
  <button class="sb-menu" type="button" aria-expanded="false" aria-controls="sb-links">${icon('menu')}Pages</button>
  <ul id="sb-links">${LINKS.map(([name, href]) => `<li><a href="${href}"${cur(href)}>${name}</a></li>`).join('')}
    <li><a href="${GITHUB}">${icon('code')}GitHub</a></li></ul>`;
document.body.prepend(nav);

const menu = nav.querySelector<HTMLButtonElement>('.sb-menu')!;
const open = (on: boolean) => {
  nav.classList.toggle('open', on);
  menu.setAttribute('aria-expanded', String(on));
};
menu.onclick = () => open(!nav.classList.contains('open'));
nav.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    open(false);
    menu.focus();
  }
});
