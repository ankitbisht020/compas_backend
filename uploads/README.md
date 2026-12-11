# uploads

Images saved by the API in development, served at `http://localhost:4000/uploads/...`.

| Folder | What goes here |
|---|---|
| `trips/` | Trip photos (cover and gallery) |
| `organisers/` | Organiser logos and profile photos |
| `users/` | Traveller profile photos |

The database stores only the path inside this folder (for example `trips/kasol-1.jpg`), never the
image itself. In production these files will live in cloud storage (Cloudflare R2 or S3) instead,
and the paths stay the same.

Image files here are ignored by git; only this README and the empty folders are committed.
Set `UPLOADS_DIR` in `.env` to use a different folder.
