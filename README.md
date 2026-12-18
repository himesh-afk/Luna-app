# LUNA — Phase 1 (Multi-File React + Vite + Supabase + Capacitor)

## 1. Run Database Schema
Open Supabase SQL Editor and run `supabase_phase1_schema.sql`.
Create two public Storage buckets: `avatars` and `chat-media`.

## 2. Promote Yourself to Owner (unlocks Private Staff Chat)
After signing up in LUNA, run this in Supabase SQL Editor (replace with your email):
```sql
update public.profiles
set role = 'owner'
where id = (select id from auth.users where email = 'your-email@example.com');
```
Promote co-owners or admins by setting `role = 'co_owner'` or `role = 'admin'`.

## 3. Run Locally & Deploy to Netlify
```bash
npm install
npm run dev
```
Push this folder to a GitHub repo (`luna-app`), connect it to Netlify (`Build command: npm run build`, `Publish directory: dist`), and Netlify auto-deploys on every push.

## 4. Android App Wrapper (Capacitor)
```bash
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
