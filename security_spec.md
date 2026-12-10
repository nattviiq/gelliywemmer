# Firestore Security Specification (Phase 0)

## Data Invariants
1. `site_config/main` is a singleton document readable publicly and writable only by a verified admin (`nattanichaachi@gmail.com` with `email_verified == true` or listed in `admins/{uid}`).
2. `folders/{folderId}/photos/{photoId}` cannot exist without a valid parent `folders/{folderId}` document (`exists()` check on create/update) and immutable `folderId`.
3. `reviews/{reviewId}` can be created by public visitors only with `isPublic == true`, integer `hearts` in `[1, 5]`, `name` 1–80 chars, `review` 1–1000 chars, and `createdAt == request.time`. Reviews cannot be updated by anyone, and can only be deleted by a verified admin.
4. `media_files/{mediaId}` and `media_files/{mediaId}/chunks/{chunkId}` can only be created/deleted by a verified admin, with `ownerUid == request.auth.uid` and `data.size() <= 750000`.
5. All document IDs match `^[a-zA-Z0-9_-]+$` and max length 128.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Shadow field on `reviews` create (`{ ..., isAdmin: true }`) -> blocked by `keys().hasOnly(...)`.
2. Email spoof on `site_config/main` (`email == 'nattanichaachi@gmail.com', email_verified == false`) -> blocked by `email_verified == true`.
3. Non-admin delete on `reviews/{reviewId}` -> blocked by `isAdmin()`.
4. Client review update attempt on `reviews/{reviewId}` -> blocked by `allow update: if false`.
5. Oversized ID injection (`folderId` 200 chars) -> blocked by `isValidId()`.
6. Orphan photo creation (`folders/missing/photos/p1`) -> blocked by `exists(/folders/missing)`.
7. Backdated timestamp (`createdAt != request.time`) -> blocked by `incoming().createdAt == request.time`.
8. Out-of-range heart rating (`hearts: 99`) -> blocked by `hearts >= 1 && hearts <= 5`.
9. Unverified admin write (`admins/{uid}` self-insert) -> blocked by `allow write: if false`.
10. Arbitrary `site_config` list scraping -> blocked by `allow list: if false`.
11. `site_config` update with extra ghost key -> blocked by `affectedKeys().hasOnly(...)`.
12. Oversized media chunk (`data.size() > 750000`) -> blocked by `data.size() <= 750000`.
