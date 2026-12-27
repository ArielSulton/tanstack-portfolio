# Setup: /links admin

Tanpa variabel di bawah, `/links` menampilkan baris cadangan dari `src/data/links.ts`
dan `/admin` hanya memberi tahu bahwa Supabase belum dikonfigurasi.

## 1. Supabase

1. Buat project baru.
2. SQL Editor: jalankan seluruh isi `supabase/migrations/0001_link_rows.sql` (sekali saja).
3. Authentication > Users > Add user: buat user dengan email admin.
4. Authentication > Sign In / Providers: matikan "Allow new users to sign up".
5. Authentication > URL Configuration:
   - Site URL: `https://arielsulton.web.id`
   - Redirect URLs: `https://arielsulton.web.id/admin/callback` dan
     `http://localhost:3000/admin/callback`
6. Project Settings > API Keys: salin URL, publishable key, dan secret key.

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
		"AllowedOrigins": ["https://arielsulton.web.id", "http://localhost:3000"],
		"AllowedMethods": ["PUT"],
		"AllowedHeaders": ["Content-Type"],
		"MaxAgeSeconds": 3600
	}
]
```

## 3. Variabel

Nama-namanya ada di `.env.example`.

- Lokal: salin ke `.env.local`, lalu `bun run dev`.
- Netlify: Site configuration > Environment variables, lalu deploy ulang.

## 4. Cek manual

- [ ] `/admin` mengarah ke halaman masuk; link masuk sampai di email.
- [ ] Buka link di browser yang sama; daftar baris muncul.
- [ ] Ubah judul, simpan; `/links` ikut berubah.
- [ ] Unggah gambar kurang dari 1 MB, simpan; thumbnail tampil di `/links`.
- [ ] Sembunyikan, pindahkan, tambah, dan hapus baris.
- [ ] Keluar; `/admin` meminta masuk lagi.
- [ ] Netlify > Functions: `keep-alive` terjadwal (hanya jalan di deploy yang dipublish).
