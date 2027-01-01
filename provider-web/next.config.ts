import type { NextConfig } from "next";
import path from "path";

// Photo creation and primary-media readers are explicit flags. They used to
// turn on automatically for the development Supabase URL; set them in Vercel
// (or provider-web/.env.local) instead.
const photoToJob = process.env.NEXT_PUBLIC_PHOTO_TO_JOB === 'true';
const jobPrimaryMedia = process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA === 'true';

// Bundler mechanism (a), locked: widen turbopack.root to the repo root so this app
// can import the shared, UI-free pricing/kind model from /shared via the @shared/*
// tsconfig alias. See the note atop /shared/listingPricing.ts for why (b) (a
// workspace package) was rejected. Trade-off: `next dev` watches the repo root.
const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_PHOTO_TO_JOB: String(photoToJob),
    NEXT_PUBLIC_JOB_PRIMARY_MEDIA: String(jobPrimaryMedia),
  },
  async redirects() {
    return [
      {source:'/saved-searches',destination:'/account/interests',permanent:false},
      {source:'/saved-jobs',destination:'/jobs/saved',permanent:false},
    ]
  },
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
};

export default nextConfig;
