export const siteUrl = "https://arielsulton.com";
export const whatsappUrl = "https://wa.me/6285742696580";

// The link page, the store, the admin and the app pages share one navbar: the
// compact menu at every width, and contact over WhatsApp. The portfolio does not.
const stackedNavPattern = /^\/(links|ebook|order|admin|apps)(\/|$)/;
export const hasStackedNav = (pathname: string) =>
	stackedNavPattern.test(pathname);

// Only the link page is always light; every other page has the theme toggle.
export const lightOnlyPattern = /^\/links(\/|$)/;
export const isLightOnly = (pathname: string) =>
	lightOnlyPattern.test(pathname);
