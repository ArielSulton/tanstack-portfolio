import { sql } from "drizzle-orm";
import {
	bigint,
	boolean,
	check,
	index,
	integer,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

/**
 * The tables. Only the server reads or writes them, as their owner
 * (DATABASE_URL), which row level security does not apply to. Change them here,
 * then `bun run db:generate` and `bun run db:migrate`.
 */

const time = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => time("created_at").notNull().defaultNow();

/** Rows of the /links page. */
export const linkRows = pgTable(
	"link_rows",
	{
		id: id(),
		title: text("title").notNull(),
		url: text("url"),
		thumbnail: text("thumbnail"),
		position: integer("position").notNull(),
		visible: boolean("visible").notNull().default(true),
		createdAt: createdAt(),
		updatedAt: time("updated_at").notNull().defaultNow(),
	},
	(table) => [
		check(
			"link_rows_title_check",
			sql`char_length(${table.title}) between 1 and 80`,
		),
	],
).enableRLS();

/** What is for sale. */
export const products = pgTable(
	"products",
	{
		id: id(),
		kind: text("kind", { enum: ["ebook", "excel"] }).notNull(),
		title: text("title").notNull(),
		description: text("description").notNull().default(""),
		price: integer("price").notNull(),
		thumbnail: text("thumbnail"),
		fileKey: text("file_key"),
		fileName: text("file_name"),
		fileSize: bigint("file_size", { mode: "number" }),
		published: boolean("published").notNull().default(false),
		createdAt: createdAt(),
		updatedAt: time("updated_at").notNull().defaultNow(),
	},
	(table) => [
		check("products_kind_check", sql`${table.kind} in ('ebook', 'excel')`),
		check(
			"products_title_check",
			sql`char_length(${table.title}) between 1 and 120`,
		),
		check("products_price_check", sql`${table.price} >= 0`),
	],
).enableRLS();

/** Who bought what. */
export const orders = pgTable(
	"orders",
	{
		id: id(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "restrict" }),
		buyerName: text("buyer_name").notNull(),
		buyerEmail: text("buyer_email").notNull(),
		buyerMobile: text("buyer_mobile").notNull(),
		amount: integer("amount").notNull(),
		status: text("status", { enum: ["pending", "paid", "expired"] })
			.notNull()
			.default("pending"),
		invoiceId: text("mayar_invoice_id").unique(),
		payLink: text("mayar_link"),
		createdAt: createdAt(),
		paidAt: time("paid_at"),
		emailSentAt: time("email_sent_at"),
		// When the status or the email was last looked at, so the hourly job
		// takes the least recently checked orders first.
		checkedAt: time("checked_at"),
	},
	(table) => [
		check("orders_amount_check", sql`${table.amount} > 0`),
		check(
			"orders_status_check",
			sql`${table.status} in ('pending', 'paid', 'expired')`,
		),
		index("orders_buyer").on(table.buyerEmail, table.createdAt),
		index("orders_due").on(table.status, table.checkedAt),
	],
).enableRLS();
