export const siteUrl = "https://arielsulton.com";
export const whatsappUrl = "https://wa.me/6285742696580";

// The link page, the store and the admin are one side of the site: always
// light, a compact menu, and contact over WhatsApp. The portfolio is not.
export const linksSidePattern = /^\/(links|ebook|order|admin)(\/|$)/;
export const isLinksSide = (pathname: string) =>
	linksSidePattern.test(pathname);
