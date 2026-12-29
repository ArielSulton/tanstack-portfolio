import {
	BookOpen,
	FileText,
	Linkedin,
	Link as LinkIcon,
	type LucideIcon,
	Mail,
	ShoppingBag,
} from "lucide-react";
import { SiInstagram, SiTiktok, SiWhatsapp } from "react-icons/si";
import { fallbackRows } from "../../data/links";
import { profile } from "../../data/profile";
import { type LinkRow, thumbnailSrc } from "../../lib/links";
import { whatsappUrl } from "../../lib/site";
import { Footer, type FooterLink } from "./footer";
import { HeroBackdrop } from "./hero-backdrop";

const footerLinks: FooterLink[] = [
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
	{ name: "WhatsApp", href: whatsappUrl, Icon: SiWhatsapp },
	{ name: "LinkedIn", href: profile.linkedin, Icon: Linkedin },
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
		<div className="links-page">
			<HeroBackdrop />
			{/* biome-ignore lint/correctness/useUniqueElementIds: One main landmark, targeted by the skip link. */}
			<main id="main-content" tabIndex={-1} className="links-column">
				<div className="links-intro">
					<img
						className="links-avatar"
						src="/images/avatar/links.webp"
						alt={profile.name}
						width="96"
						height="96"
						decoding="async"
					/>
					<div>
						<h1>Ariel Sulton</h1>
						<p>AI & Software Engineer · Mawapres 1 Nasional ’26</p>
					</div>
				</div>

				<nav className="links-list" aria-label="Links">
					{rows.map((row) => (
						<Row key={row.id} row={row} />
					))}
				</nav>
			</main>
			<Footer links={footerLinks} />
		</div>
	);
}
