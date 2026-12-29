# Setup: /links, toko, dan admin

Tanpa variabel di bawah, `/links` menampilkan baris cadangan dari `src/data/links.ts`
dan `/admin` hanya memberi tahu bahwa Supabase belum dikonfigurasi. Data disimpan di
Postgres Supabase (lewat Drizzle), login admin lewat Supabase Auth. Toko (bagian 4
sampai 6) boleh menyusul; sebelum lengkap, produk tampil tanpa tombol beli.

## 1. Supabase

Caranya sama dengan masalabs: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, dan `ADMIN_EMAIL` diisi kelimanya
sekaligus. Kalau hanya sebagian, admin dan toko mati dan log menyebut yang kurang.

1. Buat project baru, terpisah dari project masalabs, dan simpan password databasenya.
2. Project Settings > API Keys: salin Project URL, publishable key, dan secret key
   (`sb_secret_...` atau `service_role`) ke `SUPABASE_SERVICE_ROLE_KEY`.
3. Tombol **Connect**: string **Transaction pooler** (port 6543) untuk `DATABASE_URL`.
   Ganti `[YOUR-PASSWORD]` dengan password database; karakter seperti `@ : / ? #`
   ditulis URL-encoded.
4. Migrasi memakai string **Session pooler** (port 5432), karena Transaction pooler
   tidak mendukung prepared statements:
   `DATABASE_URL='postgresql://...:5432/postgres' bun run db:migrate`. Ini membuat
   tabel dan mengisi baris awal `/links`. Ulangi setiap ada migrasi baru di `drizzle/`.
5. Database > Settings: nyalakan "Enforce SSL on incoming connections".
6. Authentication > Users > Add user: buat user dengan email admin.
7. Authentication > Sign In / Providers: matikan "Allow new users to sign up".
8. Authentication > URL Configuration:
   - Site URL: `https://arielsulton.com`
   - Redirect URLs: `https://arielsulton.com/admin/callback` dan
     `http://localhost:3000/admin/callback`

**Penting soal email:** selama belum memakai SMTP sendiri, Supabase hanya mengirim
email ke anggota organisasi project dan dibatasi sekitar 2 email per jam. Jadi
`ADMIN_EMAIL` harus email akun Supabase kamu (atau anggota tim). Kalau domain sudah
ada, pasang Resend sebagai custom SMTP.

## 2. Cloudflare R2

1. Buat bucket (biarkan private, jangan aktifkan akses publik).
2. Manage API Tokens: buat token "Object Read & Write" khusus bucket itu.
3. Bucket > Settings > CORS policy:

```json
[
	{
		"AllowedOrigins": ["https://arielsulton.com", "http://localhost:3000"],
		"AllowedMethods": ["PUT"],
		"AllowedHeaders": ["Content-Type"],
		"MaxAgeSeconds": 3600
	}
]
```

## 3. Variabel

Nama-namanya ada di `.env.example`.

- Lokal: salin ke `.env.local`, lalu `bun run dev`.
- Netlify: Site configuration > Environment variables, lalu deploy ulang. Tandai
  `SUPABASE_SERVICE_ROLE_KEY` dan `DATABASE_URL` sebagai "Contains secret values".

## 4. Mayar

1. Mulai di sandbox (`web.mayar.io`): buat API key dengan izin **Read & Write**, isi
   `MAYAR_ENV=sandbox` dan `MAYAR_API_KEY`.
2. Daftarkan webhook di dashboard: `https://arielsulton.com/api/mayar-webhook`.
   Pakai domain sendiri, bukan alamat `netlify.app`: redirect ke domain utama membuat
   POST dari Mayar hilang.
3. Kalau sudah lulus cek di bagian 8, ganti ke key production (`web.mayar.id`),
   `MAYAR_ENV=production`, dan daftarkan webhook yang sama di sana.

Biaya pembayaran dipotong dari harga, ditanggung penjual.

## 5. Resend

1. Add Domain: `arielsulton.com`, lalu pasang DNS record yang diminta.
2. Buat API key, isi `RESEND_API_KEY`.
3. `EMAIL_FROM` harus alamat di domain itu, misalnya
   `Ariel Sulton <toko@arielsulton.com>`.

Tanpa domain terverifikasi, Resend tidak mengirim ke email pembeli.

## 6. Variabel toko

- `SITE_URL=https://arielsulton.com`
- `ORDER_SECRET`: hasil `openssl rand -base64 48`. Kalau diganti, semua link pesanan
  lama tidak berlaku lagi.

## 7. Cek manual: links

- [ ] `/admin` mengarah ke halaman masuk; link masuk sampai di email.
- [ ] Buka link di browser yang sama; daftar baris muncul.
- [ ] Ubah judul, simpan; `/links` ikut berubah.
- [ ] Unggah gambar kurang dari 1 MB, simpan; thumbnail tampil di `/links`.
- [ ] Sembunyikan, pindahkan, tambah, dan hapus baris.
- [ ] Keluar; `/admin` meminta masuk lagi.
- [ ] Netlify > Functions: `keep-alive` terjadwal (hanya jalan di deploy yang dipublish).

## 8. Cek manual: toko (Mayar sandbox)

- [ ] `/admin/products`: tambah produk, unggah file, isi harga, centang Terbit.
- [ ] `/ebook` menampilkan produk dan tombol Beli.
- [ ] Beli; halaman pembayaran Mayar terbuka.
- [ ] Sesudah bayar, kamu kembali ke `/order/...`. Kalau Mayar tidak mengarahkan
      balik, link pesanan tetap dikirim lewat email.
- [ ] Status jadi "Pembayaran diterima", tombol Unduh mengunduh file yang benar.
- [ ] Email berisi link pesanan sampai.
- [ ] `/admin/orders` menampilkan pesanan "Dibayar" dengan link pesanan (bisa disalin
      kalau email pembeli salah); "Kirim ulang email" jalan.
- [ ] Log fungsi Netlify: webhook dibalas 200.
- [ ] Coba tanpa bayar: tidak ada tombol Unduh, `/order/.../download` memberi 404.
