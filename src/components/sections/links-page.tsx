import {
	BookOpen,
	FileText,
	Github,
	Linkedin,
	Link as LinkIcon,
	type LucideIcon,
	Mail,
	ShoppingBag,
} from "lucide-react";
import { SiInstagram, SiTiktok } from "react-icons/si";
import { fallbackRows } from "../../data/links";
import { profile } from "../../data/profile";
import { type LinkRow, thumbnailSrc } from "../../lib/links";
import { HeroBackdrop } from "./hero-backdrop";

const socials = [
	{
		name: "Instagram @hey.sulton",
		href: "https://instagram.com/hey.sulton",
		Icon: SiInstagram,
	},
	{
		name: "TikTok @hey.sulton",
		href: "https://tiktok.com/@hey.sulton",
		Icon: SiTiktok,
	},
	{
		name: "Instagram @arielsulton",
		href: "https://instagram.com/arielsulton",
		Icon: SiInstagram,
	},
	{ name: "GitHub", href: profile.github, Icon: Github },
];

const icons: Record<string, LucideIcon> = {
	"book-open": BookOpen,
	linkedin: Linkedin,
	"shopping-bag": ShoppingBag,
	"file-text": FileText,
	mail: Mail,
	link: LinkIcon,
};

function Thumbnail({ thumbnail }: { thumbnail: LinkRow["thumbnail"] }) {
	const src = thumbnailSrc(thumbnail);
	const Icon = icons[thumbnail?.replace("icon:", "") ?? ""] ?? LinkIcon;
	return (
		<span className="links-thumb" aria-hidden="true">
			{src ? (
				<img src={src} alt="" width="48" height="48" decoding="async" />
			) : (
				<Icon size={21} />
			)}
		</span>
	);
}

function Row({ row }: { row: LinkRow }) {
	const content = (
		<>
			<Thumbnail thumbnail={row.thumbnail} />
			<span className="links-title">{row.title}</span>
		</>
	);
	if (!row.url)
		return (
			<div className="links-row links-row-soon">
				{content}
				<span className="links-soon">Segera</span>
			</div>
		);
	return (
		<a
			className="links-row"
			href={row.url}
			{...(row.url.startsWith("https://") && {
				target: "_blank",
				rel: "noopener noreferrer",
			})}
		>
			{content}
		</a>
	);
}

export function LinksPage({ rows = fallbackRows }: { rows?: LinkRow[] } = {}) {
	return (
		// biome-ignore lint/correctness/useUniqueElementIds: One main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="links-page">
			<HeroBackdrop />
			<div className="links-column">
				<div className="hero-glass links-intro">
					<img
						className="links-avatar"
						src={profile.avatar}
						alt={profile.name}
						width="96"
						height="96"
						decoding="async"
					/>
					<h1>
						Ariel Sulton<span className="name-dot">.</span>
					</h1>
					<p className="links-roles">AI Engineer and Full-Stack Developer</p>
					<p className="links-award" lang="id">
						Juara 1 Pilmapres Nasional Program Diploma 2026
					</p>
				</div>

				<nav className="links-list" aria-label="Links">
					{rows.map((row) => (
						<Row key={row.id} row={row} />
					))}
				</nav>

				<ul className="links-socials">
					{socials.map(({ name, href, Icon }) => (
						<li key={name}>
							<a href={href} target="_blank" rel="noopener noreferrer">
								<Icon size={16} aria-hidden="true" />
								{name}
							</a>
						</li>
					))}
				</ul>
			</div>
		</main>
	);
}
