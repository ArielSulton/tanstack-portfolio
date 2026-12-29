import { Github, Instagram, Linkedin, Mail } from "lucide-react";
import type { ComponentType } from "react";
import { profile } from "../../data/profile";

export type FooterLink = {
	name: string;
	href: string;
	Icon: ComponentType<{ size?: number }>;
};

const portfolioLinks: FooterLink[] = [
	{ name: "LinkedIn", href: profile.linkedin, Icon: Linkedin },
	...(profile.github
		? [{ name: "GitHub", href: profile.github, Icon: Github }]
		: []),
	{
		name: "Instagram",
		href: "https://instagram.com/arielsulton",
		Icon: Instagram,
	},
	{ name: "Email", href: `mailto:${profile.email}`, Icon: Mail },
];

export function Footer({ links = portfolioLinks }: { links?: FooterLink[] }) {
	return (
		<footer className="portfolio-footer">
			<div className="section-container footer-sheet">
				<div className="text-center">
					<div className="flex justify-center space-x-4 items-center mb-6">
						{links.map(({ name, href, Icon }) => (
							<a
								key={name}
								href={href}
								{...(href.startsWith("https://") && {
									target: "_blank",
									rel: "noopener noreferrer",
								})}
								aria-label={name}
								className="footer-social"
							>
								<Icon size={20} />
							</a>
						))}
					</div>

					<p className="text-sm">
						&copy; {new Date().getFullYear()} {profile.name}. All rights
						reserved.
					</p>
				</div>
			</div>
		</footer>
	);
}
